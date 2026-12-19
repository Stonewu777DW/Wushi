-- Bracket challenges: single-elimination bracket of 4, 8 or 16 seeded entrants (free text).
-- Members pay a WuCoin buy-in to join and pick the winner of every matchup before the deadline.
-- The host then enters real winners round by round. Every coin movement is a ledger entry with
-- ref_id = bracket id.
--
-- Matches are numbered 1..size-1, round by round. In a bracket of 8: matches 1-4 are round 1
-- (seeds 1v2, 3v4, 5v6, 7v8), matches 5-6 are round 2 (winners of 1+2 and of 3+4), match 7 is the final.
-- A pick or result is the winning entrant's seed number (1..size).
-- Scoring per correct pick: 1 point in round 1, then 2, 4, 8 (round n is worth 2^(n-1)).
-- The pot (buy_in * players) is split between the top score(s); a tie splits evenly and the
-- rounding remainder is kept by the house (not paid out).

alter type ledger_reason add value 'bracket_buy_in';
alter type ledger_reason add value 'bracket_payout';
alter type ledger_reason add value 'bracket_refund';

create type bracket_status as enum ('open', 'completed', 'cancelled');

create table brackets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  host_id uuid not null references profiles,
  title text not null check (length(title) between 1 and 60),
  entrants text[] not null check (cardinality(entrants) in (4, 8, 16)), -- seed order: index = seed
  buy_in int not null check (buy_in > 0),
  picks_deadline timestamptz not null,
  status bracket_status not null default 'open',
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on brackets (group_id);

create table bracket_players (
  bracket_id uuid not null references brackets on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  picks_submitted_at timestamptz,
  score int,   -- set on completion
  payout int check (payout > 0),
  primary key (bracket_id, user_id)
);

create table bracket_picks (
  bracket_id uuid not null,
  user_id uuid not null,
  match int not null check (match > 0),
  winner int not null check (winner > 0),
  primary key (bracket_id, user_id, match),
  foreign key (bracket_id, user_id) references bracket_players on delete cascade
);

create table bracket_results (
  bracket_id uuid not null references brackets on delete cascade,
  match int not null check (match > 0),
  winner int not null check (winner > 0),
  primary key (bracket_id, match)
);

alter table brackets enable row level security;
alter table bracket_players enable row level security;
alter table bracket_picks enable row level security;
alter table bracket_results enable row level security;

create policy "members read brackets" on brackets for select to authenticated using (is_member(group_id));
create policy "members read bracket players" on bracket_players for select to authenticated
  using (is_member((select group_id from brackets where id = bracket_id)));
create policy "members read bracket results" on bracket_results for select to authenticated
  using (is_member((select group_id from brackets where id = bracket_id)));
-- Your own picks any time; everyone else's only once the deadline has passed.
create policy "read picks after deadline" on bracket_picks for select to authenticated
  using (user_id = auth.uid()
         or (select is_member(group_id) and picks_deadline <= now() from brackets where id = bracket_id));
-- No write policies: everything changes through the functions below.

-- Round (1-based) and position within the round (1-based) of a match.
create function bracket_match_round(size int, match int) returns table (round int, pos int)
language plpgsql immutable as $$
declare
  r int := 1;
  start int := 0;  -- matches before this round
  cnt int := size / 2;
begin
  while match > start + cnt loop
    start := start + cnt;
    cnt := cnt / 2;
    r := r + 1;
  end loop;
  return query select r, match - start;
end $$;

-- The two entrants meeting in a match, given the winners of earlier matches (winners[m] = winner of match m).
-- Round 1 is fixed by seed order; later rounds are the winners of the two feeder matches.
create function bracket_participants(size int, match int, winners int[]) returns int[]
language plpgsql immutable as $$
declare
  r int;
  p int;
  prev_start int;
begin
  select * into r, p from bracket_match_round(size, match);
  if r = 1 then return array[2 * p - 1, 2 * p]; end if;
  prev_start := size - size / (2 ^ (r - 2))::int; -- matches before round r-1
  return array[winners[prev_start + 2 * p - 1], winners[prev_start + 2 * p]];
end $$;

-- Points per player: each pick that matches the host's result, weighted by round.
create view bracket_scores with (security_invoker = true) as
  select bp.bracket_id, bp.user_id,
         coalesce(sum(case when pk.winner = r.winner then 2 ^ (m.round - 1) end), 0)::int as score
  from bracket_players bp
  join brackets b on b.id = bp.bracket_id
  left join bracket_picks pk on pk.bracket_id = bp.bracket_id and pk.user_id = bp.user_id
  left join bracket_results r on r.bracket_id = pk.bracket_id and r.match = pk.match
  left join lateral bracket_match_round(cardinality(b.entrants), pk.match) m on true
  group by bp.bracket_id, bp.user_id;

create function create_bracket(g uuid, bracket_title text, bracket_entrants text[], buy_in_amount int, deadline timestamptz) returns brackets
language plpgsql security definer set search_path = public as $$
declare b brackets;
begin
  if not is_member(g) then raise exception 'Not a member of this group'; end if;
  if cardinality(bracket_entrants) not in (4, 8, 16) then raise exception 'A bracket needs 4, 8 or 16 entrants'; end if;
  bracket_entrants := (select array_agg(trim(x) order by o) from unnest(bracket_entrants) with ordinality as t(x, o));
  if exists (select 1 from unnest(bracket_entrants) x where length(x) not between 1 and 30) then
    raise exception 'Entrant names must be 1-30 characters';
  end if;
  if (select count(distinct lower(x)) from unnest(bracket_entrants) x) <> cardinality(bracket_entrants) then
    raise exception 'Entrant names must be different';
  end if;
  if deadline <= now() then raise exception 'The picks deadline must be in the future'; end if;
  insert into brackets (group_id, host_id, title, entrants, buy_in, picks_deadline)
    values (g, auth.uid(), bracket_title, bracket_entrants, buy_in_amount, deadline) returning * into b;
  return b;
end $$;

create function join_bracket(b_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b brackets;
begin
  select * into b from brackets where id = b_id for update;
  if b.id is null or not is_member(b.group_id) then raise exception 'Bracket not found'; end if;
  if b.status <> 'open' or b.picks_deadline <= now() then raise exception 'Bracket is closed to new players'; end if;
  perform 1 from group_members where group_id = b.group_id and user_id = auth.uid() for update;
  if (select coalesce(sum(amount), 0) from ledger_entries where group_id = b.group_id and user_id = auth.uid()) < b.buy_in then
    raise exception 'Not enough WuCoins';
  end if;
  if exists (select 1 from bracket_players where bracket_id = b.id and user_id = auth.uid()) then
    raise exception 'You have already joined this bracket';
  end if;
  insert into bracket_players (bracket_id, user_id) values (b.id, auth.uid());
  insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
    values (b.group_id, auth.uid(), -b.buy_in, 'bracket_buy_in', b.id);
end $$;

-- Your full set of picks: winners[m] = winning seed of match m, for all size-1 matches. Replaces earlier picks.
create function submit_bracket_picks(b_id uuid, winners int[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  b brackets;
  size int;
  m int;
begin
  select * into b from brackets where id = b_id for update;
  if b.id is null or not is_member(b.group_id) then raise exception 'Bracket not found'; end if;
  if b.status <> 'open' or b.picks_deadline <= now() then raise exception 'Picks are locked'; end if;
  if not exists (select 1 from bracket_players where bracket_id = b.id and user_id = auth.uid()) then
    raise exception 'Join the bracket first';
  end if;
  size := cardinality(b.entrants);
  if cardinality(winners) <> size - 1 then raise exception 'Pick a winner for all % matches', size - 1; end if;
  for m in 1 .. size - 1 loop
    if winners[m] is null or not (winners[m] = any (bracket_participants(size, m, winners))) then
      raise exception 'Pick for match % must be one of the two entrants in that match', m;
    end if;
  end loop;
  delete from bracket_picks where bracket_id = b.id and user_id = auth.uid();
  insert into bracket_picks (bracket_id, user_id, match, winner)
    select b.id, auth.uid(), i, winners[i] from generate_series(1, size - 1) i;
  update bracket_players set picks_submitted_at = now() where bracket_id = b.id and user_id = auth.uid();
end $$;

-- Host enters the winner of the next match (results go in order, so match must be the next one).
-- Entering the final scores everyone and pays the pot.
create function enter_bracket_result(b_id uuid, result_match int, result_winner int) returns void
language plpgsql security definer set search_path = public as $$
declare
  b brackets;
  size int;
  winners int[];
  done int;
  pot int;
  best int;
  n_best int;
begin
  select * into b from brackets where id = b_id for update;
  if b.id is null or not is_member(b.group_id) then raise exception 'Bracket not found'; end if;
  if b.host_id <> auth.uid() then raise exception 'Only the host can enter results'; end if;
  if b.status <> 'open' then raise exception 'Bracket is not open'; end if;
  if b.picks_deadline > now() then raise exception 'Results can be entered once picks are locked'; end if;
  size := cardinality(b.entrants);
  select coalesce(array_agg(winner order by match), '{}') into winners from bracket_results where bracket_id = b.id;
  done := cardinality(winners);
  if result_match <> done + 1 then raise exception 'Enter match % next', done + 1; end if;
  if not (result_winner = any (bracket_participants(size, result_match, winners))) then
    raise exception 'The winner must be one of the two entrants in that match';
  end if;
  insert into bracket_results (bracket_id, match, winner) values (b.id, result_match, result_winner);

  if result_match < size - 1 then return; end if;

  -- Final entered: score, pay, close.
  update bracket_players p set score = s.score from bracket_scores s
    where s.bracket_id = b.id and s.user_id = p.user_id and p.bracket_id = b.id;
  select count(*) * b.buy_in into pot from bracket_players where bracket_id = b.id;
  select max(score) into best from bracket_players where bracket_id = b.id;
  select count(*) into n_best from bracket_players where bracket_id = b.id and score = best;
  if n_best > 0 and pot / n_best > 0 then
    update bracket_players set payout = pot / n_best where bracket_id = b.id and score = best;
    insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
      select b.group_id, user_id, payout, 'bracket_payout', b.id from bracket_players where bracket_id = b.id and payout > 0;
  end if;
  update brackets set status = 'completed', completed_at = now() where id = b.id;
  insert into settlements (ref_id) values (b.id);
end $$;

-- Host cancels before the deadline: everyone who joined gets the buy-in back.
create function cancel_bracket(b_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b brackets;
begin
  select * into b from brackets where id = b_id for update;
  if b.id is null or not is_member(b.group_id) then raise exception 'Bracket not found'; end if;
  if b.host_id <> auth.uid() then raise exception 'Only the host can cancel'; end if;
  if b.status <> 'open' or b.picks_deadline <= now() then raise exception 'Only an open bracket before its deadline can be cancelled'; end if;
  insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
    select b.group_id, user_id, b.buy_in, 'bracket_refund', b.id from bracket_players where bracket_id = b.id;
  update brackets set status = 'cancelled' where id = b.id;
  insert into settlements (ref_id) values (b.id);
end $$;

revoke execute on function bracket_match_round, bracket_participants from public, anon;
revoke execute on function create_bracket, join_bracket, submit_bracket_picks, enter_bracket_result, cancel_bracket from anon;
