-- ============================================================================
-- MIGRACIÓN: ACCESO PÚBLICO EN SOLO LECTURA Y EDICIÓN PROTEGIDA POR ROL
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase existente.
-- ============================================================================

-- 1. Lectura pública de la configuración visual del archivo (nombre y lema)
drop policy if exists "settings_select_active" on public.family_settings;
create policy "settings_select_active" on public.family_settings
  for select using (true);

-- 2. Lectura pública únicamente de integrantes activos (la papelera sigue restringida a admin/editor)
drop policy if exists "persons_select" on public.persons;
create policy "persons_select" on public.persons
  for select using (deleted_at is null or public.current_user_role() in ('admin', 'editor'));

-- 3. Lectura pública de relaciones familiares (la escritura sigue restringida a admin/editor)
drop policy if exists "pcr_select" on public.parent_child_relations;
create policy "pcr_select" on public.parent_child_relations
  for select using (true);

drop policy if exists "unions_select" on public.unions;
create policy "unions_select" on public.unions
  for select using (true);

drop policy if exists "siblings_select" on public.sibling_relations;
create policy "siblings_select" on public.sibling_relations
  for select using (true);

-- 4. Lectura pública de historias activas (la papelera sigue restringida a admin/editor)
drop policy if exists "stories_select" on public.stories;
create policy "stories_select" on public.stories
  for select using (deleted_at is null or public.current_user_role() in ('admin', 'editor'));

drop policy if exists "story_members_select" on public.story_members;
create policy "story_members_select" on public.story_members
  for select using (true);

-- 5. Lectura pública de fotografías y documentos activos (la papelera sigue restringida a admin/editor)
drop policy if exists "media_select" on public.media_assets;
create policy "media_select" on public.media_assets
  for select using (deleted_at is null or public.current_user_role() in ('admin', 'editor'));

drop policy if exists "media_members_select" on public.media_members;
create policy "media_members_select" on public.media_members
  for select using (true);

-- 6. Lectura pública en Storage para el bucket family-media (subida, edición y borrado siguen restringidos)
drop policy if exists "family_media_read" on storage.objects;
create policy "family_media_read" on storage.objects
  for select using (
    bucket_id = 'family-media'
  );
