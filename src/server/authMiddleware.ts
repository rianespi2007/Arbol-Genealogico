import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { UserProfile, UserRole } from '../types/genealogy.ts';
import {
  createAdminSupabaseClient,
  createAnonSupabaseClient,
  createUserSupabaseClient,
  getSupabaseEnv,
} from './supabase.ts';

export interface AuthenticatedRequest extends Request {
  auth?: {
    user: User;
    profile: UserProfile;
    accessToken: string;
    supabase: SupabaseClient;
  };
  publicSupabase?: SupabaseClient;
}

export async function findExistingUserProfile(
  user: User,
  userClient: SupabaseClient
): Promise<UserProfile | null> {
  const { data: existing, error } = await userClient
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (existing) {
    return existing as UserProfile;
  }

  const adminClient = createAdminSupabaseClient();
  if (adminClient) {
    const { data: adminExisting } = await adminClient
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();
    if (adminExisting) {
      return adminExisting as UserProfile;
    }
  }

  if (error && !error.message?.includes('0 rows')) {
    throw new Error(error.message);
  }
  return null;
}

export async function ensureUserProfile(
  user: User,
  userClient: SupabaseClient
): Promise<UserProfile> {
  const existing = await findExistingUserProfile(user, userClient);
  if (existing) {
    return existing;
  }

  // Only reached during explicit registration flows if trigger was missing

  // Fallback if user signed up before schema trigger or trigger wasn't attached yet
  const adminClient = createAdminSupabaseClient();
  const dbClient = adminClient || userClient;

  let role: UserRole = 'editor';
  let approvalStatus: 'pending' | 'approved' = 'pending';
  let isActive = false;

  if (adminClient) {
    const { count } = await adminClient
      .from('profiles')
      .select('id', { count: 'exact', head: true });
    if ((count ?? 0) === 0) {
      role = 'admin';
      approvalStatus = 'approved';
      isActive = true;
    } else {
      const { data: settings } = await adminClient
        .from('family_settings')
        .select('default_signup_role')
        .eq('id', 1)
        .maybeSingle();
      if (settings?.default_signup_role === 'viewer') {
        role = 'viewer';
      }
    }
  } else {
    // Without service role fallback, keep active for legacy schema compatibility
    approvalStatus = 'approved';
    isActive = true;
  }

  const fullName =
    (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    (user.email ? user.email.split('@')[0] : 'Familiar');

  let { data: inserted, error: insertError } = await dbClient
    .from('profiles')
    .upsert(
      {
        id: user.id,
        email: (user.email || '').toLowerCase(),
        full_name: fullName,
        role,
        is_active: isActive,
        approval_status: approvalStatus,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  // Graceful fallback if migration_security_access.sql hasn't been executed yet
  if (insertError && insertError.message?.includes('approval_status')) {
    const legacy = await dbClient
      .from('profiles')
      .upsert(
        {
          id: user.id,
          email: (user.email || '').toLowerCase(),
          full_name: fullName,
          role,
          is_active: isActive,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();
    inserted = legacy.data;
    insertError = legacy.error;
  }

  if (insertError || !inserted) {
    throw new Error(
      insertError?.message || 'No fue posible sincronizar el perfil de usuario.'
    );
  }

  return inserted as UserProfile;
}

export function getProfileAccessError(profile: UserProfile): { error: string; code: string } | null {
  const configuredAdminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (
    profile.role !== 'admin' ||
    (configuredAdminEmail && (profile.email || '').trim().toLowerCase() !== configuredAdminEmail)
  ) {
    return {
      error:
        'Esta plataforma opera en modo de solo lectura pública. Únicamente el administrador autorizado puede iniciar sesión para editar.',
      code: 'ADMIN_ONLY_ACCESS',
    };
  }
  if (profile.approval_status === 'pending') {
    return {
      error: 'Tu cuenta administrativa está pendiente de activación.',
      code: 'PENDING_ADMIN_APPROVAL',
    };
  }
  if (profile.approval_status === 'rejected') {
    return {
      error: 'Esta cuenta no tiene permiso de acceso administrativo.',
      code: 'ACCOUNT_REJECTED',
    };
  }
  if (!profile.is_active) {
    return {
      error: 'La cuenta administrativa está desactivada temporalmente.',
      code: 'ACCOUNT_DISABLED',
    };
  }
  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const env = getSupabaseEnv();
  if (!env.configured) {
    res.status(503).json({
      error: 'La conexión con Supabase aún no está configurada en el servidor.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión requerida. Inicia sesión para continuar.' });
    return;
  }

  const accessToken = authHeader.slice('Bearer '.length).trim();
  if (!accessToken) {
    res.status(401).json({ error: 'Token de sesión inválido.' });
    return;
  }

  try {
    const anonClient = createAnonSupabaseClient();
    const {
      data: { user },
      error,
    } = await anonClient.auth.getUser(accessToken);

    if (error || !user) {
      res.status(401).json({ error: 'Tu sesión expiró o no es válida.' });
      return;
    }

    const userClient = createUserSupabaseClient(accessToken);
    const profile = await findExistingUserProfile(user, userClient);
    if (!profile) {
      res.status(403).json({
        error:
          'Tu cuenta fue eliminada o no tiene un perfil activo en la plataforma. Regístrate nuevamente o contacta al administrador.',
        code: 'PROFILE_REVOKED',
      });
      return;
    }

    const accessErr = getProfileAccessError(profile);

    if (accessErr) {
      res.status(403).json(accessErr);
      return;
    }

    req.auth = {
      user,
      profile,
      accessToken,
      supabase: userClient,
    };

    next();
  } catch (err) {
    console.error('Error en middleware de autenticación:', err);
    res.status(500).json({ error: 'Error al validar las credenciales de sesión.' });
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const env = getSupabaseEnv();
  if (!env.configured) {
    res.status(503).json({
      error: 'La conexión con Supabase aún no está configurada en el servidor.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.publicSupabase = createAnonSupabaseClient();
    next();
    return;
  }

  const accessToken = authHeader.slice('Bearer '.length).trim();
  if (!accessToken) {
    req.publicSupabase = createAnonSupabaseClient();
    next();
    return;
  }

  try {
    const anonClient = createAnonSupabaseClient();
    const {
      data: { user },
      error,
    } = await anonClient.auth.getUser(accessToken);

    if (error || !user) {
      res.status(401).json({ error: 'Tu sesión expiró o no es válida.' });
      return;
    }

    const userClient = createUserSupabaseClient(accessToken);
    const profile = await findExistingUserProfile(user, userClient);
    if (!profile) {
      res.status(403).json({
        error:
          'Tu cuenta fue eliminada o no tiene un perfil activo en la plataforma. Regístrate nuevamente o contacta al administrador.',
        code: 'PROFILE_REVOKED',
      });
      return;
    }

    const accessErr = getProfileAccessError(profile);

    if (accessErr) {
      res.status(403).json(accessErr);
      return;
    }

    req.auth = {
      user,
      profile,
      accessToken,
      supabase: userClient,
    };

    next();
  } catch (err) {
    console.error('Error en middleware de autenticación opcional:', err);
    res.status(500).json({ error: 'Error al validar las credenciales de sesión.' });
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Sesión requerida.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.profile.role)) {
      res.status(403).json({
        error: 'No tienes permisos suficientes para realizar esta acción.',
      });
      return;
    }
    next();
  };
}
