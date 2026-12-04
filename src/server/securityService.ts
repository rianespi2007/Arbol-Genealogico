import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { createAdminSupabaseClient } from './supabase.ts';

export const DEFAULT_ALLOWED_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'outlook.es',
  'hotmail.com',
  'hotmail.es',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.es',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
];

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'trashmail.com',
  'sharklasers.com',
  'getnada.com',
  'throwawaymail.com',
  'dispostable.com',
  'maildrop.cc',
  'fakeinbox.com',
]);

const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'qwerty123',
  'admin123',
  'abcdefgh',
  '11111111',
  '00000000',
  'familia123',
]);

export const strongPasswordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .max(128, 'La contraseña es demasiado larga.')
  .refine((val) => val === val.trim(), {
    message: 'La contraseña no debe comenzar ni terminar con espacios.',
  })
  .refine((val) => /[A-ZÁÉÍÓÚÑ]/.test(val), {
    message: 'La contraseña debe incluir al menos una letra mayúscula.',
  })
  .refine((val) => /[a-záéíóúñ]/.test(val), {
    message: 'La contraseña debe incluir al menos una letra minúscula.',
  })
  .refine((val) => /[0-9]/.test(val), {
    message: 'La contraseña debe incluir al menos un número.',
  })
  .refine((val) => !COMMON_WEAK_PASSWORDS.has(val.toLowerCase()), {
    message: 'Elige una contraseña menos predecible.',
  });

export function normalizeDomainList(domains: string[] | null | undefined): string[] {
  if (!Array.isArray(domains) || domains.length === 0) {
    return [...DEFAULT_ALLOWED_EMAIL_DOMAINS];
  }
  const cleaned = new Set<string>();
  for (const raw of domains) {
    const d = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^@+/, '');
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && !DISPOSABLE_DOMAINS.has(d)) {
      cleaned.add(d);
    }
  }
  return cleaned.size > 0 ? Array.from(cleaned) : [...DEFAULT_ALLOWED_EMAIL_DOMAINS];
}

export function extractEmailDomain(email: string): string {
  const parts = email.trim().toLowerCase().split('@');
  return parts.length === 2 ? parts[1] : '';
}

export function validateEmailDomainPolicy(
  email: string,
  allowedDomains: string[]
): { allowed: boolean; domain: string; reason?: string } {
  const domain = extractEmailDomain(email);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    return { allowed: false, domain, reason: 'El formato del correo electrónico no es válido.' };
  }
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      allowed: false,
      domain,
      reason: 'No se permiten correos temporales o desechables.',
    };
  }
  const normalizedAllowed = normalizeDomainList(allowedDomains);
  if (!normalizedAllowed.includes(domain)) {
    return {
      allowed: false,
      domain,
      reason: `El dominio "@${domain}" no está autorizado. Usa un correo habitual permitido (como Gmail, Outlook o Yahoo) o solicita al administrador habilitar tu dominio.`,
    };
  }
  return { allowed: true, domain };
}

export function generateNumericPin(): string {
  const byteBuf = randomBytes(4);
  const num = byteBuf.readUInt32BE(0) % 900000;
  return String(100000 + num);
}

export function hashPinWithSalt(pin: string): { salt: string; hash: string } {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(pin, salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyPinWithSalt(pin: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = scryptSync(pin, salt, 32);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(32).toString('base64url');
  const tokenHash = hashOpaqueToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || 'unknown').slice(0, 64);
}

export function resolveAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && envUrl.startsWith('http') && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export async function logSecurityAudit(entry: {
  eventType: string;
  severity?: 'info' | 'warning' | 'critical';
  actorId?: string | null;
  actorEmail?: string | null;
  targetEmail?: string | null;
  ipAddress?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const admin = createAdminSupabaseClient();
  if (!admin) return;
  try {
    await admin.from('security_audit_logs').insert({
      event_type: entry.eventType,
      severity: entry.severity || 'info',
      actor_id: entry.actorId ?? null,
      actor_email: entry.actorEmail ?? null,
      target_email: entry.targetEmail ?? null,
      ip_address: entry.ipAddress ?? null,
      details: entry.details || {},
    });
  } catch {
    // Non-blocking audit insert if incremental migration is not applied yet
  }
}
