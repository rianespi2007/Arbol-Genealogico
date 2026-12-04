import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  MediaAsset,
  ParentChildRelation,
  Person,
  SiblingRelation,
  Story,
  TreeLayoutState,
  UnionRelation,
} from '../types/genealogy.ts';
import {
  findExistingUserProfile,
  getProfileAccessError,
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import {
  computeGenerations,
  computeUpcomingBirthdays,
  getSiblingsForPerson,
  sortStoriesChronologically,
  wouldCreateCycle,
} from './genealogyService.ts';
import {
  checkSlidingLimit,
  clearAttemptFailures,
  recordAttemptFailure,
} from './rateLimiter.ts';
import { buildSampleFamilyDataset } from './sampleData.ts';
import {
  DEFAULT_ALLOWED_EMAIL_DOMAINS,
  getClientIp,
  logSecurityAudit,
  normalizeDomainList,
  strongPasswordSchema,
} from './securityService.ts';
import {
  createAdminSupabaseClient,
  createAnonSupabaseClient,
  createUserSupabaseClient,
  getSupabaseEnv,
} from './supabase.ts';

const REFRESH_COOKIE_NAME = 'af_refresh_token';
const STORAGE_BUCKET = 'family-media';
const STORAGE_PREFIX = `storage://${STORAGE_BUCKET}/`;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
});

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

function setRefreshCookie(res: Response, refreshToken: string) {
  const maxAgeSeconds = 60 * 60 * 24 * 30;
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(refreshToken)}; Path=/api/auth; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearRefreshCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE_NAME}=; Path=/api/auth; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function assertCsrfHeader(req: Request, res: Response): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith !== 'ArchivoFamiliar') {
    res.status(403).json({ error: 'Encabezado de seguridad requerido.' });
    return false;
  }
  return true;
}

async function resolveStoragePath(
  client: SupabaseClient,
  storagePath: string
): Promise<string | null> {
  const admin = createAdminSupabaseClient();
  const storageClient = (admin || client).storage.from(STORAGE_BUCKET);
  const { data, error } = await storageClient.createSignedUrl(storagePath, 3600);
  if (error || !data?.signedUrl) {
    return null;
  }
  return data.signedUrl;
}

async function resolvePersonAvatar(client: SupabaseClient, person: Person): Promise<Person> {
  if (!person.avatar_url || !person.avatar_url.startsWith(STORAGE_PREFIX)) {
    return person;
  }
  const storagePath = person.avatar_url.slice(STORAGE_PREFIX.length);
  const signed = await resolveStoragePath(client, storagePath);
  return {
    ...person,
    avatar_url: signed || null,
  };
}

async function resolvePersonsAvatars(client: SupabaseClient, persons: Person[]): Promise<Person[]> {
  return Promise.all(persons.map((p) => resolvePersonAvatar(client, p)));
}

async function resolveMediaUrls(client: SupabaseClient, assets: MediaAsset[]): Promise<MediaAsset[]> {
  return Promise.all(
    assets.map(async (asset) => {
      if (!asset.storage_path) return asset;
      const signed = await resolveStoragePath(client, asset.storage_path);
      return {
        ...asset,
        file_url: signed || asset.file_url,
      };
    })
  );
}

function getReadClient(req: AuthenticatedRequest): SupabaseClient {
  return req.auth?.supabase || req.publicSupabase!;
}

function canViewInternalNotes(req: AuthenticatedRequest): boolean {
  return Boolean(
    req.auth && (req.auth.profile.role === 'admin' || req.auth.profile.role === 'editor')
  );
}

function sanitizePersonForCaller(person: Person, allowNotes: boolean): Person {
  return allowNotes ? person : { ...person, notes: '' };
}

const treeLayoutSchema = z.object({
  positions: z
    .record(
      z.string().min(1).max(120),
      z.object({
        x: z.number().finite().min(-100000).max(100000),
        y: z.number().finite().min(-100000).max(100000),
      })
    )
    .default({}),
  edgePrefs: z
    .record(
      z.string().min(1).max(180),
      z.object({
        sourceHandle: z.enum(['top', 'bottom', 'left', 'right']).optional(),
        targetHandle: z.enum(['top', 'bottom', 'left', 'right']).optional(),
        edgeType: z.enum(['smoothstep', 'default', 'straight', 'step']).optional(),
      })
    )
    .default({}),
});

function sanitizeTreeLayout(raw: unknown): TreeLayoutState {
  const parsed = treeLayoutSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  return { positions: {}, edgePrefs: {} };
}

function extractLeadingYear(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const match = dateStr.trim().match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

async function getEmailRegistrationStatus(
  normalizedEmail: string
): Promise<'none' | 'active_in_profiles' | 'orphaned_in_auth'> {
  const admin = createAdminSupabaseClient();
  if (!admin) return 'none';

  const { data: profileMatch } = await admin
    .from('profiles')
    .select('id')
    .ilike('email', normalizedEmail)
    .limit(1)
    .maybeSingle();

  if (profileMatch) {
    return 'active_in_profiles';
  }

  try {
    let page = 1;
    while (page <= 10) {
      const { data: usersPage, error } = await admin.auth.admin.listUsers({
        page,
        perPage: 200,
      });
      if (error || !usersPage?.users?.length) break;
      const found = usersPage.users.some(
        (u) => (u.email || '').trim().toLowerCase() === normalizedEmail
      );
      if (found) return 'orphaned_in_auth';
      if (usersPage.users.length < 200) break;
      page += 1;
    }
  } catch {
    // ignore admin listUsers fallback error
  }

  return 'none';
}

async function isEmailAlreadyRegistered(normalizedEmail: string): Promise<boolean> {
  const status = await getEmailRegistrationStatus(normalizedEmail);
  return status !== 'none';
}

async function getSecurityPolicyState() {
  const client = createAdminSupabaseClient() || createAnonSupabaseClient();
  let familyName = 'Archivo Familiar';
  let defaultSignupRole: 'editor' | 'viewer' = 'editor';
  let allowedDomains = [...DEFAULT_ALLOWED_EMAIL_DOMAINS];
  let sessionIdleMinutes = 30;
  let securitySchemaReady = false;
  let hasExistingAdmin = false;

  const { data: settingsRow } = await client
    .from('family_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (settingsRow) {
    if (typeof settingsRow.family_name === 'string' && settingsRow.family_name.trim()) {
      familyName = settingsRow.family_name;
    }
    if (settingsRow.default_signup_role === 'viewer') {
      defaultSignupRole = 'viewer';
    }
    if (Array.isArray(settingsRow.allowed_email_domains)) {
      allowedDomains = normalizeDomainList(settingsRow.allowed_email_domains);
    }
    if (typeof settingsRow.session_idle_minutes === 'number') {
      sessionIdleMinutes = Math.min(480, Math.max(5, settingsRow.session_idle_minutes));
    }
  }

  const admin = createAdminSupabaseClient();
  if (admin) {
    const [auditCheck, adminCheck] = await Promise.all([
      admin.from('security_audit_logs').select('id').limit(1),
      admin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin')
        .eq('is_active', true),
    ]);

    securitySchemaReady = !auditCheck.error;
    hasExistingAdmin = (adminCheck.count ?? 0) > 0;
  }

  return {
    familyName,
    defaultSignupRole,
    allowedDomains,
    sessionIdleMinutes,
    securitySchemaReady,
    hasExistingAdmin,
    emailConfigured: false,
    emailProvider: null as 'resend' | 'smtp' | null,
  };
}

const optionalDateSchema = z
  .string()
  .trim()
  .regex(/^(\d{4})(-\d{2})?(-\d{2})?$/, 'Formato de fecha esperado: AAAA, AAAA-MM o AAAA-MM-DD')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

const personInputSchema = z.object({
  first_name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  last_name: z.string().trim().max(120).optional().default(''),
  gender: z.enum(['female', 'male', 'non_binary', 'unspecified']).nullable().optional(),
  birth_date: optionalDateSchema,
  birth_place: z.string().trim().max(160).nullable().optional(),
  death_date: optionalDateSchema,
  death_place: z.string().trim().max(160).nullable().optional(),
  is_living: z.boolean().optional().default(true),
  avatar_url: z.string().trim().max(500).nullable().optional(),
  biography: z.string().trim().max(10000).optional().default(''),
  notes: z.string().trim().max(5000).optional().default(''),
  link_context: z
    .object({
      target_person_id: z.string().uuid(),
      relation_kind: z.enum(['parent', 'father', 'mother', 'child', 'partner', 'sibling']),
    })
    .optional(),
});

const parentChildSchema = z.object({
  parent_id: z.string().uuid(),
  child_id: z.string().uuid(),
  relation_role: z
    .enum(['father', 'mother', 'parent', 'adoptive_father', 'adoptive_mother', 'adoptive_parent'])
    .default('parent'),
});

const unionSchema = z.object({
  partner_a_id: z.string().uuid(),
  partner_b_id: z.string().uuid(),
  union_type: z.enum(['marriage', 'partnership', 'other']).default('marriage'),
  status: z.enum(['active', 'ended', 'widowed']).default('active'),
  start_date: optionalDateSchema,
  end_date: optionalDateSchema,
  location: z.string().trim().max(160).nullable().optional(),
  notes: z.string().trim().max(2000).optional().default(''),
});

const siblingSchema = z.object({
  person_a_id: z.string().uuid(),
  person_b_id: z.string().uuid(),
  sibling_type: z.enum(['full', 'half', 'adoptive', 'other']).default('full'),
});

const storySchema = z.object({
  title: z.string().trim().min(2, 'El título es obligatorio').max(200),
  category: z
    .enum(['ancestor_story', 'anecdote', 'milestone', 'special_date', 'document', 'history'])
    .default('history'),
  event_date: optionalDateSchema,
  location: z.string().trim().max(160).nullable().optional(),
  summary: z.string().trim().max(500).optional().default(''),
  content: z.string().trim().max(20000).optional().default(''),
  cover_url: z.string().trim().max(500).nullable().optional(),
  member_ids: z.array(z.string().uuid()).optional().default([]),
});

export function createApiRouter() {
  const router = Router();

  // ==========================================================================
  // 1. SALUD DEL SISTEMA Y GUÍA DE ESQUEMA SQL
  // ==========================================================================
  router.get('/health', async (_req, res) => {
    const env = getSupabaseEnv();

    if (!env.configured) {
      res.json({
        configured: false,
        schemaReady: false,
        hasServiceRole: env.hasServiceRole,
        emailConfigured: false,
        emailProvider: null,
        securitySchemaReady: false,
        missingVars: env.missingVars,
        message: 'Configura las variables de entorno de Supabase en el servidor para activar la plataforma.',
      });
      return;
    }

    try {
      const client = createAdminSupabaseClient() || createAnonSupabaseClient();
      const { error } = await client.from('family_settings').select('id').limit(1);
      if (error) {
        const isMissingTable =
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          error.message.includes('relation') ||
          error.message.includes('schema cache') ||
          error.message.includes('Could not find the table');

        res.json({
          configured: true,
          schemaReady: false,
          hasServiceRole: env.hasServiceRole,
          emailConfigured: false,
          emailProvider: null,
          securitySchemaReady: false,
          missingVars: [],
          message: isMissingTable
            ? 'Conexión a Supabase detectada, pero falta ejecutar el script SQL del esquema (supabase/schema.sql).'
            : `Error de conexión o autenticación con Supabase: ${error.message}`,
        });
        return;
      }

      let securitySchemaReady = false;
      const admin = createAdminSupabaseClient();
      if (admin) {
        const { error: secErr } = await admin.from('security_audit_logs').select('id').limit(1);
        securitySchemaReady = !secErr;
      }

      res.json({
        configured: true,
        schemaReady: true,
        hasServiceRole: env.hasServiceRole,
        emailConfigured: false,
        emailProvider: null,
        securitySchemaReady,
        missingVars: [],
        message: 'Conexión operativa con Supabase y PostgreSQL.',
      });
    } catch (err) {
      console.error('Healthcheck error:', err);
      res.json({
        configured: true,
        schemaReady: false,
        hasServiceRole: env.hasServiceRole,
        emailConfigured: false,
        emailProvider: null,
        securitySchemaReady: false,
        missingVars: [],
        message: 'No se pudo verificar el esquema de Supabase.',
      });
    }
  });

  router.get('/schema-sql', async (_req, res) => {
    try {
      const sqlPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
      const sqlContent = await fs.readFile(sqlPath, 'utf-8');
      res.type('text/plain; charset=utf-8').send(sqlContent);
    } catch {
      res.status(404).json({ error: 'Archivo schema.sql no encontrado.' });
    }
  });

  // ==========================================================================
  // 2. AUTENTICACIÓN DE ADMINISTRADOR ÚNICO (SIN REGISTRO PÚBLICO NI PIN)
  // ==========================================================================
  router.get('/auth/policy', async (_req, res) => {
    const env = getSupabaseEnv();
    if (!env.configured) {
      res.json({
        registrationEnabled: false,
        allowedDomains: [],
        sessionIdleMinutes: 30,
        emailConfigured: false,
        emailProvider: null,
        hasExistingAdmin: false,
        securitySchemaReady: false,
      });
      return;
    }

    try {
      const policy = await getSecurityPolicyState();
      res.json({
        registrationEnabled: false,
        allowedDomains: policy.allowedDomains,
        sessionIdleMinutes: policy.sessionIdleMinutes,
        emailConfigured: false,
        emailProvider: null,
        hasExistingAdmin: policy.hasExistingAdmin,
        securitySchemaReady: policy.securitySchemaReady,
      });
    } catch {
      res.json({
        registrationEnabled: false,
        allowedDomains: [],
        sessionIdleMinutes: 30,
        emailConfigured: false,
        emailProvider: null,
        hasExistingAdmin: false,
        securitySchemaReady: false,
      });
    }
  });

  const disabledRegistrationResponse = (_req: Request, res: Response) => {
    res.status(403).json({
      error:
        'El registro de nuevos usuarios está deshabilitado. Esta plataforma es de lectura pública con acceso único para el administrador.',
      code: 'REGISTRATION_DISABLED',
    });
  };

  router.post('/auth/register/request-pin', disabledRegistrationResponse);
  router.post('/auth/register/verify-pin', disabledRegistrationResponse);
  router.post('/auth/register', disabledRegistrationResponse);

  router.post('/auth/login', async (req, res) => {
    if (!assertCsrfHeader(req, res)) return;
    const env = getSupabaseEnv();
    if (!env.configured) {
      res.status(503).json({ error: 'Supabase no está configurado aún.' });
      return;
    }

    const parsed = z
      .object({
        email: z.string().trim().email('Correo inválido'),
        password: z.string().min(1, 'Ingresa tu contraseña'),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Credenciales inválidas' });
      return;
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const ip = getClientIp(req);
    const loginKey = `login:${ip}:${normalizedEmail}`;
    const emailLimitKey = `login-email:${normalizedEmail}`;

    const ipCheck = checkSlidingLimit(loginKey, 5, 15 * 60 * 1000);
    const emailCheck = checkSlidingLimit(emailLimitKey, 8, 15 * 60 * 1000);
    if (!ipCheck.allowed || !emailCheck.allowed) {
      const waitSecs = Math.max(ipCheck.retryAfterSeconds, emailCheck.retryAfterSeconds);
      res.status(429).json({
        error: `Demasiados intentos fallidos de inicio de sesión. Cuenta bloqueada temporalmente por seguridad; intenta en ${Math.ceil(waitSecs / 60)} minuto(s).`,
        code: 'LOGIN_LOCKED',
      });
      return;
    }

    try {
      const anon = createAnonSupabaseClient();
      const { data, error } = await anon.auth.signInWithPassword({
        email: normalizedEmail,
        password: parsed.data.password,
      });

      if (error || !data.session || !data.user) {
        const lowerMsg = (error?.message || '').toLowerCase();
        if (error?.code === 'email_not_confirmed' || lowerMsg.includes('email not confirmed')) {
          res.status(403).json({
            error:
              'Tu cuenta existe, pero aún falta confirmar el correo electrónico. Revisa tu bandeja de entrada.',
          });
          return;
        }

        const admin = createAdminSupabaseClient();
        let exists = true;
        if (admin) {
          exists = await isEmailAlreadyRegistered(normalizedEmail);
        }

        const failIp = recordAttemptFailure(loginKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);
        recordAttemptFailure(emailLimitKey, 8, 15 * 60 * 1000, 15 * 60 * 1000);

        await logSecurityAudit({
          eventType: exists ? 'login_failed' : 'login_unknown_email',
          severity: failIp.locked ? 'critical' : 'warning',
          targetEmail: normalizedEmail,
          ipAddress: ip,
          details: { locked: failIp.locked },
        });

        if (failIp.locked) {
          res.status(429).json({
            error:
              'Superaste el límite de 5 intentos fallidos. Tu acceso quedó bloqueado temporalmente durante 15 minutos.',
            code: 'LOGIN_LOCKED',
          });
          return;
        }

        if (!exists) {
          res.status(401).json({
            error:
              'Este correo electrónico no está registrado ni autorizado como administrador.',
            code: 'USER_NOT_FOUND',
          });
          return;
        }

        res.status(401).json({
          error: `Correo o contraseña incorrectos. Te quedan ${Math.max(1, failIp.remaining)} intento(s) antes del bloqueo temporal.`,
          code: 'INVALID_CREDENTIALS',
        });
        return;
      }

      const userClient = createUserSupabaseClient(data.session.access_token);
      const profile = await findExistingUserProfile(data.user, userClient);
      if (!profile) {
        await logSecurityAudit({
          eventType: 'login_blocked_revoked_profile',
          severity: 'warning',
          actorId: data.user.id,
          actorEmail: normalizedEmail,
          targetEmail: normalizedEmail,
          ipAddress: ip,
        });
        res.status(403).json({
          error:
            'Tu perfil administrativo no está activo en la plataforma. Verifica el usuario en Supabase (Authentication → Users y tabla profiles).',
          code: 'PROFILE_REVOKED',
        });
        return;
      }

      const accessErr = getProfileAccessError(profile);

      if (accessErr) {
        await logSecurityAudit({
          eventType: 'login_blocked_status',
          severity: 'warning',
          actorId: data.user.id,
          actorEmail: normalizedEmail,
          targetEmail: normalizedEmail,
          ipAddress: ip,
          details: { code: accessErr.code },
        });
        res.status(403).json(accessErr);
        return;
      }

      clearAttemptFailures(loginKey);
      clearAttemptFailures(emailLimitKey);
      setRefreshCookie(res, data.session.refresh_token);

      await logSecurityAudit({
        eventType: 'login_success',
        severity: 'info',
        actorId: data.user.id,
        actorEmail: normalizedEmail,
        ipAddress: ip,
      });

      res.json({
        accessToken: data.session.access_token,
        expiresAt: data.session.expires_at,
        user: { id: data.user.id, email: data.user.email },
        profile,
      });
    } catch (err) {
      console.error('Error en inicio de sesión:', err);
      res.status(500).json({ error: 'Error al iniciar sesión.' });
    }
  });

  router.post('/auth/refresh', async (req, res) => {
    if (!assertCsrfHeader(req, res)) return;
    const env = getSupabaseEnv();
    if (!env.configured) {
      res.status(503).json({ error: 'Supabase no configurado.' });
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const refreshToken = cookies[REFRESH_COOKIE_NAME];
    if (!refreshToken) {
      res.status(401).json({ error: 'Sin sesión activa.' });
      return;
    }

    try {
      const anon = createAnonSupabaseClient();
      const { data, error } = await anon.auth.refreshSession({ refresh_token: refreshToken });

      if (error || !data.session || !data.user) {
        clearRefreshCookie(res);
        res.status(401).json({ error: 'Sesión expirada.' });
        return;
      }

      const userClient = createUserSupabaseClient(data.session.access_token);
      const profile = await findExistingUserProfile(data.user, userClient);
      if (!profile) {
        clearRefreshCookie(res);
        res.status(403).json({
          error: 'Tu perfil fue eliminado de la plataforma.',
          code: 'PROFILE_REVOKED',
        });
        return;
      }

      const accessErr = getProfileAccessError(profile);
      if (accessErr) {
        clearRefreshCookie(res);
        res.status(403).json(accessErr);
        return;
      }

      setRefreshCookie(res, data.session.refresh_token);

      res.json({
        accessToken: data.session.access_token,
        expiresAt: data.session.expires_at,
        user: { id: data.user.id, email: data.user.email },
        profile,
      });
    } catch {
      clearRefreshCookie(res);
      res.status(401).json({ error: 'No fue posible renovar la sesión.' });
    }
  });

  router.get('/auth/session', async (req, res) => {
    const env = getSupabaseEnv();
    if (!env.configured) {
      res.json({ authenticated: false });
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const refreshToken = cookies[REFRESH_COOKIE_NAME];
    if (!refreshToken) {
      res.json({ authenticated: false });
      return;
    }

    try {
      const anon = createAnonSupabaseClient();
      const { data, error } = await anon.auth.refreshSession({ refresh_token: refreshToken });

      if (error || !data.session || !data.user) {
        clearRefreshCookie(res);
        res.json({ authenticated: false });
        return;
      }

      const userClient = createUserSupabaseClient(data.session.access_token);
      const profile = await findExistingUserProfile(data.user, userClient);
      if (!profile || getProfileAccessError(profile)) {
        clearRefreshCookie(res);
        res.json({ authenticated: false });
        return;
      }

      setRefreshCookie(res, data.session.refresh_token);

      res.json({
        authenticated: true,
        accessToken: data.session.access_token,
        expiresAt: data.session.expires_at,
        user: { id: data.user.id, email: data.user.email },
        profile,
      });
    } catch {
      clearRefreshCookie(res);
      res.json({ authenticated: false });
    }
  });

  router.post('/auth/logout', async (req, res) => {
    if (!assertCsrfHeader(req, res)) return;

    const reason = req.body?.reason === 'idle' ? 'idle_timeout_logout' : 'logout';
    const ip = getClientIp(req);
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.slice('Bearer '.length).trim();
        if (token) {
          const anon = createAnonSupabaseClient();
          const {
            data: { user },
          } = await anon.auth.getUser(token);
          if (user) {
            await logSecurityAudit({
              eventType: reason,
              severity: 'info',
              actorId: user.id,
              actorEmail: user.email || null,
              ipAddress: ip,
            });
          }
        }
      } catch {
        // non-blocking logout audit
      }
    }

    clearRefreshCookie(res);
    res.json({ ok: true });
  });

  router.get('/auth/approval-preview', disabledRegistrationResponse);
  router.post('/auth/approval-decide', disabledRegistrationResponse);

  router.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { data: settings } = await req.auth!.supabase
        .from('family_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      res.json({
        user: { id: req.auth!.user.id, email: req.auth!.user.email },
        profile: req.auth!.profile,
        settings: settings || null,
      });
    } catch (err) {
      console.error('Error en /auth/me:', err);
      res.status(500).json({ error: 'No fue posible obtener la sesión.' });
    }
  });

  // ==========================================================================
  // 3. DASHBOARD Y ÁRBOL GENEALÓGICO COMPLETO (LECTURA PÚBLICA + SESIÓN)
  // ==========================================================================
  router.get('/dashboard', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const sb = getReadClient(req);
      const allowNotes = canViewInternalNotes(req);
      const [personsRes, pcrRes, unionsRes, mediaRes, storiesRes] = await Promise.all([
        sb.from('persons').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
        sb.from('parent_child_relations').select('*'),
        sb.from('unions').select('*'),
        sb.from('media_assets').select('id, media_type, is_sample').is('deleted_at', null),
        sb.from('stories').select('*').is('deleted_at', null),
      ]);

      if (personsRes.error) throw personsRes.error;
      if (pcrRes.error) throw pcrRes.error;
      if (unionsRes.error) throw unionsRes.error;
      if (mediaRes.error) throw mediaRes.error;
      if (storiesRes.error) throw storiesRes.error;

      const rawPersons = (personsRes.data || []) as Person[];
      const resolvedPersons = await resolvePersonsAvatars(sb, rawPersons);
      const persons = resolvedPersons.map((p) => sanitizePersonForCaller(p, allowNotes));
      const pcr = (pcrRes.data || []) as ParentChildRelation[];
      const unions = (unionsRes.data || []) as UnionRelation[];
      const media = mediaRes.data || [];
      const stories = sortStoriesChronologically((storiesRes.data || []) as Story[]);

      const { generationsCount } = computeGenerations(persons, pcr, unions);
      const upcomingBirthdays = computeUpcomingBirthdays(persons);

      const totalPhotos = media.filter((m) => m.media_type === 'photo').length;
      const totalDocuments = media.filter((m) => m.media_type === 'document').length;
      const hasSampleData =
        persons.some((p) => p.is_sample) ||
        stories.some((s) => s.is_sample) ||
        media.some((m) => m.is_sample);

      res.json({
        totalPersons: persons.length,
        generationsCount,
        totalPhotos,
        totalDocuments,
        totalStories: stories.length,
        hasSampleData,
        recentPersons: persons.slice(0, 6),
        upcomingBirthdays,
        recentStories: stories.slice(0, 5),
      });
    } catch (err) {
      console.error('Error en dashboard:', err);
      res.status(500).json({ error: 'No se pudo cargar el resumen del archivo familiar.' });
    }
  });

  router.get('/tree', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const sb = getReadClient(req);
      const allowNotes = canViewInternalNotes(req);
      const [personsRes, pcrRes, unionsRes, siblingsRes, settingsRes] = await Promise.all([
        sb.from('persons').select('*').is('deleted_at', null).order('birth_date', { ascending: true, nullsFirst: false }),
        sb.from('parent_child_relations').select('*'),
        sb.from('unions').select('*'),
        sb.from('sibling_relations').select('*'),
        sb.from('family_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      if (personsRes.error) throw personsRes.error;
      if (pcrRes.error) throw pcrRes.error;
      if (unionsRes.error) throw unionsRes.error;
      if (siblingsRes.error) throw siblingsRes.error;

      const resolvedPersons = await resolvePersonsAvatars(sb, (personsRes.data || []) as Person[]);
      const persons = resolvedPersons.map((p) => sanitizePersonForCaller(p, allowNotes));
      const parentChildRelations = (pcrRes.data || []) as ParentChildRelation[];
      const unions = (unionsRes.data || []) as UnionRelation[];
      const siblingRelations = (siblingsRes.data || []) as SiblingRelation[];

      const { generationsByPersonId, generationsCount } = computeGenerations(
        persons,
        parentChildRelations,
        unions
      );

      const rawSettings = settingsRes.data || {
        id: 1,
        family_name: 'Archivo Familiar',
        motto: 'Preservando la memoria de nuestras generaciones',
        description: '',
        default_signup_role: 'editor',
        last_backup_at: null,
        updated_at: new Date().toISOString(),
      };

      const treeLayout = sanitizeTreeLayout(
        (rawSettings as { tree_layout?: unknown })?.tree_layout
      );

      const settings = allowNotes
        ? rawSettings
        : {
            ...rawSettings,
            last_backup_at: null,
          };

      res.json({
        persons,
        parentChildRelations,
        unions,
        siblingRelations,
        generationsByPersonId,
        generationsCount,
        hasSampleData: persons.some((p) => p.is_sample),
        settings,
        treeLayout,
      });
    } catch (err) {
      console.error('Error en /tree:', err);
      res.status(500).json({ error: 'Error al cargar el árbol genealógico.' });
    }
  });

  router.put(
    '/tree/layout',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      if (!assertCsrfHeader(req, res)) return;
      const parsed = treeLayoutSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Distribución del árbol inválida.',
        });
        return;
      }

      try {
        const { error } = await req.auth!.supabase
          .from('family_settings')
          .update({ tree_layout: parsed.data })
          .eq('id', 1);

        if (error) {
          const msg = (error.message || '').toLowerCase();
          if (
            error.code === '42703' ||
            error.code === 'PGRST204' ||
            msg.includes('tree_layout')
          ) {
            res.status(409).json({
              error:
                'Falta habilitar la columna tree_layout en Supabase para compartir la vista con el público.',
              code: 'MISSING_TREE_LAYOUT_COLUMN',
            });
            return;
          }
          throw error;
        }

        res.json({ ok: true, treeLayout: parsed.data });
      } catch (err) {
        console.error('Error al guardar diseño del árbol:', err);
        res.status(500).json({ error: 'No se pudo guardar la organización del árbol.' });
      }
    }
  );

  // ==========================================================================
  // 4. INTEGRANTES FAMILIARES (CRUD + PERFIL COMPLETO + PAPELERA)
  // ==========================================================================
  router.get('/persons/:id', optionalAuth, async (req: AuthenticatedRequest, res) => {
    const idCheck = z.string().uuid().safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    const personId = idCheck.data;

    try {
      const sb = getReadClient(req);
      const allowNotes = canViewInternalNotes(req);
      const [allPersonsRes, pcrRes, unionsRes, siblingsRes, storyMembersRes, mediaMembersRes] =
        await Promise.all([
          sb.from('persons').select('*').is('deleted_at', null),
          sb.from('parent_child_relations').select('*'),
          sb.from('unions').select('*'),
          sb.from('sibling_relations').select('*'),
          sb.from('story_members').select('story_id').eq('person_id', personId),
          sb.from('media_members').select('media_id').eq('person_id', personId),
        ]);

      if (allPersonsRes.error) throw allPersonsRes.error;
      const resolvedPersons = await resolvePersonsAvatars(sb, (allPersonsRes.data || []) as Person[]);
      const activePersons = resolvedPersons.map((p) => sanitizePersonForCaller(p, allowNotes));
      const personsById = new Map(activePersons.map((p) => [p.id, p]));
      const target = personsById.get(personId);

      if (!target) {
        res.status(404).json({ error: 'Integrante no encontrado.' });
        return;
      }

      const pcr = (pcrRes.data || []) as ParentChildRelation[];
      const unions = (unionsRes.data || []) as UnionRelation[];
      const explicitSiblings = (siblingsRes.data || []) as SiblingRelation[];

      const parents = pcr
        .filter((r) => r.child_id === personId && personsById.has(r.parent_id))
        .map((r) => ({ relation: r, person: personsById.get(r.parent_id)! }));

      const children = pcr
        .filter((r) => r.parent_id === personId && personsById.has(r.child_id))
        .map((r) => ({ relation: r, person: personsById.get(r.child_id)! }));

      const partnerUnions = unions
        .filter((u) => u.partner_a_id === personId || u.partner_b_id === personId)
        .map((u) => {
          const partnerId = u.partner_a_id === personId ? u.partner_b_id : u.partner_a_id;
          return { union: u, partner: personsById.get(partnerId) || null };
        })
        .filter((item) => item.partner !== null);

      const siblings = getSiblingsForPerson(personId, personsById, pcr, explicitSiblings);

      const storyIds = (storyMembersRes.data || []).map((row) => row.story_id);
      let stories: Story[] = [];
      if (storyIds.length > 0) {
        const { data: storiesData } = await sb
          .from('stories')
          .select('*')
          .in('id', storyIds)
          .is('deleted_at', null);
        stories = sortStoriesChronologically((storiesData || []) as Story[]);
      }

      const mediaIds = (mediaMembersRes.data || []).map((row) => row.media_id);
      let media: MediaAsset[] = [];
      if (mediaIds.length > 0) {
        const { data: mediaData } = await sb
          .from('media_assets')
          .select('*')
          .in('id', mediaIds)
          .is('deleted_at', null);
        media = await resolveMediaUrls(sb, (mediaData || []) as MediaAsset[]);
      }

      res.json({
        person: target,
        parents,
        children,
        unions: partnerUnions,
        siblings,
        stories,
        media,
      });
    } catch (err) {
      console.error('Error al consultar expediente:', err);
      res.status(500).json({ error: 'No se pudo cargar el expediente del integrante.' });
    }
  });

  router.post(
    '/persons',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const parsed = personInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const { link_context, ...fields } = parsed.data;

        const { data: created, error } = await sb
          .from('persons')
          .insert({
            ...fields,
            created_by: req.auth!.user.id,
          })
          .select('*')
          .single();

        if (error || !created) {
          res.status(400).json({ error: error?.message || 'No se pudo crear el integrante.' });
          return;
        }

        // Optional immediate relationship linking when created directly from a tree node
        if (link_context) {
          const targetId = link_context.target_person_id;
          const kind = link_context.relation_kind;

          if (kind === 'child') {
            await sb.from('parent_child_relations').insert({
              parent_id: targetId,
              child_id: created.id,
              relation_role: 'parent',
            });
          } else if (kind === 'parent' || kind === 'father' || kind === 'mother') {
            await sb.from('parent_child_relations').insert({
              parent_id: created.id,
              child_id: targetId,
              relation_role: kind,
            });
          } else if (kind === 'partner') {
            await sb.from('unions').insert({
              partner_a_id: targetId,
              partner_b_id: created.id,
              union_type: 'marriage',
              status: 'active',
            });
          } else if (kind === 'sibling') {
            await sb.from('sibling_relations').insert({
              person_a_id: targetId,
              person_b_id: created.id,
              sibling_type: 'full',
            });
          }
        }

        await logSecurityAudit({
          eventType: 'person_created',
          severity: 'info',
          actorId: req.auth!.user.id,
          actorEmail: req.auth!.profile.email,
          ipAddress: getClientIp(req),
          details: { person_id: created.id, name: `${created.first_name} ${created.last_name}`.trim() },
        });

        const resolved = await resolvePersonAvatar(sb, created as Person);
        res.status(201).json(resolved);
      } catch (err) {
        console.error('Error al crear integrante:', err);
        res.status(500).json({ error: 'Error al registrar al integrante.' });
      }
    }
  );

  router.patch(
    '/persons/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const parsed = personInputSchema.omit({ link_context: true }).partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const { data: updated, error } = await sb
          .from('persons')
          .update(parsed.data)
          .eq('id', idCheck.data)
          .select('*')
          .single();

        if (error || !updated) {
          res.status(404).json({ error: error?.message || 'Integrante no encontrado.' });
          return;
        }

        await logSecurityAudit({
          eventType: 'person_updated',
          severity: 'info',
          actorId: req.auth!.user.id,
          actorEmail: req.auth!.profile.email,
          ipAddress: getClientIp(req),
          details: { person_id: updated.id, fields: Object.keys(parsed.data) },
        });

        res.json(await resolvePersonAvatar(sb, updated as Person));
      } catch (err) {
        console.error('Error al actualizar integrante:', err);
        res.status(500).json({ error: 'No se pudo actualizar el perfil.' });
      }
    }
  );

  router.post(
    '/persons/:id/avatar',
    requireAuth,
    requireRole(['admin', 'editor']),
    upload.single('file'),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Selecciona una imagen para subir.' });
        return;
      }
      if (!req.file.mimetype.startsWith('image/') || !ALLOWED_MIME_TYPES.has(req.file.mimetype)) {
        res.status(400).json({ error: 'Formato de imagen no permitido (usa JPG, PNG, WEBP o GIF).' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const admin = createAdminSupabaseClient();
        const ext = req.file.originalname.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
        const objectPath = `avatars/${idCheck.data}/${randomUUID()}.${ext}`;

        const storageClient = (admin || sb).storage.from(STORAGE_BUCKET);
        const { error: uploadError } = await storageClient.upload(objectPath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: true,
        });

        if (uploadError) {
          res.status(400).json({ error: `Error al subir fotografía: ${uploadError.message}` });
          return;
        }

        const storedRef = `${STORAGE_PREFIX}${objectPath}`;
        const { data: updated, error: updateError } = await sb
          .from('persons')
          .update({ avatar_url: storedRef })
          .eq('id', idCheck.data)
          .select('*')
          .single();

        if (updateError || !updated) {
          res.status(400).json({ error: updateError?.message || 'No se pudo actualizar el retrato.' });
          return;
        }

        res.json(await resolvePersonAvatar(sb, updated as Person));
      } catch (err) {
        console.error('Error al subir avatar:', err);
        res.status(500).json({ error: 'No se pudo guardar la fotografía de perfil.' });
      }
    }
  );

  router.delete(
    '/persons/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const permanent = req.query.permanent === 'true';
      if (permanent && req.auth!.profile.role !== 'admin') {
        res.status(403).json({ error: 'Solo el administrador puede eliminar registros definitivamente.' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        if (permanent) {
          const { error } = await sb.from('persons').delete().eq('id', idCheck.data);
          if (error) throw error;
          res.json({ ok: true, permanent: true });
          return;
        }

        const { error } = await sb
          .from('persons')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', idCheck.data);

        if (error) throw error;
        await logSecurityAudit({
          eventType: 'person_deleted',
          severity: 'warning',
          actorId: req.auth!.user.id,
          actorEmail: req.auth!.profile.email,
          ipAddress: getClientIp(req),
          details: { person_id: idCheck.data, permanent: false },
        });
        res.json({ ok: true, permanent: false });
      } catch (err) {
        console.error('Error al eliminar integrante:', err);
        res.status(500).json({ error: 'No se pudo mover el registro a la papelera.' });
      }
    }
  );

  router.post(
    '/persons/:id/restore',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      try {
        const { error } = await req.auth!.supabase
          .from('persons')
          .update({ deleted_at: null })
          .eq('id', idCheck.data);
        if (error) throw error;
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo restaurar el integrante.' });
      }
    }
  );

  // ==========================================================================
  // 5. GESTIÓN DE RELACIONES FAMILIARES (CON VALIDACIÓN ANTI-CICLOS)
  // ==========================================================================
  router.post(
    '/relations/parent-child',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const parsed = parentChildSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Relación inválida' });
        return;
      }

      const { parent_id, child_id, relation_role } = parsed.data;
      if (parent_id === child_id) {
        res.status(400).json({ error: 'Una persona no puede ser padre o madre de sí misma.' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const [pcrRes, unionsRes, siblingsRes, peopleRes] = await Promise.all([
          sb.from('parent_child_relations').select('id, parent_id, child_id, relation_role'),
          sb
            .from('unions')
            .select('id, partner_a_id, partner_b_id')
            .or(
              `and(partner_a_id.eq.${parent_id},partner_b_id.eq.${child_id}),and(partner_a_id.eq.${child_id},partner_b_id.eq.${parent_id})`
            ),
          sb
            .from('sibling_relations')
            .select('id, person_a_id, person_b_id')
            .or(
              `and(person_a_id.eq.${parent_id},person_b_id.eq.${child_id}),and(person_a_id.eq.${child_id},person_b_id.eq.${parent_id})`
            ),
          sb.from('persons').select('id, first_name, birth_date').in('id', [parent_id, child_id]),
        ]);

        if (pcrRes.error) throw pcrRes.error;
        const list = (pcrRes.data || []) as ParentChildRelation[];

        const duplicate = list.some((r) => r.parent_id === parent_id && r.child_id === child_id);
        if (duplicate) {
          res.status(409).json({ error: 'Esta relación de parentesco ya existe.' });
          return;
        }

        if (wouldCreateCycle(list, parent_id, child_id)) {
          res.status(400).json({
            error:
              'Relación bloqueada: crearía un ciclo genealógico (una persona no puede ser antepasado de sí misma).',
          });
          return;
        }

        if ((unionsRes.data || []).length > 0) {
          res.status(400).json({
            error:
              'Inconsistencia lógica: estos integrantes figuran como pareja y no pueden vincularse como padre/madre e hijo/a.',
          });
          return;
        }

        if ((siblingsRes.data || []).length > 0) {
          res.status(400).json({
            error:
              'Inconsistencia lógica: estos integrantes figuran como hermanos y no pueden vincularse como padre/madre e hijo/a.',
          });
          return;
        }

        const parentPerson = (peopleRes.data || []).find((p) => p.id === parent_id);
        const childPerson = (peopleRes.data || []).find((p) => p.id === child_id);
        const parentYear = extractLeadingYear(parentPerson?.birth_date);
        const childYear = extractLeadingYear(childPerson?.birth_date);
        if (parentYear !== null && childYear !== null && parentYear >= childYear) {
          res.status(400).json({
            error: `Inconsistencia cronológica: el padre o madre (${parentYear}) debe haber nacido antes que el hijo o hija (${childYear}).`,
          });
          return;
        }

        const { data: created, error } = await sb
          .from('parent_child_relations')
          .insert({ parent_id, child_id, relation_role })
          .select('*')
          .single();

        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }

        res.status(201).json(created);
      } catch (err) {
        console.error('Error al crear relación padre-hijo:', err);
        res.status(500).json({ error: 'No se pudo registrar la relación.' });
      }
    }
  );

  router.patch(
    '/relations/parent-child/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const parsed = parentChildSchema.pick({ relation_role: true }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Rol inválido.' });
        return;
      }

      try {
        const { data: updated, error } = await req.auth!.supabase
          .from('parent_child_relations')
          .update({ relation_role: parsed.data.relation_role })
          .eq('id', idCheck.data)
          .select('*')
          .single();
        if (error) throw error;
        res.json(updated);
      } catch {
        res.status(500).json({ error: 'No se pudo actualizar la relación padre-hijo.' });
      }
    }
  );

  router.delete(
    '/relations/parent-child/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      try {
        const { error } = await req.auth!.supabase
          .from('parent_child_relations')
          .delete()
          .eq('id', idCheck.data);
        if (error) throw error;
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo eliminar la relación.' });
      }
    }
  );

  router.post(
    '/relations/union',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const parsed = unionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de unión inválidos' });
        return;
      }

      const { partner_a_id, partner_b_id, ...rest } = parsed.data;
      if (partner_a_id === partner_b_id) {
        res.status(400).json({ error: 'Selecciona dos personas distintas para registrar una unión.' });
        return;
      }

      const [firstId, secondId] =
        partner_a_id < partner_b_id ? [partner_a_id, partner_b_id] : [partner_b_id, partner_a_id];

      try {
        const sb = req.auth!.supabase;
        const [pcrRes, siblingsRes] = await Promise.all([
          sb.from('parent_child_relations').select('id, parent_id, child_id'),
          sb
            .from('sibling_relations')
            .select('id')
            .or(
              `and(person_a_id.eq.${firstId},person_b_id.eq.${secondId}),and(person_a_id.eq.${secondId},person_b_id.eq.${firstId})`
            ),
        ]);

        const pcrList = (pcrRes.data || []) as Array<{ parent_id: string; child_id: string }>;
        if (
          wouldCreateCycle(pcrList, firstId, secondId) ||
          wouldCreateCycle(pcrList, secondId, firstId)
        ) {
          res.status(400).json({
            error:
              'Inconsistencia lógica: no se permite registrar una unión de pareja entre ascendientes y descendientes directos.',
          });
          return;
        }

        if ((siblingsRes.data || []).length > 0) {
          res.status(400).json({
            error: 'Inconsistencia lógica: ambos integrantes están vinculados como hermanos.',
          });
          return;
        }

        const { data: created, error } = await sb
          .from('unions')
          .insert({
            partner_a_id: firstId,
            partner_b_id: secondId,
            ...rest,
          })
          .select('*')
          .single();

        if (error) {
          if (error.code === '23505') {
            res.status(409).json({ error: 'Ya existe esta unión registrada entre ambos integrantes.' });
            return;
          }
          res.status(400).json({ error: error.message });
          return;
        }

        res.status(201).json(created);
      } catch (err) {
        console.error('Error al crear unión:', err);
        res.status(500).json({ error: 'No se pudo registrar la unión familiar.' });
      }
    }
  );

  router.patch(
    '/relations/union/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const parsed = unionSchema
        .omit({ partner_a_id: true, partner_b_id: true })
        .partial()
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
        return;
      }

      try {
        const { data: updated, error } = await req.auth!.supabase
          .from('unions')
          .update(parsed.data)
          .eq('id', idCheck.data)
          .select('*')
          .single();
        if (error) throw error;
        res.json(updated);
      } catch {
        res.status(500).json({ error: 'No se pudo actualizar la unión.' });
      }
    }
  );

  router.delete(
    '/relations/union/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      try {
        const { error } = await req.auth!.supabase
          .from('unions')
          .delete()
          .eq('id', idCheck.data);
        if (error) throw error;
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo eliminar la unión.' });
      }
    }
  );

  router.post(
    '/relations/sibling',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const parsed = siblingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
        return;
      }

      const { person_a_id, person_b_id, sibling_type } = parsed.data;
      if (person_a_id === person_b_id) {
        res.status(400).json({ error: 'Selecciona dos personas distintas.' });
        return;
      }

      const [firstId, secondId] =
        person_a_id < person_b_id ? [person_a_id, person_b_id] : [person_b_id, person_a_id];

      try {
        const sb = req.auth!.supabase;
        const [pcrRes, unionsRes] = await Promise.all([
          sb.from('parent_child_relations').select('id, parent_id, child_id'),
          sb
            .from('unions')
            .select('id')
            .or(
              `and(partner_a_id.eq.${firstId},partner_b_id.eq.${secondId}),and(partner_a_id.eq.${secondId},partner_b_id.eq.${firstId})`
            ),
        ]);

        const pcrList = (pcrRes.data || []) as Array<{ parent_id: string; child_id: string }>;
        if (
          wouldCreateCycle(pcrList, firstId, secondId) ||
          wouldCreateCycle(pcrList, secondId, firstId)
        ) {
          res.status(400).json({
            error:
              'Inconsistencia lógica: no se puede vincular como hermanos a dos integrantes en línea directa de ascendencia.',
          });
          return;
        }

        if ((unionsRes.data || []).length > 0) {
          res.status(400).json({
            error: 'Inconsistencia lógica: ambos integrantes figuran como pareja o cónyuges.',
          });
          return;
        }

        const { data: created, error } = await sb
          .from('sibling_relations')
          .insert({
            person_a_id: firstId,
            person_b_id: secondId,
            sibling_type,
          })
          .select('*')
          .single();

        if (error) {
          if (error.code === '23505') {
            res.status(409).json({ error: 'Esta relación de hermandad ya está registrada.' });
            return;
          }
          res.status(400).json({ error: error.message });
          return;
        }

        res.status(201).json(created);
      } catch {
        res.status(500).json({ error: 'No se pudo registrar la relación de hermandad.' });
      }
    }
  );

  router.patch(
    '/relations/sibling/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const parsed = siblingSchema.pick({ sibling_type: true }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Tipo inválido.' });
        return;
      }

      try {
        const { data: updated, error } = await req.auth!.supabase
          .from('sibling_relations')
          .update({ sibling_type: parsed.data.sibling_type })
          .eq('id', idCheck.data)
          .select('*')
          .single();
        if (error) throw error;
        res.json(updated);
      } catch {
        res.status(500).json({ error: 'No se pudo actualizar la relación de hermandad.' });
      }
    }
  );

  router.delete(
    '/relations/sibling/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }
      try {
        const { error } = await req.auth!.supabase
          .from('sibling_relations')
          .delete()
          .eq('id', idCheck.data);
        if (error) throw error;
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo eliminar la relación.' });
      }
    }
  );

  // ==========================================================================
  // 6. HISTORIA FAMILIAR Y LÍNEA DE TIEMPO
  // ==========================================================================
  router.get('/stories', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const sb = getReadClient(req);
      const [storiesRes, membersRes] = await Promise.all([
        sb.from('stories').select('*').is('deleted_at', null),
        sb.from('story_members').select('*'),
      ]);

      if (storiesRes.error) throw storiesRes.error;
      const memberMap = new Map<string, string[]>();
      for (const row of membersRes.data || []) {
        const list = memberMap.get(row.story_id) || [];
        list.push(row.person_id);
        memberMap.set(row.story_id, list);
      }

      const stories = sortStoriesChronologically((storiesRes.data || []) as Story[]).map((s) => ({
        ...s,
        member_ids: memberMap.get(s.id) || [],
      }));

      res.json(stories);
    } catch (err) {
      console.error('Error al cargar historias:', err);
      res.status(500).json({ error: 'No se pudieron cargar las historias familiares.' });
    }
  });

  router.post(
    '/stories',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const parsed = storySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const { member_ids, ...storyFields } = parsed.data;
        const { data: created, error } = await sb
          .from('stories')
          .insert({
            ...storyFields,
            created_by: req.auth!.user.id,
          })
          .select('*')
          .single();

        if (error || !created) {
          res.status(400).json({ error: error?.message || 'No se pudo crear la historia.' });
          return;
        }

        if (member_ids.length > 0) {
          await sb.from('story_members').insert(
            member_ids.map((person_id) => ({
              story_id: created.id,
              person_id,
            }))
          );
        }

        res.status(201).json({ ...created, member_ids });
      } catch (err) {
        console.error('Error al crear historia:', err);
        res.status(500).json({ error: 'No se pudo guardar la historia.' });
      }
    }
  );

  router.patch(
    '/stories/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const parsed = storySchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const { member_ids, ...fields } = parsed.data;

        const { data: updated, error } = await sb
          .from('stories')
          .update(fields)
          .eq('id', idCheck.data)
          .select('*')
          .single();

        if (error || !updated) {
          res.status(404).json({ error: 'Historia no encontrada.' });
          return;
        }

        if (member_ids !== undefined) {
          await sb.from('story_members').delete().eq('story_id', idCheck.data);
          if (member_ids.length > 0) {
            await sb.from('story_members').insert(
              member_ids.map((person_id) => ({
                story_id: idCheck.data,
                person_id,
              }))
            );
          }
        }

        res.json({ ...updated, member_ids: member_ids ?? [] });
      } catch {
        res.status(500).json({ error: 'No se pudo actualizar la historia.' });
      }
    }
  );

  router.delete(
    '/stories/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }
      const permanent = req.query.permanent === 'true';
      if (permanent && req.auth!.profile.role !== 'admin') {
        res.status(403).json({ error: 'Solo el administrador puede eliminar definitivamente.' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        if (permanent) {
          const { error } = await sb.from('stories').delete().eq('id', idCheck.data);
          if (error) throw error;
        } else {
          const { error } = await sb
            .from('stories')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', idCheck.data);
          if (error) throw error;
        }
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo archivar la historia.' });
      }
    }
  );

  router.post(
    '/stories/:id/restore',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }
      try {
        const { error } = await req.auth!.supabase
          .from('stories')
          .update({ deleted_at: null })
          .eq('id', idCheck.data);
        if (error) throw error;
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo restaurar la historia.' });
      }
    }
  );

  // ==========================================================================
  // 7. GALERÍA FOTOGRÁFICA Y DOCUMENTOS HISTÓRICOS (SUPABASE STORAGE)
  // ==========================================================================
  router.get('/media', optionalAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const sb = getReadClient(req);
      const [mediaRes, membersRes] = await Promise.all([
        sb.from('media_assets').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
        sb.from('media_members').select('*'),
      ]);

      if (mediaRes.error) throw mediaRes.error;
      const memberMap = new Map<string, string[]>();
      for (const row of membersRes.data || []) {
        const list = memberMap.get(row.media_id) || [];
        list.push(row.person_id);
        memberMap.set(row.media_id, list);
      }

      const signed = await resolveMediaUrls(sb, (mediaRes.data || []) as MediaAsset[]);
      const result = signed.map((m) => ({
        ...m,
        member_ids: memberMap.get(m.id) || [],
      }));

      res.json(result);
    } catch (err) {
      console.error('Error al cargar galería:', err);
      res.status(500).json({ error: 'No se pudo cargar la galería familiar.' });
    }
  });

  router.post(
    '/media/upload',
    requireAuth,
    requireRole(['admin', 'editor']),
    upload.single('file'),
    async (req: AuthenticatedRequest, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Adjunta un archivo de imagen o documento PDF.' });
        return;
      }
      if (!ALLOWED_MIME_TYPES.has(req.file.mimetype)) {
        res.status(400).json({
          error: 'Formato no soportado. Usa JPG, PNG, WEBP, GIF o PDF.',
        });
        return;
      }

      let parsedMemberIds: string[] = [];
      if (typeof req.body.member_ids === 'string' && req.body.member_ids.trim()) {
        try {
          const candidate = JSON.parse(req.body.member_ids);
          const validated = z.array(z.string().uuid()).safeParse(candidate);
          if (validated.success) parsedMemberIds = validated.data;
        } catch {
          // ignore malformed array
        }
      }

      const metaParsed = z
        .object({
          title: z.string().trim().min(1, 'El título es obligatorio').max(200),
          description: z.string().trim().max(2000).optional().default(''),
          media_type: z.enum(['photo', 'document']).optional(),
          captured_date: optionalDateSchema,
          location: z.string().trim().max(160).nullable().optional(),
          story_id: z.string().uuid().nullable().optional().or(z.literal('').transform(() => null)),
        })
        .safeParse(req.body);

      if (!metaParsed.success) {
        res.status(400).json({ error: metaParsed.error.issues[0]?.message || 'Metadatos inválidos' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const admin = createAdminSupabaseClient();
        const inferredType =
          metaParsed.data.media_type ||
          (req.file.mimetype === 'application/pdf' ? 'document' : 'photo');

        const ext = req.file.originalname.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'bin';
        const objectPath = `archive/${inferredType}s/${randomUUID()}.${ext}`;

        const storageClient = (admin || sb).storage.from(STORAGE_BUCKET);
        const { error: uploadError } = await storageClient.upload(objectPath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });

        if (uploadError) {
          res.status(400).json({ error: `Error al subir archivo a Storage: ${uploadError.message}` });
          return;
        }

        const { data: inserted, error: insertError } = await sb
          .from('media_assets')
          .insert({
            title: metaParsed.data.title,
            description: metaParsed.data.description,
            media_type: inferredType,
            storage_path: objectPath,
            file_url: `${STORAGE_PREFIX}${objectPath}`,
            mime_type: req.file.mimetype,
            captured_date: metaParsed.data.captured_date ?? null,
            location: metaParsed.data.location ?? null,
            story_id: metaParsed.data.story_id ?? null,
            uploaded_by: req.auth!.user.id,
          })
          .select('*')
          .single();

        if (insertError || !inserted) {
          res.status(400).json({ error: insertError?.message || 'No se pudo registrar el archivo.' });
          return;
        }

        if (parsedMemberIds.length > 0) {
          await sb.from('media_members').insert(
            parsedMemberIds.map((person_id) => ({
              media_id: inserted.id,
              person_id,
            }))
          );
        }

        const [signed] = await resolveMediaUrls(sb, [inserted as MediaAsset]);
        res.status(201).json({ ...signed, member_ids: parsedMemberIds });
      } catch (err) {
        console.error('Error al subir medio:', err);
        res.status(500).json({ error: 'No se pudo subir el archivo.' });
      }
    }
  );

  router.delete(
    '/media/:id',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const permanent = req.query.permanent === 'true';
      if (permanent && req.auth!.profile.role !== 'admin') {
        res.status(403).json({ error: 'Solo el administrador puede eliminar archivos definitivamente.' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        if (permanent) {
          const { data: asset } = await sb
            .from('media_assets')
            .select('storage_path')
            .eq('id', idCheck.data)
            .maybeSingle();

          if (asset?.storage_path) {
            const admin = createAdminSupabaseClient();
            await (admin || sb).storage.from(STORAGE_BUCKET).remove([asset.storage_path]);
          }
          const { error } = await sb.from('media_assets').delete().eq('id', idCheck.data);
          if (error) throw error;
        } else {
          const { error } = await sb
            .from('media_assets')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', idCheck.data);
          if (error) throw error;
        }
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo archivar el archivo.' });
      }
    }
  );

  router.post(
    '/media/:id/restore',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }
      try {
        const { error } = await req.auth!.supabase
          .from('media_assets')
          .update({ deleted_at: null })
          .eq('id', idCheck.data);
        if (error) throw error;
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo restaurar el archivo.' });
      }
    }
  );

  // ==========================================================================
  // 8. DATOS DE EJEMPLO OPCIONALES Y ELIMINABLES
  // ==========================================================================
  router.post(
    '/sample/load',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const sb = req.auth!.supabase;
        const { count } = await sb
          .from('persons')
          .select('id', { count: 'exact', head: true })
          .eq('is_sample', true)
          .is('deleted_at', null);

        if ((count ?? 0) > 0) {
          res.status(409).json({ error: 'El conjunto de ejemplo ya está cargado.' });
          return;
        }

        const sample = buildSampleFamilyDataset(req.auth!.user.id);
        const { error: pErr } = await sb.from('persons').insert(sample.persons);
        if (pErr) throw pErr;

        await sb.from('parent_child_relations').insert(sample.parentChildRelations);
        await sb.from('unions').insert(sample.unions);
        await sb.from('stories').insert(sample.stories);
        await sb.from('story_members').insert(sample.storyMembers);
        await sb.from('media_assets').insert(sample.mediaAssets);
        await sb.from('media_members').insert(sample.mediaMembers);

        res.status(201).json({ ok: true });
      } catch (err) {
        console.error('Error al cargar datos de ejemplo:', err);
        res.status(500).json({ error: 'No se pudieron cargar los datos de ejemplo.' });
      }
    }
  );

  router.delete(
    '/sample',
    requireAuth,
    requireRole(['admin', 'editor']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const sb = req.auth!.supabase;
        await sb.from('media_assets').delete().eq('is_sample', true);
        await sb.from('stories').delete().eq('is_sample', true);
        await sb.from('unions').delete().eq('is_sample', true);
        await sb.from('parent_child_relations').delete().eq('is_sample', true);
        await sb.from('sibling_relations').delete().eq('is_sample', true);
        await sb.from('persons').delete().eq('is_sample', true);

        res.json({ ok: true });
      } catch (err) {
        console.error('Error al eliminar datos de ejemplo:', err);
        res.status(500).json({ error: 'No se pudieron eliminar los datos de ejemplo.' });
      }
    }
  );

  // ==========================================================================
  // 9. PAPELERA, ADMINISTRACIÓN DE USUARIOS, CONFIGURACIÓN Y RESPALDO JSON
  // ==========================================================================
  router.get('/trash', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const sb = req.auth!.supabase;
      const [personsRes, storiesRes, mediaRes] = await Promise.all([
        sb.from('persons').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
        sb.from('stories').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
        sb.from('media_assets').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }),
      ]);

      res.json({
        persons: personsRes.data || [],
        stories: storiesRes.data || [],
        media: mediaRes.data || [],
      });
    } catch {
      res.status(500).json({ error: 'No se pudo consultar la papelera de recuperación.' });
    }
  });

  router.get(
    '/admin/users',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const client = createAdminSupabaseClient() || req.auth!.supabase;
        const { data, error } = await client
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: true });
        if (error) throw error;
        res.json(data || []);
      } catch (err) {
        console.error('Error al listar usuarios:', err);
        res.status(500).json({ error: 'No se pudieron listar los usuarios registrados.' });
      }
    }
  );

  router.get('/admin/registration-requests', requireAuth, requireRole(['admin']), (_req, res) => {
    res.json([]);
  });

  router.post(
    '/admin/registration-requests/:id/decide',
    requireAuth,
    requireRole(['admin']),
    disabledRegistrationResponse
  );

  router.get(
    '/admin/audit-logs',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const client = createAdminSupabaseClient() || req.auth!.supabase;
        const eventType = typeof req.query.event_type === 'string' ? req.query.event_type.trim() : '';

        let query = client
          .from('security_audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(150);

        if (eventType) {
          query = query.eq('event_type', eventType);
        }

        const { data, error } = await query;
        if (error) {
          if (error.code === '42P01' || error.message.includes('security_audit_logs')) {
            res.json([]);
            return;
          }
          throw error;
        }
        res.json(data || []);
      } catch (err) {
        console.error('Error al consultar bitácora de auditoría:', err);
        res.status(500).json({ error: 'No se pudo consultar la bitácora de seguridad.' });
      }
    }
  );

  router.post(
    '/admin/test-email',
    requireAuth,
    requireRole(['admin']),
    (_req, res) => {
      res.status(410).json({
        error: 'El envío de correos PIN y aprobaciones está desactivado en modo administrador único.',
      });
    }
  );

  router.patch(
    '/admin/users/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      const idCheck = z.string().uuid().safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Identificador de usuario inválido.' });
        return;
      }

      const parsed = z
        .object({
          role: z.enum(['admin', 'editor', 'viewer']).optional(),
          is_active: z.boolean().optional(),
          full_name: z.string().trim().min(1).max(120).optional(),
          approval_status: z.enum(['pending', 'approved', 'rejected']).optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
        return;
      }

      try {
        const client = createAdminSupabaseClient() || req.auth!.supabase;
        if (
          idCheck.data === req.auth!.user.id &&
          ((parsed.data.role && parsed.data.role !== 'admin') || parsed.data.is_active === false)
        ) {
          const { count } = await client
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('role', 'admin')
            .eq('is_active', true);

          if ((count ?? 0) <= 1) {
            res.status(400).json({
              error: 'Debe permanecer al menos un administrador activo en la plataforma.',
            });
            return;
          }
        }

        const { data: updated, error } = await client
          .from('profiles')
          .update(parsed.data)
          .eq('id', idCheck.data)
          .select('*')
          .single();

        if (error) throw error;

        await logSecurityAudit({
          eventType: 'user_permissions_updated',
          severity: 'info',
          actorId: req.auth!.user.id,
          actorEmail: req.auth!.profile.email,
          targetEmail: updated?.email || null,
          ipAddress: getClientIp(req),
          details: parsed.data,
        });

        res.json(updated);
      } catch (err) {
        console.error('Error al actualizar rol:', err);
        res.status(500).json({ error: 'No se pudo actualizar el usuario.' });
      }
    }
  );

  router.patch(
    '/admin/account',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      if (!assertCsrfHeader(req, res)) return;

      const adminClient = createAdminSupabaseClient();
      if (!adminClient) {
        res.status(503).json({
          error:
            'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor para modificar credenciales del administrador.',
        });
        return;
      }

      const parsed = z
        .object({
          full_name: z
            .string()
            .trim()
            .min(2, 'El nombre debe tener al menos 2 caracteres.')
            .max(120, 'El nombre es demasiado largo.'),
          email: z.string().trim().email('Ingresa un correo electrónico válido.'),
          current_password: z
            .string()
            .min(1, 'Ingresa tu contraseña actual para confirmar los cambios.'),
          new_password: z.string().optional().default(''),
          confirm_password: z.string().optional().default(''),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
        return;
      }

      const nextName = parsed.data.full_name.trim();
      const nextEmail = parsed.data.email.trim().toLowerCase();
      const currentPassword = parsed.data.current_password;
      const newPassword = parsed.data.new_password || '';
      const confirmPassword = parsed.data.confirm_password || '';

      const currentName = (req.auth!.profile.full_name || '').trim();
      const currentEmail = (req.auth!.user.email || req.auth!.profile.email || '').trim().toLowerCase();

      const nameChanged = nextName !== currentName;
      const emailChanged = nextEmail !== currentEmail;
      const passwordChanged = newPassword.length > 0;

      if (!nameChanged && !emailChanged && !passwordChanged) {
        res.status(400).json({ error: 'No realizaste cambios para guardar.' });
        return;
      }

      if (passwordChanged) {
        const pwCheck = strongPasswordSchema.safeParse(newPassword);
        if (!pwCheck.success) {
          res.status(400).json({
            error: pwCheck.error.issues[0]?.message || 'La nueva contraseña no cumple los requisitos.',
          });
          return;
        }
        if (newPassword !== confirmPassword) {
          res.status(400).json({ error: 'La nueva contraseña y su confirmación no coinciden.' });
          return;
        }
      }

      const ip = getClientIp(req);
      const verifyKey = `admin-account-verify:${ip}:${req.auth!.user.id}`;
      const verifyCheck = checkSlidingLimit(verifyKey, 5, 15 * 60 * 1000);
      if (!verifyCheck.allowed) {
        res.status(429).json({
          error: `Demasiados intentos fallidos al confirmar la contraseña actual. Intenta nuevamente en ${Math.ceil(verifyCheck.retryAfterSeconds / 60)} minuto(s).`,
          code: 'LOGIN_LOCKED',
        });
        return;
      }

      try {
        const anon = createAnonSupabaseClient();
        const { data: verifyData, error: verifyErr } = await anon.auth.signInWithPassword({
          email: currentEmail,
          password: currentPassword,
        });

        if (verifyErr || !verifyData.user || verifyData.user.id !== req.auth!.user.id) {
          const fail = recordAttemptFailure(verifyKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);
          await logSecurityAudit({
            eventType: 'admin_account_verify_failed',
            severity: fail.locked ? 'critical' : 'warning',
            actorId: req.auth!.user.id,
            actorEmail: currentEmail,
            ipAddress: ip,
            details: { locked: fail.locked },
          });
          if (fail.locked) {
            res.status(429).json({
              error:
                'Superaste el límite de intentos fallidos. Espera 15 minutos antes de volver a intentar.',
              code: 'LOGIN_LOCKED',
            });
            return;
          }
          res.status(401).json({
            error: `La contraseña actual es incorrecta. Te quedan ${Math.max(1, fail.remaining)} intento(s).`,
            code: 'INVALID_CURRENT_PASSWORD',
          });
          return;
        }

        clearAttemptFailures(verifyKey);

        if (emailChanged) {
          const { data: conflictProfile } = await adminClient
            .from('profiles')
            .select('id')
            .ilike('email', nextEmail)
            .neq('id', req.auth!.user.id)
            .limit(1)
            .maybeSingle();
          if (conflictProfile) {
            res.status(409).json({ error: 'Ese correo electrónico ya pertenece a otra cuenta.' });
            return;
          }
        }

        const authUpdatePayload: {
          email?: string;
          email_confirm?: boolean;
          password?: string;
          user_metadata?: Record<string, unknown>;
        } = {
          user_metadata: {
            ...(req.auth!.user.user_metadata || {}),
            full_name: nextName,
          },
        };

        if (emailChanged) {
          authUpdatePayload.email = nextEmail;
          authUpdatePayload.email_confirm = true;
        }
        if (passwordChanged) {
          authUpdatePayload.password = newPassword;
        }

        const { error: authUpdateErr } = await adminClient.auth.admin.updateUserById(
          req.auth!.user.id,
          authUpdatePayload
        );
        if (authUpdateErr) {
          const msg = authUpdateErr.message || 'No se pudo actualizar la cuenta en Supabase Auth.';
          res.status(400).json({
            error: msg.toLowerCase().includes('already')
              ? 'Ese correo electrónico ya está registrado en Supabase Authentication.'
              : msg,
          });
          return;
        }

        const { data: updatedProfile, error: profileErr } = await adminClient
          .from('profiles')
          .update({
            full_name: nextName,
            email: nextEmail,
          })
          .eq('id', req.auth!.user.id)
          .select('*')
          .single();

        if (profileErr || !updatedProfile) {
          throw profileErr || new Error('No se pudo actualizar el perfil.');
        }

        if (emailChanged && process.env.ADMIN_EMAIL) {
          process.env.ADMIN_EMAIL = nextEmail;
        }

        const finalPassword = passwordChanged ? newPassword : currentPassword;
        const { data: reAuthData } = await anon.auth.signInWithPassword({
          email: nextEmail,
          password: finalPassword,
        });

        let accessToken = req.auth!.accessToken;
        if (reAuthData?.session) {
          accessToken = reAuthData.session.access_token;
          setRefreshCookie(res, reAuthData.session.refresh_token);
        }

        const changedFields: string[] = [];
        if (nameChanged) changedFields.push('full_name');
        if (emailChanged) changedFields.push('email');
        if (passwordChanged) changedFields.push('password');

        await logSecurityAudit({
          eventType: 'admin_account_updated',
          severity: 'info',
          actorId: req.auth!.user.id,
          actorEmail: nextEmail,
          targetEmail: emailChanged ? nextEmail : null,
          ipAddress: ip,
          details: {
            changedFields,
            ...(emailChanged ? { previousEmail: currentEmail } : {}),
          },
        });

        res.json({
          accessToken,
          user: { id: req.auth!.user.id, email: nextEmail },
          profile: updatedProfile,
          changedFields,
        });
      } catch (err) {
        console.error('Error al actualizar la cuenta del administrador:', err);
        res.status(500).json({ error: 'No se pudo actualizar la cuenta del administrador.' });
      }
    }
  );

  router.patch(
    '/settings',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          family_name: z.string().trim().min(2).max(120).optional(),
          motto: z.string().trim().max(240).optional(),
          description: z.string().trim().max(2000).optional(),
          default_signup_role: z.enum(['editor', 'viewer']).optional(),
          allowed_email_domains: z.array(z.string().trim()).min(1).max(60).optional(),
          session_idle_minutes: z.number().int().min(5).max(480).optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Configuración inválida' });
        return;
      }

      const payload: Record<string, unknown> = { ...parsed.data };
      if (parsed.data.allowed_email_domains) {
        payload.allowed_email_domains = normalizeDomainList(parsed.data.allowed_email_domains);
      }

      try {
        const { data: updated, error } = await req.auth!.supabase
          .from('family_settings')
          .update(payload)
          .eq('id', 1)
          .select('*')
          .single();
        if (error) {
          if (
            error.message?.includes('allowed_email_domains') ||
            error.message?.includes('session_idle_minutes')
          ) {
            res.status(400).json({
              error:
                'Para guardar dominios permitidos y tiempo de inactividad, ejecuta primero supabase/migration_security_access.sql en Supabase.',
            });
            return;
          }
          throw error;
        }

        await logSecurityAudit({
          eventType: 'settings_updated',
          severity: 'info',
          actorId: req.auth!.user.id,
          actorEmail: req.auth!.profile.email,
          ipAddress: getClientIp(req),
          details: { updatedKeys: Object.keys(payload) },
        });

        res.json(updated);
      } catch {
        res.status(500).json({ error: 'No se pudo guardar la configuración.' });
      }
    }
  );

  router.get(
    '/backup/export',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const sb = req.auth!.supabase;
        const [
          personsRes,
          pcrRes,
          unionsRes,
          siblingsRes,
          storiesRes,
          storyMembersRes,
          mediaRes,
          mediaMembersRes,
          settingsRes,
        ] = await Promise.all([
          sb.from('persons').select('*'),
          sb.from('parent_child_relations').select('*'),
          sb.from('unions').select('*'),
          sb.from('sibling_relations').select('*'),
          sb.from('stories').select('*'),
          sb.from('story_members').select('*'),
          sb.from('media_assets').select('*'),
          sb.from('media_members').select('*'),
          sb.from('family_settings').select('*').eq('id', 1).maybeSingle(),
        ]);

        const nowIso = new Date().toISOString();
        await sb.from('family_settings').update({ last_backup_at: nowIso }).eq('id', 1);

        await logSecurityAudit({
          eventType: 'backup_exported',
          severity: 'info',
          actorId: req.auth!.user.id,
          actorEmail: req.auth!.profile.email,
          ipAddress: getClientIp(req),
        });

        res.json({
          version: '1.0',
          exportedAt: nowIso,
          exportedBy: req.auth!.profile.email,
          settings: settingsRes.data || null,
          persons: personsRes.data || [],
          parentChildRelations: pcrRes.data || [],
          unions: unionsRes.data || [],
          siblingRelations: siblingsRes.data || [],
          stories: storiesRes.data || [],
          storyMembers: storyMembersRes.data || [],
          mediaAssets: mediaRes.data || [],
          mediaMembers: mediaMembersRes.data || [],
        });
      } catch (err) {
        console.error('Error al exportar respaldo:', err);
        res.status(500).json({ error: 'No se pudo generar la copia de seguridad.' });
      }
    }
  );

  router.post(
    '/backup/restore',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      const backupSchema = z.object({
        version: z.string(),
        persons: z.array(z.record(z.string(), z.unknown())),
        parentChildRelations: z.array(z.record(z.string(), z.unknown())).optional().default([]),
        unions: z.array(z.record(z.string(), z.unknown())).optional().default([]),
        siblingRelations: z.array(z.record(z.string(), z.unknown())).optional().default([]),
        stories: z.array(z.record(z.string(), z.unknown())).optional().default([]),
        storyMembers: z.array(z.record(z.string(), z.unknown())).optional().default([]),
        mediaAssets: z.array(z.record(z.string(), z.unknown())).optional().default([]),
        mediaMembers: z.array(z.record(z.string(), z.unknown())).optional().default([]),
      });

      const parsed = backupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'El archivo de respaldo no tiene una estructura válida.' });
        return;
      }

      try {
        const sb = req.auth!.supabase;
        const payload = parsed.data;

        if (payload.persons.length > 0) {
          const { error } = await sb.from('persons').upsert(payload.persons, { onConflict: 'id' });
          if (error) throw error;
        }
        if (payload.parentChildRelations.length > 0) {
          await sb
            .from('parent_child_relations')
            .upsert(payload.parentChildRelations, { onConflict: 'id' });
        }
        if (payload.unions.length > 0) {
          await sb.from('unions').upsert(payload.unions, { onConflict: 'id' });
        }
        if (payload.siblingRelations.length > 0) {
          await sb.from('sibling_relations').upsert(payload.siblingRelations, { onConflict: 'id' });
        }
        if (payload.stories.length > 0) {
          await sb.from('stories').upsert(payload.stories, { onConflict: 'id' });
        }
        if (payload.storyMembers.length > 0) {
          await sb
            .from('story_members')
            .upsert(payload.storyMembers, { onConflict: 'story_id,person_id' });
        }
        if (payload.mediaAssets.length > 0) {
          await sb.from('media_assets').upsert(payload.mediaAssets, { onConflict: 'id' });
        }
        if (payload.mediaMembers.length > 0) {
          await sb
            .from('media_members')
            .upsert(payload.mediaMembers, { onConflict: 'media_id,person_id' });
        }

        await logSecurityAudit({
          eventType: 'backup_restored',
          severity: 'warning',
          actorId: req.auth!.user.id,
          actorEmail: req.auth!.profile.email,
          ipAddress: getClientIp(req),
          details: {
            restoredPersons: payload.persons.length,
            restoredStories: payload.stories.length,
          },
        });

        res.json({
          ok: true,
          restoredPersons: payload.persons.length,
          restoredStories: payload.stories.length,
        });
      } catch (err) {
        console.error('Error al restaurar respaldo:', err);
        res.status(500).json({ error: 'No se pudo completar la restauración del respaldo.' });
      }
    }
  );

  return router;
}
