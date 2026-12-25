-- Klore: the lore side of the app. Everything here is added next to Wushi's tables, so the live app keeps working.
--
-- Lore belongs to a group and stays when its author leaves. Every table carries group_id, and composite foreign
-- keys keep a row and what it points at in the same group.
-- Clients write rows directly under RLS. Functions exist only where a rule spans several rows.

-- ---------------------------------------------------------------- Group look and nicknames

-- The group's look, read by src/lib/theme.ts. {} is the default plain dark look.
alter table groups
  add column theme jsonb not null default '{}' check (jsonb_typeof(theme) = 'object' and length(theme::text) <= 1000),
  add column icon_url text;
-- Groups from before Klore are Stone's: they keep the black and yellow "19" look.
update groups set theme = '{"accent": "yellow", "coinName": "WuCoin", "coinText": "19", "coinStyle": "classic"}';

alter table group_members add column nickname text check (length(nickname) between 1 and 24);

-- Anyone in the group may change its name and look; invite codes and starting coins stay fixed.
revoke update on groups, group_members from authenticated, anon;
grant update (name, theme, icon_url) on groups to authenticated;
grant update (nickname) on group_members to authenticated;
create policy "members update group look" on groups for update to authenticated using (is_member(id));
create policy "set own nickname" on group_members for update to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------- Timeline

create table lore (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  created_by uuid references profiles on delete set null,
  size text not null check (size in ('big', 'small')),
  title text not null check (length(title) between 1 and 60),
  caption text check (length(caption) <= 140),
  starts_on date not null,
  ends_on date not null,
  cover_id uuid, -- a memory of this lore
  revealed_at timestamptz, -- big events: when the group vote was revealed
  created_at timestamptz not null default now(),
  unique (id, group_id),
  check (ends_on >= starts_on),
  check (size = 'big' or (ends_on = starts_on and revealed_at is null))
);
create index on lore (group_id, starts_on desc);

create table lore_people (
  lore_id uuid not null,
  group_id uuid not null,
  user_id uuid not null references profiles on delete cascade,
  primary key (lore_id, user_id),
  foreign key (lore_id, group_id) references lore (id, group_id) on delete cascade
);

create table memories (
  id uuid primary key default gen_random_uuid(),
  lore_id uuid not null,
  group_id uuid not null,
  created_by uuid default auth.uid() references profiles on delete set null,
  kind text not null check (kind in ('photo', 'video', 'words')),
  caption text check (length(caption) <= 500), -- for kind words, the memory itself
  path text, -- original file in the lore bucket
  thumb_path text, -- small copy shown in lists; videos use a still
  width int,
  height int,
  bytes bigint not null default 0,
  core boolean not null default false, -- won the group vote
  created_at timestamptz not null default now(),
  unique (id, lore_id),
  foreign key (lore_id, group_id) references lore (id, group_id) on delete cascade,
  check (case when kind = 'words' then path is null and caption is not null else path is not null end)
);
create index on memories (lore_id);
create index on memories (group_id);
alter table lore add foreign key (cover_id, id) references memories (id, lore_id) on delete set null (cover_id);

-- One version of the story per person, on the whole lore (memory_id null) or on one memory.
create table stories (
  id uuid primary key default gen_random_uuid(),
  lore_id uuid not null,
  group_id uuid not null,
  memory_id uuid,
  author_id uuid not null default auth.uid() references profiles on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  unique nulls not distinct (lore_id, memory_id, author_id),
  foreign key (lore_id, group_id) references lore (id, group_id) on delete cascade,
  foreign key (memory_id, lore_id) references memories (id, lore_id) on delete cascade
);

-- Fire reactions on small lore. The most-fired one of a month is its moment of the month.
create table lore_fires (
  lore_id uuid not null,
  group_id uuid not null,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  primary key (lore_id, user_id),
  foreign key (lore_id, group_id) references lore (id, group_id) on delete cascade
);

create view moments_of_month with (security_invoker = true) as
  select distinct on (l.group_id, date_trunc('month', l.starts_on))
    l.group_id, date_trunc('month', l.starts_on)::date as month, l.id as lore_id, count(*)::int as fires
  from lore l join lore_fires f on f.lore_id = l.id
  where l.size = 'small'
  group by l.id
  order by l.group_id, date_trunc('month', l.starts_on), count(*) desc, l.created_at;

-- Storage used per group, for the meter on the Group tab.
create view group_storage with (security_invoker = true) as
  select group_id, sum(bytes)::bigint as bytes from memories group by group_id;

create function was_there(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lore_people where lore_id = l and user_id = auth.uid());
$$;

-- Who was there: at least 3 members, or it isn't group lore.
create function set_lore_people(l uuid, people uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid; valid uuid[];
begin
  select group_id into g from lore where id = l;
  if g is null or not is_member(g) then raise exception 'Not found'; end if;
  -- Someone who has since left the group can stay on lore they were part of.
  select array_agg(distinct p) into valid from unnest(people) p
    where exists (select 1 from group_members where group_id = g and user_id = p)
       or exists (select 1 from lore_people where lore_id = l and user_id = p);
  if coalesce(array_length(valid, 1), 0) < 3 then raise exception 'Tag at least 3 people who were there'; end if;
  delete from lore_people where lore_id = l and user_id <> all (valid);
  insert into lore_people (lore_id, group_id, user_id) select l, g, p from unnest(valid) p on conflict do nothing;
end $$;

create function create_lore(g uuid, lore_size text, lore_title text, lore_caption text, starts date, ends date, people uuid[]) returns lore
language plpgsql security definer set search_path = public as $$
declare l lore;
begin
  if not is_member(g) then raise exception 'Not a member of this group'; end if;
  insert into lore (group_id, created_by, size, title, caption, starts_on, ends_on)
    values (g, auth.uid(), lore_size, trim(lore_title), nullif(trim(lore_caption), ''), starts, coalesce(ends, starts))
    returning * into l;
  perform set_lore_people(l.id, people);
  return l;
end $$;

-- Net coins each person won while the lore was happening, best first. The event page shows the first row.
create function lore_coin_results(l uuid) returns table (user_id uuid, net int)
language sql stable security invoker set search_path = public as $$
  select r.user_id, sum(r.amount)::int as net
  from lore join settled_results r on r.group_id = lore.group_id and r.settled_at::date between lore.starts_on and lore.ends_on
  where lore.id = l
  group by r.user_id
  order by net desc;
$$;

-- ---------------------------------------------------------------- Voting on core memories

-- After a big event ends, the people who were there swipe keep or skip on each memory. Votes stay secret until the reveal.
create table memory_votes (
  memory_id uuid not null,
  lore_id uuid not null,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  keep boolean not null,
  primary key (memory_id, user_id),
  foreign key (memory_id, lore_id) references memories (id, lore_id) on delete cascade
);

create function voting_open(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lore where id = l and size = 'big' and revealed_at is null and ends_on <= current_date);
$$;

-- Who has swiped on every memory. Says who is done, never how anyone voted.
create function vote_progress(l uuid) returns table (user_id uuid, done boolean)
language sql stable security definer set search_path = public as $$
  select p.user_id,
    not exists (select 1 from memories m where m.lore_id = l
      and not exists (select 1 from memory_votes v where v.memory_id = m.id and v.user_id = p.user_id))
  from lore_people p
  where p.lore_id = l and is_member(p.group_id);
$$;

-- Keeps the top memories that at least half the voters kept: up to 3 for a one-day event, 10 for a trip. Needs 3 people done, so one busy friend can't block it.
create function reveal_lore(l uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e lore; best uuid;
begin
  select * into e from lore where id = l for update;
  if e.id is null or not is_member(e.group_id) or not was_there(l) then raise exception 'Only people who were there can reveal it'; end if;
  if not voting_open(l) then raise exception 'Voting is not open'; end if;
  if not exists (select 1 from memories where lore_id = l) then raise exception 'Nothing to vote on yet'; end if;
  if (select count(*) from vote_progress(l) where done) < 3 then raise exception 'At least 3 people need to finish voting'; end if;

  with ranked as (
    select m.id, m.kind, row_number() over (order by count(*) filter (where v.keep) desc, m.created_at) as place
    from memories m join memory_votes v on v.memory_id = m.id
    where m.lore_id = l
    group by m.id
    having count(*) filter (where v.keep) * 2 >= count(*)
  )
  update memories set core = true from ranked
    where memories.id = ranked.id and place <= case when e.starts_on = e.ends_on then 3 else 10 end;

  select m.id into best from memories m join memory_votes v on v.memory_id = m.id
    where m.lore_id = l and m.core and m.kind = 'photo'
    group by m.id order by count(*) filter (where v.keep) desc, m.created_at limit 1;
  update lore set revealed_at = now(), cover_id = coalesce(cover_id, best) where id = l;
end $$;

-- ---------------------------------------------------------------- Quotes

create table quotes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  created_by uuid default auth.uid() references profiles on delete set null,
  body text not null check (length(body) between 1 and 280),
  said_by uuid references profiles on delete set null, -- a member, or
  said_by_name text check (length(said_by_name) between 1 and 40), -- anyone else
  said_on date not null default current_date,
  lore_id uuid,
  created_at timestamptz not null default now(),
  check (num_nonnulls(said_by, said_by_name) <= 1),
  foreign key (lore_id, group_id) references lore (id, group_id) on delete set null (lore_id)
);
create index on quotes (group_id, said_on desc);

-- ---------------------------------------------------------------- Hall of Fame

create table hof_boards (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  kind text not null default 'custom' check (kind in ('characters', 'locations', 'custom')),
  name text not null check (length(name) between 1 and 30),
  created_by uuid default auth.uid() references profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (id, group_id)
);

-- A character is a member (member_id) or someone the group met. Locations and custom boards use only name.
create table hof_entries (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null,
  group_id uuid not null,
  name text not null check (length(name) between 1 and 40),
  member_id uuid references profiles on delete set null,
  why text check (length(why) <= 140),
  photo_id uuid references memories on delete set null,
  created_by uuid default auth.uid() references profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (id, board_id),
  unique (id, group_id),
  foreign key (board_id, group_id) references hof_boards (id, group_id) on delete cascade
);

-- Each member's own top 5 per board.
create table hof_picks (
  board_id uuid not null,
  entry_id uuid not null,
  user_id uuid not null references profiles on delete cascade,
  rank int not null check (rank between 1 and 5),
  primary key (board_id, user_id, rank),
  unique (board_id, user_id, entry_id),
  foreign key (entry_id, board_id) references hof_entries (id, board_id) on delete cascade
);

-- Characters and locations tagged on lore, so an entry's page can show the lore behind it.
create table lore_tags (
  lore_id uuid not null,
  entry_id uuid not null,
  group_id uuid not null,
  primary key (lore_id, entry_id),
  foreign key (lore_id, group_id) references lore (id, group_id) on delete cascade,
  foreign key (entry_id, group_id) references hof_entries (id, group_id) on delete cascade
);

create function set_hof_picks(b uuid, entries uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member((select group_id from hof_boards where id = b)) then raise exception 'Not found'; end if;
  delete from hof_picks where board_id = b and user_id = auth.uid();
  insert into hof_picks (board_id, entry_id, user_id, rank)
    select b, e, auth.uid(), n from unnest(entries) with ordinality as t(e, n);
end $$;

-- The group's list: a first place is worth 5 points, a fifth place 1.
create view hof_rankings with (security_invoker = true) as
  select e.group_id, e.board_id, e.id as entry_id, sum(6 - p.rank)::int as points, count(*)::int as voters
  from hof_entries e join hof_picks p on p.entry_id = e.id
  group by e.id;

-- Every group starts with the two boards Stone's group already keeps.
create function create_default_boards() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into hof_boards (group_id, kind, name, created_by) values
    (new.id, 'characters', 'Lore characters', new.created_by), (new.id, 'locations', 'Lore locations', new.created_by);
  return new;
end $$;
create trigger default_boards after insert on groups for each row execute function create_default_boards();
insert into hof_boards (group_id, kind, name, created_by)
  select g.id, k.kind, k.name, g.created_by
  from groups g, (values ('characters', 'Lore characters'), ('locations', 'Lore locations')) k(kind, name);

-- ---------------------------------------------------------------- Yearly awards ("awards" is Wushi's view of coin winners)

create table award_seasons (
  group_id uuid not null references groups on delete cascade,
  year int not null check (year between 2000 and 2100),
  phase text not null default 'nominate' check (phase in ('nominate', 'vote', 'revealed')),
  primary key (group_id, year)
);

create table season_awards (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  year int not null,
  name text not null check (length(name) between 1 and 50),
  winner_id uuid, -- the winning nomination, set at the reveal and kept for good
  created_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (group_id, year) references award_seasons on delete cascade
);
create unique index on season_awards (group_id, year, lower(name));

create table award_nominations (
  id uuid primary key default gen_random_uuid(),
  award_id uuid not null,
  group_id uuid not null,
  nominated_by uuid default auth.uid() references profiles on delete set null,
  name text not null check (length(name) between 1 and 60),
  member_id uuid references profiles on delete set null, -- when the nominee is a member
  lore_id uuid, -- the proof
  photo_id uuid references memories on delete set null, -- its picture; without one, the proof's cover
  why text check (length(why) <= 140),
  created_at timestamptz not null default now(),
  unique (id, award_id),
  foreign key (award_id, group_id) references season_awards (id, group_id) on delete cascade,
  foreign key (lore_id, group_id) references lore (id, group_id) on delete set null (lore_id)
);
create unique index on award_nominations (award_id, lower(name)); -- one entry per nominee, so votes never split
alter table season_awards add foreign key (winner_id, id) references award_nominations (id, award_id) on delete set null (winner_id);

create table award_votes (
  award_id uuid not null,
  nomination_id uuid not null,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  primary key (award_id, user_id),
  foreign key (nomination_id, award_id) references award_nominations (id, award_id) on delete cascade
);

create function award_phase(a uuid) returns text
language sql stable security definer set search_path = public as $$
  select s.phase from season_awards w join award_seasons s using (group_id, year) where w.id = a and is_member(w.group_id);
$$;

create function start_award_season(g uuid, season_year int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(g) then raise exception 'Not a member of this group'; end if;
  insert into award_seasons (group_id, year) values (g, season_year);
  insert into season_awards (group_id, year, name)
    select g, season_year, n from unnest(array['Core Memory of the Year', 'New Lore Character of the Year', 'Lore Location of the Year', 'Greatest Comeback']) n;
end $$;

-- Who has voted so far. Says who, never for whom.
create function award_voters(g uuid, season_year int) returns table (user_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct v.user_id from award_votes v join season_awards a on a.id = v.award_id
  where a.group_id = g and a.year = season_year and is_member(g);
$$;

-- nominate -> vote -> revealed. next_phase is the step the caller saw on screen, so two people tapping at once
-- can't skip one. The reveal fixes the winners: most votes, earliest nomination on a tie.
create function advance_award_season(g uuid, season_year int, next_phase text) returns text
language plpgsql security definer set search_path = public as $$
declare s award_seasons;
begin
  if not is_member(g) then raise exception 'Not a member of this group'; end if;
  select * into s from award_seasons where group_id = g and year = season_year for update;
  if next_phase is distinct from (case s.phase when 'nominate' then 'vote' when 'vote' then 'revealed' end) then
    raise exception 'The season already moved on';
  end if;
  if s.phase = 'nominate' then
    if not exists (select 1 from award_nominations n join season_awards a on a.id = n.award_id where a.group_id = g and a.year = season_year) then
      raise exception 'Nominate someone first';
    end if;
    s.phase := 'vote';
  else
    if (select count(*) from award_voters(g, season_year)) < 3 then
      raise exception 'At least 3 people need to vote';
    end if;
    s.phase := 'revealed';
    update season_awards a set winner_id = (
      select n.id from award_nominations n join award_votes v on v.nomination_id = n.id
      where n.award_id = a.id group by n.id order by count(*) desc, n.created_at limit 1)
      where a.group_id = g and a.year = season_year;
  end if;
  update award_seasons set phase = s.phase where group_id = g and year = season_year;
  return s.phase;
end $$;

-- ---------------------------------------------------------------- Notices: the bell and phone notifications

create table notices (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  user_id uuid references profiles on delete cascade, -- null: everyone in the group
  actor_id uuid references profiles on delete set null,
  -- 'look' never reaches phones. 'todo' only does that: the bell shows to-dos live instead, until they are done.
  kind text not null check (kind in ('look', 'tagged', 'quoted', 'reveal', 'awards', 'bet', 'month', 'todo')),
  body text not null,
  path text not null, -- the screen it opens
  key text unique, -- for reminders: the same one is never sent twice
  pushed_at timestamptz, -- when it was handed to send-push
  created_at timestamptz not null default now()
);
create index on notices (group_id, created_at desc);

-- Everything up to here was seen in the bell, on any device. New members start with nothing unread.
alter table group_members add column notices_seen_at timestamptz not null default now();
grant update (notices_seen_at) on group_members to authenticated;

create function member_name(g uuid, u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(m.nickname, p.display_name, p.username)
  from profiles p left join group_members m on m.user_id = p.id and m.group_id = g where p.id = u;
$$;

create function notify_look() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Trying out looks saves many times: keep one notice per person per hour.
  delete from notices where group_id = new.id and kind = 'look' and actor_id = auth.uid() and created_at > now() - interval '1 hour';
  insert into notices (group_id, actor_id, kind, body, path)
    values (new.id, auth.uid(), 'look', coalesce(member_name(new.id, auth.uid()), 'Someone') || ' changed the group''s look', '/group');
  return new;
end $$;
create trigger notify_look after update of name, theme, icon_url on groups for each row
  when ((old.name, old.theme, old.icon_url) is distinct from (new.name, new.theme, new.icon_url)) execute function notify_look();

create function notify_tagged() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from auth.uid() then
    insert into notices (group_id, user_id, actor_id, kind, body, path)
      select new.group_id, new.user_id, auth.uid(), 'tagged', 'You''re in ' || title, '/lore/' || id from lore where id = new.lore_id;
  end if;
  return new;
end $$;
create trigger notify_tagged after insert on lore_people for each row execute function notify_tagged();

create function notify_quoted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.said_by is not null and new.said_by is distinct from auth.uid() then
    insert into notices (group_id, user_id, actor_id, kind, body, path)
      values (new.group_id, new.said_by, auth.uid(), 'quoted', coalesce(member_name(new.group_id, auth.uid()), 'Someone') || ' quoted you', '/quotes');
  end if;
  return new;
end $$;
create trigger notify_quoted after insert on quotes for each row execute function notify_quoted();

create function notify_reveal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notices (group_id, actor_id, kind, body, path)
    values (new.group_id, auth.uid(), 'reveal', new.title || ': the core memories are in', '/lore/' || new.id);
  return new;
end $$;
create trigger notify_reveal after update of revealed_at on lore for each row
  when (old.revealed_at is null and new.revealed_at is not null) execute function notify_reveal();

create function notify_season() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notices (group_id, actor_id, kind, body, path)
    values (new.group_id, auth.uid(), 'awards', case new.phase
      when 'nominate' then new.year || ' awards: nominations are open'
      when 'vote' then new.year || ' awards: time to vote'
      else new.year || ' awards: the winners are in' end, '/awards/' || new.year);
  return new;
end $$;
create trigger notify_season after insert or update of phase on award_seasons for each row execute function notify_season();

-- The maker proposed who won: the people with coins on it can confirm. The person it is about is never told.
create function notify_proposed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notices (group_id, user_id, actor_id, kind, body, path)
    select distinct new.group_id, w.user_id, auth.uid(), 'todo', 'Confirm who won: ' || new.title, '/group/' || new.group_id || '/friendly/' || new.id
    from friendly_wagers w where w.bet_id = new.id and w.user_id <> new.maker_id;
  return new;
end $$;
create trigger notify_proposed after update of proposed_side on friendly_bets for each row
  when (old.proposed_side is null and new.proposed_side is not null and new.status = 'open') execute function notify_proposed();

-- Anything with coins on it settled: tell each person what they won or lost. Every settle function writes its
-- payouts after its settlements row, so this waits for the end of the transaction.
create function notify_settled() returns trigger
language plpgsql security definer set search_path = public as $$
declare what text; link text;
begin
  select title, path into what, link from (
    select title, '/group/' || group_id || '/friendly/' || id from friendly_bets where id = new.ref_id
    union all select name, '/group/' || group_id || '/events/' || id from events where id = new.ref_id
    union all select title, '/group/' || group_id || '/brackets/' || id from brackets where id = new.ref_id
    union all select g.away_team || ' @ ' || g.home_team, '/my-bets' from sports_bets b join games g on g.id = b.game_id where b.id = new.ref_id
    union all select b.player || ', ' || g.away_team || ' @ ' || g.home_team, '/my-bets' from prop_bets b join games g on g.id = b.game_id where b.id = new.ref_id
    union all select count(*) || '-leg parlay', '/my-bets' from parlay_legs where parlay_id = new.ref_id having count(*) > 0
    union all select m.team1_name || ' vs ' || m.team2_name, '/my-bets' from fantasy_bets b join fantasy_matchups m on m.id = b.matchup_id where b.id = new.ref_id
  ) bets (title, path);
  if what is null then return null; end if; -- deleted in the same transaction
  insert into notices (group_id, user_id, actor_id, kind, body, path)
    select group_id, user_id, auth.uid(), 'bet',
      case when sum(amount) > 0 then 'You won ' || sum(amount) when sum(amount) < 0 then 'You lost ' || -sum(amount) else 'Coins back' end || ': ' || what, link
    from ledger_entries where ref_id = new.ref_id and user_id is distinct from auth.uid()
    group by group_id, user_id;
  return null;
end $$;
create constraint trigger notify_settled after insert on settlements deferrable initially deferred
  for each row execute function notify_settled();

-- What becomes due just because time passed. Run hourly during the day (see the schedule below); key stops repeats.
create function notify_due() returns void
language sql security definer set search_path = public as $$
  -- A big event is over: vote. New events get a day to collect memories first.
  insert into notices (group_id, user_id, kind, body, path, key)
    select l.group_id, p.user_id, 'todo', 'Pick the core memories of ' || l.title, '/lore/' || l.id || '/vote', 'vote:' || l.id || ':' || p.user_id
    from lore l join lore_people p on p.lore_id = l.id
    where l.size = 'big' and l.revealed_at is null and l.ends_on < current_date and l.created_at < now() - interval '1 day'
      and exists (select 1 from memories m where m.lore_id = l.id
        and not exists (select 1 from memory_votes v where v.memory_id = m.id and v.user_id = p.user_id))
    on conflict (key) do nothing;

  insert into notices (group_id, user_id, kind, body, path, key)
    select group_id, maker_id, 'todo', 'Betting closed, say who won: ' || title, '/group/' || group_id || '/friendly/' || id, 'settle:' || id
    from friendly_bets where status = 'open' and closes_at <= now() and proposed_side is null
    on conflict (key) do nothing;

  insert into notices (group_id, user_id, kind, body, path, key)
    select b.group_id, p.user_id, 'todo', 'Last day for your picks: ' || b.title, '/group/' || b.group_id || '/brackets/' || b.id, 'picks:' || b.id || ':' || p.user_id
    from brackets b join bracket_players p on p.bracket_id = b.id
    where b.status = 'open' and p.picks_submitted_at is null and b.picks_deadline between now() and now() + interval '1 day'
    on conflict (key) do nothing;

  insert into notices (group_id, user_id, kind, body, path, key)
    select group_id, host_id, 'todo', 'Picks are locked, enter the results: ' || title, '/group/' || group_id || '/brackets/' || id, 'results:' || id
    from brackets where status = 'open' and picks_deadline <= now()
    on conflict (key) do nothing;

  -- Last month's coin winner, and last year's in January. Ties share it.
  insert into notices (group_id, kind, body, path, key)
    select group_id, 'month', string_agg(member_name(group_id, user_id), ' and ') || ' won ' ||
        case kind when 'month' then trim(to_char(period_start, 'Month')) else 'the year ' || to_char(period_start, 'YYYY') end || ' with +' || max(net),
      '/leaderboard', kind || ':' || group_id || ':' || period_start
    from awards
    where period_start = (date_trunc(kind, now()) - ('1 ' || kind)::interval)::date
    group by group_id, kind, period_start
    on conflict (key) do nothing;
$$;
revoke execute on function notify_due from public, anon, authenticated;

-- One row per browser or phone that turned phone notifications on.
create table push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

-- A shared phone keeps its endpoint when someone else signs in, so the row moves to whoever is signed in now.
create function save_push_subscription(p_endpoint text, p_keys jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into push_subscriptions (endpoint, keys) values (p_endpoint, p_keys)
    on conflict (endpoint) do update set user_id = excluded.user_id, keys = excluded.keys;
end $$;

-- What send-push has to send: one message per phone and group, however many notices came in together.
-- Handing notices out marks them, so nothing is sent twice. Anything over an hour old stays in the bell only.
create function claim_pushes() returns table (endpoint text, keys jsonb, group_id uuid, title text, body text, path text)
language sql security definer set search_path = public as $$
  with claimed as (
    update notices set pushed_at = now()
    where pushed_at is null and kind <> 'look' and created_at > now() - interval '1 hour'
    returning *
  )
  select s.endpoint, s.keys, g.id, g.name, string_agg(c.body, E'\n' order by c.created_at, c.body),
    case when count(*) = 1 then min(c.path) else '/notifications' end
  from claimed c
  join groups g on g.id = c.group_id
  join group_members m on m.group_id = c.group_id and (c.user_id is null or c.user_id = m.user_id) and m.user_id is distinct from c.actor_id
  join push_subscriptions s on s.user_id = m.user_id
  group by s.endpoint, s.keys, g.id, g.name;
$$;
revoke execute on function claim_pushes from public, anon, authenticated;
grant execute on function claim_pushes to service_role;

-- New notices wake send-push. Uses the Vault secrets sync-sports already set up (README). Without them, or if the
-- call can't be queued, the notice is still in the bell, so this must never stop the write that caused it.
create function wake_send_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if to_regnamespace('net') is null or to_regnamespace('vault') is null then return null; end if;
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-push',
    headers := jsonb_build_object('x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 30000);
  return null;
exception when others then
  raise warning 'send-push not called: %', sqlerrm;
  return null;
end $$;
create trigger wake_send_push after insert on notices for each statement execute function wake_send_push();

-- Hourly, 16:00 to 23:00 UTC: 8am to 3pm Pacific (9 to 4 in summer), so a reminder never buzzes at night.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('klore-notify-due', '0 16-23 * * *', 'select public.notify_due()');
  end if;
end $$;

-- ---------------------------------------------------------------- Password recovery

-- Accounts have no email, so each one can hold a recovery code: shown once, stored hashed, used up by a reset.
create table recovery_codes (
  user_id uuid primary key references profiles on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);

create function new_recovery_code(u uuid) returns text
language plpgsql security definer set search_path = public as $$
declare code text := upper(encode(extensions.gen_random_bytes(8), 'hex'));
begin
  insert into recovery_codes (user_id, code_hash) values (u, encode(sha256(convert_to(code, 'utf8')), 'hex'))
    on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = now();
  return regexp_replace(code, '(....)(....)(....)(....)', '\1-\2-\3-\4');
end $$;
revoke execute on function new_recovery_code from public, anon, authenticated;

create function create_recovery_code() returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return new_recovery_code(auth.uid());
end $$;

-- When the caller's current code was made; null means they have none (accounts from before Klore).
create function recovery_code_made() returns timestamptz
language sql stable security definer set search_path = public as $$
  select created_at from recovery_codes where user_id = auth.uid();
$$;

-- Called signed out. Returns the next recovery code. The code is 64 random bits, so it can't be guessed.
create function reset_password(for_username text, code text, new_password text) returns text
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if length(new_password) < 6 then raise exception 'Password: at least 6 characters'; end if;
  select p.id into u from profiles p join recovery_codes r on r.user_id = p.id
    where lower(p.username) = lower(trim(for_username))
      and r.code_hash = encode(sha256(convert_to(upper(regexp_replace(code, '[^0-9a-zA-Z]', '', 'g')), 'utf8')), 'hex');
  if u is null then raise exception 'Wrong username or recovery code'; end if;
  update auth.users set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')) where id = u;
  return new_recovery_code(u);
end $$;

-- ---------------------------------------------------------------- Invites

-- What an invite link opens, shown before joining and also signed out. Whoever holds the code could join and see all
-- of this anyway. No row: the code is wrong.
create function preview_invite(code text) returns table (name text, theme jsonb, icon_url text, member_count int, faces jsonb, joined boolean)
language sql stable security definer set search_path = public as $$
  select g.name, g.theme, g.icon_url,
    (select count(*)::int from group_members where group_id = g.id),
    (select coalesce(jsonb_agg(jsonb_build_object('name', member_name(g.id, f.user_id), 'url', f.avatar_url)), '[]')
      from (select m.user_id, p.avatar_url from group_members m join profiles p on p.id = m.user_id
        where m.group_id = g.id order by m.joined_at, p.username limit 4) f),
    is_member(g.id)
  from groups g where g.invite_code = upper(trim(code));
$$;

-- ---------------------------------------------------------------- Files

-- Private bucket: <group id>/<user id>/<file>. Members read their group's files, everyone writes only their own.
insert into storage.buckets (id, name, public, file_size_limit) values ('lore', 'lore', false, 52428800);
create policy "members read lore files" on storage.objects for select to authenticated
  using (bucket_id = 'lore' and is_member(((storage.foldername(name))[1])::uuid));
create policy "add own lore files" on storage.objects for insert to authenticated
  with check (bucket_id = 'lore' and is_member(((storage.foldername(name))[1])::uuid) and (storage.foldername(name))[2] = auth.uid()::text);
create policy "delete own lore files" on storage.objects for delete to authenticated
  using (bucket_id = 'lore' and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------------------------------------------------------------- Row level security

alter table lore enable row level security;
alter table lore_people enable row level security;
alter table memories enable row level security;
alter table stories enable row level security;
alter table lore_fires enable row level security;
alter table memory_votes enable row level security;
alter table quotes enable row level security;
alter table hof_boards enable row level security;
alter table hof_entries enable row level security;
alter table hof_picks enable row level security;
alter table lore_tags enable row level security;
alter table award_seasons enable row level security;
alter table season_awards enable row level security;
alter table award_nominations enable row level security;
alter table award_votes enable row level security;
alter table notices enable row level security;
alter table push_subscriptions enable row level security;
alter table recovery_codes enable row level security; -- no policies: only the functions above touch it

-- Read: members see their group's rows.
create policy "members read" on lore for select to authenticated using (is_member(group_id));
create policy "members read" on lore_people for select to authenticated using (is_member(group_id));
create policy "members read" on memories for select to authenticated using (is_member(group_id));
create policy "members read" on stories for select to authenticated using (is_member(group_id));
create policy "members read" on lore_fires for select to authenticated using (is_member(group_id));
create policy "members read" on quotes for select to authenticated using (is_member(group_id));
create policy "members read" on hof_boards for select to authenticated using (is_member(group_id));
create policy "members read" on hof_entries for select to authenticated using (is_member(group_id));
create policy "members read" on hof_picks for select to authenticated using (is_member((select group_id from hof_boards where id = board_id)));
create policy "members read" on lore_tags for select to authenticated using (is_member(group_id));
create policy "members read" on award_seasons for select to authenticated using (is_member(group_id));
create policy "members read" on season_awards for select to authenticated using (is_member(group_id));
create policy "members read" on award_nominations for select to authenticated using (is_member(group_id));
create policy "read own notices" on notices for select to authenticated using (is_member(group_id) and coalesce(user_id, auth.uid()) = auth.uid());

-- Lore: made through create_lore. Any member may fix the words, dates and cover; only its maker may delete it.
revoke insert, update on lore from authenticated, anon;
grant update (title, caption, starts_on, ends_on, cover_id) on lore to authenticated;
create policy "members edit lore" on lore for update to authenticated using (is_member(group_id));
create policy "delete own lore" on lore for delete to authenticated using (created_by = auth.uid() and is_member(group_id));

-- Memories: added by people who were there. core and the file are never edited by clients.
revoke update on memories from authenticated, anon;
grant update (caption) on memories to authenticated;
create policy "add memories to lore I was at" on memories for insert to authenticated
  with check (created_by = auth.uid() and not core and is_member(group_id) and was_there(lore_id));
create policy "edit own memory" on memories for update to authenticated using (created_by = auth.uid());
create policy "delete own memory" on memories for delete to authenticated using (created_by = auth.uid());

create policy "write own story" on stories for insert to authenticated with check (author_id = auth.uid() and is_member(group_id));
create policy "edit own story" on stories for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid() and is_member(group_id));
create policy "delete own story" on stories for delete to authenticated using (author_id = auth.uid());

create policy "add own fire" on lore_fires for insert to authenticated with check (user_id = auth.uid() and is_member(group_id));
create policy "remove own fire" on lore_fires for delete to authenticated using (user_id = auth.uid());

-- Votes: your own until the reveal, then everyone's.
create policy "read votes" on memory_votes for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from lore where lore.id = lore_id and revealed_at is not null));
create policy "vote" on memory_votes for insert to authenticated with check (user_id = auth.uid() and was_there(lore_id) and voting_open(lore_id));
create policy "change vote" on memory_votes for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and was_there(lore_id) and voting_open(lore_id));

create policy "add quote" on quotes for insert to authenticated with check (created_by = auth.uid() and is_member(group_id));
create policy "edit own quote" on quotes for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid() and is_member(group_id));
create policy "delete own quote" on quotes for delete to authenticated using (created_by = auth.uid());

-- Boards and entries belong to the group: anyone adds, only the maker removes. hof_picks go through set_hof_picks.
create policy "add board" on hof_boards for insert to authenticated with check (created_by = auth.uid() and kind = 'custom' and is_member(group_id));
create policy "delete own board" on hof_boards for delete to authenticated using (created_by = auth.uid() and kind = 'custom');
create policy "add entry" on hof_entries for insert to authenticated with check (created_by = auth.uid() and is_member(group_id));
create policy "edit entry" on hof_entries for update to authenticated using (is_member(group_id));
create policy "delete own entry" on hof_entries for delete to authenticated using (created_by = auth.uid());
create policy "tag lore" on lore_tags for insert to authenticated with check (is_member(group_id));
create policy "untag lore" on lore_tags for delete to authenticated using (is_member(group_id));

-- Awards: categories and nominations change only while nominating, votes only while voting and never for yourself.
revoke update on season_awards from authenticated, anon;
create policy "add award" on season_awards for insert to authenticated with check (winner_id is null and is_member(group_id)
  and exists (select 1 from award_seasons s where s.group_id = season_awards.group_id and s.year = season_awards.year and s.phase = 'nominate')
  and (select count(*) from season_awards a where a.group_id = season_awards.group_id and a.year = season_awards.year) < 8);
create policy "remove award" on season_awards for delete to authenticated using (award_phase(id) = 'nominate');
create policy "nominate" on award_nominations for insert to authenticated with check (nominated_by = auth.uid() and award_phase(award_id) = 'nominate');
create policy "take back nomination" on award_nominations for delete to authenticated using (nominated_by = auth.uid() and award_phase(award_id) = 'nominate');
create policy "read award votes" on award_votes for select to authenticated using (user_id = auth.uid() or award_phase(award_id) = 'revealed');
create policy "vote for an award" on award_votes for insert to authenticated with check (user_id = auth.uid() and award_phase(award_id) = 'vote'
  and not exists (select 1 from award_nominations n where n.id = nomination_id and n.member_id = auth.uid()));
create policy "change award vote" on award_votes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and award_phase(award_id) = 'vote'
  and not exists (select 1 from award_nominations n where n.id = nomination_id and n.member_id = auth.uid()));

create policy "own push subscriptions" on push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke execute on function create_lore, set_lore_people, reveal_lore, vote_progress, lore_coin_results, set_hof_picks,
  start_award_season, advance_award_season, award_voters, create_recovery_code, recovery_code_made, member_name,
  save_push_subscription from public, anon;
