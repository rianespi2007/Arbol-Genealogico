import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, RefreshCw, Save, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import type { SecurityAuditLog, UserProfile } from '../types/genealogy';

interface AdminUsersViewProps {
  currentUserId: string;
}

const AUDIT_EVENT_LABELS: Record<string, string> = {
  login_success: 'Inicio de sesión exitoso',
  login_failed: 'Contraseña incorrecta',
  login_unknown_email: 'Intento con correo no autorizado',
  login_blocked_status: 'Acceso bloqueado por permiso o estado',
  login_blocked_revoked_profile: 'Acceso bloqueado (perfil eliminado)',
  logout: 'Cierre de sesión manual',
  idle_timeout_logout: 'Cierre automático por inactividad',
  admin_account_updated: 'Datos o credenciales del administrador actualizados',
  admin_account_verify_failed: 'Contraseña actual incorrecta al editar cuenta',
  person_created: 'Integrante registrado',
  person_updated: 'Integrante actualizado',
  person_deleted: 'Integrante enviado a papelera',
  settings_updated: 'Configuración de seguridad actualizada',
  backup_exported: 'Respaldo JSON exportado',
  backup_restored: 'Respaldo JSON restaurado',
  registration_pin_sent: 'PIN de verificación enviado (histórico)',
  registration_pin_failed: 'PIN incorrecto en registro (histórico)',
  registration_blocked_domain: 'Dominio bloqueado (histórico)',
  registration_duplicate_attempt: 'Intento de registro duplicado (histórico)',
  registration_bootstrap_admin: 'Administrador principal activado',
  registration_pending_admin: 'Solicitud pendiente (histórico)',
  account_approved: 'Cuenta aprobada (histórico)',
  account_rejected: 'Solicitud rechazada (histórico)',
  user_permissions_updated: 'Cambio de permisos (histórico)',
};

const AUDIT_CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Todos los eventos' },
  { value: 'auth', label: 'Inicios y cierres de sesión' },
  { value: 'failures', label: 'Intentos fallidos y bloqueos' },
  { value: 'changes', label: 'Cambios del administrador y respaldos' },
];

export function AdminUsersView({ currentUserId }: AdminUsersViewProps) {
  const { profile, updateAdminAccount } = useAuth();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState<string>('all');

  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [email, setEmail] = useState(profile?.email || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');

  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  const [savingAccount, setSavingAccount] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersData, logsData] = await Promise.all([
        api.getAdminUsers(),
        api.getAuditLogs().catch(() => [] as SecurityAuditLog[]),
      ]);
      setUsers(usersData);
      setAuditLogs(logsData);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudieron cargar los registros de seguridad.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const adminAccounts = useMemo(
    () => users.filter((u) => u.role === 'admin' && u.is_active),
    [users]
  );

  const activeAdmin = adminAccounts.find((u) => u.id === currentUserId) || adminAccounts[0] || profile;

  useEffect(() => {
    if (activeAdmin) {
      setFullName(activeAdmin.full_name || '');
      setEmail(activeAdmin.email || '');
    }
  }, [activeAdmin?.full_name, activeAdmin?.email]);

  const passwordChecks = useMemo(
    () => [
      { label: 'Mínimo 8 caracteres', ok: newPassword.length >= 8 },
      { label: 'Una letra mayúscula', ok: /[A-ZÁÉÍÓÚÑ]/.test(newPassword) },
      { label: 'Una letra minúscula', ok: /[a-záéíóúñ]/.test(newPassword) },
      { label: 'Un número', ok: /[0-9]/.test(newPassword) },
    ],
    [newPassword]
  );

  const hasFormChanges = useMemo(() => {
    const baseName = (activeAdmin?.full_name || '').trim();
    const baseEmail = (activeAdmin?.email || '').trim().toLowerCase();
    return (
      fullName.trim() !== baseName ||
      email.trim().toLowerCase() !== baseEmail ||
      newPassword.length > 0
    );
  }, [activeAdmin?.full_name, activeAdmin?.email, fullName, email, newPassword]);

  const handleResetAccountForm = () => {
    setFullName(activeAdmin?.full_name || '');
    setEmail(activeAdmin?.email || '');
    setNewPassword('');
    setConfirmPassword('');
    setCurrentPassword('');
    setAccountError(null);
    setAccountSuccess(null);
  };

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccountError(null);
    setAccountSuccess(null);

    if (!hasFormChanges) {
      setAccountError('Realiza algún cambio en el nombre, correo o contraseña antes de guardar.');
      return;
    }

    if (newPassword.length > 0 && newPassword !== confirmPassword) {
      setAccountError('La nueva contraseña y su confirmación no coinciden.');
      return;
    }

    if (!currentPassword) {
      setAccountError('Ingresa tu contraseña actual para autorizar los cambios.');
      return;
    }

    setSavingAccount(true);
    try {
      const result = await updateAdminAccount({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        current_password: currentPassword,
        new_password: newPassword || undefined,
        confirm_password: confirmPassword || undefined,
      });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrentPw(false);
      setShowNewPw(false);
      setShowConfirmPw(false);

      const updatedLabels: string[] = [];
      if (result.changedFields.includes('full_name')) updatedLabels.push('nombre');
      if (result.changedFields.includes('email')) updatedLabels.push('correo');
      if (result.changedFields.includes('password')) updatedLabels.push('contraseña');

      setAccountSuccess(
        `Cuenta actualizada correctamente (${updatedLabels.join(', ')}). Tu sesión continúa activa con los nuevos datos.`
      );
      await loadAll();
    } catch (err) {
      setAccountError(
        err instanceof ApiError ? err.message : 'No se pudieron guardar los cambios de la cuenta.'
      );
    } finally {
      setSavingAccount(false);
    }
  };

  const filteredLogs = useMemo(() => {
    if (auditFilter === 'all') return auditLogs;
    if (auditFilter === 'auth') {
      return auditLogs.filter((l) =>
        ['login_success', 'logout', 'idle_timeout_logout'].includes(l.event_type)
      );
    }
    if (auditFilter === 'failures') {
      return auditLogs.filter(
        (l) =>
          l.severity === 'warning' ||
          l.severity === 'critical' ||
          [
            'login_failed',
            'login_unknown_email',
            'login_blocked_status',
            'login_blocked_revoked_profile',
            'admin_account_verify_failed',
          ].includes(l.event_type)
      );
    }
    if (auditFilter === 'changes') {
      return auditLogs.filter((l) =>
        [
          'admin_account_updated',
          'person_created',
          'person_updated',
          'person_deleted',
          'settings_updated',
          'backup_exported',
          'backup_restored',
        ].includes(l.event_type)
      );
    }
    return auditLogs;
  }, [auditLogs, auditFilter]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
            Seguridad y auditoría de acceso
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            El archivo está abierto al público en modo lectura y protegido con acceso único de administrador.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#14532D]">
            <Lock className="h-3.5 w-3.5" />
            <span>Registros desactivados</span>
          </div>
          <p className="mt-1.5 text-xs text-[#57534E] leading-relaxed">
            El público navega en solo lectura sin crear cuentas ni solicitar códigos PIN por correo.
          </p>
        </div>
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1C1917]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#14532D]" />
            <span>Bloqueo ante fuerza bruta</span>
          </div>
          <p className="mt-1.5 text-xs text-[#57534E] leading-relaxed">
            Tras 5 intentos fallidos de contraseña, el acceso administrativo se bloquea temporalmente por 15 minutos.
          </p>
        </div>
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1C1917]">
            <ShieldAlert className="h-3.5 w-3.5 text-[#785E3A]" />
            <span>Cierre por inactividad</span>
          </div>
          <p className="mt-1.5 text-xs text-[#57534E] leading-relaxed">
            Tu sesión se cierra automáticamente tras el periodo de inactividad configurado en Configuración.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Mi cuenta de administrador */}
      <section className="bg-white border border-[#E4DDD0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4DDD0] bg-[#FBF9F5] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#14532D]/10 text-[#14532D] flex items-center justify-center shrink-0">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Mi cuenta de administrador
              </h2>
              <p className="text-xs text-[#57534E]">
                Actualiza tu nombre visible, correo de ingreso o contraseña confirmando tu clave actual.
              </p>
            </div>
          </div>

          {activeAdmin && (
            <div className="text-xs font-mono tabular-nums text-[#78716C]">
              Administrador único · Desde {new Date(activeAdmin.created_at).toLocaleDateString('es-ES')}
            </div>
          )}
        </div>

        <form onSubmit={handleSaveAccount} autoComplete="off" className="p-6 space-y-6">
          {accountError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {accountError}
            </div>
          )}

          {accountSuccess && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-[#14532D]/10 border border-[#14532D]/25 text-sm text-[#14532D]"
            >
              {accountSuccess}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="admin-full-name" className="block text-xs font-medium text-[#57534E] mb-1.5">
                Nombre del administrador
              </label>
              <input
                id="admin-full-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. Juan Pablo Alemán"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              />
            </div>

            <div>
              <label htmlFor="admin-email" className="block text-xs font-medium text-[#57534E] mb-1.5">
                Correo electrónico de acceso
              </label>
              <input
                id="admin-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="administrador@gmail.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              />
            </div>
          </div>

          <div className="pt-5 border-t border-[#F3EFE6] space-y-4">
            <div>
              <h3 className="text-sm font-medium text-[#1C1917]">
                Cambiar contraseña (opcional)
              </h3>
              <p className="text-xs text-[#78716C] mt-0.5">
                Deja estos dos campos vacíos si solo deseas actualizar tu nombre o correo electrónico.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label htmlFor="admin-new-password" className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Nueva contraseña
                </label>
                <div className="relative">
                  <input
                    id="admin-new-password"
                    type={showNewPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres seguros"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78716C] hover:text-[#1C1917]"
                    aria-label={showNewPw ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'}
                  >
                    {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="admin-confirm-password" className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Confirmar nueva contraseña
                </label>
                <div className="relative">
                  <input
                    id="admin-confirm-password"
                    type={showConfirmPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repite la nueva contraseña"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78716C] hover:text-[#1C1917]"
                    aria-label={showConfirmPw ? 'Ocultar confirmación' : 'Mostrar confirmación'}
                  >
                    {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            {newPassword.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                {passwordChecks.map((rule) => (
                  <span
                    key={rule.label}
                    className={rule.ok ? 'text-[#14532D] font-medium' : 'text-[#78716C]'}
                  >
                    {rule.ok ? '✓' : '·'} {rule.label}
                  </span>
                ))}
                {confirmPassword.length > 0 && (
                  <span
                    className={
                      newPassword === confirmPassword
                        ? 'text-[#14532D] font-medium'
                        : 'text-red-700 font-medium'
                    }
                  >
                    {newPassword === confirmPassword ? '✓ Contraseñas coinciden' : '✕ No coinciden'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="pt-5 border-t border-[#F3EFE6] flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="w-full md:max-w-md">
              <label htmlFor="admin-current-password" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                Contraseña actual (obligatoria para guardar cambios)
              </label>
              <div className="relative">
                <input
                  id="admin-current-password"
                  type={showCurrentPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Ingresa tu contraseña actual"
                  className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78716C] hover:text-[#1C1917]"
                  aria-label={showCurrentPw ? 'Ocultar contraseña actual' : 'Mostrar contraseña actual'}
                >
                  {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {hasFormChanges && (
                <button
                  type="button"
                  onClick={handleResetAccountForm}
                  disabled={savingAccount}
                  className="px-4 py-2.5 text-sm font-medium text-[#57534E] bg-white border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  Restablecer
                </button>
              )}

              <button
                type="submit"
                disabled={savingAccount || !hasFormChanges}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {savingAccount ? 'Guardando cambios...' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Bitácora de auditoría */}
      <section className="bg-white border border-[#E4DDD0] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4DDD0] bg-[#FBF9F5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 text-[#785E3A]" />
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Bitácora de accesos y cambios
              </h2>
              <p className="text-xs text-[#57534E]">
                Registro persistente de inicios de sesión, intentos fallidos, cambios en el archivo y respaldos.
              </p>
            </div>
          </div>

          <select
            aria-label="Filtrar eventos de auditoría"
            value={auditFilter}
            onChange={(e) => setAuditFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-[#E4DDD0] rounded-lg text-[#1C1917]"
          >
            {AUDIT_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-6 text-sm text-[#78716C]">
            No hay eventos de auditoría registrados para este filtro todavía.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4DDD0] bg-[#FBF9F5] text-xs text-[#78716C] font-medium">
                  <th className="py-2.5 px-4">Fecha y hora</th>
                  <th className="py-2.5 px-4">Evento</th>
                  <th className="py-2.5 px-4">Cuenta involucrada</th>
                  <th className="py-2.5 px-4">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFE6] text-xs">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FBF9F5]">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#78716C] whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString('es-ES')}
                    </td>
                    <td className="py-2.5 px-4 text-[#1C1917]">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            log.severity === 'critical'
                              ? 'bg-red-600'
                              : log.severity === 'warning'
                                ? 'bg-amber-500'
                                : 'bg-[#14532D]'
                          }`}
                        />
                        <span className="font-medium">
                          {AUDIT_EVENT_LABELS[log.event_type] || log.event_type}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-[#57534E]">
                      {log.target_email || log.actor_email || 'Sistema'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#78716C]">
                      {log.ip_address || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
