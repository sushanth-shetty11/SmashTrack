-- Atomically delete a session summary along with its matches, court payments,
-- financial transactions, and any betting settlements it was involved in.

create or replace function public.delete_session_summary(
  p_group_id uuid,
  p_session_id uuid
)
returns uuid[]
language plpgsql security definer
set search_path = public, pg_temp
as $$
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

  -- Players who had betting activity in this session (transactions or completed matches).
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

  -- Remove match records & transactions belonging to this session first.
  delete from public.financial_transactions
  where group_id = p_group_id and session_id = p_session_id;

  delete from public.matches
  where group_id = p_group_id and session_id = p_session_id;

  delete from public.court_payments
  where group_id = p_group_id and session_id = p_session_id;

  -- Compute remaining pure match betting balances (without this session).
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

  -- Reconcile betting settlements: delete any settlement recorded between players
  -- of this session since it started, plus any cross-session settlement involving
  -- a session player that would over-settle remaining match balances.
  if cardinality(tx_player_ids) > 0 then
    for settlement_row in
      select id, from_player_id, to_player_id, amount_paise, created_at
      from public.settlements
      where group_id = p_group_id and settlement_type = 'betting'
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
        (settlement_row.from_player_id = any(tx_player_ids) or settlement_row.to_player_id = any(tx_player_ids))
        and (
          from_balance >= 0
          or to_balance <= 0
          or settlement_row.amount_paise > least(-from_balance, to_balance)
        )
      ) then
        removed_settlement_ids := array_append(removed_settlement_ids, settlement_row.id);
      else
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

revoke all on function public.delete_session_summary(uuid, uuid) from public;
grant execute on function public.delete_session_summary(uuid, uuid) to authenticated;
