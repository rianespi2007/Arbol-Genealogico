-- ============================================================================
-- ARCHIVO FAMILIAR — ESQUEMA COMPLETO PARA SUPABASE (POSTGRESQL + RLS + STORAGE)
-- Ejecuta este script completo en el SQL Editor de tu proyecto Supabase.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. PERFILES Y ROLES DE USUARIO
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'editor' check (role in ('admin', 'editor', 'viewer')),
  is_active boolean not null default true,
  approval_status text not null default 'approved' check (approval_status in ('pending', 'approved', 'rejected')),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. CONFIGURACIÓN GENERAL DEL ARCHIVO FAMILIAR
create table if not exists public.family_settings (
  id integer primary key default 1 check (id = 1),
  family_name text not null default 'Archivo Familiar',
  motto text not null default 'Preservando la memoria de nuestras generaciones',
  description text not null default 'Crónica viva de antepasados, descendientes, historias y memorias compartidas.',
  default_signup_role text not null default 'editor' check (default_signup_role in ('editor', 'viewer')),
  allowed_email_domains text[] not null default array[
    'gmail.com', 'googlemail.com',
    'outlook.com', 'outlook.es',
    'hotmail.com', 'hotmail.es',
    'live.com', 'msn.com',
    'yahoo.com', 'yahoo.es',
    'icloud.com', 'me.com',
    'proton.me', 'protonmail.com'
  ],
  session_idle_minutes integer not null default 30 check (session_idle_minutes >= 5 and session_idle_minutes <= 480),
  tree_layout jsonb not null default '{"positions":{},"edgePrefs":{}}'::jsonb,
  last_backup_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.family_settings (id)
values (1)
on conflict (id) do nothing;

-- 3. INTEGRANTES FAMILIARES
create table if not exists public.persons (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null default '',
  gender text check (gender in ('female', 'male', 'non_binary', 'unspecified') or gender is null),
  birth_date text,
  birth_place text,
  death_date text,
  death_place text,
  is_living boolean not null default true,
  avatar_url text,
  biography text not null default '',
  notes text not null default '',
  is_sample boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_persons_active on public.persons (deleted_at) where deleted_at is null;
create index if not exists idx_persons_name on public.persons (last_name, first_name);

-- 4. RELACIONES PADRE / MADRE -> HIJO/A
create table if not exists public.parent_child_relations (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.persons(id) on delete cascade,
  child_id uuid not null references public.persons(id) on delete cascade,
  relation_role text not null default 'parent' check (
    relation_role in ('father', 'mother', 'parent', 'adoptive_father', 'adoptive_mother', 'adoptive_parent')
  ),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  constraint parent_not_child check (parent_id <> child_id),
  constraint unique_parent_child unique (parent_id, child_id)
);

create index if not exists idx_pcr_parent on public.parent_child_relations (parent_id);
create index if not exists idx_pcr_child on public.parent_child_relations (child_id);

-- 5. PAREJAS, MATRIMONIOS Y UNIONES
create table if not exists public.unions (
  id uuid primary key default gen_random_uuid(),
  partner_a_id uuid not null references public.persons(id) on delete cascade,
  partner_b_id uuid not null references public.persons(id) on delete cascade,
  union_type text not null default 'marriage' check (union_type in ('marriage', 'partnership', 'other')),
  status text not null default 'active' check (status in ('active', 'ended', 'widowed')),
  start_date text,
  end_date text,
  location text,
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  constraint partners_distinct check (partner_a_id <> partner_b_id)
);

create unique index if not exists idx_unions_normalized_pair
  on public.unions (least(partner_a_id, partner_b_id), greatest(partner_a_id, partner_b_id), coalesce(start_date, ''));

-- 6. RELACIONES EXPLÍCITAS DE HERMANDAD (para cuando los padres son desconocidos)
create table if not exists public.sibling_relations (
  id uuid primary key default gen_random_uuid(),
  person_a_id uuid not null references public.persons(id) on delete cascade,
  person_b_id uuid not null references public.persons(id) on delete cascade,
  sibling_type text not null default 'full' check (sibling_type in ('full', 'half', 'adoptive', 'other')),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  constraint siblings_distinct check (person_a_id <> person_b_id)
);

create unique index if not exists idx_siblings_normalized_pair
  on public.sibling_relations (least(person_a_id, person_b_id), greatest(person_a_id, person_b_id));

-- 7. HISTORIA FAMILIAR, ANÉCDOTAS Y ACONTECIMIENTOS
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'history' check (
    category in ('ancestor_story', 'anecdote', 'milestone', 'special_date', 'document', 'history')
  ),
  event_date text,
  location text,
  summary text not null default '',
  content text not null default '',
  cover_url text,
  is_sample boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.story_members (
  story_id uuid not null references public.stories(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  primary key (story_id, person_id)
);

-- 8. GALERÍA FOTOGRÁFICA Y DOCUMENTOS HISTÓRICOS
create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  media_type text not null default 'photo' check (media_type in ('photo', 'document')),
  storage_path text,
  file_url text not null,
  mime_type text,
  captured_date text,
  location text,
  story_id uuid references public.stories(id) on delete set null,
  is_sample boolean not null default false,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.media_members (
  media_id uuid not null references public.media_assets(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  primary key (media_id, person_id)
);

-- 9. BITÁCORA DE AUDITORÍA DE SEGURIDAD
create table if not exists public.security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  target_email text,
  ip_address text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.security_audit_logs (created_at desc);
create index if not exists idx_audit_logs_event on public.security_audit_logs (event_type, created_at desc);

-- ============================================================================
-- FUNCIONES Y TRIGGERS DE INTEGRIDAD
-- ============================================================================

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_persons_updated_at on public.persons;
create trigger trg_persons_updated_at
  before update on public.persons
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_stories_updated_at on public.stories;
create trigger trg_stories_updated_at
  before update on public.stories
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_settings_updated_at on public.family_settings;
create trigger trg_settings_updated_at
  before update on public.family_settings
  for each row execute function public.touch_updated_at();

-- Prevención estricta de ciclos genealógicos en PostgreSQL
create or replace function public.prevent_genealogy_cycle()
returns trigger
language plpgsql
as $$
declare
  cycle_detected boolean;
begin
  if new.parent_id = new.child_id then
    raise exception 'Una persona no puede ser padre o madre de sí misma.';
  end if;

  with recursive ancestors as (
    select parent_id as ancestor_id
    from public.parent_child_relations
    where child_id = new.parent_id
    union
    select pcr.parent_id
    from public.parent_child_relations pcr
    inner join ancestors a on pcr.child_id = a.ancestor_id
  )
  select exists (
    select 1 from ancestors where ancestor_id = new.child_id
  ) into cycle_detected;

  if cycle_detected then
    raise exception 'No se permite crear un ciclo genealógico: un descendiente no puede ser antepasado de sí mismo.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_genealogy_cycle on public.parent_child_relations;
create trigger trg_prevent_genealogy_cycle
  before insert or update on public.parent_child_relations
  for each row execute function public.prevent_genealogy_cycle();

-- Creación automática de perfil al crear el administrador en Supabase Auth (primer usuario = admin)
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) Y POLÍTICAS POR ROL
-- ============================================================================

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid() and is_active = true
  limit 1;
$$;

alter table public.profiles enable row level security;
alter table public.family_settings enable row level security;
alter table public.persons enable row level security;
alter table public.parent_child_relations enable row level security;
alter table public.unions enable row level security;
alter table public.sibling_relations enable row level security;
alter table public.stories enable row level security;
alter table public.story_members enable row level security;
alter table public.media_assets enable row level security;
alter table public.media_members enable row level security;
alter table public.security_audit_logs enable row level security;

-- Permisos de nivel SQL requeridos además de RLS (proyectos recientes de Supabase)
grant usage on schema public to anon, authenticated, service_role;

grant select on
  public.family_settings,
  public.persons,
  public.parent_child_relations,
  public.unions,
  public.sibling_relations,
  public.stories,
  public.story_members,
  public.media_assets,
  public.media_members
to anon;

grant select, insert, update, delete on
  public.profiles,
  public.family_settings,
  public.persons,
  public.parent_child_relations,
  public.unions,
  public.sibling_relations,
  public.stories,
  public.story_members,
  public.media_assets,
  public.media_members
to authenticated, service_role;

grant select, insert, update, delete on
  public.security_audit_logs
to service_role;

grant select on public.security_audit_logs to authenticated;

grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.current_user_role() to anon, authenticated, service_role;

-- Políticas de auditoría
drop policy if exists "audit_logs_admin_select" on public.security_audit_logs;
create policy "audit_logs_admin_select" on public.security_audit_logs
  for select using (public.current_user_role() = 'admin');

-- Políticas de profiles (solo lectura propia/admin; escritura exclusiva admin)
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

-- Políticas de family_settings (lectura pública de identidad del archivo; edición solo admin)
drop policy if exists "settings_select_active" on public.family_settings;
create policy "settings_select_active" on public.family_settings
  for select using (true);

drop policy if exists "settings_update_admin" on public.family_settings;
create policy "settings_update_admin" on public.family_settings
  for update using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Políticas para entidades genealógicas (Lectura pública de registros activos; Papelera, escritura y borrado: solo admin)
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

-- ============================================================================
-- STORAGE BUCKET PARA FOTOGRAFÍAS Y DOCUMENTOS FAMILIARES
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('family-media', 'family-media', false)
on conflict (id) do nothing;

drop policy if exists "family_media_read" on storage.objects;
create policy "family_media_read" on storage.objects
  for select using (
    bucket_id = 'family-media'
  );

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
