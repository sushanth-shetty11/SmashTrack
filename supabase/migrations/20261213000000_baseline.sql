-- SmashTrack baseline schema. Replaces the earlier incremental migrations (no production data existed).
-- Regenerate with: supabase db dump --local -s public




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE TYPE "public"."group_role" AS ENUM (
    'organizer',
    'recorder',
    'viewer'
);


ALTER TYPE "public"."group_role" OWNER TO "postgres";


CREATE TYPE "public"."match_status" AS ENUM (
    'in_progress',
    'completed',
    'abandoned'
);


ALTER TYPE "public"."match_status" OWNER TO "postgres";


CREATE TYPE "public"."session_status" AS ENUM (
    'scheduled',
    'active',
    'completed',
    'cancelled'
);


ALTER TYPE "public"."session_status" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."add_booker_to_session"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  insert into public.session_players (group_id, session_id, player_id)
  values (new.group_id, new.id, new.booked_by_player_id)
  on conflict (session_id, player_id) do nothing;
  return new;
end;
$$;


ALTER FUNCTION "public"."add_booker_to_session"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."audit_financial_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  row_data jsonb;
  target_group_id uuid;
  target_id uuid;
begin
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  target_group_id := (row_data ->> 'group_id')::uuid;
  target_id := (row_data ->> 'id')::uuid;
  insert into public.audit_log (group_id, actor_id, table_name, record_id, action, before_data, after_data)
  values (
    target_group_id,
    auth.uid(),
    tg_table_name,
    target_id,
    lower(tg_op),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;


ALTER FUNCTION "public"."audit_financial_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_manage_group"("target_group_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
      and gm.role in ('organizer', 'recorder')
  );
$$;


ALTER FUNCTION "public"."can_manage_group"("target_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_view_group"("target_group_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id and gm.user_id = auth.uid()
  );
$$;


ALTER FUNCTION "public"."can_view_group"("target_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_group_with_owner"("p_name" "text") RETURNS TABLE("id" "uuid", "name" "text", "invite_code" "text", "role" "public"."group_role")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  trimmed_name text := trim(coalesce(p_name, ''));
  created_group public.groups%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if length(trimmed_name) < 1 or length(trimmed_name) > 80 then
    raise exception 'Group name must be between 1 and 80 characters';
  end if;

  insert into public.groups (name)
  values (trimmed_name)
  returning * into created_group;

  insert into public.group_members (group_id, user_id, role)
  values (created_group.id, auth.uid(), 'organizer'::public.group_role);

  return query
  select created_group.id, created_group.name, created_group.invite_code, 'organizer'::public.group_role;
end;
$$;


ALTER FUNCTION "public"."create_group_with_owner"("p_name" "text") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."settlements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "from_player_id" "uuid" NOT NULL,
    "to_player_id" "uuid" NOT NULL,
    "amount_paise" bigint NOT NULL,
    "settlement_type" "text" NOT NULL,
    "paid_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "settlements_amount_paise_check" CHECK (("amount_paise" > 0)),
    CONSTRAINT "settlements_check" CHECK (("from_player_id" <> "to_player_id")),
    CONSTRAINT "settlements_settlement_type_check" CHECK (("settlement_type" = ANY (ARRAY['betting'::"text", 'combined'::"text"])))
);


ALTER TABLE "public"."settlements" OWNER TO "postgres";


-- The one place balances are computed on the server. Positive = is owed money, negative = owes money.
--   betting:  winnings and losses from financial_transactions (scoped to p_session_id when given)
--   settled:  recorded settlements, only when not scoped to a session
--   court:    unpaid court shares, only for p_type = 'combined'. Uses session_players.court_share_paise, which
--             refresh_court_shares keeps in step with finance.splitCourtCost (booker counts; remainder to lowest ids).
CREATE OR REPLACE FUNCTION "public"."get_player_balances"("p_group_id" "uuid", "p_session_id" "uuid" DEFAULT NULL::"uuid", "p_type" "text" DEFAULT 'betting'::"text") RETURNS TABLE("player_id" "uuid", "balance_paise" bigint)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if not public.can_view_group(p_group_id) then
    raise exception 'You do not have access to this group.' using errcode = '42501';
  end if;
  if p_type not in ('betting', 'combined') then
    raise exception 'Invalid settlement type.' using errcode = '22023';
  end if;

  return query
  with betting as (
    select ft.from_player_id as pid, -ft.amount_paise as amt
    from public.financial_transactions ft
    where ft.group_id = p_group_id and (p_session_id is null or ft.session_id = p_session_id)
    union all
    select ft.to_player_id, ft.amount_paise
    from public.financial_transactions ft
    where ft.group_id = p_group_id and (p_session_id is null or ft.session_id = p_session_id)
  ),
  settled as (
    select s.from_player_id as pid, s.amount_paise as amt
    from public.settlements s
    where p_session_id is null and s.group_id = p_group_id
      and s.settlement_type = any (case when p_type = 'combined' then array['betting', 'combined'] else array['betting'] end)
    union all
    select s.to_player_id, -s.amount_paise
    from public.settlements s
    where p_session_id is null and s.group_id = p_group_id
      and s.settlement_type = any (case when p_type = 'combined' then array['betting', 'combined'] else array['betting'] end)
  ),
  owed as (
    select se.booked_by_player_id as booker, sp.player_id as pid,
           greatest(
             0,
             sp.court_share_paise
             - coalesce((
                 select sum(cp.amount_paise)
                 from public.court_payments cp
                 where cp.group_id = p_group_id and cp.session_id = sp.session_id and cp.from_player_id = sp.player_id
               ), 0)
           ) as amt
    from public.sessions se
    join public.session_players sp on sp.session_id = se.id and sp.group_id = p_group_id
    where p_type = 'combined' and se.group_id = p_group_id and se.status <> 'cancelled'
      and (p_session_id is null or se.id = p_session_id)
      and sp.player_id <> se.booked_by_player_id
  ),
  court as (
    select o.pid, -o.amt as amt from owed o
    union all
    select o.booker, o.amt from owed o
  ),
  all_rows as (
    select * from betting
    union all select * from settled
    union all select * from court
  )
  select ar.pid, sum(ar.amt)::bigint
  from all_rows ar
  group by ar.pid;
end;
$$;

ALTER FUNCTION "public"."get_player_balances"("p_group_id" "uuid", "p_session_id" "uuid", "p_type" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_settlement"("p_group_id" "uuid", "p_id" "uuid", "p_session_id" "uuid", "p_from" "uuid", "p_to" "uuid", "p_amount" bigint, "p_type" "text") RETURNS "public"."settlements"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_existing public.settlements;
  v_row public.settlements;
  v_from_balance bigint := 0;
  v_to_balance bigint := 0;
begin
  if not public.can_manage_group(p_group_id) then
    raise exception 'You do not have permission to record settlements.' using errcode = '42501';
  end if;
  if p_from = p_to then
    raise exception 'A player cannot pay themselves.' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Settlement amount must be positive.' using errcode = '22023';
  end if;
  if p_type not in ('betting', 'combined') then
    raise exception 'Invalid settlement type.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_group_id::text, 0));

  -- Idempotent retry: the same id means the same payment.
  if p_id is not null then
    select * into v_existing from public.settlements s where s.id = p_id and s.group_id = p_group_id;
    if found then
      return v_existing;
    end if;
  end if;

  select coalesce(sum(b.balance_paise) filter (where b.player_id = p_from), 0),
         coalesce(sum(b.balance_paise) filter (where b.player_id = p_to), 0)
    into v_from_balance, v_to_balance
    from public.get_player_balances(p_group_id, p_session_id, p_type) b;

  if v_from_balance >= 0 or v_to_balance <= 0 or p_amount > least(-v_from_balance, v_to_balance) then
    raise exception 'Settlement amount exceeds the current net balance.' using errcode = 'SM409';
  end if;

  insert into public.settlements (id, group_id, from_player_id, to_player_id, amount_paise, settlement_type)
  values (coalesce(p_id, gen_random_uuid()), p_group_id, p_from, p_to, p_amount, p_type)
  returning * into v_row;

  return v_row;
end;
$$;


ALTER FUNCTION "public"."create_settlement"("p_group_id" "uuid", "p_id" "uuid", "p_session_id" "uuid", "p_from" "uuid", "p_to" "uuid", "p_amount" bigint, "p_type" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_match_record"("p_group_id" "uuid", "p_match_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  target_status public.match_status;
begin
  if not public.can_manage_group(p_group_id) then
    raise exception 'Not authorized to delete matches for this group';
  end if;

  select m.status into target_status
  from public.matches m
  where m.group_id = p_group_id and m.id = p_match_id
  for update;

  if target_status is null then
    raise exception 'Match not found';
  end if;

  if target_status = 'in_progress'::public.match_status then
    raise exception 'Finish or cancel a live match before deleting it';
  end if;

  delete from public.matches
  where group_id = p_group_id and id = p_match_id;
end;
$$;


ALTER FUNCTION "public"."delete_match_record"("p_group_id" "uuid", "p_match_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_session_summary"("p_group_id" "uuid", "p_session_id" "uuid") RETURNS "uuid"[]
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  session_created_at timestamptz;
  tx_player_ids uuid[];
  removed_settlement_ids uuid[] := '{}'::uuid[];
  remaining_balances jsonb := '{}'::jsonb;
  settlement_row record;
  from_balance bigint;
  to_balance bigint;
  bal_row record;
begin
  if not public.can_manage_group(p_group_id) then
    raise exception 'Not authorized to delete session summaries for this group';
  end if;

  select s.created_at into session_created_at
  from public.sessions s
  where s.group_id = p_group_id and s.id = p_session_id
  for update;

  if session_created_at is null then
    raise exception 'Session not found';
  end if;

  select coalesce(array_agg(distinct pid), '{}'::uuid[])
  into tx_player_ids
  from (
    select ft.from_player_id as pid
    from public.financial_transactions ft
    where ft.group_id = p_group_id and ft.session_id = p_session_id
    union
    select ft.to_player_id as pid
    from public.financial_transactions ft
    where ft.group_id = p_group_id and ft.session_id = p_session_id
    union
    select mp.player_id as pid
    from public.matches m
    join public.match_players mp on mp.match_id = m.id
    where m.group_id = p_group_id
      and m.session_id = p_session_id
      and m.status = 'completed'::public.match_status
  ) involved;

  delete from public.financial_transactions
  where group_id = p_group_id and session_id = p_session_id;

  delete from public.matches
  where group_id = p_group_id and session_id = p_session_id;

  delete from public.court_payments
  where group_id = p_group_id and session_id = p_session_id;

  for bal_row in
    select pid, sum(delta)::bigint as net
    from (
      select ft.from_player_id as pid, -ft.amount_paise as delta
      from public.financial_transactions ft
      where ft.group_id = p_group_id
      union all
      select ft.to_player_id as pid, ft.amount_paise as delta
      from public.financial_transactions ft
      where ft.group_id = p_group_id
    ) t
    group by pid
  loop
    remaining_balances := jsonb_set(
      remaining_balances,
      array[bal_row.pid::text],
      to_jsonb(bal_row.net)
    );
  end loop;

  if cardinality(tx_player_ids) > 0 then
    for settlement_row in
      select id, from_player_id, to_player_id, amount_paise, created_at, settlement_type
      from public.settlements
      where group_id = p_group_id and settlement_type in ('betting', 'combined')
      order by created_at asc
      for update
    loop
      from_balance := coalesce((remaining_balances ->> settlement_row.from_player_id::text)::bigint, 0);
      to_balance := coalesce((remaining_balances ->> settlement_row.to_player_id::text)::bigint, 0);

      if (
        settlement_row.created_at >= session_created_at
        and settlement_row.from_player_id = any(tx_player_ids)
        and settlement_row.to_player_id = any(tx_player_ids)
      ) or (
        settlement_row.settlement_type = 'betting'
        and (settlement_row.from_player_id = any(tx_player_ids) or settlement_row.to_player_id = any(tx_player_ids))
        and (
          from_balance >= 0
          or to_balance <= 0
          or settlement_row.amount_paise > least(-from_balance, to_balance)
        )
      ) then
        removed_settlement_ids := array_append(removed_settlement_ids, settlement_row.id);
      elsif settlement_row.settlement_type = 'betting' then
        remaining_balances := jsonb_set(
          remaining_balances,
          array[settlement_row.from_player_id::text],
          to_jsonb(from_balance + settlement_row.amount_paise)
        );
        remaining_balances := jsonb_set(
          remaining_balances,
          array[settlement_row.to_player_id::text],
          to_jsonb(to_balance - settlement_row.amount_paise)
        );
      end if;
    end loop;

    if cardinality(removed_settlement_ids) > 0 then
      delete from public.settlements
      where group_id = p_group_id and id = any(removed_settlement_ids);
    end if;
  end if;

  delete from public.sessions
  where group_id = p_group_id and id = p_session_id;

  return removed_settlement_ids;
end;
$$;


ALTER FUNCTION "public"."delete_session_summary"("p_group_id" "uuid", "p_session_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."ensure_user_workspace"("p_default_name" "text" DEFAULT NULL::"text") RETURNS TABLE("id" "uuid", "name" "text", "invite_code" "text", "role" "public"."group_role", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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


ALTER FUNCTION "public"."ensure_user_workspace"("p_default_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_groups"() RETURNS TABLE("id" "uuid", "name" "text", "invite_code" "text", "role" "public"."group_role", "created_at" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select
    g.id,
    g.name,
    case when gm.role in ('organizer'::public.group_role, 'recorder'::public.group_role)
      then g.invite_code
      else null::text
    end as invite_code,
    gm.role,
    g.created_at
  from public.group_members gm
  join public.groups g on g.id = gm.group_id
  where gm.user_id = auth.uid()
  order by gm.created_at asc;
$$;


ALTER FUNCTION "public"."get_my_groups"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_session_summary_by_code"("p_code" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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
    'lastMatchFormat', target_session.last_match_format,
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
      'gameScores', coalesce(m.game_scores, '[]'::jsonb),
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


ALTER FUNCTION "public"."get_session_summary_by_code"("p_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_session_attendance"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  target_session_id uuid;
  target_status public.session_status;
begin
  if tg_op = 'UPDATE'
    and new.group_id = old.group_id
    and new.session_id = old.session_id
    and new.player_id = old.player_id then
    return new;
  end if;

  if tg_op = 'DELETE' then
    target_session_id := old.session_id;
  else
    target_session_id := new.session_id;
  end if;

  select status into target_status from public.sessions where id = target_session_id;
  if not found then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if target_status not in ('scheduled'::public.session_status, 'active'::public.session_status) then
      raise exception 'Attendance cannot change after a session is closed';
    end if;
    if exists (select 1 from public.court_payments where session_id = target_session_id) then
      raise exception 'Attendance cannot change after court payments are recorded';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    -- A player can leave a scheduled or live session until they have played a match in it.
    if target_status not in ('scheduled'::public.session_status, 'active'::public.session_status) then
      raise exception 'Attendance removal is locked after a session is closed';
    end if;
    if exists (
      select 1
      from public.match_players mp
      join public.matches m on m.group_id = mp.group_id and m.id = mp.match_id
      where m.session_id = target_session_id
        and mp.player_id = old.player_id
        and m.status <> 'abandoned'::public.match_status
    ) then
      raise exception 'Players who have played a match cannot be removed from the session';
    end if;
  else
    if target_status is distinct from 'scheduled'::public.session_status then
      raise exception 'Attendance removal is locked after a session starts';
    end if;
    if exists (select 1 from public.matches where session_id = target_session_id) then
      raise exception 'Attendance cannot change after matches are recorded';
    end if;
  end if;

  if tg_op = 'DELETE' and exists (
    select 1 from public.sessions
    where id = target_session_id and booked_by_player_id = old.player_id
  ) then
    raise exception 'The court booker must remain on the attendee list';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."guard_session_attendance"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_session_cost_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if (new.court_cost_paise <> old.court_cost_paise or new.booked_by_player_id <> old.booked_by_player_id)
    and exists (select 1 from public.court_payments where session_id = old.id) then
    raise exception 'Court cost and booker cannot change after a payment is recorded';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."guard_session_cost_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_group_organizer"("target_group_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
      and gm.role = 'organizer'::public.group_role
  );
$$;


ALTER FUNCTION "public"."is_group_organizer"("target_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_court_shares"("target_session_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  with ordered_attendees as (
    select
      sp.session_id,
      sp.player_id,
      s.court_cost_paise,
      row_number() over (order by sp.player_id) as attendee_number,
      count(*) over () as attendee_count
    from public.session_players sp
    join public.sessions s on s.id = sp.session_id
    where sp.session_id = target_session_id
  )
  update public.session_players sp
  set court_share_paise = floor(ordered.court_cost_paise::numeric / ordered.attendee_count)::bigint
    + case when ordered.attendee_number <= mod(ordered.court_cost_paise, ordered.attendee_count) then 1 else 0 end
  from ordered_attendees ordered
  where sp.session_id = ordered.session_id and sp.player_id = ordered.player_id;
$$;


ALTER FUNCTION "public"."refresh_court_shares"("target_session_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_shares_after_cost_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  perform public.refresh_court_shares(new.id);
  return new;
end;
$$;


ALTER FUNCTION "public"."refresh_shares_after_cost_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_match_result"("p_group_id" "uuid", "p_match_id" "uuid", "p_session_id" "uuid", "p_match_number" integer, "p_team_a" "uuid"[], "p_team_b" "uuid"[], "p_betting_pairs" "jsonb", "p_status" "public"."match_status", "p_winning_team" character, "p_game_scores" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  pair_item jsonb;
  score_item jsonb;
  normalized_scores jsonb := '[]'::jsonb;
  g_num integer;
  g_a integer;
  g_b integer;
  pair_id uuid;
  player_a uuid;
  player_b uuid;
  amount bigint;
  pair_team_a uuid[];
  pair_team_b uuid[];
  session_state public.session_status;
  players_are_confirmed boolean;
  team_size integer;
  live_count integer;
  match_format text;
  has_live_matches boolean;
begin
  if not public.can_manage_group(p_group_id) then
    raise exception 'Not authorized to record matches for this group';
  end if;

  team_size := coalesce(array_length(p_team_a, 1), 0);
  if p_status not in ('in_progress', 'completed', 'abandoned')
    or (p_status = 'completed' and (p_winning_team is null or p_winning_team not in ('A', 'B')))
    or (p_status <> 'completed' and p_winning_team is not null)
    or team_size not in (1, 2)
    or coalesce(array_length(p_team_b, 1), 0) <> team_size
    or (select count(distinct selected.player_id) from unnest(p_team_a || p_team_b) as selected(player_id)) <> (team_size * 2)
    or jsonb_typeof(p_betting_pairs) <> 'array'
    or jsonb_array_length(p_betting_pairs) <> team_size then
    raise exception 'A valid 1v1 or 2v2 match requires equal unique teams and matching stake pairs; completed results also require a winner';
  end if;

  if p_game_scores is null then
    normalized_scores := '[]'::jsonb;
  elsif jsonb_typeof(p_game_scores) <> 'array' or jsonb_array_length(p_game_scores) > 7 then
    raise exception 'Optional game scores must be an array of up to 7 games';
  else
    for score_item in select value from jsonb_array_elements(p_game_scores)
    loop
      g_num := (score_item ->> 'gameNumber')::integer;
      g_a := (score_item ->> 'teamAPoints')::integer;
      g_b := (score_item ->> 'teamBPoints')::integer;
      if g_num is null or g_num < 1 or g_a is null or g_a < 0 or g_a > 99 or g_b is null or g_b < 0 or g_b > 99 then
        raise exception 'Invalid game score entry';
      end if;
      normalized_scores := normalized_scores || jsonb_build_array(
        jsonb_build_object(
          'gameNumber', g_num,
          'teamAPoints', g_a,
          'teamBPoints', g_b
        )
      );
    end loop;
  end if;

  match_format := case when team_size = 1 then '1v1' else '2v2' end;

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

  if p_status = 'in_progress'::public.match_status then
    select count(*) into live_count
    from public.matches
    where group_id = p_group_id
      and session_id = p_session_id
      and status = 'in_progress'::public.match_status
      and id <> p_match_id;
    if live_count >= 2 then
      raise exception 'At most 2 matches can be live at the same time';
    end if;
  end if;

  if exists (
    select 1 from public.matches
    where session_id = p_session_id
      and match_number = p_match_number
      and id <> p_match_id
  ) then
    raise exception 'Match #% already exists in this session. Refreshing state.', p_match_number;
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

  insert into public.matches (id, group_id, session_id, match_number, winning_team, status, game_scores)
  values (p_match_id, p_group_id, p_session_id, p_match_number, p_winning_team, p_status, normalized_scores)
  on conflict (group_id, id) do update set
    session_id = excluded.session_id,
    match_number = excluded.match_number,
    winning_team = excluded.winning_team,
    status = excluded.status,
    game_scores = excluded.game_scores,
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
    select exists (
      select 1 from public.matches
      where group_id = p_group_id and session_id = p_session_id and status = 'in_progress'::public.match_status
    ) into has_live_matches;

    update public.sessions
    set workflow_step = case when has_live_matches then 'result' else 'next_match' end,
        last_match_format = match_format,
        draft_team_a_player_ids = '{}',
        draft_team_b_player_ids = '{}',
        draft_betting_pairs = '[]'::jsonb,
        updated_at = now()
    where group_id = p_group_id and id = p_session_id;
  end if;

  return p_match_id;
end;
$$;


ALTER FUNCTION "public"."save_match_result"("p_group_id" "uuid", "p_match_id" "uuid", "p_session_id" "uuid", "p_match_number" integer, "p_team_a" "uuid"[], "p_team_b" "uuid"[], "p_betting_pairs" "jsonb", "p_status" "public"."match_status", "p_winning_team" character, "p_game_scores" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_court_shares"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_court_shares(old.session_id);
    return old;
  end if;
  perform public.refresh_court_shares(new.session_id);
  return new;
end;
$$;


ALTER FUNCTION "public"."sync_court_shares"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_court_payment"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  expected_booker uuid;
  player_share bigint;
  amount_already_paid bigint;
begin
  select s.booked_by_player_id, sp.court_share_paise
  into expected_booker, player_share
  from public.sessions s
  join public.session_players sp on sp.session_id = s.id and sp.player_id = new.from_player_id
  where s.group_id = new.group_id and s.id = new.session_id
  for update of s;
  if expected_booker is null or new.to_player_id <> expected_booker or new.from_player_id = expected_booker then
    raise exception 'Court reimbursement must be from an attendee to the session booker';
  end if;
  select coalesce(sum(amount_paise), 0) into amount_already_paid
  from public.court_payments
  where session_id = new.session_id and from_player_id = new.from_player_id;
  if amount_already_paid + new.amount_paise > player_share then
    raise exception 'Court payment exceeds the attendee remaining share';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."validate_court_payment"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."audit_log" (
    "id" bigint NOT NULL,
    "group_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "table_name" "text" NOT NULL,
    "record_id" "uuid",
    "action" "text" NOT NULL,
    "before_data" "jsonb",
    "after_data" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "audit_log_action_check" CHECK (("action" = ANY (ARRAY['insert'::"text", 'update'::"text", 'delete'::"text"])))
);


ALTER TABLE "public"."audit_log" OWNER TO "postgres";


ALTER TABLE "public"."audit_log" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."audit_log_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."betting_pairs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "match_id" "uuid" NOT NULL,
    "pairing_number" smallint NOT NULL,
    "player_a_id" "uuid" NOT NULL,
    "player_b_id" "uuid" NOT NULL,
    "bet_amount_paise" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "betting_pairs_bet_amount_paise_check" CHECK (("bet_amount_paise" >= 0)),
    CONSTRAINT "betting_pairs_check" CHECK (("player_a_id" <> "player_b_id")),
    CONSTRAINT "betting_pairs_pairing_number_check" CHECK (("pairing_number" = ANY (ARRAY[1, 2])))
);


ALTER TABLE "public"."betting_pairs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."court_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "session_id" "uuid" NOT NULL,
    "from_player_id" "uuid" NOT NULL,
    "to_player_id" "uuid" NOT NULL,
    "amount_paise" bigint NOT NULL,
    "paid_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "court_payments_amount_paise_check" CHECK (("amount_paise" > 0)),
    CONSTRAINT "court_payments_check" CHECK (("from_player_id" <> "to_player_id"))
);


ALTER TABLE "public"."court_payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."financial_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "session_id" "uuid" NOT NULL,
    "match_id" "uuid" NOT NULL,
    "betting_pair_id" "uuid" NOT NULL,
    "from_player_id" "uuid" NOT NULL,
    "to_player_id" "uuid" NOT NULL,
    "amount_paise" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "financial_transactions_amount_paise_check" CHECK (("amount_paise" > 0)),
    CONSTRAINT "financial_transactions_check" CHECK (("from_player_id" <> "to_player_id"))
);


ALTER TABLE "public"."financial_transactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."group_members" (
    "group_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "public"."group_role" DEFAULT 'viewer'::"public"."group_role" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."group_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "invite_code" "text" DEFAULT "upper"("substr"("replace"(("gen_random_uuid"())::"text", '-'::"text", ''::"text"), 1, 8)) NOT NULL,
    CONSTRAINT "groups_name_check" CHECK ((("length"(TRIM(BOTH FROM "name")) >= 1) AND ("length"(TRIM(BOTH FROM "name")) <= 80)))
);


ALTER TABLE "public"."groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."match_players" (
    "group_id" "uuid" NOT NULL,
    "match_id" "uuid" NOT NULL,
    "player_id" "uuid" NOT NULL,
    "team" character(1) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "match_players_team_check" CHECK (("team" = ANY (ARRAY['A'::"bpchar", 'B'::"bpchar"])))
);


ALTER TABLE "public"."match_players" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."matches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "session_id" "uuid" NOT NULL,
    "match_number" integer NOT NULL,
    "winning_team" character(1),
    "status" "public"."match_status" DEFAULT 'completed'::"public"."match_status" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "game_scores" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    CONSTRAINT "matches_check" CHECK (((("status" = 'completed'::"public"."match_status") AND ("winning_team" IS NOT NULL)) OR (("status" = ANY (ARRAY['in_progress'::"public"."match_status", 'abandoned'::"public"."match_status"])) AND ("winning_team" IS NULL)))),
    CONSTRAINT "matches_game_scores_array_check" CHECK (("jsonb_typeof"("game_scores") = 'array'::"text")),
    CONSTRAINT "matches_match_number_check" CHECK (("match_number" > 0)),
    CONSTRAINT "matches_winning_team_check" CHECK (("winning_team" = ANY (ARRAY['A'::"bpchar", 'B'::"bpchar"])))
);


ALTER TABLE "public"."matches" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."player_match_combos" WITH ("security_invoker"='true') AS
 SELECT "m"."group_id",
    "mp1"."player_id",
    "mp2"."player_id" AS "other_player_id",
        CASE
            WHEN ("mp1"."team" = "mp2"."team") THEN 'partner'::"text"
            ELSE 'opponent'::"text"
        END AS "relation_type",
    ("count"(*))::integer AS "matches_played",
    ("count"(*) FILTER (WHERE ("mp1"."team" = "m"."winning_team")))::integer AS "wins",
    ("count"(*) FILTER (WHERE ("mp1"."team" <> "m"."winning_team")))::integer AS "losses"
   FROM (("public"."matches" "m"
     JOIN "public"."match_players" "mp1" ON (("mp1"."match_id" = "m"."id")))
     JOIN "public"."match_players" "mp2" ON ((("mp2"."match_id" = "m"."id") AND ("mp2"."player_id" <> "mp1"."player_id"))))
  WHERE ("m"."status" = 'completed'::"public"."match_status")
  GROUP BY "m"."group_id", "mp1"."player_id", "mp2"."player_id",
        CASE
            WHEN ("mp1"."team" = "mp2"."team") THEN 'partner'::"text"
            ELSE 'opponent'::"text"
        END;


ALTER VIEW "public"."player_match_combos" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."players" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "players_name_check" CHECK ((("length"(TRIM(BOTH FROM "name")) >= 2) AND ("length"(TRIM(BOTH FROM "name")) <= 40)))
);


ALTER TABLE "public"."players" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."session_players" (
    "group_id" "uuid" NOT NULL,
    "session_id" "uuid" NOT NULL,
    "player_id" "uuid" NOT NULL,
    "court_share_paise" bigint DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "session_players_court_share_paise_check" CHECK (("court_share_paise" >= 0))
);


ALTER TABLE "public"."session_players" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sessions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "name" "text" DEFAULT 'Badminton session'::"text" NOT NULL,
    "session_date" "date" NOT NULL,
    "start_time" time without time zone NOT NULL,
    "end_time" time without time zone NOT NULL,
    "court_cost_paise" bigint DEFAULT 0 NOT NULL,
    "booked_by_player_id" "uuid" NOT NULL,
    "default_bet_paise" bigint DEFAULT 5000 NOT NULL,
    "status" "public"."session_status" DEFAULT 'scheduled'::"public"."session_status" NOT NULL,
    "players_confirmed" boolean DEFAULT false NOT NULL,
    "workflow_step" "text" DEFAULT 'players'::"text" NOT NULL,
    "draft_team_a_player_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "draft_team_b_player_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "draft_betting_pairs" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "summary_code" "text" DEFAULT "upper"("substr"("replace"(("gen_random_uuid"())::"text", '-'::"text", ''::"text"), 1, 8)) NOT NULL,
    "last_match_format" "text" DEFAULT '2v2'::"text" NOT NULL,
    CONSTRAINT "sessions_check" CHECK (("end_time" > "start_time")),
    CONSTRAINT "sessions_check1" CHECK ((("cardinality"("draft_team_a_player_ids") <= 2) AND ("cardinality"("draft_team_b_player_ids") <= 2))),
    CONSTRAINT "sessions_court_cost_paise_check" CHECK (("court_cost_paise" >= 0)),
    CONSTRAINT "sessions_default_bet_paise_check" CHECK (("default_bet_paise" >= 0)),
    CONSTRAINT "sessions_draft_betting_pairs_check" CHECK (("jsonb_typeof"("draft_betting_pairs") = 'array'::"text")),
    CONSTRAINT "sessions_last_match_format_check" CHECK (("last_match_format" = ANY (ARRAY['1v1'::"text", '2v2'::"text"]))),
    CONSTRAINT "sessions_name_check" CHECK ((("length"(TRIM(BOTH FROM "name")) >= 1) AND ("length"(TRIM(BOTH FROM "name")) <= 80))),
    CONSTRAINT "sessions_workflow_step_check" CHECK (("workflow_step" = ANY (ARRAY['players'::"text", 'teams'::"text", 'match_setup'::"text", 'result'::"text", 'next_match'::"text", 'summary'::"text"])))
);


ALTER TABLE "public"."sessions" OWNER TO "postgres";


ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_group_id_id_key" UNIQUE ("group_id", "id");



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_match_id_pairing_number_key" UNIQUE ("match_id", "pairing_number");



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_match_id_player_a_id_key" UNIQUE ("match_id", "player_a_id");



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_match_id_player_b_id_key" UNIQUE ("match_id", "player_b_id");



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."court_payments"
    ADD CONSTRAINT "court_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."financial_transactions"
    ADD CONSTRAINT "financial_transactions_match_id_betting_pair_id_key" UNIQUE ("match_id", "betting_pair_id");



ALTER TABLE ONLY "public"."financial_transactions"
    ADD CONSTRAINT "financial_transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_pkey" PRIMARY KEY ("group_id", "user_id");



ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."match_players"
    ADD CONSTRAINT "match_players_pkey" PRIMARY KEY ("match_id", "player_id");



ALTER TABLE ONLY "public"."matches"
    ADD CONSTRAINT "matches_group_id_id_key" UNIQUE ("group_id", "id");



ALTER TABLE ONLY "public"."matches"
    ADD CONSTRAINT "matches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."matches"
    ADD CONSTRAINT "matches_session_id_match_number_key" UNIQUE ("session_id", "match_number");



ALTER TABLE ONLY "public"."players"
    ADD CONSTRAINT "players_group_id_id_key" UNIQUE ("group_id", "id");



ALTER TABLE ONLY "public"."players"
    ADD CONSTRAINT "players_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."session_players"
    ADD CONSTRAINT "session_players_pkey" PRIMARY KEY ("session_id", "player_id");



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_group_id_id_key" UNIQUE ("group_id", "id");



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."settlements"
    ADD CONSTRAINT "settlements_pkey" PRIMARY KEY ("id");



CREATE INDEX "betting_pairs_match_idx" ON "public"."betting_pairs" USING "btree" ("match_id");



CREATE INDEX "court_payments_session_idx" ON "public"."court_payments" USING "btree" ("session_id", "created_at" DESC);



CREATE INDEX "financial_transactions_group_idx" ON "public"."financial_transactions" USING "btree" ("group_id", "created_at" DESC);



CREATE INDEX "financial_transactions_session_idx" ON "public"."financial_transactions" USING "btree" ("group_id", "session_id");



CREATE INDEX "group_members_user_idx" ON "public"."group_members" USING "btree" ("user_id");



CREATE UNIQUE INDEX "groups_invite_code_key" ON "public"."groups" USING "btree" ("invite_code");



CREATE INDEX "match_players_player_idx" ON "public"."match_players" USING "btree" ("group_id", "player_id");



CREATE INDEX "matches_session_created_idx" ON "public"."matches" USING "btree" ("session_id", "created_at" DESC);



CREATE INDEX "players_group_active_idx" ON "public"."players" USING "btree" ("group_id", "is_active", "name");



CREATE INDEX "session_players_player_idx" ON "public"."session_players" USING "btree" ("group_id", "player_id");



CREATE INDEX "sessions_group_date_idx" ON "public"."sessions" USING "btree" ("group_id", "session_date" DESC);



CREATE UNIQUE INDEX "players_group_name_key" ON "public"."players" USING "btree" ("group_id", "lower"(TRIM(BOTH FROM "name")));

CREATE UNIQUE INDEX "sessions_summary_code_key" ON "public"."sessions" USING "btree" ("summary_code");



CREATE INDEX "settlements_group_idx" ON "public"."settlements" USING "btree" ("group_id", "created_at" DESC);



CREATE OR REPLACE TRIGGER "audit_betting_pairs" AFTER INSERT OR DELETE OR UPDATE ON "public"."betting_pairs" FOR EACH ROW EXECUTE FUNCTION "public"."audit_financial_change"();



CREATE OR REPLACE TRIGGER "audit_court_payments" AFTER INSERT OR DELETE OR UPDATE ON "public"."court_payments" FOR EACH ROW EXECUTE FUNCTION "public"."audit_financial_change"();



CREATE OR REPLACE TRIGGER "audit_financial_transactions" AFTER INSERT OR DELETE OR UPDATE ON "public"."financial_transactions" FOR EACH ROW EXECUTE FUNCTION "public"."audit_financial_change"();



CREATE OR REPLACE TRIGGER "audit_matches" AFTER INSERT OR DELETE OR UPDATE ON "public"."matches" FOR EACH ROW EXECUTE FUNCTION "public"."audit_financial_change"();



CREATE OR REPLACE TRIGGER "audit_settlements" AFTER INSERT OR DELETE OR UPDATE ON "public"."settlements" FOR EACH ROW EXECUTE FUNCTION "public"."audit_financial_change"();



CREATE OR REPLACE TRIGGER "guard_session_attendance_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."session_players" FOR EACH ROW EXECUTE FUNCTION "public"."guard_session_attendance"();



CREATE OR REPLACE TRIGGER "guard_session_financial_terms" BEFORE UPDATE ON "public"."sessions" FOR EACH ROW EXECUTE FUNCTION "public"."guard_session_cost_changes"();



CREATE OR REPLACE TRIGGER "refresh_session_court_shares" AFTER INSERT OR DELETE ON "public"."session_players" FOR EACH ROW EXECUTE FUNCTION "public"."sync_court_shares"();



CREATE OR REPLACE TRIGGER "refresh_shares_after_session_cost_change" AFTER UPDATE OF "court_cost_paise" ON "public"."sessions" FOR EACH ROW WHEN (("new"."court_cost_paise" IS DISTINCT FROM "old"."court_cost_paise")) EXECUTE FUNCTION "public"."refresh_shares_after_cost_change"();



CREATE OR REPLACE TRIGGER "session_booker_attends" AFTER INSERT ON "public"."sessions" FOR EACH ROW EXECUTE FUNCTION "public"."add_booker_to_session"();



CREATE OR REPLACE TRIGGER "validate_court_payment_before_insert" BEFORE INSERT ON "public"."court_payments" FOR EACH ROW EXECUTE FUNCTION "public"."validate_court_payment"();



ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_group_id_match_id_fkey" FOREIGN KEY ("group_id", "match_id") REFERENCES "public"."matches"("group_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_group_id_player_a_id_fkey" FOREIGN KEY ("group_id", "player_a_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."betting_pairs"
    ADD CONSTRAINT "betting_pairs_group_id_player_b_id_fkey" FOREIGN KEY ("group_id", "player_b_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."court_payments"
    ADD CONSTRAINT "court_payments_group_id_from_player_id_fkey" FOREIGN KEY ("group_id", "from_player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."court_payments"
    ADD CONSTRAINT "court_payments_group_id_session_id_fkey" FOREIGN KEY ("group_id", "session_id") REFERENCES "public"."sessions"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."court_payments"
    ADD CONSTRAINT "court_payments_group_id_to_player_id_fkey" FOREIGN KEY ("group_id", "to_player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."financial_transactions"
    ADD CONSTRAINT "financial_transactions_group_id_betting_pair_id_fkey" FOREIGN KEY ("group_id", "betting_pair_id") REFERENCES "public"."betting_pairs"("group_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."financial_transactions"
    ADD CONSTRAINT "financial_transactions_group_id_from_player_id_fkey" FOREIGN KEY ("group_id", "from_player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."financial_transactions"
    ADD CONSTRAINT "financial_transactions_group_id_match_id_fkey" FOREIGN KEY ("group_id", "match_id") REFERENCES "public"."matches"("group_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."financial_transactions"
    ADD CONSTRAINT "financial_transactions_group_id_session_id_fkey" FOREIGN KEY ("group_id", "session_id") REFERENCES "public"."sessions"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."financial_transactions"
    ADD CONSTRAINT "financial_transactions_group_id_to_player_id_fkey" FOREIGN KEY ("group_id", "to_player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."match_players"
    ADD CONSTRAINT "match_players_group_id_match_id_fkey" FOREIGN KEY ("group_id", "match_id") REFERENCES "public"."matches"("group_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."match_players"
    ADD CONSTRAINT "match_players_group_id_player_id_fkey" FOREIGN KEY ("group_id", "player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."matches"
    ADD CONSTRAINT "matches_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."matches"
    ADD CONSTRAINT "matches_group_id_session_id_fkey" FOREIGN KEY ("group_id", "session_id") REFERENCES "public"."sessions"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."players"
    ADD CONSTRAINT "players_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."session_players"
    ADD CONSTRAINT "session_players_group_id_player_id_fkey" FOREIGN KEY ("group_id", "player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."session_players"
    ADD CONSTRAINT "session_players_group_id_session_id_fkey" FOREIGN KEY ("group_id", "session_id") REFERENCES "public"."sessions"("group_id", "id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_group_id_booked_by_player_id_fkey" FOREIGN KEY ("group_id", "booked_by_player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."settlements"
    ADD CONSTRAINT "settlements_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."settlements"
    ADD CONSTRAINT "settlements_group_id_from_player_id_fkey" FOREIGN KEY ("group_id", "from_player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."settlements"
    ADD CONSTRAINT "settlements_group_id_to_player_id_fkey" FOREIGN KEY ("group_id", "to_player_id") REFERENCES "public"."players"("group_id", "id") ON DELETE RESTRICT;



ALTER TABLE "public"."audit_log" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_read_organizer" ON "public"."audit_log" FOR SELECT TO "authenticated" USING ("public"."can_manage_group"("group_id"));



ALTER TABLE "public"."betting_pairs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "betting_pairs_read_member" ON "public"."betting_pairs" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."court_payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "court_payments_delete_manage" ON "public"."court_payments" FOR DELETE TO "authenticated" USING ("public"."can_manage_group"("group_id"));



CREATE POLICY "court_payments_manage" ON "public"."court_payments" FOR INSERT TO "authenticated" WITH CHECK ("public"."can_manage_group"("group_id"));



CREATE POLICY "court_payments_read_member" ON "public"."court_payments" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."financial_transactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "financial_transactions_read_member" ON "public"."financial_transactions" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."group_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "group_members_manage" ON "public"."group_members" TO "authenticated" USING ("public"."is_group_organizer"("group_id")) WITH CHECK ("public"."is_group_organizer"("group_id"));



CREATE POLICY "group_members_read_member" ON "public"."group_members" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."groups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "groups_read_member" ON "public"."groups" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("id"));



CREATE POLICY "groups_update_organizer" ON "public"."groups" FOR UPDATE TO "authenticated" USING ("public"."is_group_organizer"("id")) WITH CHECK ("public"."is_group_organizer"("id"));



ALTER TABLE "public"."match_players" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "match_players_read_member" ON "public"."match_players" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."matches" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "matches_read_member" ON "public"."matches" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."players" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "players_manage" ON "public"."players" TO "authenticated" USING ("public"."can_manage_group"("group_id")) WITH CHECK ("public"."can_manage_group"("group_id"));



CREATE POLICY "players_read_member" ON "public"."players" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."session_players" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "session_players_manage" ON "public"."session_players" TO "authenticated" USING ("public"."can_manage_group"("group_id")) WITH CHECK ("public"."can_manage_group"("group_id"));



CREATE POLICY "session_players_read_member" ON "public"."session_players" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."sessions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sessions_manage" ON "public"."sessions" TO "authenticated" USING ("public"."can_manage_group"("group_id")) WITH CHECK ("public"."can_manage_group"("group_id"));



CREATE POLICY "sessions_read_member" ON "public"."sessions" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



ALTER TABLE "public"."settlements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "settlements_delete_manage" ON "public"."settlements" FOR DELETE TO "authenticated" USING ("public"."can_manage_group"("group_id"));



CREATE POLICY "settlements_manage" ON "public"."settlements" FOR INSERT TO "authenticated" WITH CHECK ("public"."can_manage_group"("group_id"));



CREATE POLICY "settlements_read_member" ON "public"."settlements" FOR SELECT TO "authenticated" USING ("public"."can_view_group"("group_id"));



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."add_booker_to_session"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_booker_to_session"() TO "service_role";



GRANT ALL ON FUNCTION "public"."audit_financial_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."audit_financial_change"() TO "service_role";



GRANT ALL ON FUNCTION "public"."can_manage_group"("target_group_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_manage_group"("target_group_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_view_group"("target_group_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_view_group"("target_group_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_group_with_owner"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_group_with_owner"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_group_with_owner"("p_name" "text") TO "service_role";



GRANT ALL ON TABLE "public"."settlements" TO "authenticated";
GRANT ALL ON TABLE "public"."settlements" TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_settlement"("p_group_id" "uuid", "p_id" "uuid", "p_session_id" "uuid", "p_from" "uuid", "p_to" "uuid", "p_amount" bigint, "p_type" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_player_balances"("p_group_id" "uuid", "p_session_id" "uuid", "p_type" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_player_balances"("p_group_id" "uuid", "p_session_id" "uuid", "p_type" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."create_settlement"("p_group_id" "uuid", "p_id" "uuid", "p_session_id" "uuid", "p_from" "uuid", "p_to" "uuid", "p_amount" bigint, "p_type" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_settlement"("p_group_id" "uuid", "p_id" "uuid", "p_session_id" "uuid", "p_from" "uuid", "p_to" "uuid", "p_amount" bigint, "p_type" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_match_record"("p_group_id" "uuid", "p_match_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_match_record"("p_group_id" "uuid", "p_match_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_match_record"("p_group_id" "uuid", "p_match_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_session_summary"("p_group_id" "uuid", "p_session_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_session_summary"("p_group_id" "uuid", "p_session_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_session_summary"("p_group_id" "uuid", "p_session_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."ensure_user_workspace"("p_default_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."ensure_user_workspace"("p_default_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ensure_user_workspace"("p_default_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_my_groups"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_my_groups"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_groups"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_session_summary_by_code"("p_code" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_session_summary_by_code"("p_code" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_session_summary_by_code"("p_code" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_session_summary_by_code"("p_code" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_session_attendance"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_session_attendance"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_session_cost_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_session_cost_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_group_organizer"("target_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_group_organizer"("target_group_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_group_organizer"("target_group_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."refresh_court_shares"("target_session_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_court_shares"("target_session_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."refresh_court_shares"("target_session_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."refresh_shares_after_cost_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."refresh_shares_after_cost_change"() TO "service_role";



GRANT ALL ON FUNCTION "public"."save_match_result"("p_group_id" "uuid", "p_match_id" "uuid", "p_session_id" "uuid", "p_match_number" integer, "p_team_a" "uuid"[], "p_team_b" "uuid"[], "p_betting_pairs" "jsonb", "p_status" "public"."match_status", "p_winning_team" character, "p_game_scores" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_match_result"("p_group_id" "uuid", "p_match_id" "uuid", "p_session_id" "uuid", "p_match_number" integer, "p_team_a" "uuid"[], "p_team_b" "uuid"[], "p_betting_pairs" "jsonb", "p_status" "public"."match_status", "p_winning_team" character, "p_game_scores" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."sync_court_shares"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_court_shares"() TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_court_payment"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_court_payment"() TO "service_role";



GRANT ALL ON TABLE "public"."audit_log" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_log" TO "service_role";



GRANT ALL ON SEQUENCE "public"."audit_log_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."audit_log_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."betting_pairs" TO "authenticated";
GRANT ALL ON TABLE "public"."betting_pairs" TO "service_role";



GRANT ALL ON TABLE "public"."court_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."court_payments" TO "service_role";



GRANT ALL ON TABLE "public"."financial_transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."financial_transactions" TO "service_role";



GRANT ALL ON TABLE "public"."group_members" TO "authenticated";
GRANT ALL ON TABLE "public"."group_members" TO "service_role";



GRANT ALL ON TABLE "public"."groups" TO "authenticated";
GRANT ALL ON TABLE "public"."groups" TO "service_role";



GRANT ALL ON TABLE "public"."match_players" TO "authenticated";
GRANT ALL ON TABLE "public"."match_players" TO "service_role";



GRANT ALL ON TABLE "public"."matches" TO "authenticated";
GRANT ALL ON TABLE "public"."matches" TO "service_role";



GRANT ALL ON TABLE "public"."player_match_combos" TO "authenticated";
GRANT ALL ON TABLE "public"."player_match_combos" TO "service_role";



GRANT ALL ON TABLE "public"."players" TO "authenticated";
GRANT ALL ON TABLE "public"."players" TO "service_role";



GRANT ALL ON TABLE "public"."session_players" TO "authenticated";
GRANT ALL ON TABLE "public"."session_players" TO "service_role";



GRANT ALL ON TABLE "public"."sessions" TO "authenticated";
GRANT ALL ON TABLE "public"."sessions" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";

-- Privileges. Signed-out visitors (role anon) may only look up a shared session summary by its code;
-- everything else needs a signed-in user, and row level security then limits what that user sees.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
grant execute on function public.get_session_summary_by_code(text) to anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

-- Trigger and maintenance functions are never called by clients.
revoke execute on function public.add_booker_to_session() from authenticated;
revoke execute on function public.audit_financial_change() from authenticated;
revoke execute on function public.guard_session_attendance() from authenticated;
revoke execute on function public.guard_session_cost_changes() from authenticated;
revoke execute on function public.refresh_court_shares(uuid) from authenticated;
revoke execute on function public.refresh_shares_after_cost_change() from authenticated;
revoke execute on function public.sync_court_shares() from authenticated;
revoke execute on function public.validate_court_payment() from authenticated;
