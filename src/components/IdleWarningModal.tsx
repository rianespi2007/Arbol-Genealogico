import { Clock, LogOut } from 'lucide-react';

interface IdleWarningModalProps {
  secondsLeft: number | null;
  onExtend: () => void;
  onLogoutNow: () => void;
}

export function IdleWarningModal({
  secondsLeft,
  onExtend,
  onLogoutNow,
}: IdleWarningModalProps) {
  if (secondsLeft === null) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/55 backdrop-blur-[2px] p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="idle-warning-title"
    >
      <div className="w-full max-w-sm bg-white border border-[#E4DDD0] rounded-xl shadow-xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-[#785E3A]/15 text-[#785E3A] flex items-center justify-center shrink-0">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <h2 id="idle-warning-title" className="font-serif text-xl font-semibold text-[#1C1917]">
              Sesión por expirar
            </h2>
            <p className="text-xs text-[#78716C]">Protección automática por inactividad</p>
          </div>
        </div>

        <p className="text-sm text-[#57534E] leading-relaxed">
          Por seguridad del archivo familiar, tu sesión se cerrará automáticamente en{' '}
          <strong className="font-mono tabular-nums text-[#1C1917]">{secondsLeft}s</strong> si no hay actividad.
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onLogoutNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar sesión
          </button>
          <button
            type="button"
            onClick={onExtend}
            className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg"
          >
            Continuar trabajando
          </button>
        </div>
      </div>
    </div>
  );
}
