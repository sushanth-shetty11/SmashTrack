-- Allow recalculating court_share_paise on active sessions without tripping attendance lock,
-- and only trigger share recalculation when court_cost_paise actually changes.

create or replace function public.guard_session_attendance()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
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

drop trigger if exists refresh_shares_after_session_cost_change on public.sessions;
create trigger refresh_shares_after_session_cost_change
after update of court_cost_paise on public.sessions
for each row
when (new.court_cost_paise is distinct from old.court_cost_paise)
execute function public.refresh_shares_after_cost_change();
