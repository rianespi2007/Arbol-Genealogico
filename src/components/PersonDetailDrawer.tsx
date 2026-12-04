import { useEffect, useState } from 'react';
import {
  Camera,
  Edit3,
  GitBranch,
  Link2,
  MapPin,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import {
  formatFlexibleDate,
  formatGenderLabel,
  formatLifespan,
  formatParentRole,
  formatStoryCategory,
  getFullName,
} from '../lib/formatters';
import type { MediaAsset, Person, Story } from '../types/genealogy';
import { ConfirmDialog } from './ConfirmDialog';
import { PortraitAvatar } from './PortraitAvatar';

interface PersonDetailDrawerProps {
  personId: string | null;
  canEdit: boolean;
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onEditPerson: (person: Person) => void;
  onFocusInTree: (personId: string) => void;
  onOpenRelationModal: (person: Person) => void;
  onDeleted: () => void;
  onUpdated: () => void;
}

export function PersonDetailDrawer({
  personId,
  canEdit,
  onClose,
  onSelectPerson,
  onEditPerson,
  onFocusInTree,
  onOpenRelationModal,
  onDeleted,
  onUpdated,
}: PersonDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dossier, setDossier] = useState<{
    person: Person;
    parents: Array<{ relation: { id: string; relation_role: string }; person: Person }>;
    children: Array<{ relation: { id: string; relation_role: string }; person: Person }>;
    unions: Array<{
      union: {
        id: string;
        union_type: string;
        status: string;
        start_date: string | null;
        end_date: string | null;
        location: string | null;
        notes: string;
      };
      partner: Person;
    }>;
    siblings: Array<{
      person: Person;
      source: 'derived' | 'explicit';
      relationId?: string;
      siblingType?: string;
    }>;
    stories: Story[];
    media: MediaAsset[];
  } | null>(null);

  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const loadDossier = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getPersonDossier(id);
      setDossier(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar el expediente.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!personId) {
      setDossier(null);
      return;
    }
    loadDossier(personId);
  }, [personId]);

  if (!personId) return null;

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file || !personId) return;
    setUploadingAvatar(true);
    try {
      await api.uploadPersonAvatar(personId, file);
      await loadDossier(personId);
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al subir fotografía.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleMoveToTrash = async () => {
    if (!personId) return;
    setDeleting(true);
    try {
      await api.deletePerson(personId, false);
      setConfirmTrashOpen(false);
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo archivar el expediente.');
    } finally {
      setDeleting(false);
    }
  };

  const handleUnlinkParentChild = async (relId: string) => {
    if (!personId) return;
    try {
      await api.deleteParentChild(relId);
      await loadDossier(personId);
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo desvincular la relación.');
    }
  };

  const handleUnlinkUnion = async (unionId: string) => {
    if (!personId) return;
    try {
      await api.deleteUnion(unionId);
      await loadDossier(personId);
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar la unión.');
    }
  };

  const handleUnlinkSibling = async (relId: string) => {
    if (!personId) return;
    try {
      await api.deleteSibling(relId);
      await loadDossier(personId);
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo desvincular.');
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-40 flex justify-end bg-[#1C1917]/30 backdrop-blur-[1px]">
        <div className="w-full max-w-xl bg-white h-full border-l border-[#E4DDD0] shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4DDD0] bg-[#FBF9F5]">
            <span className="text-xs font-mono text-[#78716C] truncate">
              Expediente · {personId.slice(0, 8)}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#57534E] hover:text-[#1C1917] hover:bg-[#F3EFE6]"
              aria-label="Cerrar expediente"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {loading && (
              <div className="space-y-4 animate-pulse">
                <div className="flex items-center gap-4">
                  <div className="h-20 w-20 rounded-full bg-[#F3EFE6]" />
                  <div className="space-y-2 flex-1">
                    <div className="h-6 w-2/3 bg-[#F3EFE6] rounded" />
                    <div className="h-4 w-1/3 bg-[#F3EFE6] rounded" />
                  </div>
                </div>
                <div className="h-24 bg-[#F3EFE6] rounded-lg" />
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {error}
              </div>
            )}

            {dossier && !loading && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-[#E4DDD0]">
                  <div className="relative self-start">
                    <PortraitAvatar person={dossier.person} size="xl" />
                    {canEdit && (
                      <label
                        title="Actualizar retrato"
                        className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-[#14532D] text-white flex items-center justify-center cursor-pointer shadow-sm hover:bg-[#0F3D22] transition-colors"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="sr-only"
                          disabled={uploadingAvatar}
                          onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                        />
                      </label>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="font-serif text-3xl font-semibold text-[#1C1917] leading-tight">
                      {getFullName(dossier.person)}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#57534E]">
                      <span className="font-mono tabular-nums">{formatLifespan(dossier.person)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatGenderLabel(dossier.person.gender)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{dossier.person.is_living ? 'En vida' : 'Fallecido'}</span>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onFocusInTree(dossier.person.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#14532D] text-white rounded-lg hover:bg-[#0F3D22] transition-colors whitespace-nowrap"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        Enfocar en árbol
                      </button>

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditPerson(dossier.person)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FBF9F5] border border-[#E4DDD0] text-[#1C1917] rounded-lg hover:bg-[#F3EFE6] transition-colors whitespace-nowrap"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenRelationModal(dossier.person)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FBF9F5] border border-[#E4DDD0] text-[#1C1917] rounded-lg hover:bg-[#F3EFE6] transition-colors whitespace-nowrap"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Vincular
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmTrashOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50/70 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Papelera
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Datos vitales */}
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="p-3.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg">
                    <dt className="text-xs text-[#78716C]">Nacimiento</dt>
                    <dd className="mt-1 font-medium text-[#1C1917]">
                      {formatFlexibleDate(dossier.person.birth_date)}
                    </dd>
                    {dossier.person.birth_place && (
                      <dd className="mt-0.5 text-xs text-[#57534E] flex items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span>{dossier.person.birth_place}</span>
                      </dd>
                    )}
                  </div>

                  {!dossier.person.is_living && (
                    <div className="p-3.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg">
                      <dt className="text-xs text-[#78716C]">Fallecimiento</dt>
                      <dd className="mt-1 font-medium text-[#1C1917]">
                        {formatFlexibleDate(dossier.person.death_date)}
                      </dd>
                      {dossier.person.death_place && (
                        <dd className="mt-0.5 text-xs text-[#57534E] flex items-center gap-1">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>{dossier.person.death_place}</span>
                        </dd>
                      )}
                    </div>
                  )}
                </dl>

                {/* Biografía */}
                {(dossier.person.biography || (canEdit && dossier.person.notes)) && (
                  <div className="space-y-4">
                    {dossier.person.biography && (
                      <div>
                        <h3 className="text-xs uppercase tracking-widest text-[#785E3A] font-medium mb-2">
                          Biografía
                        </h3>
                        <p className="text-sm leading-relaxed text-[#292524] whitespace-pre-line">
                          {dossier.person.biography}
                        </p>
                      </div>
                    )}
                    {canEdit && dossier.person.notes && (
                      <div className="p-3.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg">
                        <h3 className="text-xs uppercase tracking-widest text-[#78716C] font-medium mb-1">
                          Observaciones de archivo
                        </h3>
                        <p className="text-xs leading-relaxed text-[#57534E] whitespace-pre-line">
                          {dossier.person.notes}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Relaciones familiares */}
                <div className="space-y-4 pt-4 border-t border-[#E4DDD0]">
                  <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                    Vínculos familiares
                  </h3>

                  {/* Padres */}
                  <div>
                    <p className="text-xs font-medium text-[#78716C] mb-2">Padres</p>
                    {dossier.parents.length === 0 ? (
                      <p className="text-xs text-[#78716C] italic">Sin progenitores registrados (origen desconocido)</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.parents.map(({ relation, person }) => (
                          <div
                            key={relation.id}
                            className="flex items-center justify-between gap-2 p-2.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectPerson(person.id)}
                              className="flex items-center gap-2.5 text-left min-w-0 flex-1 hover:opacity-80"
                            >
                              <PortraitAvatar person={person} size="sm" />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[#1C1917] truncate">
                                  {getFullName(person)}
                                </div>
                                <div className="text-xs text-[#57534E]">
                                  {formatParentRole(relation.relation_role)}
                                </div>
                              </div>
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleUnlinkParentChild(relation.id)}
                                title="Desvincular progenitor"
                                className="p-1.5 text-[#78716C] hover:text-red-700 rounded-md"
                              >
                                <Unlink className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Parejas / Cónyuges */}
                  <div>
                    <p className="text-xs font-medium text-[#78716C] mb-2">Parejas y uniones</p>
                    {dossier.unions.length === 0 ? (
                      <p className="text-xs text-[#78716C] italic">Sin uniones registradas</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.unions.map(({ union, partner }) => (
                          <div
                            key={union.id}
                            className="flex items-center justify-between gap-2 p-2.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectPerson(partner.id)}
                              className="flex items-center gap-2.5 text-left min-w-0 flex-1 hover:opacity-80"
                            >
                              <PortraitAvatar person={partner} size="sm" />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[#1C1917] truncate">
                                  {getFullName(partner)}
                                </div>
                                <div className="text-xs text-[#57534E]">
                                  {union.union_type === 'marriage' ? 'Matrimonio' : 'Unión'}
                                  {union.start_date ? ` · ${formatFlexibleDate(union.start_date)}` : ''}
                                </div>
                              </div>
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleUnlinkUnion(union.id)}
                                title="Eliminar unión"
                                className="p-1.5 text-[#78716C] hover:text-red-700 rounded-md"
                              >
                                <Unlink className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Hermanos */}
                  <div>
                    <p className="text-xs font-medium text-[#78716C] mb-2">Hermanos</p>
                    {dossier.siblings.length === 0 ? (
                      <p className="text-xs text-[#78716C] italic">Sin hermanos registrados</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.siblings.map(({ person, source, relationId }) => (
                          <div
                            key={person.id}
                            className="flex items-center justify-between gap-2 p-2.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectPerson(person.id)}
                              className="flex items-center gap-2.5 text-left min-w-0 flex-1 hover:opacity-80"
                            >
                              <PortraitAvatar person={person} size="sm" />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[#1C1917] truncate">
                                  {getFullName(person)}
                                </div>
                                <div className="text-xs text-[#57534E]">
                                  {source === 'derived' ? 'Por progenitores compartidos' : 'Vínculo directo'}
                                </div>
                              </div>
                            </button>
                            {canEdit && source === 'explicit' && relationId && (
                              <button
                                type="button"
                                onClick={() => handleUnlinkSibling(relationId)}
                                title="Desvincular hermano"
                                className="p-1.5 text-[#78716C] hover:text-red-700 rounded-md"
                              >
                                <Unlink className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Hijos */}
                  <div>
                    <p className="text-xs font-medium text-[#78716C] mb-2">Descendencia directa (Hijos)</p>
                    {dossier.children.length === 0 ? (
                      <p className="text-xs text-[#78716C] italic">Sin hijos registrados</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.children.map(({ relation, person }) => (
                          <div
                            key={relation.id}
                            className="flex items-center justify-between gap-2 p-2.5 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectPerson(person.id)}
                              className="flex items-center gap-2.5 text-left min-w-0 flex-1 hover:opacity-80"
                            >
                              <PortraitAvatar person={person} size="sm" />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[#1C1917] truncate">
                                  {getFullName(person)}
                                </div>
                                <div className="text-xs font-mono tabular-nums text-[#57534E]">
                                  {formatLifespan(person)}
                                </div>
                              </div>
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleUnlinkParentChild(relation.id)}
                                title="Desvincular hijo"
                                className="p-1.5 text-[#78716C] hover:text-red-700 rounded-md"
                              >
                                <Unlink className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Historias y fotografías asociadas */}
                {(dossier.stories.length > 0 || dossier.media.length > 0) && (
                  <div className="space-y-4 pt-4 border-t border-[#E4DDD0]">
                    {dossier.stories.length > 0 && (
                      <div>
                        <h3 className="font-serif text-xl font-semibold text-[#1C1917] mb-2">
                          Memorias e historia vinculadas
                        </h3>
                        <div className="space-y-2">
                          {dossier.stories.map((story) => (
                            <div
                              key={story.id}
                              className="p-3 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                            >
                              <div className="text-xs text-[#785E3A]">
                                {formatStoryCategory(story.category)}
                                {story.event_date ? ` · ${formatFlexibleDate(story.event_date)}` : ''}
                              </div>
                              <div className="mt-0.5 text-sm font-medium text-[#1C1917]">
                                {story.title}
                              </div>
                              {story.summary && (
                                <p className="mt-1 text-xs text-[#57534E]">{story.summary}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {dossier.media.length > 0 && (
                      <div>
                        <h3 className="font-serif text-xl font-semibold text-[#1C1917] mb-2">
                          Fotografías y documentos
                        </h3>
                        <div className="grid grid-cols-2 gap-3">
                          {dossier.media.map((item) => (
                            <div
                              key={item.id}
                              className="border border-[#E4DDD0] rounded-lg overflow-hidden bg-[#FBF9F5]"
                            >
                              {item.media_type === 'photo' ? (
                                <img
                                  src={item.file_url}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="h-28 w-full object-cover"
                                />
                              ) : (
                                <div className="h-28 w-full flex items-center justify-center bg-[#F3EFE6] text-xs font-mono text-[#57534E]">
                                  Documento PDF
                                </div>
                              )}
                              <div className="p-2">
                                <div className="text-xs font-medium text-[#1C1917] truncate">
                                  {item.title}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmTrashOpen}
        title="Mover integrante a la papelera"
        description="El expediente y sus relaciones dejarán de mostrarse en el árbol principal, pero permanecerán resguardados en la papelera de recuperación para restaurarlos cuando lo necesites."
        confirmLabel="Mover a papelera"
        destructive
        busy={deleting}
        onCancel={() => setConfirmTrashOpen(false)}
        onConfirm={handleMoveToTrash}
      />
    </>
  );
}
