-- Auto-provision personal workspaces on first sign-in and support public read-only session summaries via code.

alter table public.sessions
  add column if not exists summary_code text;

update public.sessions
set summary_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where summary_code is null;

alter table public.sessions
  alter column summary_code set default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  alter column summary_code set not null;

create unique index if not exists sessions_summary_code_key on public.sessions(summary_code);

create or replace function public.ensure_user_workspace(p_default_name text default null)
returns table (
  id uuid,
  name text,
  invite_code text,
  role public.group_role,
  created_at timestamptz
)
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  workspace_name text := coalesce(nullif(trim(p_default_name), ''), 'My SmashTrack');
  created_group public.groups%rowtype;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  -- Serialize first-login provisioning per user so concurrent requests do not create duplicate workspaces.
  perform pg_advisory_xact_lock(hashtext(current_user_id::text));

  if exists (select 1 from public.group_members gm where gm.user_id = current_user_id) then
    return query
    select
      g.id,
      g.name,
      g.invite_code,
      gm.role,
      g.created_at
    from public.group_members gm
    join public.groups g on g.id = gm.group_id
    where gm.user_id = current_user_id
    order by gm.created_at asc
    limit 1;
    return;
  end if;

  insert into public.groups (name)
  values (left(workspace_name, 80))
  returning * into created_group;

  insert into public.group_members (group_id, user_id, role)
  values (created_group.id, current_user_id, 'organizer'::public.group_role);

  return query
  select
    created_group.id,
    created_group.name,
    created_group.invite_code,
    'organizer'::public.group_role,
    created_group.created_at;
end;
$$;

create or replace function public.get_session_summary_by_code(p_code text)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  normalized_code text := upper(trim(coalesce(p_code, '')));
  target_session public.sessions%rowtype;
  attendee_ids uuid[];
  session_payload jsonb;
  players_payload jsonb;
  matches_payload jsonb;
begin
  if normalized_code = '' then
    return null;
  end if;

  select * into target_session
  from public.sessions s
  where upper(s.summary_code) = normalized_code
  limit 1;

  if target_session.id is null then
    return null;
  end if;

  select coalesce(array_agg(sp.player_id order by sp.created_at asc), '{}'::uuid[])
  into attendee_ids
  from public.session_players sp
  where sp.session_id = target_session.id;

  if not (target_session.booked_by_player_id = any(attendee_ids)) then
    attendee_ids := array_prepend(target_session.booked_by_player_id, attendee_ids);
  end if;

  session_payload := jsonb_build_object(
    'id', target_session.id,
    'name', target_session.name,
    'sessionDate', to_char(target_session.session_date, 'YYYY-MM-DD'),
    'startTime', to_char(target_session.start_time, 'HH24:MI'),
    'endTime', to_char(target_session.end_time, 'HH24:MI'),
    'courtCostPaise', target_session.court_cost_paise,
    'bookedByPlayerId', target_session.booked_by_player_id,
    'defaultBetPaise', target_session.default_bet_paise,
    'status', target_session.status,
    'playersConfirmed', target_session.players_confirmed,
    'workflowStep', target_session.workflow_step,
    'summaryCode', target_session.summary_code,
    'playerIds', coalesce(to_jsonb(attendee_ids), '[]'::jsonb),
    'draftTeamAPlayerIds', '[]'::jsonb,
    'draftTeamBPlayerIds', '[]'::jsonb,
    'draftBettingPairs', '[]'::jsonb,
    'courtPayments', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', cp.id,
          'fromPlayerId', cp.from_player_id,
          'toPlayerId', cp.to_player_id,
          'amountPaise', cp.amount_paise,
          'createdAt', cp.created_at
        )
        order by cp.created_at asc
      )
      from public.court_payments cp
      where cp.session_id = target_session.id
    ), '[]'::jsonb),
    'createdAt', target_session.created_at
  );

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'skillRating', p.skill_rating,
      'isActive', p.is_active,
      'createdAt', p.created_at
    )
    order by p.name asc
  ), '[]'::jsonb)
  into players_payload
  from public.players p
  where p.group_id = target_session.group_id
    and (
      p.id = any(attendee_ids)
      or exists (
        select 1
        from public.match_players mp
        join public.matches m on m.id = mp.match_id
        where m.session_id = target_session.id and mp.player_id = p.id
      )
    );

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'sessionId', m.session_id,
      'matchNumber', m.match_number,
      'teamAPlayerIds', coalesce((
        select jsonb_agg(mp.player_id order by mp.created_at asc)
        from public.match_players mp
        where mp.match_id = m.id and mp.team = 'A'
      ), '[]'::jsonb),
      'teamBPlayerIds', coalesce((
        select jsonb_agg(mp.player_id order by mp.created_at asc)
        from public.match_players mp
        where mp.match_id = m.id and mp.team = 'B'
      ), '[]'::jsonb),
      'bettingPairs', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', bp.id,
            'playerAId', bp.player_a_id,
            'playerBId', bp.player_b_id,
            'amountPaise', bp.bet_amount_paise
          )
          order by bp.pairing_number asc
        )
        from public.betting_pairs bp
        where bp.match_id = m.id
      ), '[]'::jsonb),
      'winningTeam', m.winning_team,
      'status', m.status,
      'createdAt', m.created_at,
      'updatedAt', m.updated_at
    )
    order by m.match_number asc
  ), '[]'::jsonb)
  into matches_payload
  from public.matches m
  where m.session_id = target_session.id;

  return jsonb_build_object(
    'session', session_payload,
    'players', players_payload,
    'matches', matches_payload
  );
end;
$$;

revoke all on function public.ensure_user_workspace(text) from public;
grant execute on function public.ensure_user_workspace(text) to authenticated;

revoke all on function public.get_session_summary_by_code(text) from public;
grant execute on function public.get_session_summary_by_code(text) to anon, authenticated;
