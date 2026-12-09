create extension if not exists pgcrypto;

do $$ begin
  create type public.group_role as enum ('organizer', 'recorder', 'viewer');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.session_status as enum ('scheduled', 'active', 'completed', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.match_status as enum ('in_progress', 'completed', 'abandoned');
exception when duplicate_object then null;
end $$;

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.group_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create or replace function public.can_view_group(target_group_id uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id and gm.user_id = auth.uid()
  );
$$;

create or replace function public.can_manage_group(target_group_id uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
      and gm.role in ('organizer', 'recorder')
  );
$$;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 40),
  skill_rating smallint not null default 3 check (skill_rating between 1 and 5),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, id)
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null default 'Badminton session' check (length(trim(name)) between 1 and 80),
  session_date date not null,
  start_time time not null,
  end_time time not null,
  court_cost_paise bigint not null default 0 check (court_cost_paise >= 0),
  booked_by_player_id uuid not null,
  default_bet_paise bigint not null default 5000 check (default_bet_paise >= 0),
  status public.session_status not null default 'scheduled',
  players_confirmed boolean not null default false,
  workflow_step text not null default 'players' check (workflow_step in ('players', 'teams', 'match_setup', 'result', 'next_match', 'summary')),
  draft_team_a_player_ids uuid[] not null default '{}',
  draft_team_b_player_ids uuid[] not null default '{}',
  draft_betting_pairs jsonb not null default '[]'::jsonb check (jsonb_typeof(draft_betting_pairs) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, id),
  check (end_time > start_time),
  check (cardinality(draft_team_a_player_ids) <= 2 and cardinality(draft_team_b_player_ids) <= 2),
  foreign key (group_id, booked_by_player_id) references public.players(group_id, id) on delete restrict
);

create table if not exists public.session_players (
  group_id uuid not null,
  session_id uuid not null,
  player_id uuid not null,
  court_share_paise bigint not null default 0 check (court_share_paise >= 0),
  created_at timestamptz not null default now(),
  primary key (session_id, player_id),
  foreign key (group_id, session_id) references public.sessions(group_id, id) on delete cascade,
  foreign key (group_id, player_id) references public.players(group_id, id) on delete restrict
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  session_id uuid not null,
  match_number integer not null check (match_number > 0),
  winning_team char(1) check (winning_team in ('A', 'B')),
  status public.match_status not null default 'completed',
  score_team_a smallint check (score_team_a is null or score_team_a >= 0),
  score_team_b smallint check (score_team_b is null or score_team_b >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, id),
  unique (session_id, match_number),
  foreign key (group_id, session_id) references public.sessions(group_id, id) on delete restrict,
  check ((status = 'completed' and winning_team is not null) or (status in ('in_progress', 'abandoned') and winning_team is null))
);

create table if not exists public.match_players (
  group_id uuid not null,
  match_id uuid not null,
  player_id uuid not null,
  team char(1) not null check (team in ('A', 'B')),
  created_at timestamptz not null default now(),
  primary key (match_id, player_id),
  foreign key (group_id, match_id) references public.matches(group_id, id) on delete cascade,
  foreign key (group_id, player_id) references public.players(group_id, id) on delete restrict
);

create table if not exists public.betting_pairs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  match_id uuid not null,
  pairing_number smallint not null check (pairing_number in (1, 2)),
  player_a_id uuid not null,
  player_b_id uuid not null,
  bet_amount_paise bigint not null check (bet_amount_paise >= 0),
  created_at timestamptz not null default now(),
  unique (group_id, id),
  unique (match_id, pairing_number),
  unique (match_id, player_a_id),
  unique (match_id, player_b_id),
  check (player_a_id <> player_b_id),
  foreign key (group_id, match_id) references public.matches(group_id, id) on delete cascade,
  foreign key (group_id, player_a_id) references public.players(group_id, id) on delete restrict,
  foreign key (group_id, player_b_id) references public.players(group_id, id) on delete restrict
);

create table if not exists public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  session_id uuid not null,
  match_id uuid not null,
  betting_pair_id uuid not null,
  from_player_id uuid not null,
  to_player_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  created_at timestamptz not null default now(),
  unique (match_id, betting_pair_id),
  check (from_player_id <> to_player_id),
  foreign key (group_id, session_id) references public.sessions(group_id, id) on delete restrict,
  foreign key (group_id, match_id) references public.matches(group_id, id) on delete cascade,
  foreign key (group_id, betting_pair_id) references public.betting_pairs(group_id, id) on delete cascade,
  foreign key (group_id, from_player_id) references public.players(group_id, id) on delete restrict,
  foreign key (group_id, to_player_id) references public.players(group_id, id) on delete restrict
);

create table if not exists public.court_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  session_id uuid not null,
  from_player_id uuid not null,
  to_player_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (from_player_id <> to_player_id),
  foreign key (group_id, session_id) references public.sessions(group_id, id) on delete restrict,
  foreign key (group_id, from_player_id) references public.players(group_id, id) on delete restrict,
  foreign key (group_id, to_player_id) references public.players(group_id, id) on delete restrict
);

create or replace function public.refresh_court_shares(target_session_id uuid)
returns void
language sql security definer
set search_path = public, pg_temp
as $$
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

create or replace function public.sync_court_shares()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_court_shares(old.session_id);
    return old;
  end if;
  perform public.refresh_court_shares(new.session_id);
  return new;
end;
$$;

drop trigger if exists refresh_session_court_shares on public.session_players;
create trigger refresh_session_court_shares after insert or delete on public.session_players
for each row execute function public.sync_court_shares();

create or replace function public.refresh_shares_after_cost_change()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform public.refresh_court_shares(new.id);
  return new;
end;
$$;

drop trigger if exists refresh_shares_after_session_cost_change on public.sessions;
create trigger refresh_shares_after_session_cost_change after update of court_cost_paise on public.sessions
for each row execute function public.refresh_shares_after_cost_change();

create or replace function public.add_booker_to_session()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.session_players (group_id, session_id, player_id)
  values (new.group_id, new.id, new.booked_by_player_id)
  on conflict (session_id, player_id) do nothing;
  return new;
end;
$$;

drop trigger if exists session_booker_attends on public.sessions;
create trigger session_booker_attends after insert on public.sessions
for each row execute function public.add_booker_to_session();

create or replace function public.guard_session_attendance()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  target_session_id uuid;
  target_status public.session_status;
begin
  if tg_op = 'DELETE' then
    target_session_id := old.session_id;
  else
    target_session_id := new.session_id;
  end if;
  select status into target_status from public.sessions where id = target_session_id;
  if target_status is distinct from 'scheduled'::public.session_status then
    raise exception 'Attendance is locked after a session starts';
  end if;
  if exists (select 1 from public.matches where session_id = target_session_id) then
    raise exception 'Attendance cannot change after matches are recorded';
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

drop trigger if exists guard_session_attendance_changes on public.session_players;
create trigger guard_session_attendance_changes before insert or update or delete on public.session_players
for each row execute function public.guard_session_attendance();

create or replace function public.guard_session_cost_changes()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if (new.court_cost_paise <> old.court_cost_paise or new.booked_by_player_id <> old.booked_by_player_id)
    and exists (select 1 from public.court_payments where session_id = old.id) then
    raise exception 'Court cost and booker cannot change after a payment is recorded';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_session_financial_terms on public.sessions;
create trigger guard_session_financial_terms before update on public.sessions
for each row execute function public.guard_session_cost_changes();

create or replace function public.validate_court_payment()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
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

drop trigger if exists validate_court_payment_before_insert on public.court_payments;
create trigger validate_court_payment_before_insert before insert on public.court_payments
for each row execute function public.validate_court_payment();

create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  from_player_id uuid not null,
  to_player_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  settlement_type text not null check (settlement_type in ('betting', 'court')),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (from_player_id <> to_player_id),
  foreign key (group_id, from_player_id) references public.players(group_id, id) on delete restrict,
  foreign key (group_id, to_player_id) references public.players(group_id, id) on delete restrict
);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists players_group_active_idx on public.players(group_id, is_active, name);
create index if not exists sessions_group_date_idx on public.sessions(group_id, session_date desc);
create index if not exists session_players_player_idx on public.session_players(group_id, player_id);
create index if not exists matches_session_created_idx on public.matches(session_id, created_at desc);
create index if not exists match_players_player_idx on public.match_players(group_id, player_id);
create index if not exists betting_pairs_match_idx on public.betting_pairs(match_id);
create index if not exists financial_transactions_group_idx on public.financial_transactions(group_id, created_at desc);
create index if not exists court_payments_session_idx on public.court_payments(session_id, created_at desc);
create index if not exists settlements_group_idx on public.settlements(group_id, created_at desc);

create or replace function public.audit_financial_change()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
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

drop trigger if exists audit_matches on public.matches;
create trigger audit_matches after insert or update or delete on public.matches
for each row execute function public.audit_financial_change();
drop trigger if exists audit_betting_pairs on public.betting_pairs;
create trigger audit_betting_pairs after insert or update or delete on public.betting_pairs
for each row execute function public.audit_financial_change();
drop trigger if exists audit_financial_transactions on public.financial_transactions;
create trigger audit_financial_transactions after insert or update or delete on public.financial_transactions
for each row execute function public.audit_financial_change();
drop trigger if exists audit_court_payments on public.court_payments;
create trigger audit_court_payments after insert or update or delete on public.court_payments
for each row execute function public.audit_financial_change();
drop trigger if exists audit_settlements on public.settlements;
create trigger audit_settlements after insert or update or delete on public.settlements
for each row execute function public.audit_financial_change();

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

  select status, players_confirmed into session_state, players_are_confirmed from public.sessions
  where group_id = p_group_id and id = p_session_id for update;
  if session_state is null or not players_are_confirmed or (
    session_state <> 'active'::public.session_status
    and not exists (
      select 1 from public.matches
      where group_id = p_group_id and id = p_match_id and session_id = p_session_id
    )
  ) then
    raise exception 'Confirm session attendance and start the session before creating a match';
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

revoke all on function public.save_match_result(uuid, uuid, uuid, integer, uuid[], uuid[], jsonb, public.match_status, char) from public;
revoke all on function public.refresh_court_shares(uuid) from public;
grant execute on function public.save_match_result(uuid, uuid, uuid, integer, uuid[], uuid[], jsonb, public.match_status, char) to authenticated;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.players enable row level security;
alter table public.sessions enable row level security;
alter table public.session_players enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.betting_pairs enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.court_payments enable row level security;
alter table public.settlements enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists groups_read_member on public.groups;
create policy groups_read_member on public.groups for select to authenticated using (public.can_view_group(id));
drop policy if exists groups_update_organizer on public.groups;
create policy groups_update_organizer on public.groups for update to authenticated using (public.can_manage_group(id)) with check (public.can_manage_group(id));
drop policy if exists group_members_read_member on public.group_members;
create policy group_members_read_member on public.group_members for select to authenticated using (public.can_view_group(group_id));
drop policy if exists group_members_manage on public.group_members;
create policy group_members_manage on public.group_members for all to authenticated using (public.can_manage_group(group_id)) with check (public.can_manage_group(group_id));

drop policy if exists players_read_member on public.players;
create policy players_read_member on public.players for select to authenticated using (public.can_view_group(group_id));
drop policy if exists players_manage on public.players;
create policy players_manage on public.players for all to authenticated using (public.can_manage_group(group_id)) with check (public.can_manage_group(group_id));
drop policy if exists sessions_read_member on public.sessions;
create policy sessions_read_member on public.sessions for select to authenticated using (public.can_view_group(group_id));
drop policy if exists sessions_manage on public.sessions;
create policy sessions_manage on public.sessions for all to authenticated using (public.can_manage_group(group_id)) with check (public.can_manage_group(group_id));
drop policy if exists session_players_read_member on public.session_players;
create policy session_players_read_member on public.session_players for select to authenticated using (public.can_view_group(group_id));
drop policy if exists session_players_manage on public.session_players;
create policy session_players_manage on public.session_players for all to authenticated using (public.can_manage_group(group_id)) with check (public.can_manage_group(group_id));
drop policy if exists matches_read_member on public.matches;
create policy matches_read_member on public.matches for select to authenticated using (public.can_view_group(group_id));
drop policy if exists match_players_read_member on public.match_players;
create policy match_players_read_member on public.match_players for select to authenticated using (public.can_view_group(group_id));
drop policy if exists betting_pairs_read_member on public.betting_pairs;
create policy betting_pairs_read_member on public.betting_pairs for select to authenticated using (public.can_view_group(group_id));
drop policy if exists financial_transactions_read_member on public.financial_transactions;
create policy financial_transactions_read_member on public.financial_transactions for select to authenticated using (public.can_view_group(group_id));
drop policy if exists court_payments_read_member on public.court_payments;
create policy court_payments_read_member on public.court_payments for select to authenticated using (public.can_view_group(group_id));
drop policy if exists court_payments_manage on public.court_payments;
create policy court_payments_manage on public.court_payments for insert to authenticated with check (public.can_manage_group(group_id));
drop policy if exists settlements_read_member on public.settlements;
create policy settlements_read_member on public.settlements for select to authenticated using (public.can_view_group(group_id));
drop policy if exists settlements_manage on public.settlements;
create policy settlements_manage on public.settlements for insert to authenticated with check (public.can_manage_group(group_id));
drop policy if exists audit_read_organizer on public.audit_log;
create policy audit_read_organizer on public.audit_log for select to authenticated using (public.can_manage_group(group_id));
