-- Group onboarding, invite codes, member directory, and match deletion RPCs.

alter table public.groups
  add column if not exists invite_code text;

update public.groups
set invite_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where invite_code is null;

alter table public.groups
  alter column invite_code set default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  alter column invite_code set not null;

create unique index if not exists groups_invite_code_key on public.groups(invite_code);

create or replace function public.is_group_organizer(target_group_id uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
      and gm.role = 'organizer'::public.group_role
  );
$$;

create or replace function public.create_group_with_owner(p_name text)
returns table (
  id uuid,
  name text,
  invite_code text,
  role public.group_role
)
language plpgsql security definer
set search_path = public, pg_temp
as $$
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

create or replace function public.join_group_by_invite(p_invite_code text)
returns table (
  id uuid,
  name text,
  invite_code text,
  role public.group_role
)
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  normalized_code text := upper(trim(coalesce(p_invite_code, '')));
  target_group public.groups%rowtype;
  assigned_role public.group_role;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if normalized_code = '' then
    raise exception 'Enter a valid group invite code';
  end if;

  select * into target_group
  from public.groups g
  where upper(g.invite_code) = normalized_code;

  if target_group.id is null then
    raise exception 'No group matches that invite code';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (target_group.id, auth.uid(), 'viewer'::public.group_role)
  on conflict (group_id, user_id) do nothing;

  select gm.role into assigned_role
  from public.group_members gm
  where gm.group_id = target_group.id and gm.user_id = auth.uid();

  return query
  select
    target_group.id,
    target_group.name,
    case when assigned_role in ('organizer'::public.group_role, 'recorder'::public.group_role)
      then target_group.invite_code
      else null::text
    end,
    assigned_role;
end;
$$;

create or replace function public.get_my_groups()
returns table (
  id uuid,
  name text,
  invite_code text,
  role public.group_role,
  created_at timestamptz
)
language sql stable security definer
set search_path = public, pg_temp
as $$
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

create or replace function public.get_group_members(p_group_id uuid)
returns table (
  user_id uuid,
  email text,
  role public.group_role,
  created_at timestamptz
)
language plpgsql stable security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not public.can_view_group(p_group_id) then
    raise exception 'Not authorized to view members of this group';
  end if;

  return query
  select
    gm.user_id,
    coalesce(u.email::text, 'Member') as email,
    gm.role,
    gm.created_at
  from public.group_members gm
  left join auth.users u on u.id = gm.user_id
  where gm.group_id = p_group_id
  order by gm.created_at asc;
end;
$$;

create or replace function public.update_group_member_role(
  p_group_id uuid,
  p_target_user_id uuid,
  p_role public.group_role
)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  current_role public.group_role;
  organizer_count integer;
begin
  if not public.is_group_organizer(p_group_id) then
    raise exception 'Only an organizer can change member roles';
  end if;

  select gm.role into current_role
  from public.group_members gm
  where gm.group_id = p_group_id and gm.user_id = p_target_user_id;

  if current_role is null then
    raise exception 'Member not found in this group';
  end if;

  if current_role = 'organizer'::public.group_role and p_role <> 'organizer'::public.group_role then
    select count(*) into organizer_count
    from public.group_members gm
    where gm.group_id = p_group_id and gm.role = 'organizer'::public.group_role;

    if organizer_count <= 1 then
      raise exception 'Every group must keep at least one organizer';
    end if;
  end if;

  update public.group_members
  set role = p_role
  where group_id = p_group_id and user_id = p_target_user_id;
end;
$$;

create or replace function public.remove_group_member(
  p_group_id uuid,
  p_target_user_id uuid
)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  current_role public.group_role;
  organizer_count integer;
begin
  if not public.is_group_organizer(p_group_id) and auth.uid() <> p_target_user_id then
    raise exception 'Not authorized to remove this member';
  end if;

  select gm.role into current_role
  from public.group_members gm
  where gm.group_id = p_group_id and gm.user_id = p_target_user_id;

  if current_role is null then
    raise exception 'Member not found in this group';
  end if;

  if current_role = 'organizer'::public.group_role then
    select count(*) into organizer_count
    from public.group_members gm
    where gm.group_id = p_group_id and gm.role = 'organizer'::public.group_role;

    if organizer_count <= 1 then
      raise exception 'Every group must keep at least one organizer';
    end if;
  end if;

  delete from public.group_members
  where group_id = p_group_id and user_id = p_target_user_id;
end;
$$;

create or replace function public.regenerate_group_invite_code(p_group_id uuid)
returns text
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  next_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
begin
  if not public.is_group_organizer(p_group_id) then
    raise exception 'Only an organizer can reset the invite code';
  end if;

  update public.groups
  set invite_code = next_code
  where id = p_group_id;

  return next_code;
end;
$$;

create or replace function public.delete_match_record(
  p_group_id uuid,
  p_match_id uuid
)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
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

revoke all on function public.is_group_organizer(uuid) from public;
revoke all on function public.create_group_with_owner(text) from public;
revoke all on function public.join_group_by_invite(text) from public;
revoke all on function public.get_my_groups() from public;
revoke all on function public.get_group_members(uuid) from public;
revoke all on function public.update_group_member_role(uuid, uuid, public.group_role) from public;
revoke all on function public.remove_group_member(uuid, uuid) from public;
revoke all on function public.regenerate_group_invite_code(uuid) from public;
revoke all on function public.delete_match_record(uuid, uuid) from public;

grant execute on function public.is_group_organizer(uuid) to authenticated;
grant execute on function public.create_group_with_owner(text) to authenticated;
grant execute on function public.join_group_by_invite(text) to authenticated;
grant execute on function public.get_my_groups() to authenticated;
grant execute on function public.get_group_members(uuid) to authenticated;
grant execute on function public.update_group_member_role(uuid, uuid, public.group_role) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.regenerate_group_invite_code(uuid) to authenticated;
grant execute on function public.delete_match_record(uuid, uuid) to authenticated;
