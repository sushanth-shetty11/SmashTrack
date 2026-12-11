-- Remove legacy group-onboarding/member RPCs and unused match score columns,
-- add missing query indexes, and promote scheduled -> active atomically in save_match_result.

drop function if exists public.join_group_by_invite(text);
drop function if exists public.get_group_members(uuid);
drop function if exists public.update_group_member_role(uuid, uuid, public.group_role);
drop function if exists public.remove_group_member(uuid, uuid);
drop function if exists public.regenerate_group_invite_code(uuid);
drop function if exists public.is_group_organizer(uuid);

alter table public.matches
  drop column if exists score_team_a,
  drop column if exists score_team_b;

create index if not exists group_members_user_idx on public.group_members(user_id);
create index if not exists financial_transactions_session_idx on public.financial_transactions(group_id, session_id);

create or replace function public.save_match_result(
  p_group_id uuid,
  p_match_id uuid,
  p_session_id uuid,
  p_match_number integer,
  p_team_a uuid[],
  p_team_b uuid[],
  p_betting_pairs jsonb,
  p_status public.match_status,
  p_winning_team char(1)
)
returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  pair_item jsonb;
  pair_id uuid;
  player_a uuid;
  player_b uuid;
  amount bigint;
  pair_team_a uuid[];
  pair_team_b uuid[];
  session_state public.session_status;
  players_are_confirmed boolean;
begin
  if not public.can_manage_group(p_group_id) then
    raise exception 'Not authorized to record matches for this group';
  end if;

  if p_status not in ('in_progress', 'completed', 'abandoned')
    or (p_status = 'completed' and (p_winning_team is null or p_winning_team not in ('A', 'B')))
    or (p_status <> 'completed' and p_winning_team is not null)
    or coalesce(array_length(p_team_a, 1), 0) <> 2
    or coalesce(array_length(p_team_b, 1), 0) <> 2
    or (select count(distinct selected.player_id) from unnest(p_team_a || p_team_b) as selected(player_id)) <> 4
    or jsonb_typeof(p_betting_pairs) <> 'array'
    or jsonb_array_length(p_betting_pairs) <> 2 then
    raise exception 'A valid doubles match requires four unique players and two saved betting pairs; completed results also require a winner';
  end if;

  select status, players_confirmed into session_state, players_are_confirmed
  from public.sessions
  where group_id = p_group_id and id = p_session_id
  for update;

  if session_state is null or not players_are_confirmed then
    raise exception 'Confirm session attendance before starting a match';
  end if;

  if session_state in ('completed'::public.session_status, 'cancelled'::public.session_status)
    and not exists (
      select 1 from public.matches
      where group_id = p_group_id and id = p_match_id and session_id = p_session_id
    ) then
    raise exception 'Cannot start a match in a closed session';
  end if;

  -- Promote a confirmed scheduled session to active atomically in the same transaction.
  if session_state = 'scheduled'::public.session_status and p_status = 'in_progress'::public.match_status then
    update public.sessions
    set status = 'active'::public.session_status,
        updated_at = now()
    where group_id = p_group_id and id = p_session_id;
    session_state := 'active'::public.session_status;
  elsif session_state <> 'active'::public.session_status
    and not exists (
      select 1 from public.matches
      where group_id = p_group_id and id = p_match_id and session_id = p_session_id
    ) then
    raise exception 'Start the session before creating a match';
  end if;

  if exists (
    select selected.player_id from unnest(p_team_a || p_team_b) as selected(player_id)
    where not exists (
      select 1 from public.session_players sp
      where sp.group_id = p_group_id and sp.session_id = p_session_id and sp.player_id = selected.player_id
    )
  ) then
    raise exception 'All match players must be attending the session';
  end if;

  insert into public.matches (id, group_id, session_id, match_number, winning_team, status)
  values (p_match_id, p_group_id, p_session_id, p_match_number, p_winning_team, p_status)
  on conflict (group_id, id) do update set
    session_id = excluded.session_id,
    match_number = excluded.match_number,
    winning_team = excluded.winning_team,
    status = excluded.status,
    updated_at = now();

  delete from public.financial_transactions where group_id = p_group_id and match_id = p_match_id;
  delete from public.betting_pairs where group_id = p_group_id and match_id = p_match_id;
  delete from public.match_players where group_id = p_group_id and match_id = p_match_id;

  insert into public.match_players (group_id, match_id, player_id, team)
  select p_group_id, p_match_id, selected.player_id, 'A' from unnest(p_team_a) as selected(player_id);
  insert into public.match_players (group_id, match_id, player_id, team)
  select p_group_id, p_match_id, selected.player_id, 'B' from unnest(p_team_b) as selected(player_id);

  for pair_item in select value from jsonb_array_elements(p_betting_pairs)
  loop
    pair_id := coalesce((pair_item ->> 'id')::uuid, gen_random_uuid());
    player_a := (pair_item ->> 'player_a_id')::uuid;
    player_b := (pair_item ->> 'player_b_id')::uuid;
    amount := (pair_item ->> 'amount_paise')::bigint;
    if amount < 0 or player_a = player_b then
      raise exception 'Betting pair values are invalid';
    end if;
    insert into public.betting_pairs (id, group_id, match_id, pairing_number, player_a_id, player_b_id, bet_amount_paise)
    values (pair_id, p_group_id, p_match_id, (select count(*) + 1 from public.betting_pairs where match_id = p_match_id), player_a, player_b, amount);
  end loop;

  select array_agg(player_a_id order by player_a_id), array_agg(player_b_id order by player_b_id)
  into pair_team_a, pair_team_b
  from public.betting_pairs where group_id = p_group_id and match_id = p_match_id;
  if pair_team_a is distinct from (select array_agg(selected.player_id order by selected.player_id) from unnest(p_team_a) as selected(player_id))
    or pair_team_b is distinct from (select array_agg(selected.player_id order by selected.player_id) from unnest(p_team_b) as selected(player_id)) then
    raise exception 'Every player must appear exactly once in their side of the betting pairs';
  end if;

  if p_status = 'completed' then
    insert into public.financial_transactions (
      group_id, session_id, match_id, betting_pair_id, from_player_id, to_player_id, amount_paise
    )
    select
      p_group_id,
      p_session_id,
      p_match_id,
      bp.id,
      case when p_winning_team = 'A' then bp.player_b_id else bp.player_a_id end,
      case when p_winning_team = 'A' then bp.player_a_id else bp.player_b_id end,
      bp.bet_amount_paise
    from public.betting_pairs bp
    where bp.group_id = p_group_id and bp.match_id = p_match_id and bp.bet_amount_paise > 0;
  end if;

  if session_state = 'active'::public.session_status then
    update public.sessions
    set workflow_step = case when p_status = 'in_progress' then 'result' else 'next_match' end,
        updated_at = now()
    where group_id = p_group_id and id = p_session_id;
  end if;

  return p_match_id;
end;
$$;

notify pgrst, 'reload schema';
