import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FileText, Image as ImageIcon, MapPin, Plus, Trash2, Upload, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatFlexibleDate, getFullName } from '../lib/formatters';
import type { MediaAsset, Person, Story } from '../types/genealogy';
import { ConfirmDialog } from './ConfirmDialog';

interface GalleryViewProps {
  persons: Person[];
  stories: Story[];
  canEdit: boolean;
  onSelectPerson: (personId: string) => void;
  onDataChanged: () => void;
}

export function GalleryView({
  persons,
  stories,
  canEdit,
  onSelectPerson,
  onDataChanged,
}: GalleryViewProps) {
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'photo' | 'document'>('all');
  const [filterPersonId, setFilterPersonId] = useState<string>('all');
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mediaType, setMediaType] = useState<'photo' | 'document'>('photo');
  const [capturedDate, setCapturedDate] = useState('');
  const [location, setLocation] = useState('');
  const [storyId, setStoryId] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [trashTarget, setTrashTarget] = useState<MediaAsset | null>(null);
  const [deleting, setDeleting] = useState(false);

  const personsById = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);

  const loadAssets = async () => {
    setLoading(true);
    try {
      const data = await api.getMedia();
      setAssets(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar la galería.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssets();
  }, []);

  const filtered = useMemo(() => {
    return assets.filter((item) => {
      if (filterType !== 'all' && item.media_type !== filterType) return false;
      if (filterPersonId !== 'all' && !(item.member_ids || []).includes(filterPersonId)) return false;
      return true;
    });
  }, [assets, filterType, filterPersonId]);

  const toggleMember = (id: string) => {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Selecciona una fotografía o documento PDF.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title.trim());
      fd.append('description', description.trim());
      fd.append('media_type', mediaType);
      if (capturedDate.trim()) fd.append('captured_date', capturedDate.trim());
      if (location.trim()) fd.append('location', location.trim());
      if (storyId) fd.append('story_id', storyId);
      fd.append('member_ids', JSON.stringify(memberIds));

      await api.uploadMedia(fd);
      setUploadOpen(false);
      setTitle('');
      setDescription('');
      setCapturedDate('');
      setLocation('');
      setStoryId('');
      setMemberIds([]);
      setFile(null);
      await loadAssets();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo subir el archivo.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmTrash = async () => {
    if (!trashTarget) return;
    setDeleting(true);
    try {
      await api.deleteMedia(trashTarget.id, false);
      setTrashTarget(null);
      setSelectedAsset(null);
      await loadAssets();
      onDataChanged();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
            Galería y archivo documental
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Fotografías familiares, retratos antiguos y documentos históricos resguardados en Supabase Storage.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Subir fotografía o documento
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E4DDD0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] rounded-lg">
          {(
            [
              { id: 'all', label: 'Todo el archivo' },
              { id: 'photo', label: 'Fotografías' },
              { id: 'document', label: 'Documentos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filterType === tab.id
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={filterPersonId}
          onChange={(e) => setFilterPersonId(e.target.value)}
          aria-label="Filtrar por integrante"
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

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          <div className="h-64 bg-white border border-[#E4DDD0] rounded-xl" />
          <div className="h-64 bg-white border border-[#E4DDD0] rounded-xl" />
          <div className="h-64 bg-white border border-[#E4DDD0] rounded-xl" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E4DDD0] rounded-xl p-12 text-center space-y-3">
          <ImageIcon className="h-8 w-8 text-[#785E3A] mx-auto" />
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
            Sin piezas en esta vista del álbum
          </h2>
          <p className="text-sm text-[#57534E] max-w-md mx-auto">
            Sube retratos familiares, partidas históricas, cartas manuscritas o fotografías de reuniones para vincularlas a los integrantes del árbol.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedAsset(item)}
              className="group bg-white border border-[#E4DDD0] rounded-xl overflow-hidden text-left hover:border-[#14532D]/60 transition-colors flex flex-col"
            >
              <div className="h-52 w-full bg-[#F3EFE6] overflow-hidden relative">
                {item.media_type === 'photo' ? (
                  <img
                    src={item.file_url}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                ) : (
                  <div className="h-full w-full flex flex-col items-center justify-center gap-2 text-[#57534E]">
                    <FileText className="h-10 w-10 text-[#785E3A]" />
                    <span className="text-xs font-mono">Documento PDF</span>
                  </div>
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] text-[#785E3A]">
                    {item.media_type === 'photo' ? 'Fotografía' : 'Documento'}
                    {item.captured_date ? ` · ${formatFlexibleDate(item.captured_date)}` : ''}
                  </div>
                  <h3 className="mt-1 font-serif text-xl font-semibold text-[#1C1917] leading-snug">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="mt-1 text-xs text-[#57534E] line-clamp-2">{item.description}</p>
                  )}
                </div>
                {(item.member_ids || []).length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-[#F3EFE6] text-[11px] text-[#78716C] truncate">
                    {(item.member_ids || [])
                      .map((id) => personsById.get(id))
                      .filter(Boolean)
                      .map((p) => getFullName(p!))
                      .join(' · ')}
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Lightbox de detalle */}
      {selectedAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/70 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl max-h-[90vh] bg-white border border-[#E4DDD0] rounded-xl overflow-hidden flex flex-col md:flex-row shadow-2xl">
            <div className="md:w-7/12 bg-[#1C1917] flex items-center justify-center min-h-[280px] max-h-[60vh] md:max-h-none">
              {selectedAsset.media_type === 'photo' ? (
                <img
                  src={selectedAsset.file_url}
                  alt={selectedAsset.title}
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <div className="p-8 text-center text-[#FBF9F5] space-y-4">
                  <FileText className="h-14 w-14 mx-auto text-[#D6CEBE]" />
                  <p className="text-sm">{selectedAsset.title}</p>
                  <a
                    href={selectedAsset.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-lg"
                  >
                    Abrir documento en pestaña nueva
                  </a>
                </div>
              )}
            </div>

            <div className="md:w-5/12 p-6 flex flex-col justify-between overflow-y-auto">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs uppercase tracking-widest text-[#785E3A]">
                    {selectedAsset.media_type === 'photo' ? 'Fotografía de archivo' : 'Documento histórico'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedAsset(null)}
                    className="p-1 text-[#78716C] hover:text-[#1C1917]"
                    aria-label="Cerrar visor"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <h2 className="mt-2 font-serif text-2xl font-semibold text-[#1C1917]">
                  {selectedAsset.title}
                </h2>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#57534E]">
                  {selectedAsset.captured_date && (
                    <span className="font-mono tabular-nums">
                      {formatFlexibleDate(selectedAsset.captured_date)}
                    </span>
                  )}
                  {selectedAsset.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {selectedAsset.location}
                    </span>
                  )}
                </div>

                {selectedAsset.description && (
                  <p className="mt-4 text-sm text-[#292524] leading-relaxed">
                    {selectedAsset.description}
                  </p>
                )}

                {(selectedAsset.member_ids || []).length > 0 && (
                  <div className="mt-6 pt-4 border-t border-[#E4DDD0]">
                    <p className="text-xs font-medium text-[#78716C] mb-2">
                      Integrantes asociados
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(selectedAsset.member_ids || []).map((pid) => {
                        const p = personsById.get(pid);
                        if (!p) return null;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => {
                              setSelectedAsset(null);
                              onSelectPerson(pid);
                            }}
                            className="text-xs font-medium text-[#14532D] hover:underline bg-[#FBF9F5] border border-[#E4DDD0] px-2.5 py-1 rounded-md"
                          >
                            {getFullName(p)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {canEdit && (
                <div className="mt-6 pt-4 border-t border-[#E4DDD0] flex justify-end">
                  <button
                    type="button"
                    onClick={() => setTrashTarget(selectedAsset)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Mover a papelera
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de subida */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[90vh] flex flex-col bg-white border border-[#E4DDD0] rounded-xl shadow-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E4DDD0]">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Subir fotografía o documento histórico
              </h2>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1 text-[#78716C] hover:text-[#1C1917]"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="overflow-y-auto p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Archivo (JPG, PNG, WEBP, GIF o PDF · máx. 10 MB)
                </label>
                <input
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                    if (f?.type === 'application/pdf') setMediaType('document');
                    else if (f) setMediaType('photo');
                  }}
                  className="w-full text-xs text-[#57534E] file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border file:border-[#E4DDD0] file:text-xs file:font-medium file:bg-[#F3EFE6] file:text-[#1C1917]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Título <span className="text-red-700">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej. Boda de los abuelos en 1966"
                    className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">Tipo</label>
                  <select
                    value={mediaType}
                    onChange={(e) => setMediaType(e.target.value as 'photo' | 'document')}
                    className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  >
                    <option value="photo">Fotografía</option>
                    <option value="document">Documento histórico</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Fecha aproximada (AAAA-MM-DD)
                  </label>
                  <input
                    type="text"
                    value={capturedDate}
                    onChange={(e) => setCapturedDate(e.target.value)}
                    placeholder="Ej. 1966-08-20 o 1966"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">Lugar</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Ciudad o casa familiar"
                    className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  />
                </div>
              </div>

              {stories.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Asociar a historia o acontecimiento (opcional)
                  </label>
                  <select
                    value={storyId}
                    onChange={(e) => setStoryId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                  >
                    <option value="">Ninguna</option>
                    {stories.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Descripción o pie de foto
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                />
              </div>

              {persons.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Etiquetar integrantes que aparecen o se relacionan
                  </label>
                  <div className="max-h-32 overflow-y-auto p-2 bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-1.5">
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
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#57534E] bg-[#FBF9F5] border border-[#E4DDD0] rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {uploading ? 'Subiendo...' : 'Guardar en archivo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(trashTarget)}
        title="Mover archivo a la papelera"
        description="El archivo dejará de verse en la galería principal, pero podrás restaurarlo desde Configuración cuando lo necesites."
        confirmLabel="Mover a papelera"
        destructive
        busy={deleting}
        onCancel={() => setTrashTarget(null)}
        onConfirm={handleConfirmTrash}
      />
    </div>
  );
}
