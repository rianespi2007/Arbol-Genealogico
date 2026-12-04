import { useMemo, useState } from 'react';
import { GitBranch, LayoutGrid, Link2, List, Search, UserPlus } from 'lucide-react';
import { formatFlexibleDate, formatLifespan, getFullName } from '../lib/formatters';
import type { Person, TreeDataset } from '../types/genealogy';
import { PortraitAvatar } from './PortraitAvatar';

interface MembersDirectoryViewProps {
  dataset: TreeDataset | null;
  canEdit: boolean;
  onSelectPerson: (personId: string) => void;
  onCreatePerson: () => void;
  onOpenRelationModal: (person?: Person) => void;
  onFocusInTree: (personId: string) => void;
}

export function MembersDirectoryView({
  dataset,
  canEdit,
  onSelectPerson,
  onCreatePerson,
  onOpenRelationModal,
  onFocusInTree,
}: MembersDirectoryViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'living' | 'deceased'>('all');
  const [generationFilter, setGenerationFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const persons = dataset?.persons || [];
  const generationsMap = dataset?.generationsByPersonId || {};

  const availableGenerations = useMemo(() => {
    const gens = new Set<number>();
    for (const p of persons) {
      gens.add((generationsMap[p.id] ?? 0) + 1);
    }
    return Array.from(gens).sort((a, b) => a - b);
  }, [persons, generationsMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return persons.filter((p) => {
      if (statusFilter === 'living' && !p.is_living) return false;
      if (statusFilter === 'deceased' && p.is_living) return false;
      if (generationFilter !== 'all') {
        const gen = (generationsMap[p.id] ?? 0) + 1;
        if (String(gen) !== generationFilter) return false;
      }
      if (q) {
        const full = `${p.first_name} ${p.last_name} ${p.birth_place || ''}`.toLowerCase();
        if (!full.includes(q)) return false;
      }
      return true;
    });
  }, [persons, query, statusFilter, generationFilter, generationsMap]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
            Integrantes y parentescos
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Directorio completo de <span className="tabular-nums font-medium">{persons.length}</span> familiares registrados en la plataforma.
          </p>
        </div>

        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenRelationModal()}
              disabled={persons.length < 2}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1C1917] bg-white border border-[#E4DDD0] hover:bg-[#F3EFE6] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Link2 className="h-4 w-4 text-[#785E3A]" />
              Vincular parentesco
            </button>
            <button
              type="button"
              onClick={onCreatePerson}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              Nuevo integrante
            </button>
          </div>
        )}
      </div>

      {/* Barra de filtros y búsqueda */}
      <div className="bg-white border border-[#E4DDD0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, apellido o lugar..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] rounded-lg">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'living', label: 'En vida' },
                { id: 'deceased', label: 'Fallecidos' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={generationFilter}
            onChange={(e) => setGenerationFilter(e.target.value)}
            aria-label="Filtrar por generación"
            className="px-3 py-2 text-xs font-medium bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg text-[#1C1917]"
          >
            <option value="all">Todas las generaciones</option>
            {availableGenerations.map((g) => (
              <option key={g} value={String(g)}>
                Generación {g}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded-md ${
              viewMode === 'grid' ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57534E]'
            }`}
            aria-label="Vista en tarjetas"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded-md ${
              viewMode === 'table' ? 'bg-white text-[#1C1917] shadow-xs' : 'text-[#57534E]'
            }`}
            aria-label="Vista en tabla"
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-10 text-center">
          <p className="text-sm text-[#57534E]">
            {persons.length === 0
              ? 'Aún no has registrado integrantes en este archivo familiar.'
              : 'No se encontraron integrantes con los filtros aplicados.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((person) => {
            const gen = (generationsMap[person.id] ?? 0) + 1;
            return (
              <div
                key={person.id}
                className="bg-white border border-[#E4DDD0] rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-[#14532D]/50 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectPerson(person.id)}
                  className="flex items-start gap-4 text-left"
                >
                  <PortraitAvatar person={person} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono tabular-nums text-[#78716C]">
                      Generación {gen} · {formatLifespan(person)}
                    </div>
                    <h3 className="mt-0.5 font-serif text-xl font-semibold text-[#1C1917] truncate">
                      {getFullName(person)}
                    </h3>
                    <p className="mt-1 text-xs text-[#57534E] truncate">
                      {person.birth_place || 'Lugar de nacimiento sin especificar'}
                    </p>
                    {person.biography && (
                      <p className="mt-2 text-xs text-[#57534E] line-clamp-2 leading-relaxed">
                        {person.biography}
                      </p>
                    )}
                  </div>
                </button>

                <div className="pt-3 border-t border-[#F3EFE6] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPerson(person.id)}
                    className="text-xs font-medium text-[#14532D] hover:underline"
                  >
                    Abrir expediente
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onFocusInTree(person.id)}
                      className="inline-flex items-center gap-1 text-xs text-[#57534E] hover:text-[#1C1917]"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Ver en árbol</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-[#E4DDD0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4DDD0] bg-[#FBF9F5] text-xs text-[#78716C] font-medium">
                  <th className="py-3 px-4">Integrante</th>
                  <th className="py-3 px-4">Gen.</th>
                  <th className="py-3 px-4">Nacimiento</th>
                  <th className="py-3 px-4">Lugar</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFE6] text-sm">
                {filtered.map((person) => (
                  <tr key={person.id} className="hover:bg-[#FBF9F5] transition-colors">
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectPerson(person.id)}
                        className="flex items-center gap-3 text-left font-medium text-[#1C1917] hover:text-[#14532D]"
                      >
                        <PortraitAvatar person={person} size="sm" />
                        <span>{getFullName(person)}</span>
                      </button>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-[#57534E]">
                      {(generationsMap[person.id] ?? 0) + 1}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-[#57534E]">
                      {formatFlexibleDate(person.birth_date)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#57534E]">
                      {person.birth_place || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#57534E]">
                      {person.is_living ? 'En vida' : 'Fallecido'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onFocusInTree(person.id)}
                        className="text-xs font-medium text-[#14532D] hover:underline mr-3"
                      >
                        Árbol
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectPerson(person.id)}
                        className="text-xs font-medium text-[#1C1917] hover:underline"
                      >
                        Expediente
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
