-- M0 foundation: roles, profiles, projects, audit log, RLS.
-- Roles mirror packages/core/src/roles.ts.

create type public.app_role as enum ('owner','architect','engineer','site_manager','foreman','admin');
create type public.item_status as enum ('draft','provisional','approved','superseded');
create type public.app_language as enum ('en','so','sw');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role public.app_role not null default 'foreman',   -- least privilege until an Admin assigns a role
  language public.app_language not null default 'en',
  created_at timestamptz not null default now()
);

create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country text not null,
  city text not null,
  site_coordinates jsonb,
  climate_zone text,
  seismic_zone text,
  standard_set_id text,
  config_version text,
  status public.item_status not null default 'draft',
  approved_by uuid references auth.users(id),
  approved_on timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  action text not null check (action in ('create','update','approve','delete')),
  table_name text not null,
  record_id text not null,
  config_version text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- New auth user -> profile
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only an Admin may change a role.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null for SQL editor / service-role calls: lets the first Admin be bootstrapped.
  if auth.uid() is not null and new.role is distinct from old.role and coalesce(public.current_app_role() = 'admin', false) = false then
    raise exception 'Only an Admin can change roles';
  end if;
  return new;
end $$;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Spec section 2: only an Engineer may set Approved; approval records who and when.
create or replace function public.guard_project_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    if coalesce(public.current_app_role() = 'engineer', false) = false then
      raise exception 'Only an Engineer can approve';
    end if;
    new.approved_by := auth.uid();
    new.approved_on := now();
  end if;
  return new;
end $$;
create trigger guard_project_status before insert or update on public.projects
  for each row execute function public.guard_project_status();

-- Audit every create / update / approval with user, time and config version.
create or replace function public.audit_project() returns trigger
language plpgsql security definer set search_path = public as $$
declare act text;
begin
  if tg_op = 'INSERT' then act := 'create';
  elsif new.status = 'approved' and old.status is distinct from 'approved' then act := 'approve';
  else act := 'update'; end if;
  insert into public.audit_log (user_id, action, table_name, record_id, config_version, details)
  values (auth.uid(), act, tg_table_name, new.id::text, new.config_version, to_jsonb(new));
  return new;
end $$;
create trigger audit_project after insert or update on public.projects
  for each row execute function public.audit_project();

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.audit_log enable row level security;

-- profiles
create policy profiles_select on public.profiles for select
  using (id = auth.uid() or public.current_app_role() = 'admin');
create policy profiles_update_self on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());       -- role change blocked by trigger
create policy profiles_update_admin on public.profiles for update
  using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');

-- projects: foreman has no direct access in M0 (task-scoped access arrives with M2)
create policy projects_select on public.projects for select
  using (public.current_app_role() in ('owner','architect','engineer','site_manager','admin'));
create policy projects_insert on public.projects for insert
  with check (public.current_app_role() in ('owner','architect','engineer','admin'));
create policy projects_update on public.projects for update
  using (public.current_app_role() in ('architect','engineer','admin'))
  with check (public.current_app_role() in ('architect','engineer','admin'));

-- audit_log: append via triggers only; readable by Engineer and Admin; no update/delete policy exists.
create policy audit_select on public.audit_log for select
  using (public.current_app_role() in ('engineer','admin'));

revoke update, delete on public.audit_log from anon, authenticated;
