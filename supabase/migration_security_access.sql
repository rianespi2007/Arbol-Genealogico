-- ============================================================================
-- MIGRACIÓN: SEGURIDAD DE ACCESO, DOMINIOS PERMITIDOS, PIN, APROBACIÓN Y AUDITORÍA
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase existente.
-- ============================================================================

-- 1. Ampliar configuración familiar con dominios permitidos y tiempo de inactividad
alter table public.family_settings
  add column if not exists allowed_email_domains text[] not null default array[
    'gmail.com', 'googlemail.com',
    'outlook.com', 'outlook.es',
    'hotmail.com', 'hotmail.es',
    'live.com', 'msn.com',
    'yahoo.com', 'yahoo.es',
    'icloud.com', 'me.com',
    'proton.me', 'protonmail.com'
  ];

alter table public.family_settings
  add column if not exists session_idle_minutes integer not null default 30;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'family_settings_idle_minutes_check'
  ) then
    alter table public.family_settings
      add constraint family_settings_idle_minutes_check
      check (session_idle_minutes >= 5 and session_idle_minutes <= 480);
  end if;
end $$;

-- 2. Ampliar perfiles con flujo de aprobación administrativa
alter table public.profiles
  add column if not exists approval_status text not null default 'approved';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_approval_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_approval_status_check
      check (approval_status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

alter table public.profiles
  add column if not exists approved_by uuid references auth.users(id) on delete set null;

alter table public.profiles
  add column if not exists approved_at timestamptz;

-- Actualizar trigger de alta automática para respetar aprobación pendiente en nuevos usuarios posteriores al primer admin
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_profiles boolean;
  assigned_role text;
  configured_default text;
  initial_approval text;
  initial_active boolean;
begin
  select exists(select 1 from public.profiles) into has_profiles;
  if not has_profiles then
    assigned_role := 'admin';
    initial_approval := 'approved';
    initial_active := true;
  else
    select default_signup_role into configured_default from public.family_settings where id = 1;
    assigned_role := coalesce(configured_default, 'editor');
    initial_approval := 'pending';
    initial_active := false;
  end if;

  insert into public.profiles (id, email, full_name, role, is_active, approval_status)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'Familiar'), '@', 1)),
    assigned_role,
    initial_active,
    initial_approval
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- 3. Tabla de solicitudes de registro con verificación por PIN y token de aprobación
create table if not exists public.registration_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null,
  pin_hash text not null,
  pin_salt text not null,
  pin_expires_at timestamptz not null,
  pin_attempts integer not null default 0,
  pin_locked_until timestamptz,
  pin_verified_at timestamptz,
  status text not null default 'awaiting_pin' check (
    status in ('awaiting_pin', 'pending_admin', 'approved', 'rejected')
  ),
  approval_token_hash text,
  approval_token_expires_at timestamptz,
  user_id uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text not null default '',
  request_ip text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reg_req_status on public.registration_requests (status, created_at desc);

drop trigger if exists trg_reg_requests_updated_at on public.registration_requests;
create trigger trg_reg_requests_updated_at
  before update on public.registration_requests
  for each row execute function public.touch_updated_at();

alter table public.registration_requests enable row level security;

-- Solo administradores pueden consultar solicitudes desde RLS; creación/verificación controlada desde el servidor
drop policy if exists "reg_requests_admin_select" on public.registration_requests;
create policy "reg_requests_admin_select" on public.registration_requests
  for select using (public.current_user_role() = 'admin');

drop policy if exists "reg_requests_admin_update" on public.registration_requests;
create policy "reg_requests_admin_update" on public.registration_requests
  for update using (public.current_user_role() = 'admin');

-- 4. Bitácora de auditoría de seguridad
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

alter table public.security_audit_logs enable row level security;

drop policy if exists "audit_logs_admin_select" on public.security_audit_logs;
create policy "audit_logs_admin_select" on public.security_audit_logs
  for select using (public.current_user_role() = 'admin');

-- 5. Permisos GRANT para service_role y authenticated
grant select, insert, update, delete on
  public.registration_requests,
  public.security_audit_logs
to service_role;

grant select, update on public.registration_requests to authenticated;
grant select on public.security_audit_logs to authenticated;
