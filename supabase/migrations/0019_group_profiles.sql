-- A profile for each group next to the main one, and birthdays. Nothing here is required.

-- nickname (0015) is the name. Empty means: show the main profile's.
alter table group_members
  add column avatar_url text check (length(avatar_url) <= 500),
  add column bio text check (length(bio) between 1 and 160);
grant update (avatar_url, bio) on group_members to authenticated; -- own row only, by "set own nickname"
alter policy "set own nickname" on group_members rename to "edit own group profile";

-- The day only: the year is never asked for or stored, so every birthday sits in 2000 (which has a February 29).
-- Group mates can read it, like the rest of the profile.
alter table profiles add column birthday date check (extract(year from birthday) = 2000);
grant update (birthday) on profiles to authenticated;

-- As in 0018, with the group's own photo first.
create or replace function group_people(g uuid) returns table (id uuid, name text, avatar_url text)
language sql stable security definer set search_path = public as $$
  select p.id, member_name(g, p.id), coalesce(m.avatar_url, p.avatar_url)
  from profiles p left join group_members m on m.group_id = g and m.user_id = p.id
  where is_member(g) and (m.user_id is not null
    or exists (select 1 from ledger_entries l where l.group_id = g and l.user_id = p.id and l.reason = 'starting_coins'));
$$;

-- As in 0016, with the group's own photo first.
create or replace function preview_invite(code text)
returns table (name text, theme jsonb, icon_url text, member_count int, faces jsonb, joined boolean, started_on date, started_by text, memory_count int)
language sql stable security definer set search_path = public as $$
  select g.name, g.theme, g.icon_url,
    (select count(*)::int from group_members where group_id = g.id),
    (select coalesce(jsonb_agg(jsonb_build_object('name', member_name(g.id, f.user_id), 'url', f.url)), '[]')
      from (select m.user_id, coalesce(m.avatar_url, p.avatar_url) as url from group_members m join profiles p on p.id = m.user_id
        where m.group_id = g.id order by m.joined_at, p.username limit 4) f),
    is_member(g.id), g.created_at::date, member_name(g.id, g.created_by),
    (select count(*)::int from memories where group_id = g.id)
  from groups g where g.invite_code = upper(trim(code)) and (g.invite_expires_at > now() or is_member(g.id));
$$;
