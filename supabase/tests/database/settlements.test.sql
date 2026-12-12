-- create_settlement(): balance limits, idempotency, validation and permissions.
-- Scenario: A books the court (Rs 300, three players -> Rs 100 each) and wins a Rs 50 bet against B.
--   B owes A: Rs 50 betting, Rs 150 combined.   C owes A: Rs 100 combined.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'settle@test.test', 'x', now(), now(), now(), '{}', '{}'),
       ('a0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@test.test', 'x', now(), now(), now(), '{}', '{}');

insert into public.groups (id, name) values ('b0000000-0000-0000-0000-0000000000b1', 'Settle group');
insert into public.group_members (group_id, user_id, role)
values ('b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1', 'organizer');
insert into public.players (id, group_id, name) values
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-0000000000b1', 'Amar'),
  ('22222222-2222-2222-2222-222222222222', 'b0000000-0000-0000-0000-0000000000b1', 'Bala'),
  ('33333333-3333-3333-3333-333333333333', 'b0000000-0000-0000-0000-0000000000b1', 'Chen');
insert into public.sessions (id, group_id, name, session_date, start_time, end_time, court_cost_paise, booked_by_player_id, default_bet_paise, status, players_confirmed)
values ('44444444-4444-4444-4444-444444444444', 'b0000000-0000-0000-0000-0000000000b1', 'Session', '2026-12-12', '18:00', '19:00', 30000, '11111111-1111-1111-1111-111111111111', 5000, 'active', true);
insert into public.session_players (group_id, session_id, player_id) values
  ('b0000000-0000-0000-0000-0000000000b1', '44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222'),
  ('b0000000-0000-0000-0000-0000000000b1', '44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333')
on conflict do nothing;

-- Record the match as the organizer so save_match_result's permission check passes.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select public.save_match_result(
  'b0000000-0000-0000-0000-0000000000b1', '55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 1,
  array['11111111-1111-1111-1111-111111111111']::uuid[], array['22222222-2222-2222-2222-222222222222']::uuid[],
  jsonb_build_array(jsonb_build_object('id', '66666666-6666-6666-6666-666666666666',
    'player_a_id', '11111111-1111-1111-1111-111111111111', 'player_b_id', '22222222-2222-2222-2222-222222222222', 'amount_paise', 5000)),
  'completed', 'A');

set local role authenticated;

select is((select array_agg(court_share_paise order by player_id) from public.session_players where session_id = '44444444-4444-4444-4444-444444444444'),
  array[10000, 10000, 10000]::bigint[], 'court is split evenly three ways');

-- get_player_balances: the server's single balance source (A is owed; B and C owe)
select is(
  (select array_agg(balance_paise order by player_id) from public.get_player_balances('b0000000-0000-0000-0000-0000000000b1', '44444444-4444-4444-4444-444444444444', 'betting')),
  array[5000, -5000]::bigint[], 'betting balances: A is owed 50, B owes 50 (C has none)');
select is(
  (select array_agg(balance_paise order by player_id) from public.get_player_balances('b0000000-0000-0000-0000-0000000000b1', '44444444-4444-4444-4444-444444444444', 'combined')),
  array[25000, -15000, -10000]::bigint[], 'combined balances include unpaid court shares');
select throws_ok(
  $$select * from public.get_player_balances('b0000000-0000-0000-0000-0000000000b1', null, 'nonsense')$$,
  '22023', null, 'an unknown balance type is rejected');

-- Betting limit
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), '44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 5001, 'betting')$$,
  'SM409', null, 'betting settlement above the owed amount is rejected');
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), '44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 15001, 'combined')$$,
  'SM409', null, 'combined settlement above betting plus court share is rejected');

-- Exact amount and idempotent retry
select is(
  (public.create_settlement('b0000000-0000-0000-0000-0000000000b1', '77777777-7777-7777-7777-777777777777', '44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 5000, 'betting')).amount_paise,
  5000::bigint, 'exact betting amount is accepted');
select is(
  (public.create_settlement('b0000000-0000-0000-0000-0000000000b1', '77777777-7777-7777-7777-777777777777', '44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 5000, 'betting')).id,
  '77777777-7777-7777-7777-777777777777'::uuid, 'retrying the same id returns the existing settlement');
select is((select count(*)::int from public.settlements where group_id = 'b0000000-0000-0000-0000-0000000000b1'), 1, 'a retried request stores only one row');

-- Court share through combined settlements
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), '44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 10001, 'combined')$$,
  'SM409', null, 'combined settlement above the court share is rejected');
select is(
  (public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), '44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 10000, 'combined')).amount_paise,
  10000::bigint, 'exact court share is accepted');

-- Direction and validation
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), '44444444-4444-4444-4444-444444444444', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 100, 'betting')$$,
  'SM409', null, 'paying in the wrong direction is rejected');
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), null, '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 100, 'betting')$$,
  '22023', null, 'paying yourself is rejected');
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), null, '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 0, 'betting')$$,
  '22023', null, 'a zero amount is rejected');
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), null, '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 100, 'court')$$,
  '22023', null, 'an unsupported settlement type is rejected');

-- Cross-session: the already-settled betting balance leaves nothing more to pay
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), null, '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 1, 'betting')$$,
  'SM409', null, 'nothing more can be settled once the bet is paid');

-- Permission
reset role;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select public.create_settlement('b0000000-0000-0000-0000-0000000000b1', gen_random_uuid(), null, '33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 100, 'combined')$$,
  '42501', null, 'a non-member cannot record settlements');

select * from finish();
rollback;
