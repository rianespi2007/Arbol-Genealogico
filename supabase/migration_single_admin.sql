-- ============================================================================
-- MIGRACIÓN: MODO PÚBLICO DE SOLO LECTURA + ADMINISTRADOR ÚNICO
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase existente.
-- ============================================================================

-- 1. Eliminar tabla obsoleta de solicitudes de registro con PIN (si existe)
drop trigger if exists trg_reg_requests_updated_at on public.registration_requests;
drop policy if exists "reg_requests_admin_select" on public.registration_requests;
drop policy if exists "reg_requests_admin_update" on public.registration_requests;
drop table if exists public.registration_requests;

-- 2. Asegurar que no existan perfiles secundarios activos (solo rol admin permanece activo)
update public.profiles
set is_active = false,
    approval_status = 'rejected'
where role <> 'admin';

-- 3. Endurecer el trigger de nuevos usuarios: solo el primer perfil puede ser admin;
--    cualquier otro registro directo queda bloqueado por defecto.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_profiles boolean;
begin
  select exists(select 1 from public.profiles) into has_profiles;

  if not has_profiles then
    insert into public.profiles (id, email, full_name, role, is_active, approval_status)
    values (
      new.id,
      lower(coalesce(new.email, '')),
      coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'Administrador'), '@', 1)),
      'admin',
      true,
      'approved'
    )
    on conflict (id) do nothing;
  else
    insert into public.profiles (id, email, full_name, role, is_active, approval_status)
    values (
      new.id,
      lower(coalesce(new.email, '')),
      coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'Visitante'), '@', 1)),
      'viewer',
      false,
      'rejected'
    )
    on conflict (id) do nothing;
  end if;

  return new;
end;
$$;

-- 4. Endurecer RLS de profiles (evitar auto-creación o auto-escalamiento de rol)
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated" on public.profiles
  for select using (auth.uid() = id or public.current_user_role() = 'admin');

drop policy if exists "profiles_insert_self" on public.profiles;
drop policy if exists "profiles_insert_admin" on public.profiles;
create policy "profiles_insert_admin" on public.profiles
  for insert with check (public.current_user_role() = 'admin');

drop policy if exists "profiles_update_admin_or_self" on public.profiles;
drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "profiles_delete_admin" on public.profiles;
create policy "profiles_delete_admin" on public.profiles
  for delete using (public.current_user_role() = 'admin');

-- 5. Políticas de lectura pública y escritura exclusiva para el administrador
drop policy if exists "settings_select_active" on public.family_settings;
create policy "settings_select_active" on public.family_settings
  for select using (true);

drop policy if exists "settings_update_admin" on public.family_settings;
create policy "settings_update_admin" on public.family_settings
  for update using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "persons_select" on public.persons;
create policy "persons_select" on public.persons
  for select using (deleted_at is null or public.current_user_role() = 'admin');
drop policy if exists "persons_insert" on public.persons;
create policy "persons_insert" on public.persons
  for insert with check (public.current_user_role() = 'admin');
drop policy if exists "persons_update" on public.persons;
create policy "persons_update" on public.persons
  for update using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');
drop policy if exists "persons_delete" on public.persons;
create policy "persons_delete" on public.persons
  for delete using (public.current_user_role() = 'admin');

drop policy if exists "pcr_select" on public.parent_child_relations;
create policy "pcr_select" on public.parent_child_relations
  for select using (true);
drop policy if exists "pcr_write" on public.parent_child_relations;
create policy "pcr_write" on public.parent_child_relations
  for all using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "unions_select" on public.unions;
create policy "unions_select" on public.unions
  for select using (true);
drop policy if exists "unions_write" on public.unions;
create policy "unions_write" on public.unions
  for all using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "siblings_select" on public.sibling_relations;
create policy "siblings_select" on public.sibling_relations
  for select using (true);
drop policy if exists "siblings_write" on public.sibling_relations;
create policy "siblings_write" on public.sibling_relations
  for all using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "stories_select" on public.stories;
create policy "stories_select" on public.stories
  for select using (deleted_at is null or public.current_user_role() = 'admin');
drop policy if exists "stories_insert" on public.stories;
create policy "stories_insert" on public.stories
  for insert with check (public.current_user_role() = 'admin');
drop policy if exists "stories_update" on public.stories;
create policy "stories_update" on public.stories
  for update using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');
drop policy if exists "stories_delete" on public.stories;
create policy "stories_delete" on public.stories
  for delete using (public.current_user_role() = 'admin');

drop policy if exists "story_members_select" on public.story_members;
create policy "story_members_select" on public.story_members
  for select using (true);
drop policy if exists "story_members_write" on public.story_members;
create policy "story_members_write" on public.story_members
  for all using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "media_select" on public.media_assets;
create policy "media_select" on public.media_assets
  for select using (deleted_at is null or public.current_user_role() = 'admin');
drop policy if exists "media_insert" on public.media_assets;
create policy "media_insert" on public.media_assets
  for insert with check (public.current_user_role() = 'admin');
drop policy if exists "media_update" on public.media_assets;
create policy "media_update" on public.media_assets
  for update using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');
drop policy if exists "media_delete" on public.media_assets;
create policy "media_delete" on public.media_assets
  for delete using (public.current_user_role() = 'admin');

drop policy if exists "media_members_select" on public.media_members;
create policy "media_members_select" on public.media_members
  for select using (true);
drop policy if exists "media_members_write" on public.media_members;
create policy "media_members_write" on public.media_members
  for all using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- 6. Storage: lectura pública de recuerdos y escritura exclusiva para admin
drop policy if exists "family_media_read" on storage.objects;
create policy "family_media_read" on storage.objects
  for select using (bucket_id = 'family-media');

drop policy if exists "family_media_insert" on storage.objects;
create policy "family_media_insert" on storage.objects
  for insert with check (
    bucket_id = 'family-media'
    and public.current_user_role() = 'admin'
  );

drop policy if exists "family_media_update" on storage.objects;
create policy "family_media_update" on storage.objects
  for update using (
    bucket_id = 'family-media'
    and public.current_user_role() = 'admin'
  );

drop policy if exists "family_media_delete" on storage.objects;
create policy "family_media_delete" on storage.objects
  for delete using (
    bucket_id = 'family-media'
    and public.current_user_role() = 'admin'
  );

-- 7. Verificación de auditoría para el administrador
drop policy if exists "audit_logs_admin_select" on public.security_audit_logs;
create policy "audit_logs_admin_select" on public.security_audit_logs
  for select using (public.current_user_role() = 'admin');
