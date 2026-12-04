import { useState } from 'react';
import {
  ArrowRight,
  Cake,
  CalendarDays,
  GitBranch,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { formatFlexibleDate, formatLifespan, formatStoryCategory, getFullName } from '../lib/formatters';
import type { DashboardSummary, FamilySettings } from '../types/genealogy';
import { ConfirmDialog } from './ConfirmDialog';
import { PortraitAvatar } from './PortraitAvatar';

interface DashboardViewProps {
  summary: DashboardSummary | null;
  settings: FamilySettings | null;
  loading: boolean;
  canEdit: boolean;
  isAuthenticated: boolean;
  onOpenAuth: () => void;
  onNavigateTree: () => void;
  onNavigateHistory: () => void;
  onSelectPerson: (personId: string) => void;
  onCreatePerson: () => void;
  onLoadSample: () => Promise<void>;
  onClearSample: () => Promise<void>;
}

export function DashboardView({
  summary,
  settings,
  loading,
  canEdit,
  isAuthenticated,
  onOpenAuth,
  onNavigateTree,
  onNavigateHistory,
  onSelectPerson,
  onCreatePerson,
  onLoadSample,
  onClearSample,
}: DashboardViewProps) {
  const [sampleBusy, setSampleBusy] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleLoadSample = async () => {
    setSampleBusy(true);
    try {
      await onLoadSample();
    } finally {
      setSampleBusy(false);
    }
  };

  const handleConfirmClear = async () => {
    setSampleBusy(true);
    try {
      await onClearSample();
      setConfirmClearOpen(false);
    } finally {
      setSampleBusy(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-36 bg-white border border-[#E4DDD0] rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 bg-white border border-[#E4DDD0] rounded-xl" />
          <div className="h-28 bg-white border border-[#E4DDD0] rounded-xl" />
          <div className="h-28 bg-white border border-[#E4DDD0] rounded-xl" />
        </div>
      </div>
    );
  }

  const isEmpty = !summary || summary.totalPersons === 0;

  return (
    <div className="space-y-8">
      {/* Encabezado de archivo familiar + acceso directo al árbol */}
      <section className="bg-white border border-[#E4DDD0] rounded-xl p-6 md:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="max-w-2xl">
          <p className="text-xs tracking-widest uppercase text-[#785E3A] font-medium">
            Archivo Digital Familiar
          </p>
          <h1 className="mt-1.5 font-serif text-3xl md:text-4xl font-semibold text-[#1C1917] text-balance">
            {settings?.family_name || 'Archivo Familiar'}
          </h1>
          <p className="mt-2 text-sm text-[#57534E] leading-relaxed">
            {settings?.motto || 'Preservando la memoria de nuestras generaciones para el presente y el futuro.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onNavigateTree}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap"
          >
            <GitBranch className="h-4 w-4" />
            <span>Explorar árbol genealógico</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={onCreatePerson}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1C1917] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              <span>Agregar integrante</span>
            </button>
          )}
        </div>
      </section>

      {/* Banner de datos de ejemplo eliminables o bienvenida guiada */}
      {summary?.hasSampleData && canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 bg-[#F3EFE6] border border-[#D6CEBE] rounded-xl">
          <div className="text-sm text-[#292524]">
            Estás visualizando una <strong>familia de ejemplo</strong> (3 generaciones) para explorar las funciones del archivo. Puedes eliminarla por completo cuando comiences tu registro real.
          </div>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-red-800 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Eliminar datos de ejemplo
          </button>
        </div>
      )}

      {/* KPIs principales con cifras tabulares */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-5">
          <div className="text-xs text-[#78716C]">Integrantes registrados</div>
          <div className="mt-2 font-serif text-4xl font-semibold text-[#1C1917] tabular-nums">
            {summary?.totalPersons ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#57534E]">En la base de datos familiar</div>
        </div>

        <div className="bg-white border border-[#E4DDD0] rounded-xl p-5">
          <div className="text-xs text-[#78716C]">Generaciones documentadas</div>
          <div className="mt-2 font-serif text-4xl font-semibold text-[#14532D] tabular-nums">
            {summary?.generationsCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#57534E]">Sin límite de profundidad</div>
        </div>

        <div className="bg-white border border-[#E4DDD0] rounded-xl p-5">
          <div className="text-xs text-[#78716C]">Fotografías conservadas</div>
          <div className="mt-2 font-serif text-4xl font-semibold text-[#1C1917] tabular-nums">
            {summary?.totalPhotos ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#57534E]">
            Más <span className="tabular-nums">{summary?.totalDocuments ?? 0}</span> documentos históricos
          </div>
        </div>

        <div className="bg-white border border-[#E4DDD0] rounded-xl p-5">
          <div className="text-xs text-[#78716C]">Historias y acontecimientos</div>
          <div className="mt-2 font-serif text-4xl font-semibold text-[#1C1917] tabular-nums">
            {summary?.totalStories ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#57534E]">Crónicas en la línea de tiempo</div>
        </div>
      </section>

      {isEmpty ? (
        <section className="bg-white border border-[#E4DDD0] rounded-xl p-8 grid md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-5">
            <img
              src="/src/assets/images/botanical_tree_etching_1795891152759.jpg"
              alt="Grabado botánico de un árbol familiar"
              referrerPolicy="no-referrer"
              className="w-full h-60 object-cover rounded-lg border border-[#E4DDD0]"
            />
          </div>
          <div className="md:col-span-7 space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
              Comienza a construir el archivo de tu familia
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              Puedes empezar registrando al primer antepasado o integrante real de tu familia, o bien cargar temporalmente una familia de ejemplo de tres generaciones para probar el árbol interactivo, los expedientes y la línea de tiempo.
            </p>
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCreatePerson}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap"
                >
                  <UserPlus className="h-4 w-4" />
                  Registrar primer integrante
                </button>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={sampleBusy}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1C1917] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4 text-[#785E3A]" />
                  {sampleBusy ? 'Cargando ejemplo...' : 'Cargar ejemplo eliminable'}
                </button>
              </div>
            ) : !isAuthenticated ? (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#14532D] bg-[#FBF9F5] border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap"
                >
                  Iniciar sesión como administrador para comenzar el registro
                </button>
              </div>
            ) : null}
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Últimos integrantes agregados */}
          <section className="lg:col-span-7 bg-white border border-[#E4DDD0] rounded-xl p-6">
            <div className="flex items-center justify-between border-b border-[#E4DDD0] pb-4">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Últimos integrantes agregados
              </h2>
              <button
                type="button"
                onClick={onNavigateTree}
                className="text-xs font-medium text-[#14532D] hover:underline whitespace-nowrap"
              >
                Ver en árbol →
              </button>
            </div>

            <div className="mt-4 divide-y divide-[#F3EFE6]">
              {summary?.recentPersons.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onSelectPerson(person.id)}
                  className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-[#FBF9F5] px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PortraitAvatar person={person} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#1C1917] truncate">
                        {getFullName(person)}
                      </div>
                      <div className="text-xs text-[#57534E] truncate">
                        {person.birth_place || 'Lugar por documentar'}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#78716C] shrink-0">
                    {formatLifespan(person)}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Próximos cumpleaños y acontecimientos recientes */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-[#E4DDD0] rounded-xl p-6">
              <div className="flex items-center justify-between border-b border-[#E4DDD0] pb-3">
                <h2 className="font-serif text-xl font-semibold text-[#1C1917] flex items-center gap-2">
                  <Cake className="h-4 w-4 text-[#785E3A]" />
                  <span>Próximos cumpleaños</span>
                </h2>
                <span className="text-xs text-[#78716C]">Próximos 60 días</span>
              </div>

              {summary?.upcomingBirthdays.length === 0 ? (
                <p className="mt-4 text-xs text-[#78716C]">
                  No hay cumpleaños registrados dentro de los próximos 60 días.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#F3EFE6]">
                  {summary?.upcomingBirthdays.map((item) => (
                    <button
                      key={item.person.id}
                      type="button"
                      onClick={() => onSelectPerson(item.person.id)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FBF9F5] px-2 -mx-2 rounded-lg"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#1C1917] truncate">
                          {getFullName(item.person)}
                        </div>
                        <div className="text-xs text-[#57534E]">
                          {item.nextBirthdayLabel}
                          {item.turningAge !== null ? ` · Cumple ${item.turningAge} años` : ''}
                        </div>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#14532D] shrink-0">
                        {item.daysUntil === 0 ? 'Hoy' : `En ${item.daysUntil} d`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E4DDD0] rounded-xl p-6">
              <div className="flex items-center justify-between border-b border-[#E4DDD0] pb-3">
                <h2 className="font-serif text-xl font-semibold text-[#1C1917] flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-[#14532D]" />
                  <span>Acontecimientos recientes</span>
                </h2>
                <button
                  type="button"
                  onClick={onNavigateHistory}
                  className="text-xs font-medium text-[#14532D] hover:underline"
                >
                  Ver crónica →
                </button>
              </div>

              {summary?.recentStories.length === 0 ? (
                <p className="mt-4 text-xs text-[#78716C]">
                  Aún no hay acontecimientos ni anécdotas registradas.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#F3EFE6]">
                  {summary?.recentStories.map((story) => (
                    <div key={story.id} className="py-2.5">
                      <div className="text-[11px] text-[#785E3A]">
                        {formatStoryCategory(story.category)}
                        {story.event_date ? ` · ${formatFlexibleDate(story.event_date)}` : ''}
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-[#1C1917]">{story.title}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        title="Eliminar datos de ejemplo"
        description="Se eliminarán únicamente los 7 integrantes, relaciones, historias y fotografías marcados como ejemplo. Tus propios registros familiares reales permanecerán intactos."
        confirmLabel="Eliminar ejemplo"
        destructive
        busy={sampleBusy}
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={handleConfirmClear}
      />
    </div>
  );
}
