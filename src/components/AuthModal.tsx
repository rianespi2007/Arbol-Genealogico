import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, BookOpen, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const { signIn } = useAuth();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  submittingRef.current = submitting;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setLoginEmail('');
    setLoginPassword('');
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signIn(loginEmail, loginPassword);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('No se pudo iniciar sesión. Intenta nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1917]/45 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-white border border-[#E4DDD0] rounded-xl shadow-xl p-6 sm:p-8 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#14532D] text-[#FBF9F5] flex items-center justify-center shrink-0">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="auth-modal-title"
                className="font-serif text-2xl font-semibold text-[#1C1917] leading-tight"
              >
                Acceso de administrador
              </h2>
              <p className="text-xs text-[#785E3A]">
                Archivo público en lectura · Edición exclusiva del administrador
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1 rounded-md text-[#78716C] hover:text-[#1C1917] transition-colors"
            aria-label="Cerrar ventana"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 p-3 rounded-lg bg-[#FBF9F5] border border-[#E4DDD0] flex items-start gap-2.5 text-xs text-[#57534E] leading-relaxed">
          <ShieldCheck className="h-4 w-4 text-[#14532D] shrink-0 mt-0.5" />
          <span>
            Los visitantes pueden consultar el árbol y la historia familiar sin iniciar sesión. Este acceso está reservado únicamente para la cuenta administradora.
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleLoginSubmit} autoComplete="off" className="space-y-4">
          <div>
            <label htmlFor="modal-email" className="block text-xs font-medium text-[#57534E] mb-1.5">
              Correo de administrador
            </label>
            <input
              id="modal-email"
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="administrador@gmail.com"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
            />
          </div>

          <div>
            <label
              htmlFor="modal-password"
              className="block text-xs font-medium text-[#57534E] mb-1.5"
            >
              Contraseña
            </label>
            <input
              id="modal-password"
              type="password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Ingresa tu contraseña"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors disabled:opacity-60"
          >
            <span>{submitting ? 'Verificando acceso...' : 'Ingresar al modo edición'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
