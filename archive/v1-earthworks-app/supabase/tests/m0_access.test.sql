-- pgTAP: M0 access rules. Run with `supabase test db`. Everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- Users (profile rows are created by the on_auth_user_created trigger)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'engineer@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'architect@test.local'),
  ('00000000-0000-0000-0000-000000000001', 'owner@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'foreman@test.local'),
  ('00000000-0000-0000-0000-000000000003', 'sitemgr@test.local');
-- uid is null here (superuser), which the guard allows: bootstrap path
update public.profiles set role = 'admin'        where id = '00000000-0000-0000-0000-00000000000a';
update public.profiles set role = 'engineer'     where id = '00000000-0000-0000-0000-00000000000e';
update public.profiles set role = 'architect'    where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set role = 'owner'        where id = '00000000-0000-0000-0000-000000000001';
update public.profiles set role = 'site_manager' where id = '00000000-0000-0000-0000-000000000003';
-- foreman keeps the default role

select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-000000000002'), 'foreman',
  'new users default to foreman (least privilege)');

-- Seed as the engineer
reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
insert into public.projects (id, name, country, city, config_version, status)
  values ('10000000-0000-0000-0000-000000000001', 'P1', 'KE', 'Nairobi', '0.1.0', 'provisional');
insert into public.mix_designs (id, project_id, version, status, config_version) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1, 'draft', '0.1.0'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 2, 'provisional', '0.1.0'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 3, 'approved', '0.1.0');

-- 1. Foreman cannot read non-approved mixes
reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select results_eq('select status::text from public.mix_designs', $$values ('approved')$$,
  'foreman reads only the approved mix');
select is_empty($$select 1 from public.mix_designs where status in ('draft','provisional','superseded')$$,
  'foreman cannot read draft/provisional mixes');
select is_empty('select 1 from public.projects', 'foreman cannot read projects directly in M0');

reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
select is((select count(*)::int from public.mix_designs), 3, 'engineer reads all three mixes');

-- 2. Only an Engineer can set status to approved
reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select throws_ok($$update public.projects set status = 'approved' where id = '10000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Only an Engineer can approve', 'architect cannot approve a project');

reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok($$update public.projects set status = 'approved' where id = '10000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Only an Engineer can approve', 'admin cannot approve a project');
select throws_ok($$update public.mix_designs set status = 'approved' where id = '20000000-0000-0000-0000-000000000002'$$,
  'P0001', 'Only an Engineer can approve', 'admin cannot approve a mix');

reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$update public.projects set status = 'approved' where id = '10000000-0000-0000-0000-000000000001'$$,
  'owner update is silently filtered by RLS');

reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok($$update public.mix_designs set status = 'approved' where id = '20000000-0000-0000-0000-000000000002'$$,
  'foreman update is silently filtered by RLS');

reset role;
select is((select status::text from public.projects where id = '10000000-0000-0000-0000-000000000001'), 'provisional',
  'project still provisional after non-engineer attempts');
select is((select status::text from public.mix_designs where id = '20000000-0000-0000-0000-000000000002'), 'provisional',
  'mix still provisional after non-engineer attempts');

-- Engineer approves project and mix
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
select lives_ok($$update public.projects set status = 'approved' where id = '10000000-0000-0000-0000-000000000001'$$,
  'engineer approves the project');
select lives_ok($$update public.mix_designs set status = 'approved' where id = '20000000-0000-0000-0000-000000000002'$$,
  'engineer approves the mix');

reset role;
select ok((select approved_by = '00000000-0000-0000-0000-00000000000e' and approved_on is not null
           from public.projects where id = '10000000-0000-0000-0000-000000000001'),
  'approval stores who and when');

-- 3. Every approval writes an audit_log row (user, time, config version)
select is((select count(*)::int from public.audit_log where action = 'approve' and table_name = 'projects'
            and record_id = '10000000-0000-0000-0000-000000000001'
            and user_id = '00000000-0000-0000-0000-00000000000e' and config_version = '0.1.0' and created_at is not null), 1,
  'project approval is audited with user and config_version');
select is((select count(*)::int from public.audit_log where action = 'approve' and table_name = 'mix_designs'
            and record_id = '20000000-0000-0000-0000-000000000002'
            and user_id = '00000000-0000-0000-0000-00000000000e' and config_version = '0.1.0'), 1,
  'mix approval is audited with user and config_version');
select ok((select count(*) >= 1 from public.audit_log where action = 'create' and table_name = 'projects'),
  'project creation is audited');

-- audit_log is append-only and readable by engineer/admin only
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated"}';
select throws_ok('delete from public.audit_log', '42501', null, 'engineer cannot delete audit rows');
select throws_ok($$update public.audit_log set action = 'update'$$, '42501', null, 'engineer cannot edit audit rows');
reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is_empty('select 1 from public.audit_log', 'owner cannot read the audit log');

-- Role escalation is blocked
reset role;
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok($$update public.profiles set role = 'engineer' where id = '00000000-0000-0000-0000-000000000002'$$,
  'P0001', 'Only an Admin can change roles', 'foreman cannot promote themselves');

select * from finish();
rollback;
