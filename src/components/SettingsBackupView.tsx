import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { getFullName } from '../lib/formatters';
import type { FamilySettings, MediaAsset, Person, Story } from '../types/genealogy';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsBackupViewProps {
  settings: FamilySettings | null;
  isAdmin: boolean;
  canEdit: boolean;
  hasSampleData: boolean;
  onRefreshAll: () => Promise<void>;
  onLoadSample: () => Promise<void>;
  onClearSample: () => Promise<void>;
}

export function SettingsBackupView({
  settings,
  isAdmin,
  canEdit,
  hasSampleData,
  onRefreshAll,
  onLoadSample,
  onClearSample,
}: SettingsBackupViewProps) {
  const { authPolicy } = useAuth();
  const [familyName, setFamilyName] = useState(settings?.family_name || 'Archivo Familiar');
  const [motto, setMotto] = useState(settings?.motto || '');
  const [description, setDescription] = useState(settings?.description || '');
  const [idleMinutes, setIdleMinutes] = useState<number>(
    settings?.session_idle_minutes || authPolicy?.sessionIdleMinutes || 30
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const [trash, setTrash] = useState<{ persons: Person[]; stories: Story[]; media: MediaAsset[] }>({
    persons: [],
    stories: [],
    media: [],
  });
  const [loadingTrash, setLoadingTrash] = useState(true);
  const [backupBusy, setBackupBusy] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [confirmClearSample, setConfirmClearSample] = useState(false);
  const [permanentTarget, setPermanentTarget] = useState<{
    kind: 'person' | 'story' | 'media';
    id: string;
    label: string;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setFamilyName(settings.family_name);
      setMotto(settings.motto);
      setDescription(settings.description);
      if (typeof settings.session_idle_minutes === 'number') {
        setIdleMinutes(settings.session_idle_minutes);
      }
    }
  }, [settings]);

  const loadTrash = async () => {
    setLoadingTrash(true);
    try {
      const data = await api.getTrash();
      setTrash(data);
    } catch {
      // ignore if viewer
    } finally {
      setLoadingTrash(false);
    }
  };

  useEffect(() => {
    loadTrash();
  }, []);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    setMessage(null);
    try {
      await api.updateSettings({
        family_name: familyName.trim(),
        motto: motto.trim(),
        description: description.trim(),
        session_idle_minutes: idleMinutes,
      });
      await onRefreshAll();
      setMessage('Configuración del archivo y cierre por inactividad guardados correctamente.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    setError(null);
    setMessage(null);
    try {
      const data = await api.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `respaldo_archivo_familiar_${stamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      await onRefreshAll();
      setMessage('Copia de seguridad descargada correctamente.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al generar el respaldo.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupBusy(true);
    setError(null);
    setMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await api.restoreBackup(parsed);
      await onRefreshAll();
      await loadTrash();
      setMessage(
        `Restauración completada: ${res.restoredPersons} integrantes y ${res.restoredStories} historias sincronizadas.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Archivo de respaldo inválido.');
    } finally {
      setBackupBusy(false);
      e.target.value = '';
    }
  };

  const handleRestoreItem = async (kind: 'person' | 'story' | 'media', id: string) => {
    setError(null);
    try {
      if (kind === 'person') await api.restorePerson(id);
      if (kind === 'story') await api.restoreStory(id);
      if (kind === 'media') await api.restoreMedia(id);
      await loadTrash();
      await onRefreshAll();
      setMessage('Elemento restaurado al archivo activo.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo restaurar el elemento.');
    }
  };

  const handlePermanentDelete = async () => {
    if (!permanentTarget) return;
    try {
      if (permanentTarget.kind === 'person') await api.deletePerson(permanentTarget.id, true);
      if (permanentTarget.kind === 'story') await api.deleteStory(permanentTarget.id, true);
      if (permanentTarget.kind === 'media') await api.deleteMedia(permanentTarget.id, true);
      setPermanentTarget(null);
      await loadTrash();
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar definitivamente.');
    }
  };

  const handleDownloadSchema = async () => {
    const sql = await api.getSchemaSql();
    const blob = new Blob([sql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'archivo_familiar_schema.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalTrash = trash.persons.length + trash.stories.length + trash.media.length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
          Configuración, seguridad y copias de respaldo
        </h1>
        <p className="mt-1 text-sm text-[#57534E]">
          Personaliza la identidad del archivo público, define el tiempo de cierre por inactividad y descarga respaldos completos.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3.5 rounded-lg bg-[#14532D]/10 border border-[#14532D]/25 text-sm text-[#14532D]">
          {message}
        </div>
      )}

      {/* Identidad y seguridad de sesión */}
      {isAdmin && (
        <section className="bg-white border border-[#E4DDD0] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4DDD0] pb-4">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Identidad y seguridad de sesión
              </h2>
              <p className="text-xs text-[#57534E] mt-0.5">
                Ajusta el título visible para los visitantes y el tiempo máximo de inactividad de tu sesión administrativa.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#57534E]">
              <ShieldCheck className="h-4 w-4 text-[#14532D]" />
              <span>Acceso público en lectura · Administrador único</span>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Nombre del linaje o archivo
                </label>
                <input
                  type="text"
                  required
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Cierre de sesión automático por inactividad
                </label>
                <select
                  value={idleMinutes}
                  onChange={(e) => setIdleMinutes(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                >
                  <option value={10}>10 minutos sin actividad</option>
                  <option value={15}>15 minutos sin actividad</option>
                  <option value={30}>30 minutos sin actividad (Recomendado)</option>
                  <option value={60}>1 hora sin actividad</option>
                  <option value={120}>2 horas sin actividad</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Lema o subtítulo histórico
              </label>
              <input
                type="text"
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingSettings ? 'Guardando...' : 'Guardar configuración'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Copias de seguridad y datos de ejemplo */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-6 space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
            Copias de seguridad y esquema SQL
          </h2>
          <p className="text-sm text-[#57534E] leading-relaxed">
            Descarga una exportación íntegra en formato JSON con todos los integrantes, relaciones, historias y metadatos para conservar un respaldo periódico adicional fuera de la nube.
          </p>
          {settings?.last_backup_at && (
            <p className="text-xs font-mono tabular-nums text-[#78716C]">
              Último respaldo exportado: {new Date(settings.last_backup_at).toLocaleString('es-ES')}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  disabled={backupBusy}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Exportar respaldo JSON
                </button>
                <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1C1917] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg cursor-pointer transition-colors">
                  <Upload className="h-4 w-4" />
                  <span>Importar respaldo</span>
                  <input
                    type="file"
                    accept="application/json"
                    className="sr-only"
                    onChange={handleImportBackup}
                  />
                </label>
              </>
            )}
            <button
              type="button"
              onClick={handleDownloadSchema}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors"
            >
              <Download className="h-4 w-4" />
              Descargar schema.sql
            </button>
          </div>
        </div>

        {canEdit && (
          <div className="bg-white border border-[#E4DDD0] rounded-xl p-6 space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
              Datos de demostración opcionales
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              Si deseas probar las vistas con una familia de tres generaciones o limpiar los registros de muestra para dejar solo tus datos reales, usa estas acciones seguras.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {!hasSampleData ? (
                <button
                  type="button"
                  disabled={sampleBusy}
                  onClick={async () => {
                    setSampleBusy(true);
                    try {
                      await onLoadSample();
                      setMessage('Familia de ejemplo cargada correctamente.');
                    } finally {
                      setSampleBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1C1917] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors"
                >
                  <Sparkles className="h-4 w-4 text-[#785E3A]" />
                  {sampleBusy ? 'Cargando...' : 'Cargar familia de ejemplo'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearSample(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar datos de ejemplo
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Papelera de recuperación */}
      <section className="bg-white border border-[#E4DDD0] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#E4DDD0] pb-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
              Papelera de recuperación
            </h2>
            <p className="mt-0.5 text-xs text-[#57534E]">
              Los registros eliminados se conservan aquí para prevenir pérdidas accidentales.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#78716C]">
            {totalTrash} elementos
          </span>
        </div>

        {loadingTrash ? (
          <p className="text-sm text-[#57534E]">Consultando papelera...</p>
        ) : totalTrash === 0 ? (
          <p className="text-sm text-[#78716C]">La papelera está vacía.</p>
        ) : (
          <div className="divide-y divide-[#F3EFE6]">
            {trash.persons.map((p) => (
              <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#785E3A]">Integrante</div>
                  <div className="text-sm font-medium text-[#1C1917]">{getFullName(p)}</div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRestoreItem('person', p.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#14532D] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restaurar
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setPermanentTarget({ kind: 'person', id: p.id, label: getFullName(p) })
                        }
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                      >
                        Purgar
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {trash.stories.map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#785E3A]">Historia</div>
                  <div className="text-sm font-medium text-[#1C1917]">{s.title}</div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRestoreItem('story', s.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#14532D] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restaurar
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setPermanentTarget({ kind: 'story', id: s.id, label: s.title })
                        }
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                      >
                        Purgar
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {trash.media.map((m) => (
              <div key={m.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#785E3A]">
                    {m.media_type === 'photo' ? 'Fotografía' : 'Documento'}
                  </div>
                  <div className="text-sm font-medium text-[#1C1917]">{m.title}</div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRestoreItem('media', m.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#14532D] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restaurar
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setPermanentTarget({ kind: 'media', id: m.id, label: m.title })
                        }
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                      >
                        Purgar
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmClearSample}
        title="Eliminar familia de ejemplo"
        description="Se eliminarán todos los registros marcados como ejemplo. Los datos creados por tu familia no serán afectados."
        confirmLabel="Eliminar ejemplo"
        destructive
        busy={sampleBusy}
        onCancel={() => setConfirmClearSample(false)}
        onConfirm={async () => {
          setSampleBusy(true);
          try {
            await onClearSample();
            setConfirmClearSample(false);
            setMessage('Datos de ejemplo eliminados.');
          } finally {
            setSampleBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(permanentTarget)}
        title="Eliminar definitivamente"
        description={`Esta acción borrará permanentemente "${permanentTarget?.label || ''}" de PostgreSQL y no podrá deshacerse.`}
        confirmLabel="Eliminar para siempre"
        destructive
        onCancel={() => setPermanentTarget(null)}
        onConfirm={handlePermanentDelete}
      />
    </div>
  );
}
