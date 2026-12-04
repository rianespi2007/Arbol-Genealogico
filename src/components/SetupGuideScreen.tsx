import { useEffect, useState } from 'react';
import { Check, Copy, Database, Download, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { HealthStatus } from '../types/genealogy';

interface SetupGuideScreenProps {
  health: HealthStatus;
  onRecheck: () => Promise<HealthStatus>;
}

export function SetupGuideScreen({ health, onRecheck }: SetupGuideScreenProps) {
  const [sqlText, setSqlText] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    api
      .getSchemaSql()
      .then((txt) => setSqlText(txt))
      .catch(() => setSqlText(''));
  }, []);

  const handleCopySql = async () => {
    if (!sqlText) return;
    await navigator.clipboard.writeText(sqlText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSql = () => {
    if (!sqlText) return;
    const blob = new Blob([sqlText], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'archivo_familiar_schema.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRecheck = async () => {
    setChecking(true);
    try {
      await onRecheck();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-3xl bg-white border border-[#E4DDD0] rounded-xl p-8 md:p-10">
        <div className="flex items-start justify-between gap-4 border-b border-[#E4DDD0] pb-6">
          <div>
            <p className="text-xs tracking-widest uppercase text-[#785E3A] font-medium">
              Configuración inicial de infraestructura
            </p>
            <h1 className="mt-2 font-serif text-3xl md:text-4xl font-semibold text-[#1C1917] text-balance">
              Conexión con tu proyecto Supabase
            </h1>
            <p className="mt-2 text-sm text-[#57534E] leading-relaxed">
              {health.message}
            </p>
          </div>
          <div className="h-11 w-11 rounded-lg bg-[#F3EFE6] border border-[#E4DDD0] flex items-center justify-center text-[#14532D] shrink-0">
            <Database className="h-5 w-5" />
          </div>
        </div>

        <div className="mt-6 space-y-6">
          <div className="p-5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
              1. Variables de entorno del servidor (Secrets)
            </h2>
            <p className="mt-1.5 text-sm text-[#57534E]">
              Agrega las credenciales de tu proyecto Supabase en la configuración de variables de entorno o secretos del servidor:
            </p>
            <div className="mt-3 grid gap-2 font-mono text-xs">
              <div className="flex items-center justify-between px-3 py-2 bg-white border border-[#E4DDD0] rounded-md">
                <span>SUPABASE_URL</span>
                <span className={health.missingVars.includes('SUPABASE_URL') ? 'text-amber-700' : 'text-[#14532D]'}>
                  {health.missingVars.includes('SUPABASE_URL') ? 'Pendiente' : 'Configurada'}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 bg-white border border-[#E4DDD0] rounded-md">
                <span>SUPABASE_ANON_KEY</span>
                <span className={health.missingVars.includes('SUPABASE_ANON_KEY') ? 'text-amber-700' : 'text-[#14532D]'}>
                  {health.missingVars.includes('SUPABASE_ANON_KEY') ? 'Pendiente' : 'Configurada'}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 bg-white border border-[#E4DDD0] rounded-md">
                <span>SUPABASE_SERVICE_ROLE_KEY</span>
                <span className={health.hasServiceRole ? 'text-[#14532D]' : 'text-[#78716C]'}>
                  {health.hasServiceRole ? 'Configurada' : 'Recomendada para gestión de usuarios'}
                </span>
              </div>
            </div>
          </div>

          <div className="p-5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                  2. Esquema PostgreSQL, RLS y Storage
                </h2>
                <p className="mt-1 text-sm text-[#57534E]">
                  Copia y ejecuta este script en el <strong>SQL Editor</strong> de tu panel de Supabase para crear las tablas, reglas anti-ciclos, políticas de seguridad y el bucket de fotografías.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySql}
                  disabled={!sqlText}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6] transition-colors whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#14532D]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'SQL copiado' : 'Copiar SQL'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSql}
                  disabled={!sqlText}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar .sql
                </button>
              </div>
            </div>

            {sqlText && (
              <pre className="mt-3 max-h-56 overflow-auto p-3 bg-white border border-[#E4DDD0] rounded-md font-mono text-[11px] leading-relaxed text-[#44403C]">
                {sqlText}
              </pre>
            )}
          </div>
        </div>

        <div className="mt-8 flex items-center justify-between gap-4 pt-6 border-t border-[#E4DDD0]">
          <span className="text-xs text-[#78716C]">
            Crea tu usuario administrador en Supabase Authentication y desactiva los registros públicos.
          </span>
          <button
            type="button"
            onClick={handleRecheck}
            disabled={checking}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Verificando...' : 'Verificar conexión'}
          </button>
        </div>
      </div>
    </div>
  );
}
