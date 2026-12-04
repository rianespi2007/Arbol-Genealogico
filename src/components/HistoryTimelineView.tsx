import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Edit3, MapPin, Plus, Trash2, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatFlexibleDate, formatStoryCategory, getFullName } from '../lib/formatters';
import type { Person, Story, StoryCategory } from '../types/genealogy';
import { ConfirmDialog } from './ConfirmDialog';

interface HistoryTimelineViewProps {
  stories: Story[];
  persons: Person[];
  canEdit: boolean;
  onSelectPerson: (personId: string) => void;
  onRefresh: () => Promise<void>;
}

export function HistoryTimelineView({
  stories,
  persons,
  canEdit,
  onSelectPerson,
  onRefresh,
}: HistoryTimelineViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | StoryCategory>('all');
  const [personFilter, setPersonFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStory, setEditingStory] = useState<Story | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<StoryCategory>('ancestor_story');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [trashTarget, setTrashTarget] = useState<Story | null>(null);
  const [deleting, setDeleting] = useState(false);

  const personsById = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);

  const filteredStories = useMemo(() => {
    return stories.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (personFilter !== 'all' && !(s.member_ids || []).includes(personFilter)) return false;
      return true;
    });
  }, [stories, categoryFilter, personFilter]);

  const openCreateModal = () => {
    setEditingStory(null);
    setTitle('');
    setCategory('ancestor_story');
    setEventDate('');
    setLocation('');
    setSummary('');
    setContent('');
    setMemberIds([]);
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (story: Story) => {
    setEditingStory(story);
    setTitle(story.title);
    setCategory(story.category);
    setEventDate(story.event_date || '');
    setLocation(story.location || '');
    setSummary(story.summary || '');
    setContent(story.content || '');
    setMemberIds(story.member_ids || []);
    setError(null);
    setModalOpen(true);
  };

  const toggleMember = (id: string) => {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        category,
        event_date: eventDate.trim() || null,
        location: location.trim() || null,
        summary: summary.trim(),
        content: content.trim(),
        member_ids: memberIds,
      };
      if (editingStory) {
        await api.updateStory(editingStory.id, payload);
      } else {
        await api.createStory(payload);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el relato.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmTrash = async () => {
    if (!trashTarget) return;
    setDeleting(true);
    try {
      await api.deleteStory(trashTarget.id, false);
      setTrashTarget(null);
      await onRefresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
            Historia, anécdotas y línea de tiempo
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Preserva relatos de antepasados, acontecimientos, fechas especiales y documentos familiares en orden cronológico.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nueva historia o hito
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E4DDD0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3EFE6] rounded-lg">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'ancestor_story', label: 'Antepasados' },
              { id: 'anecdote', label: 'Anécdotas' },
              { id: 'milestone', label: 'Acontecimientos' },
              { id: 'special_date', label: 'Fechas especiales' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                categoryFilter === tab.id
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={personFilter}
          onChange={(e) => setPersonFilter(e.target.value)}
          aria-label="Filtrar historias por integrante"
          className="px-3 py-2 text-xs font-medium bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg text-[#1C1917]"
        >
          <option value="all">Todos los integrantes</option>
          {persons.map((p) => (
            <option key={p.id} value={p.id}>
              {getFullName(p)}
            </option>
          ))}
        </select>
      </div>

      {filteredStories.length === 0 ? (
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-12 text-center space-y-3">
          <BookOpen className="h-8 w-8 text-[#785E3A] mx-auto" />
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
            La crónica familiar espera sus primeros relatos
          </h2>
          <p className="text-sm text-[#57534E] max-w-md mx-auto">
            Documenta anécdotas de los abuelos, mudanzas, celebraciones o fechas clave para que las futuras generaciones comprendan el contexto de su historia.
          </p>
        </div>
      ) : (
        <div className="relative pl-6 sm:pl-8 space-y-6 before:content-[''] before:absolute before:left-2.5 sm:before:left-3.5 before:top-2 before:bottom-2 before:w-px before:bg-[#D6CEBE]">
          {filteredStories.map((story) => (
            <article
              key={story.id}
              className="relative bg-white border border-[#E4DDD0] rounded-xl p-6 md:p-7"
            >
              <span
                aria-hidden="true"
                className="absolute -left-[22px] sm:-left-[26px] top-7 h-3 w-3 rounded-full bg-[#14532D] ring-4 ring-[#FBF9F5]"
              />

              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#785E3A]">
                    <span>{formatStoryCategory(story.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatFlexibleDate(story.event_date)}
                    </span>
                    {story.location && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#57534E]">
                          <MapPin className="h-3 w-3" />
                          {story.location}
                        </span>
                      </>
                    )}
                  </div>

                  <h2 className="mt-2 font-serif text-2xl md:text-3xl font-semibold text-[#1C1917] leading-snug">
                    {story.title}
                  </h2>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(story)}
                      className="p-2 text-[#57534E] hover:text-[#1C1917] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                      title="Editar historia"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrashTarget(story)}
                      className="p-2 text-[#57534E] hover:text-red-700 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                      title="Mover a papelera"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {story.cover_url && (
                <img
                  src={story.cover_url}
                  alt={story.title}
                  referrerPolicy="no-referrer"
                  className="mt-4 w-full max-h-72 object-cover rounded-lg border border-[#E4DDD0]"
                />
              )}

              {story.summary && (
                <p className="mt-4 text-sm font-medium text-[#292524] leading-relaxed max-w-2xl">
                  {story.summary}
                </p>
              )}

              {story.content && (
                <p className="mt-3 text-sm text-[#44403C] leading-relaxed max-w-2xl whitespace-pre-line">
                  {story.content}
                </p>
              )}

              {(story.member_ids || []).length > 0 && (
                <div className="mt-5 pt-4 border-t border-[#F3EFE6] flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#78716C]">Protagonistas:</span>
                  {(story.member_ids || []).map((pid) => {
                    const p = personsById.get(pid);
                    if (!p) return null;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => onSelectPerson(pid)}
                        className="text-xs font-medium text-[#14532D] hover:underline bg-[#FBF9F5] border border-[#E4DDD0] px-2.5 py-1 rounded-md"
                      >
                        {getFullName(p)}
                      </button>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Modal crear / editar historia */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white border border-[#E4DDD0] rounded-xl shadow-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4DDD0]">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                {editingStory ? 'Editar relato familiar' : 'Registrar historia o acontecimiento'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#78716C] hover:text-[#1C1917]"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Título <span className="text-red-700">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Fundación de la casona familiar"
                  className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">Categoría</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as StoryCategory)}
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  >
                    <option value="ancestor_story">Historia de antepasados</option>
                    <option value="anecdote">Anécdota familiar</option>
                    <option value="milestone">Acontecimiento</option>
                    <option value="special_date">Fecha especial</option>
                    <option value="document">Documento histórico</option>
                    <option value="history">Crónica general</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Fecha (AAAA-MM-DD)
                  </label>
                  <input
                    type="text"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    placeholder="Ej. 1967-04-15 o 1967"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">Lugar</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Ciudad o lugar"
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Resumen breve
                </label>
                <input
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Idea central en una oración..."
                  className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Relato completo
                </label>
                <textarea
                  rows={5}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Escribe aquí los detalles, memorias, testimonios o transcripciones..."
                  className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                />
              </div>

              {persons.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Integrantes vinculados a este acontecimiento
                  </label>
                  <div className="max-h-32 overflow-y-auto p-2.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {persons.map((p) => (
                      <label key={p.id} className="inline-flex items-center gap-2 text-xs text-[#1C1917] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={memberIds.includes(p.id)}
                          onChange={() => toggleMember(p.id)}
                          className="rounded border-[#D6CEBE] text-[#14532D]"
                        />
                        <span className="truncate">{getFullName(p)}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-[#E4DDD0] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg disabled:opacity-60"
                >
                  {saving ? 'Guardando...' : editingStory ? 'Actualizar relato' : 'Publicar en crónica'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(trashTarget)}
        title="Mover historia a la papelera"
        description="El relato dejará de mostrarse en la línea de tiempo, pero podrás restaurarlo desde Configuración."
        confirmLabel="Mover a papelera"
        destructive
        busy={deleting}
        onCancel={() => setTrashTarget(null)}
        onConfirm={handleConfirmTrash}
      />
    </div>
  );
}
