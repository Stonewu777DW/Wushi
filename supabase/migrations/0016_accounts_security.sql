-- Accounts, invites and who can see whom: invites that expire, a group owner, leaving and removing,
-- profiles visible only to people you share a group with, and a stronger password reset.

-- ---------------------------------------------------------------- Owner and invite expiry

alter table groups
  add column owner_id uuid references profiles on delete set null, -- null only once everyone has left
  add column invite_expires_at timestamptz not null default now() + interval '7 days',
  alter column invite_code set default upper(encode(extensions.gen_random_bytes(8), 'hex'));
-- Codes from before were short and never expired, so every group gets a new one.
update groups set owner_id = created_by, invite_code = default;

create or replace function create_group(group_name text) returns groups
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  insert into groups (name, created_by, owner_id) values (group_name, auth.uid(), auth.uid()) returning * into g;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  insert into ledger_entries (group_id, user_id, amount, reason) values (g.id, auth.uid(), g.starting_coins, 'starting_coins');
  return g;
end $$;

-- Members get their group back whatever the state of the link. Starting coins are paid once, so leaving and
-- coming back is no way to make coins.
create or replace function join_group(code text) returns groups
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  select * into g from groups where invite_code = upper(trim(code));
  if is_member(g.id) then return g; end if;
  if g.id is null or g.invite_expires_at <= now() then raise exception 'This invite expired. Ask for a new link.'; end if;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  if not exists (select 1 from ledger_entries where group_id = g.id and user_id = auth.uid() and reason = 'starting_coins') then
    insert into ledger_entries (group_id, user_id, amount, reason) values (g.id, auth.uid(), g.starting_coins, 'starting_coins');
  end if;
  return g;
end $$;

create function replace_invite(g uuid) returns groups
language sql security definer set search_path = public as $$
  update groups set invite_code = default, invite_expires_at = default where id = g returning *;
$$;

-- Any member can make a new link. The old one stops working at once.
create function new_invite(g uuid) returns groups
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(g) then raise exception 'Not a member of this group'; end if;
  return replace_invite(g);
end $$;

-- What an invite link opens, shown before joining and also signed out. No row: the code is wrong or expired.
drop function preview_invite(text);
create function preview_invite(code text)
returns table (name text, theme jsonb, icon_url text, member_count int, faces jsonb, joined boolean, started_on date, started_by text, memory_count int)
language sql stable security definer set search_path = public as $$
  select g.name, g.theme, g.icon_url,
    (select count(*)::int from group_members where group_id = g.id),
    (select coalesce(jsonb_agg(jsonb_build_object('name', member_name(g.id, f.user_id), 'url', f.avatar_url)), '[]')
      from (select m.user_id, p.avatar_url from group_members m join profiles p on p.id = m.user_id
        where m.group_id = g.id order by m.joined_at, p.username limit 4) f),
    is_member(g.id), g.created_at::date, member_name(g.id, g.created_by),
    (select count(*)::int from memories where group_id = g.id)
  from groups g where g.invite_code = upper(trim(code)) and (g.invite_expires_at > now() or is_member(g.id));
$$;

-- ---------------------------------------------------------------- Leaving and removing

-- Takes someone out of a group. Their lore and coin history stay. What only they could finish is called off and the
-- stakes go back: open bets they made, events and brackets they host. Their own bets elsewhere settle as usual.
create function depart(g uuid, u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b friendly_bets; e events; k brackets;
begin
  for b in select * from friendly_bets where group_id = g and maker_id = u and status = 'open' for update loop
    perform settle_friendly_bet(b, null);
  end loop;
  for e in select * from events where group_id = g and host_id = u and status = 'open' for update loop
    insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
      select g, user_id, e.buy_in, 'event_refund', e.id from event_players where event_id = e.id;
    update events set status = 'cancelled' where id = e.id;
    insert into settlements (ref_id) values (e.id);
  end loop;
  for k in select * from brackets where group_id = g and host_id = u and status = 'open' for update loop
    insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
      select g, user_id, k.buy_in, 'bracket_refund', k.id from bracket_players where bracket_id = k.id;
    update brackets set status = 'cancelled' where id = k.id;
    insert into settlements (ref_id) values (k.id);
  end loop;
  delete from group_members where group_id = g and user_id = u;
end $$;

create function leave_group(g uuid) returns void
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select owner_id into owner from groups where id = g for update;
  if not is_member(g) then raise exception 'Not a member of this group'; end if;
  if owner = auth.uid() then
    if (select count(*) from group_members where group_id = g) > 1 then raise exception 'Pick a new owner before you leave'; end if;
    update groups set owner_id = null where id = g;
  end if;
  perform depart(g, auth.uid());
end $$;

-- The invite link changes too, because the person removed knows it.
create function remove_member(g uuid, u uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select owner_id from groups where id = g for update) is distinct from auth.uid() then raise exception 'Only the owner can remove someone'; end if;
  if u = auth.uid() then raise exception 'Leave the group instead'; end if;
  perform depart(g, u);
  perform replace_invite(g);
end $$;

create function set_owner(g uuid, new_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select owner_id from groups where id = g for update) is distinct from auth.uid() then raise exception 'Only the owner can pick a new owner'; end if;
  if not exists (select 1 from group_members where group_id = g and user_id = new_owner) then raise exception 'That person is not in this group'; end if;
  update groups set owner_id = new_owner where id = g;
end $$;

-- ---------------------------------------------------------------- Who can see whom

create function shares_group(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members mine join group_members theirs using (group_id)
    where mine.user_id = auth.uid() and theirs.user_id = u);
$$;

drop policy "profiles readable by signed-in users" on profiles;
create policy "read own and group mates' profiles" on profiles for select to authenticated using (id = auth.uid() or shares_group(id));
drop policy "fantasy teams readable by signed-in users" on fantasy_teams;
create policy "read own and group mates' fantasy teams" on fantasy_teams for select to authenticated using (user_id = auth.uid() or shares_group(user_id));

-- ---------------------------------------------------------------- Password reset

-- Now also signs out every device and stops their phone notifications.
create or replace function reset_password(for_username text, code text, new_password text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if length(new_password) < 8 then raise exception 'Password: at least 8 characters'; end if;
  if new_password !~ '[^a-zA-Z0-9]' then raise exception 'Password: add a special character, like ! or ?'; end if;
  select p.id into u from profiles p join recovery_codes r on r.user_id = p.id
    where lower(p.username) = lower(trim(for_username))
      and r.code_hash = encode(sha256(convert_to(upper(regexp_replace(code, '[^0-9a-zA-Z]', '', 'g')), 'utf8')), 'hex');
  if u is null then raise exception 'Wrong username or recovery code'; end if;
  update auth.users set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')) where id = u;
  delete from auth.sessions where user_id = u;
  delete from push_subscriptions where user_id = u;
  return new_recovery_code(u);
end $$;
-- Changes nothing. Stops this migration here if it may not touch sessions, instead of breaking resets later.
delete from auth.sessions where false;

revoke execute on function replace_invite, depart from public, anon, authenticated;
revoke execute on function create_group, join_group, new_invite, leave_group, remove_member, set_owner, shares_group from public, anon;
grant execute on function create_group, join_group, new_invite, leave_group, remove_member, set_owner, shares_group to authenticated;
