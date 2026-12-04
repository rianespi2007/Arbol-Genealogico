import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { GenderOption, Person } from '../types/genealogy';

export interface LinkContext {
  targetPerson: Person;
  relationKind: 'parent' | 'father' | 'mother' | 'child' | 'partner' | 'sibling';
}

interface PersonFormModalProps {
  open: boolean;
  personToEdit?: Person | null;
  linkContext?: LinkContext | null;
  onClose: () => void;
  onSaved: (saved: Person) => void;
}

const RELATION_LABEL: Record<LinkContext['relationKind'], string> = {
  parent: 'Progenitor de',
  father: 'Padre de',
  mother: 'Madre de',
  child: 'Hijo / Hija de',
  partner: 'Pareja / Cónyuge de',
  sibling: 'Hermano / Hermana de',
};

export function PersonFormModal({
  open,
  personToEdit,
  linkContext,
  onClose,
  onSaved,
}: PersonFormModalProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState<GenderOption>('unspecified');
  const [birthDate, setBirthDate] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [isLiving, setIsLiving] = useState(true);
  const [deathDate, setDeathDate] = useState('');
  const [deathPlace, setDeathPlace] = useState('');
  const [biography, setBiography] = useState('');
  const [notes, setNotes] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAvatarFile(null);

    if (personToEdit) {
      setFirstName(personToEdit.first_name);
      setLastName(personToEdit.last_name);
      setGender(personToEdit.gender || 'unspecified');
      setBirthDate(personToEdit.birth_date || '');
      setBirthPlace(personToEdit.birth_place || '');
      setIsLiving(personToEdit.is_living);
      setDeathDate(personToEdit.death_date || '');
      setDeathPlace(personToEdit.death_place || '');
      setBiography(personToEdit.biography || '');
      setNotes(personToEdit.notes || '');
    } else {
      setFirstName('');
      setLastName(
        linkContext?.relationKind === 'child' || linkContext?.relationKind === 'sibling'
          ? linkContext.targetPerson.last_name
          : ''
      );
      setGender(
        linkContext?.relationKind === 'father'
          ? 'male'
          : linkContext?.relationKind === 'mother'
            ? 'female'
            : 'unspecified'
      );
      setBirthDate('');
      setBirthPlace('');
      setIsLiving(true);
      setDeathDate('');
      setDeathPlace('');
      setBiography('');
      setNotes('');
    }
  }, [open, personToEdit, linkContext]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        gender: gender === 'unspecified' ? null : gender,
        birth_date: birthDate.trim() || null,
        birth_place: birthPlace.trim() || null,
        is_living: isLiving,
        death_date: isLiving ? null : deathDate.trim() || null,
        death_place: isLiving ? null : deathPlace.trim() || null,
        biography: biography.trim(),
        notes: notes.trim(),
      };

      if (!personToEdit && linkContext) {
        payload.link_context = {
          target_person_id: linkContext.targetPerson.id,
          relation_kind: linkContext.relationKind,
        };
      }

      let saved = personToEdit
        ? await api.updatePerson(personToEdit.id, payload)
        : await api.createPerson(payload);

      if (avatarFile) {
        saved = await api.uploadPersonAvatar(saved.id, avatarFile);
      }

      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('No se pudo guardar el registro del integrante.');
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
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white border border-[#E4DDD0] rounded-xl shadow-lg">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E4DDD0]">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
              {personToEdit ? 'Editar expediente familiar' : 'Registrar integrante familiar'}
            </h2>
            {linkContext && !personToEdit && (
              <p className="mt-1 text-xs text-[#14532D] font-medium">
                Se vinculará automáticamente como {RELATION_LABEL[linkContext.relationKind]}{' '}
                {linkContext.targetPerson.first_name} {linkContext.targetPerson.last_name}
              </p>
            )}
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

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Nombres <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Ej. Aurelio"
                className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Apellidos
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Ej. Mendoza Navarro (opcional si se desconoce)"
                className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Sexo (opcional)
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption)}
                className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              >
                <option value="unspecified">Sin especificar / Desconocido</option>
                <option value="female">Femenino</option>
                <option value="male">Masculino</option>
                <option value="non_binary">No binario</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Fotografía de perfil (opcional)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-[#57534E] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#E4DDD0] file:text-xs file:font-medium file:bg-[#F3EFE6] file:text-[#1C1917] hover:file:bg-[#E8E1D3]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Fecha de nacimiento (AAAA, AAAA-MM o AAAA-MM-DD)
              </label>
              <input
                type="text"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                placeholder="Ej. 1938-05-14 o solo 1938"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                Lugar de nacimiento
              </label>
              <input
                type="text"
                value={birthPlace}
                onChange={(e) => setBirthPlace(e.target.value)}
                placeholder="Ciudad, región o país (opcional)"
                className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              />
            </div>
          </div>

          <div className="p-4 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg space-y-4">
            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#1C1917] cursor-pointer">
              <input
                type="checkbox"
                checked={isLiving}
                onChange={(e) => setIsLiving(e.target.checked)}
                className="h-4 w-4 rounded border-[#D6CEBE] text-[#14532D] focus:ring-[#14532D]"
              />
              <span>Integrante vivo actualmente</span>
            </label>

            {!isLiving && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Fecha de fallecimiento (AAAA, AAAA-MM o AAAA-MM-DD)
                  </label>
                  <input
                    type="text"
                    value={deathDate}
                    onChange={(e) => setDeathDate(e.target.value)}
                    placeholder="Ej. 2016-11-02 o 2016"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Lugar de fallecimiento
                  </label>
                  <input
                    type="text"
                    value={deathPlace}
                    onChange={(e) => setDeathPlace(e.target.value)}
                    placeholder="Ciudad o lugar (opcional)"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57534E] mb-1.5">
              Biografía o reseña personal
            </label>
            <textarea
              rows={3}
              value={biography}
              onChange={(e) => setBiography(e.target.value)}
              placeholder="Oficio, historia de vida, legado o recuerdos significativos..."
              className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57534E] mb-1.5">
              Observaciones de archivo
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Fuentes documentales, dudas por confirmar o notas genealógicas..."
              className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
            />
          </div>

          <div className="pt-4 border-t border-[#E4DDD0] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6] transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {submitting ? 'Guardando...' : personToEdit ? 'Guardar cambios' : 'Registrar integrante'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
