-- Row-level security: tenants are isolated, and roles are enforced.
--   organizer: full control      recorder: record matches/payments, no membership control
--   viewer:    read only         outsider:  sees nothing in the group
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Fixtures (as superuser, bypassing RLS)
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.email, 'x', now(), now(), now(), '{}', '{}'
from (values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'org@rls.test'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'rec@rls.test'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'view@rls.test'),
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'out@rls.test')
) as u(id, email);

insert into public.groups (id, name) values
  ('b0000000-0000-0000-0000-000000000001', 'Group One'),
  ('b0000000-0000-0000-0000-000000000002', 'Group Two');
insert into public.group_members (group_id, user_id, role) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'organizer'),
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'recorder'),
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'viewer'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000004', 'organizer');
insert into public.players (id, group_id, name) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Ravi One'),
  ('c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'Sana One');
insert into public.sessions (id, group_id, name, session_date, start_time, end_time, court_cost_paise, booked_by_player_id, status)
values ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Secret session', '2026-12-12', '18:00', '19:00', 30000, 'c0000000-0000-0000-0000-000000000001', 'active');

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.rows_changed(q text) returns int language plpgsql as $$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on all functions in schema pg_temp to public;

-- ===== Outsider (organizer of another group) =====
select pg_temp.act_as('a0000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.players where group_id = 'b0000000-0000-0000-0000-000000000001'), 0, 'outsider cannot read another group''s players');
select is((select count(*)::int from public.sessions where group_id = 'b0000000-0000-0000-0000-000000000001'), 0, 'outsider cannot read another group''s sessions');
select is((select count(*)::int from public.group_members where group_id = 'b0000000-0000-0000-0000-000000000001'), 0, 'outsider cannot read another group''s members');
select throws_ok(
  $$insert into public.players (group_id, name) values ('b0000000-0000-0000-0000-000000000001', 'Intruder')$$,
  '42501', null, 'outsider cannot add players to another group');
select is(pg_temp.rows_changed($$update public.sessions set name = 'hacked' where group_id = 'b0000000-0000-0000-0000-000000000001'$$), 0, 'outsider cannot update another group''s sessions');
select is(pg_temp.rows_changed($$delete from public.players where group_id = 'b0000000-0000-0000-0000-000000000001'$$), 0, 'outsider cannot delete another group''s players');
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-000000000001', gen_random_uuid(), null, 'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 100, 'betting')$$,
  '42501', null, 'outsider cannot record settlements for another group');
select throws_ok(
  $$insert into public.group_members (group_id, user_id, role) values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', 'organizer')$$,
  '42501', null, 'outsider cannot add themselves to another group');

-- ===== Viewer: read only =====
select pg_temp.act_as('a0000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.players where group_id = 'b0000000-0000-0000-0000-000000000001'), 2, 'viewer can read group players');
select throws_ok(
  $$insert into public.players (group_id, name) values ('b0000000-0000-0000-0000-000000000001', 'Viewer Add')$$,
  '42501', null, 'viewer cannot add players');
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-000000000001', gen_random_uuid(), null, 'c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 100, 'betting')$$,
  '42501', null, 'viewer cannot record settlements');

-- ===== Recorder: can record, cannot control membership =====
select pg_temp.act_as('a0000000-0000-0000-0000-000000000002');
select lives_ok(
  $$insert into public.players (group_id, name) values ('b0000000-0000-0000-0000-000000000001', 'Recorder Add')$$,
  'recorder can add players');
select is(pg_temp.rows_changed($$update public.group_members set role = 'organizer' where user_id = 'a0000000-0000-0000-0000-000000000002'$$), 0, 'recorder cannot promote themselves to organizer');
select throws_ok(
  $$insert into public.group_members (group_id, user_id, role) values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', 'organizer')$$,
  '42501', null, 'recorder cannot add members');
select is(pg_temp.rows_changed($$update public.groups set name = 'Renamed' where id = 'b0000000-0000-0000-0000-000000000001'$$), 0, 'recorder cannot rename the group');

-- ===== Organizer =====
select pg_temp.act_as('a0000000-0000-0000-0000-000000000001');
select is(pg_temp.rows_changed($$update public.groups set name = 'Renamed' where id = 'b0000000-0000-0000-0000-000000000001'$$), 1, 'organizer can rename the group');

select * from finish();
rollback;
