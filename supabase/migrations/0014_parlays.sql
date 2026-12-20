-- Parlays: 2 to 6 legs on different games, each a game line (h2h, spreads, totals) or a player prop.
-- The app is the house. Each leg locks its line (point + price) when placed. Any lost leg loses the parlay;
-- a pushed leg drops out and the rest pay at their combined odds; all legs pushed refunds the stake.
-- sync-sports calls settle_parlays() after the sports and prop settles.

create table parlays (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  stake int not null check (stake > 0),
  status sports_bet_status not null default 'open',
  payout int, -- coins paid back on settle: 0 lost, stake on a full push
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index on parlays (group_id, user_id);

create table parlay_legs (
  id uuid primary key default gen_random_uuid(),
  parlay_id uuid not null references parlays on delete cascade,
  game_id text not null references games,
  market text not null, -- h2h, spreads, totals, or a player_* prop market
  outcome text not null, -- home, away, over, under, or yes (anytime TD)
  player text, -- props only
  player_key text, -- props only, matches prop_results
  point numeric,
  price int not null,
  status sports_bet_status not null default 'open',
  unique (parlay_id, game_id)
);
create index on parlay_legs (game_id) where status = 'open';

alter table parlays enable row level security;
alter table parlay_legs enable row level security;
create policy "members read parlays" on parlays for select to authenticated using (is_member(group_id));
create policy "members read parlay legs" on parlay_legs for select to authenticated
  using (exists (select 1 from parlays p where p.id = parlay_id and is_member(p.group_id)));
-- No write policies: parlays go through place_parlay.

-- p_legs: [{"game": "<id>", "market": "h2h", "outcome": "home"}, {"prop": "<game_props id>"}, ...]
create function place_parlay(p_group uuid, p_legs jsonb, p_stake int)
returns parlays
language plpgsql security definer set search_path = public as $$
declare
  leg jsonb;
  l game_lines;
  pr game_props;
  p parlays;
  gid text;
  bal int;
begin
  perform 1 from group_members where group_id = p_group and user_id = auth.uid() for update;
  if not found then raise exception 'Not a member of this group'; end if;

  if jsonb_array_length(p_legs) not between 2 and 6 then raise exception 'A parlay needs 2 to 6 legs'; end if;

  select coalesce(sum(amount), 0) into bal from ledger_entries where group_id = p_group and user_id = auth.uid();
  if p_stake <= 0 or p_stake > bal then raise exception 'Stake must be between 1 and your balance (%)', bal; end if;

  insert into parlays (group_id, user_id, stake) values (p_group, auth.uid(), p_stake) returning * into p;

  for leg in select * from jsonb_array_elements(p_legs) loop
    if leg ? 'prop' then
      select * into pr from game_props where id = (leg->>'prop')::uuid;
      if pr.id is null then raise exception 'No line for this bet'; end if;
      gid := pr.game_id;
    else
      select * into l from game_lines
        where game_id = leg->>'game' and market = (leg->>'market')::sports_market and outcome = (leg->>'outcome')::sports_outcome;
      if l.game_id is null then raise exception 'No line for this bet'; end if;
      gid := l.game_id;
    end if;

    if exists (select 1 from parlay_legs where parlay_id = p.id and game_id = gid) then
      raise exception 'A parlay takes one leg per game';
    end if;
    if not exists (select 1 from games where id = gid and commence_time > now()) then
      raise exception 'Betting is closed for one of these games';
    end if;

    if leg ? 'prop' then
      insert into parlay_legs (parlay_id, game_id, market, outcome, player, player_key, point, price)
      values (p.id, pr.game_id, pr.market, pr.outcome, pr.player, pr.player_key, pr.point, pr.price);
    else
      insert into parlay_legs (parlay_id, game_id, market, outcome, point, price)
      values (p.id, l.game_id, l.market::text, l.outcome::text, l.point, l.price);
    end if;
  end loop;

  insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
  values (p_group, auth.uid(), -p_stake, 'bet_stake', p.id);
  return p;
end $$;
revoke execute on function place_parlay from anon;

-- Grades open legs on completed games (same rules as settle_sports_bets and settle_prop_bets),
-- then settles each open parlay that has a lost leg or no open legs left.
create function settle_parlays() returns int
language plpgsql security definer set search_path = public as $$
declare
  leg record;
  p parlays;
  margin numeric;
  v numeric;
  result sports_bet_status;
  odds numeric;
  won int;
  pay int;
  n int := 0;
begin
  for leg in
    select pl.*, g.home_score, g.away_score, g.commence_time
    from parlay_legs pl join games g on g.id = pl.game_id
    where pl.status = 'open' and g.completed
    for update of pl
  loop
    if leg.player_key is null then
      margin := case leg.outcome
        when 'home'  then leg.home_score - leg.away_score + coalesce(leg.point, 0)
        when 'away'  then leg.away_score - leg.home_score + coalesce(leg.point, 0)
        when 'over'  then leg.home_score + leg.away_score - leg.point
        when 'under' then leg.point - (leg.home_score + leg.away_score)
      end;
      result := case when margin > 0 then 'won' when margin = 0 then 'push' else 'lost' end;
    else
      select value into v from prop_results where game_id = leg.game_id and market = leg.market and player_key = leg.player_key;
      if v is null then
        if leg.commence_time > now() - interval '24 hours' then continue; end if;
        result := 'push';
      elsif leg.outcome = 'yes' then
        result := case when v >= 1 then 'won' else 'lost' end;
      else
        result := case when v = leg.point then 'push'
                       when (v > leg.point) = (leg.outcome = 'over') then 'won' else 'lost' end;
      end if;
    end if;
    update parlay_legs set status = result where id = leg.id;
  end loop;

  for p in
    select * from parlays pa
    where pa.status = 'open'
      and (exists (select 1 from parlay_legs where parlay_id = pa.id and status = 'lost')
           or not exists (select 1 from parlay_legs where parlay_id = pa.id and status = 'open'))
    for update
  loop
    select count(*), coalesce(exp(sum(ln(case when price > 0 then 1 + price / 100.0 else 1 + 100.0 / -price end))), 1)
      into won, odds
      from parlay_legs where parlay_id = p.id and status = 'won';

    if exists (select 1 from parlay_legs where parlay_id = p.id and status = 'lost') then
      result := 'lost'; pay := 0;
    elsif won = 0 then
      result := 'push'; pay := p.stake;
    else
      result := 'won'; pay := floor(round(p.stake * odds, 6))::int;
    end if;

    update parlays set status = result, payout = pay, settled_at = now() where id = p.id;
    insert into settlements (ref_id) values (p.id);
    if pay > 0 then
      insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
      values (p.group_id, p.user_id, pay, (case when result = 'won' then 'bet_payout' else 'bet_refund' end)::ledger_reason, p.id);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function settle_parlays from public, anon, authenticated;
