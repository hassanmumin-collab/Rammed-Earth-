-- Minimal mix_designs so the M0 access rules are enforceable and testable
-- ("Foreman sees only Approved mixes", "only Engineer approves"). M1 adds blend, stabiliser, batch recipe etc.

create table public.mix_designs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  version int not null default 1,
  status public.item_status not null default 'draft',
  approved_by uuid references auth.users(id),
  approved_on timestamptz,
  config_version text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (project_id, version)
);

alter table public.mix_designs enable row level security;

-- Foreman (and any non-staff) can read approved mixes only; staff roles read all statuses.
create policy mix_select_staff on public.mix_designs for select
  using (public.current_app_role() in ('owner','architect','engineer','site_manager','admin'));
create policy mix_select_foreman on public.mix_designs for select
  using (public.current_app_role() = 'foreman' and status = 'approved');
create policy mix_insert on public.mix_designs for insert
  with check (public.current_app_role() in ('engineer','admin'));
create policy mix_update on public.mix_designs for update
  using (public.current_app_role() in ('engineer','admin'))
  with check (public.current_app_role() in ('engineer','admin'));

-- Same approval guard and audit trigger as projects.
create trigger guard_mix_status before insert or update on public.mix_designs
  for each row execute function public.guard_project_status();
create trigger audit_mix after insert or update on public.mix_designs
  for each row execute function public.audit_project();
