-- Player props: bet on one player's stat in a game (the app is the house, like sports_bets).
-- sync-sports writes prop lines before the game and stat results after it. Names are matched by player_key,
-- a normalized name (lowercase, no suffix like Jr. or III), written by the same code on both sides.
-- A prop bet locks the line (point + price) it was placed at.

create table game_props (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references games on delete cascade,
  market text not null check (market in ('player_pass_yds', 'player_pass_tds', 'player_rush_yds', 'player_reception_yds',
    'player_field_goals', 'player_pass_interceptions', 'player_anytime_td')),
  player text not null,
  player_key text not null,
  outcome text not null check (outcome in ('over', 'under', 'yes')), -- 'yes' only for player_anytime_td
  point numeric, -- null for anytime TD
  price int not null check (price <= -100 or price >= 100),
  updated_at timestamptz not null default now(),
  unique (game_id, market, player_key, outcome)
);

-- Final stat per player, from the ESPN box score.
create table prop_results (
  game_id text not null references games on delete cascade,
  market text not null,
  player_key text not null,
  value numeric not null,
  primary key (game_id, market, player_key)
);

create table prop_bets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  game_id text not null references games,
  market text not null,
  player text not null,
  player_key text not null,
  outcome text not null,
  point numeric,
  price int not null,
  stake int not null check (stake > 0),
  status sports_bet_status not null default 'open',
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index on prop_bets (game_id) where status = 'open';
create index on prop_bets (group_id, user_id);

alter table game_props enable row level security;
alter table prop_results enable row level security;
alter table prop_bets enable row level security;
create policy "props readable" on game_props for select to authenticated using (true);
create policy "prop results readable" on prop_results for select to authenticated using (true);
create policy "members read prop bets" on prop_bets for select to authenticated using (is_member(group_id));
-- No write policies: bets go through place_prop_bet; props and results are written by the service role.

create function place_prop_bet(p_group uuid, p_prop uuid, p_stake int)
returns prop_bets
language plpgsql security definer set search_path = public as $$
declare
  l game_props;
  b prop_bets;
  bal int;
begin
  perform 1 from group_members where group_id = p_group and user_id = auth.uid() for update;
  if not found then raise exception 'Not a member of this group'; end if;

  select * into l from game_props where id = p_prop;
  if l.id is null then raise exception 'No line for this bet'; end if;
  if not exists (select 1 from games where id = l.game_id and commence_time > now()) then
    raise exception 'Betting is closed for this game';
  end if;

  select coalesce(sum(amount), 0) into bal from ledger_entries where group_id = p_group and user_id = auth.uid();
  if p_stake <= 0 or p_stake > bal then raise exception 'Stake must be between 1 and your balance (%)', bal; end if;

  insert into prop_bets (group_id, user_id, game_id, market, player, player_key, outcome, point, price, stake)
  values (p_group, auth.uid(), l.game_id, l.market, l.player, l.player_key, l.outcome, l.point, l.price, p_stake)
  returning * into b;

  insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
  values (p_group, auth.uid(), -p_stake, 'bet_stake', b.id);
  return b;
end $$;
revoke execute on function place_prop_bet from anon;

-- Settles open prop bets on completed games. A player with no stat row 24 hours after the game
-- (did not play, or the name never matched) is refunded as a push, never guessed.
create function settle_prop_bets() returns int
language plpgsql security definer set search_path = public as $$
declare
  b record;
  v numeric;
  result sports_bet_status;
  n int := 0;
begin
  for b in
    select pb.*, g.commence_time from prop_bets pb join games g on g.id = pb.game_id
    where pb.status = 'open' and g.completed
    for update of pb
  loop
    select value into v from prop_results where game_id = b.game_id and market = b.market and player_key = b.player_key;
    if v is null then
      if b.commence_time > now() - interval '24 hours' then continue; end if;
      result := 'push';
    elsif b.outcome = 'yes' then
      result := case when v >= 1 then 'won' else 'lost' end;
    else
      result := case when v = b.point then 'push'
                     when (v > b.point) = (b.outcome = 'over') then 'won' else 'lost' end;
    end if;

    update prop_bets set status = result, settled_at = now() where id = b.id;
    insert into settlements (ref_id) values (b.id);

    if result = 'won' then
      insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
      values (b.group_id, b.user_id,
        b.stake + floor(case when b.price > 0 then b.stake * b.price / 100.0 else b.stake * 100.0 / -b.price end)::int,
        'bet_payout', b.id);
    elsif result = 'push' then
      insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
      values (b.group_id, b.user_id, b.stake, 'bet_refund', b.id);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function settle_prop_bets from public, anon, authenticated;
