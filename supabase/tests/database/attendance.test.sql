-- A player can leave a live session until they have played a match in it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.groups (id, name) values ('b0000000-0000-0000-0000-0000000000d1', 'Attendance group');
insert into public.players (id, group_id, name) values
  ('11111111-1111-1111-1111-1111111111d1', 'b0000000-0000-0000-0000-0000000000d1', 'Booker'),
  ('11111111-1111-1111-1111-1111111111d2', 'b0000000-0000-0000-0000-0000000000d1', 'Idle'),
  ('11111111-1111-1111-1111-1111111111d3', 'b0000000-0000-0000-0000-0000000000d1', 'Played');
insert into public.sessions (id, group_id, name, session_date, start_time, end_time, court_cost_paise, booked_by_player_id, status)
values ('c0000000-0000-0000-0000-0000000000d1', 'b0000000-0000-0000-0000-0000000000d1', 'Live', current_date, '19:00', '21:00', 60000,
        '11111111-1111-1111-1111-1111111111d1', 'active');
insert into public.session_players (group_id, session_id, player_id) values
  ('b0000000-0000-0000-0000-0000000000d1', 'c0000000-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-1111111111d2'),
  ('b0000000-0000-0000-0000-0000000000d1', 'c0000000-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-1111111111d3')
on conflict do nothing;
insert into public.matches (id, group_id, session_id, match_number, status)
values ('d0000000-0000-0000-0000-0000000000d1', 'b0000000-0000-0000-0000-0000000000d1', 'c0000000-0000-0000-0000-0000000000d1', 1, 'in_progress');
insert into public.match_players (group_id, match_id, player_id, team)
values ('b0000000-0000-0000-0000-0000000000d1', 'd0000000-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-1111111111d3', 'A');

select lives_ok(
  $$delete from public.session_players where player_id = '11111111-1111-1111-1111-1111111111d2' and session_id = 'c0000000-0000-0000-0000-0000000000d1'$$,
  'a player who has not played can leave a live session');
select throws_ok(
  $$delete from public.session_players where player_id = '11111111-1111-1111-1111-1111111111d3' and session_id = 'c0000000-0000-0000-0000-0000000000d1'$$,
  'P0001', null, 'a player who has played cannot leave');
select throws_ok(
  $$delete from public.session_players where player_id = '11111111-1111-1111-1111-1111111111d1' and session_id = 'c0000000-0000-0000-0000-0000000000d1'$$,
  'P0001', null, 'the booker cannot leave');

update public.sessions set status = 'completed' where id = 'c0000000-0000-0000-0000-0000000000d1';
select throws_ok(
  $$delete from public.session_players where player_id = '11111111-1111-1111-1111-1111111111d3' and session_id = 'c0000000-0000-0000-0000-0000000000d1'$$,
  'P0001', null, 'nobody can leave a closed session');

select * from finish();
rollback;
