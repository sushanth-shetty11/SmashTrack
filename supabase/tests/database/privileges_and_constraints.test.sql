-- Signed-out access, internal functions, and the constraints added in the schema review.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into public.groups (id, name) values ('b0000000-0000-0000-0000-0000000000c1', 'Constraint group');
insert into public.players (id, group_id, name) values ('11111111-1111-1111-1111-1111111111c1', 'b0000000-0000-0000-0000-0000000000c1', 'Amar');

-- One player per name (ignoring case and spaces) in a group.
select throws_ok(
  $$insert into public.players (group_id, name) values ('b0000000-0000-0000-0000-0000000000c1', ' amar ')$$,
  '23505', null, 'a duplicate player name in the same group is rejected');
select lives_ok(
  $$insert into public.groups (id, name) values ('b0000000-0000-0000-0000-0000000000c2', 'Other');
    insert into public.players (group_id, name) values ('b0000000-0000-0000-0000-0000000000c2', 'Amar')$$,
  'the same name is fine in a different group');

-- Court payments live in court_payments, not settlements.
select throws_ok(
  $$insert into public.settlements (group_id, from_player_id, to_player_id, amount_paise, settlement_type)
    values ('b0000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-1111111111c1', gen_random_uuid(), 100, 'court')$$,
  '23514', null, 'a "court" settlement type is rejected');

set local role anon;
select throws_ok($$select * from public.players$$, '42501', null, 'signed-out visitors cannot read players');
select throws_ok($$select * from public.sessions$$, '42501', null, 'signed-out visitors cannot read sessions');
select throws_ok($$select public.refresh_court_shares(gen_random_uuid())$$, '42501', null, 'signed-out visitors cannot run maintenance functions');
select lives_ok($$select public.get_session_summary_by_code('NOSUCHCD')$$, 'signed-out visitors can look up a shared summary by code');

set local role authenticated;
select throws_ok($$select public.refresh_court_shares(gen_random_uuid())$$, '42501', null, 'signed-in users cannot run maintenance functions directly');

select * from finish();
rollback;
