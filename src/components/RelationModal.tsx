import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { getFullName } from '../lib/formatters';
import type { ParentRole, Person, SiblingType, UnionStatus, UnionType } from '../types/genealogy';

interface RelationModalProps {
  open: boolean;
  persons: Person[];
  anchorPerson?: Person | null;
  onClose: () => void;
  onLinked: () => void;
}

export function RelationModal({
  open,
  persons,
  anchorPerson,
  onClose,
  onLinked,
}: RelationModalProps) {
  const [relationCategory, setRelationCategory] = useState<'parent_child' | 'union' | 'sibling'>(
    'parent_child'
  );
  const [primaryId, setPrimaryId] = useState('');
  const [secondaryId, setSecondaryId] = useState('');
  const [parentRole, setParentRole] = useState<ParentRole>('parent');
  const [unionType, setUnionType] = useState<UnionType>('marriage');
  const [unionStatus, setUnionStatus] = useState<UnionStatus>('active');
  const [startDate, setStartDate] = useState('');
  const [location, setLocation] = useState('');
  const [siblingType, setSiblingType] = useState<SiblingType>('full');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPrimaryId(anchorPerson?.id || persons[0]?.id || '');
    const other = persons.find((p) => p.id !== (anchorPerson?.id || persons[0]?.id));
    setSecondaryId(other?.id || '');
    setStartDate('');
    setLocation('');
  }, [open, anchorPerson, persons]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!primaryId || !secondaryId || primaryId === secondaryId) {
      setError('Selecciona dos integrantes distintos para vincular.');
      return;
    }

    setSubmitting(true);
    try {
      if (relationCategory === 'parent_child') {
        await api.createParentChild({
          parent_id: primaryId,
          child_id: secondaryId,
          relation_role: parentRole,
        });
      } else if (relationCategory === 'union') {
        await api.createUnion({
          partner_a_id: primaryId,
          partner_b_id: secondaryId,
          union_type: unionType,
          status: unionStatus,
          start_date: startDate.trim() || null,
          location: location.trim() || null,
        });
      } else {
        await api.createSibling({
          person_a_id: primaryId,
          person_b_id: secondaryId,
          sibling_type: siblingType,
        });
      }
      onLinked();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('No se pudo establecer la relación familiar.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-white border border-[#E4DDD0] rounded-xl shadow-lg p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E4DDD0] pb-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
              Vincular parentesco familiar
            </h2>
            <p className="mt-1 text-xs text-[#57534E]">
              Las relaciones se validan contra duplicados y ciclos genealógicos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#78716C] hover:text-[#1C1917] p-1 rounded-md"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] rounded-lg">
            <button
              type="button"
              onClick={() => setRelationCategory('parent_child')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                relationCategory === 'parent_child'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Padre / Madre → Hijo
            </button>
            <button
              type="button"
              onClick={() => setRelationCategory('union')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                relationCategory === 'union'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Pareja / Matrimonio
            </button>
            <button
              type="button"
              onClick={() => setRelationCategory('sibling')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                relationCategory === 'sibling'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Hermanos
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57534E] mb-1.5">
              {relationCategory === 'parent_child'
                ? 'Progenitor (Padre / Madre)'
                : relationCategory === 'union'
                  ? 'Primer integrante de la unión'
                  : 'Primer hermano / hermana'}
            </label>
            <select
              value={primaryId}
              onChange={(e) => setPrimaryId(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25"
            >
              {persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {getFullName(p)}
                </option>
              ))}
            </select>
          </div>

          {relationCategory === 'parent_child' && (
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Rol del progenitor
              </label>
              <select
                value={parentRole}
                onChange={(e) => setParentRole(e.target.value as ParentRole)}
                className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25"
              >
                <option value="father">Padre</option>
                <option value="mother">Madre</option>
                <option value="parent">Progenitor</option>
                <option value="adoptive_father">Padre adoptivo</option>
                <option value="adoptive_mother">Madre adoptiva</option>
                <option value="adoptive_parent">Progenitor adoptivo</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#57534E] mb-1.5">
              {relationCategory === 'parent_child'
                ? 'Hijo / Hija'
                : relationCategory === 'union'
                  ? 'Pareja o cónyuge'
                  : 'Segundo hermano / hermana'}
            </label>
            <select
              value={secondaryId}
              onChange={(e) => setSecondaryId(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25"
            >
              {persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {getFullName(p)}
                </option>
              ))}
            </select>
          </div>

          {relationCategory === 'union' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">Tipo</label>
                <select
                  value={unionType}
                  onChange={(e) => setUnionType(e.target.value as UnionType)}
                  className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                >
                  <option value="marriage">Matrimonio</option>
                  <option value="partnership">Unión libre / Pareja</option>
                  <option value="other">Otra unión</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">Estado</label>
                <select
                  value={unionStatus}
                  onChange={(e) => setUnionStatus(e.target.value as UnionStatus)}
                  className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                >
                  <option value="active">Vigente</option>
                  <option value="widowed">Viudez</option>
                  <option value="ended">Finalizada / Separación</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Fecha de unión (opcional)
                </label>
                <input
                  type="text"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  placeholder="AAAA-MM-DD"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Lugar (opcional)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Ciudad o parroquia"
                  className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                />
              </div>
            </div>
          )}

          {relationCategory === 'sibling' && (
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Tipo de hermandad
              </label>
              <select
                value={siblingType}
                onChange={(e) => setSiblingType(e.target.value as SiblingType)}
                className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
              >
                <option value="full">Hermanos de padre y madre</option>
                <option value="half">Medios hermanos</option>
                <option value="adoptive">Hermanos adoptivos</option>
                <option value="other">Otro vínculo fraternal</option>
              </select>
            </div>
          )}

          <div className="pt-4 border-t border-[#E4DDD0] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6] whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || persons.length < 2}
              className="px-5 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg disabled:opacity-60 whitespace-nowrap"
            >
              {submitting ? 'Vinculando...' : 'Guardar relación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
