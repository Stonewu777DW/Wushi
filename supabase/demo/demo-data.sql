-- Demo data: a "Wushi Demo" group with four fake friends (lore and bets) and something on every screen.
-- Run in the Supabase SQL editor after all migrations. Safe to re-run: it deletes the old demo first.
-- Every real account is added to the demo group and given bets, wagers and events of its own,
-- because most screens show your own activity.
-- Everything goes through the app's own functions, acting as each user, so balances and rules hold.

do $$
declare
  jay uuid := 'de000000-0000-0000-0000-000000000001';
  kim uuid := 'de000000-0000-0000-0000-000000000002';
  lee uuid := 'de000000-0000-0000-0000-000000000003';
  mx uuid := 'de000000-0000-0000-0000-000000000004';
  friends uuid[] := array[jay, kim, lee, mx];
  real_users uuid[];
  first_real uuid;
  u uuid;
  g uuid;
  code text;
  b uuid;
  e uuid;
  pp uuid;
  real_games text[];
begin
  if to_regclass('public.friendly_bets') is null or to_regclass('public.events') is null or to_regclass('public.fantasy_bets') is null or to_regclass('public.brackets') is null or to_regclass('public.game_props') is null or to_regclass('public.parlays') is null then
    raise exception 'Run the database update first, then this file';
  end if;

  -- To act as a user, set the request's JWT claims: auth.uid() reads them.

  -- Remove a previous demo. Groups go first (they reference their creator), then the fake accounts.
  delete from settlements where ref_id in (select id from fantasy_bets where group_id in (select id from groups where created_by = any (friends)));
  delete from settlements where ref_id in (select id from brackets where group_id in (select id from groups where created_by = any (friends)));
  delete from groups where created_by = any (friends);
  delete from fantasy_matchups where league_key = 'demo.l.1';
  delete from auth.users where id = any (friends);

  insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  select id, 'authenticated', 'authenticated', name || '@users.wushi.app', jsonb_build_object('username', name), now(), now()
  from unnest(friends, array['demo_jay', 'demo_kim', 'demo_lee', 'demo_max']) as f(id, name);

  select array_agg(id order by created_at) into real_users from profiles where not (id = any (friends));
  first_real := real_users[1];

  -- Group: Jay creates it, everyone else joins with the invite code.
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  select id, invite_code into g, code from create_group('Wushi Demo');
  foreach u in array array[kim, lee, mx] || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_group(code);
  end loop;

  -- The first real account owns the demo, so there is someone to try the owner's controls.
  if first_real is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
    perform set_owner(g, first_real);
  end if;

  -- Sports: bets go on REAL upcoming games synced from The Odds API (none if the feeds are empty).
  -- One fake finished NFL game ('demo-nfl-done', in the past) gives settled history and "Recent results".
  delete from games where id like 'demo-%';
  insert into games (id, sport, home_team, away_team, commence_time)
    values ('demo-nfl-done', 'americanfootball_nfl', 'Seattle Seahawks', 'San Francisco 49ers', now() + interval '1 hour');
  insert into game_lines (game_id, market, outcome, point, price)
  select 'demo-nfl-done', m.market::sports_market, m.outcome::sports_outcome, m.point, m.price
  from (values
    ('h2h', 'home', null::numeric, -130), ('h2h', 'away', null, 110),
    ('spreads', 'home', -3.5, -110), ('spreads', 'away', 3.5, -110)
  ) as m(market, outcome, point, price);

  -- Player props on the finished game (settled below). Real prop lines appear when sync-sports pulls prime-time games.
  insert into game_props (game_id, market, player, player_key, outcome, point, price) values
    ('demo-nfl-done', 'player_pass_yds', 'Geno Smith', 'geno smith', 'over', 245.5, -115),
    ('demo-nfl-done', 'player_pass_yds', 'Geno Smith', 'geno smith', 'under', 245.5, -105),
    ('demo-nfl-done', 'player_anytime_td', 'Jaxon Smith-Njigba', 'jaxon smith njigba', 'yes', null, 120),
    ('demo-nfl-done', 'player_anytime_td', 'Kenneth Walker III', 'kenneth walker', 'yes', null, -110);

  -- Up to three real upcoming games that have moneyline odds.
  select array_agg(id order by commence_time) into real_games from (
    select g2.id, g2.commence_time from games g2
    where g2.id not like 'demo-%' and g2.completed is not true and g2.commence_time > now() + interval '2 hours'
      and exists (select 1 from game_lines l where l.game_id = g2.id and l.market = 'h2h')
    order by g2.commence_time limit 3) x;

  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_sports_bet(g, 'demo-nfl-done', 'h2h', 'home', 120);
  if real_games[1] is not null then perform place_sports_bet(g, real_games[1], 'h2h', 'away', 60); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_sports_bet(g, 'demo-nfl-done', 'spreads', 'away', 100);
  if real_games[2] is not null then perform place_sports_bet(g, real_games[2], 'h2h', 'away', 80); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  if real_games[3] is not null then perform place_sports_bet(g, real_games[3], 'h2h', 'home', 50); end if;
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform place_sports_bet(g, 'demo-nfl-done', 'h2h', 'home', 100);
    if real_games[1] is not null then perform place_sports_bet(g, real_games[1], 'h2h', 'home', 50); end if;
    if real_games[2] is not null then perform place_sports_bet(g, real_games[2], 'h2h', 'home', 40); end if;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  select id into pp from game_props where game_id = 'demo-nfl-done' and player_key = 'geno smith' and outcome = 'over';
  perform place_prop_bet(g, pp, 50);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  select id into pp from game_props where game_id = 'demo-nfl-done' and player_key = 'kenneth walker';
  perform place_prop_bet(g, pp, 40);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    select id into pp from game_props where game_id = 'demo-nfl-done' and player_key = 'jaxon smith njigba';
    perform place_prop_bet(g, pp, 30);
  end loop;
  -- Parlays: one leg on the finished game (settles as won below), the rest on real upcoming games, so they show as ongoing.
  if real_games[2] is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
    perform place_parlay(g, jsonb_build_array(
      jsonb_build_object('game', 'demo-nfl-done', 'market', 'h2h', 'outcome', 'home'),
      jsonb_build_object('game', real_games[2], 'market', 'h2h', 'outcome', 'away')), 40);
  end if;
  if real_games[1] is not null then
    select id into pp from game_props where game_id = 'demo-nfl-done' and player_key = 'geno smith' and outcome = 'over';
    foreach u in array coalesce(real_users, '{}') loop
      perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
      perform place_parlay(g, jsonb_build_array(
        jsonb_build_object('prop', pp),
        jsonb_build_object('game', real_games[1], 'market', 'h2h', 'outcome', 'home')), 25);
    end loop;
  end if;
  update games set commence_time = now() - interval '4 hours', completed = true, home_score = 27, away_score = 20
    where id = 'demo-nfl-done';
  insert into prop_results (game_id, market, player_key, value) values
    ('demo-nfl-done', 'player_pass_yds', 'geno smith', 262), ('demo-nfl-done', 'player_anytime_td', 'jaxon smith njigba', 1),
    ('demo-nfl-done', 'player_anytime_td', 'kenneth walker', 0);
  perform settle_sports_bets();
  perform settle_prop_bets();
  perform settle_parlays();

  -- Friendly bets.
  -- 1. Resolved: Lee's line on poker night, proposed by Lee and confirmed by Kim. Counted last month, so last month has an award winner.
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  select id into b from create_friendly_bet(g, 'Who wins poker night?', 'Kim', 'Anyone else', null, now() + interval '2 days', 'medium');
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_friendly_wager(b, 'a', 100);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform place_friendly_wager(b, 'b', 80);
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform place_friendly_wager(b, 'b', 60);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform place_friendly_wager(b, 'a', 40);
  end loop;
  update friendly_bets set closes_at = now() - interval '1 minute' where id = b;
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform propose_friendly_bet_result(b, 'a');
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform confirm_friendly_bet_result(b, 'a');
  update settlements set settled_at = date_trunc('month', now()) - interval '10 days' where ref_id = b;

  -- 2. Open, visible to everyone: you can bet on it.
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  select id into b from create_friendly_bet(g, 'Max shows up on time to golf Saturday', 'On time', 'Late', mx, now() + interval '5 days', 'small');
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_friendly_wager(b, 'b', 30);
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform place_friendly_wager(b, 'b', 20);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform place_friendly_wager(b, 'a', 25);
  end loop;

  -- 2b. Open, and no real account has picked a side yet.
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  select id into b from create_friendly_bet(g, 'Kim falls asleep during the movie', 'Out cold', 'Sees the end', kim, now() + interval '3 days', 'small');
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform place_friendly_wager(b, 'a', 40);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform place_friendly_wager(b, 'b', 25);

  -- 3. Open, about the first real account: hidden from that person until it closes.
  if first_real is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
    select id into b from create_friendly_bet(g, 'Breaks 90 at golf this month', 'Yes', 'No', first_real, now() + interval '20 days', 'big', true);
    perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
    perform place_friendly_wager(b, 'a', 120);
  end if;

  -- 4. Closed, result proposed: Max says "Yes" and is waiting for someone who isn't Max or Jay to confirm.
  --    Every real account can confirm it from the bet screen.
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  select id into b from create_friendly_bet(g, 'Jay finishes the hot wing challenge', 'Finishes', 'Taps out', jay, now() + interval '2 days', 'small');
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_friendly_wager(b, 'a', 40);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_friendly_wager(b, 'b', 40);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform place_friendly_wager(b, 'a', 30);
  end loop;
  update friendly_bets set closes_at = now() - interval '1 minute' where id = b;
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform propose_friendly_bet_result(b, 'a');

  -- Events.
  -- Poker night, finished: paid out by chip count.
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  select id into e from create_event(g, 'Friday poker night', 'poker', 100, null, now() - interval '3 days', 'Jay''s place');
  foreach u in array friends || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_event(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform set_poker_chips(e, jay, 2500);
  perform set_poker_chips(e, kim, 4200);
  perform set_poker_chips(e, lee, 800);
  perform set_poker_chips(e, mx, 500);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_poker_chips(e, u, 1800);
  end loop;
  perform complete_poker_event(e);

  -- Golf: past rounds give everyone a handicap, plus an open event with rounds logged.
  foreach u in array friends || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    for i in 1..5 loop
      perform record_golf_round(g, 'Pebble Creek', 72, 72 + coalesce((array[8, 15, 22, 12])[array_position(friends, u)], 18) + (i % 3) * 2, current_date - i * 7);
    end loop;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  select id into e from create_event(g, 'Saturday golf', 'golf', 50, array[4, 3, 1, 0], now() + interval '2 days', 'Pebble Creek');
  foreach u in array friends || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_event(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform record_golf_round(g, 'Pebble Creek', 72, 79, current_date, e);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform record_golf_round(g, 'Pebble Creek', 72, 93, current_date, e);

  -- Event lifecycle (Home: Invited / Live / Awaiting result). Real accounts can act on each one.
  -- Invited: Lee's cook-off. The friends are going, real accounts have not answered (they see an RSVP).
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  select id into e from create_event(g, 'Chili cook-off', 'other', 30, array[3, 1], now() + interval '4 days', 'Lee''s backyard');
  foreach u in array array[lee, jay, kim] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_event(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform decline_event(e);

  -- Live: Max's trivia night is under way. Real accounts are in and see a LIVE card.
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  select id into e from create_event(g, 'Trivia night', 'other', 20, array[2, 1], now() - interval '1 hour', 'The Rusty Anchor');
  foreach u in array array[mx, jay, lee] || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_event(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform start_event(e);

  -- Awaiting result: bowling has ended and the host has to rank the players. The first real account hosts it,
  -- so their Action Queue has "enter result" (before any real account exists, Jay hosts it).
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(first_real, jay))::text, true);
  select id into e from create_event(g, 'Wednesday bowling', 'other', 25, array[3, 2, 1], now() - interval '1 day', 'Strike Zone Lanes');
  foreach u in array array[jay, kim, lee] || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_event(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(first_real, jay))::text, true);
  perform start_event(e);
  perform end_event(e);

  -- A friendly bet the first real account made that has closed: they still have to propose the result.
  if first_real is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', first_real)::text, true);
    select id into b from create_friendly_bet(g, 'Kim finishes the bowling night with a 150+', 'Yes', 'No', kim, now() + interval '2 days', 'small');
    perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
    perform place_friendly_wager(b, 'b', 20);
    perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
    perform place_friendly_wager(b, 'a', 20);
    update friendly_bets set closes_at = now() - interval '1 minute' where id = b;
  end if;

  -- Fantasy football: the four friends each have a Yahoo team in one league. Real accounts have no team,
  -- so they can bet on every matchup (a player can't bet on a matchup their own team plays in).
  -- Week 13 is finished and settled; week 14 is open with lines. Projections set the lines.
  insert into fantasy_teams (team_key, user_id, team_name, league_name, wins, losses, rank, points_for) values
    ('demo.l.1.t.1', jay, 'Jay''s Juggernauts', 'Demo Fantasy League', 9, 3, 1, 1488.4),
    ('demo.l.1.t.2', kim, 'Kim Possible', 'Demo Fantasy League', 8, 4, 2, 1432.7),
    ('demo.l.1.t.3', lee, 'Lee''s Leftovers', 'Demo Fantasy League', 5, 7, 3, 1301.2),
    ('demo.l.1.t.4', mx, 'Mad Max', 'Demo Fantasy League', 2, 10, 4, 1190.9);
  insert into fantasy_matchups (id, league_key, league_name, week, starts_at, team1_key, team1_name, team1_projected, team2_key, team2_name, team2_projected) values
    ('demo.l.1.t.1:13', 'demo.l.1', 'Demo Fantasy League', 13, now() + interval '1 day', 'demo.l.1.t.1', 'Jay''s Juggernauts', 118.5, 'demo.l.1.t.4', 'Mad Max', 96.0),
    ('demo.l.1.t.2:13', 'demo.l.1', 'Demo Fantasy League', 13, now() + interval '1 day', 'demo.l.1.t.2', 'Kim Possible', 110.0, 'demo.l.1.t.3', 'Lee''s Leftovers', 100.5),
    ('demo.l.1.t.1:14', 'demo.l.1', 'Demo Fantasy League', 14, now() + interval '3 days', 'demo.l.1.t.1', 'Jay''s Juggernauts', 112.0, 'demo.l.1.t.3', 'Lee''s Leftovers', 104.5),
    ('demo.l.1.t.2:14', 'demo.l.1', 'Demo Fantasy League', 14, now() + interval '3 days', 'demo.l.1.t.2', 'Kim Possible', 107.5, 'demo.l.1.t.4', 'Mad Max', 99.0);
  -- Week 13 bets, then the week finishes: Kim wins 121.4 to 94.8, Jay loses 99.7 to 88.2.
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.2:13', 'spread', 'demo.l.1.t.2', 90);
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.1:13', 'over', 'demo.l.1.t.1', 70);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.1:13', 'spread', 'demo.l.1.t.4', 60);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.2:13', 'under', 'demo.l.1.t.3', 50);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform place_fantasy_bet(g, 'demo.l.1.t.2:13', 'spread', 'demo.l.1.t.2', 80); -- wins
    perform place_fantasy_bet(g, 'demo.l.1.t.1:13', 'over', 'demo.l.1.t.1', 40); -- loses
    perform place_fantasy_bet(g, 'demo.l.1.t.1:14', 'spread', 'demo.l.1.t.1', 60); -- open
    perform place_fantasy_bet(g, 'demo.l.1.t.2:14', 'under', 'demo.l.1.t.4', 30); -- open
  end loop;
  update fantasy_matchups set starts_at = now() - interval '5 days', completed = true,
    team1_points = 99.7, team2_points = 88.2 where id = 'demo.l.1.t.1:13';
  update fantasy_matchups set starts_at = now() - interval '5 days', completed = true,
    team1_points = 121.4, team2_points = 94.8 where id = 'demo.l.1.t.2:13';
  perform settle_fantasy_bets();
  -- Open bets from the friends on week 14, none on their own matchup.
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.1:14', 'spread', 'demo.l.1.t.3', 40);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.2:14', 'over', 'demo.l.1.t.2', 50);
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.2:14', 'spread', 'demo.l.1.t.4', 35);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t.1:14', 'under', 'demo.l.1.t.1', 25);

  -- Brackets. Open for picks: Kim's 8-team bracket. The friends have picked; real accounts joined and still owe
  -- picks (Action Queue: make picks).
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  select id into e from create_bracket(g, 'Best pizza in town', array['Tony''s', 'Slice House', 'Luigi''s', 'Pie Guys', 'Crust Co', 'Napoli', 'Dough Bros', 'Big Mike''s'], 40, now() + interval '3 days');
  foreach u in array array[kim, jay, lee] || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_bracket(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform submit_bracket_picks(e, array[1, 4, 5, 8, 1, 5, 1]);
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform submit_bracket_picks(e, array[2, 3, 6, 7, 3, 7, 7]);

  -- Mid-tournament: a 4-team bracket whose picks are locked and two results are in; the final is next.
  -- The first real account hosts it (before any real account exists, Jay does), so they have a result to enter.
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(first_real, jay))::text, true);
  select id into e from create_bracket(g, 'Wings eating contest', array['Max', 'Lee', 'Jay', 'Kim'], 25, now() + interval '1 hour');
  foreach u in array friends || coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_bracket(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform submit_bracket_picks(e, array[1, 3, 1]);
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform submit_bracket_picks(e, array[2, 4, 4]);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform submit_bracket_picks(e, array[1, 4, 1]);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform submit_bracket_picks(e, array[2, 3, 3]);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform submit_bracket_picks(e, array[1, 4, 4]);
  end loop;
  update brackets set picks_deadline = now() - interval '1 day' where id = e;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(first_real, jay))::text, true);
  perform enter_bracket_result(e, 1, 1);
  perform enter_bracket_result(e, 2, 4);

  -- Finished: last week's 4-team bracket, scored and paid, so the scoreboard and Recent results show a payout.
  -- Lee called it; a real account that joined is on the scoreboard too.
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  select id into e from create_bracket(g, 'Best burrito', array['El Toro', 'Casa Verde', 'La Palma', 'Burrito Bros'], 20, now() + interval '1 hour');
  foreach u in array array[lee, kim, mx] || coalesce(real_users[1:1], '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform join_bracket(e);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform submit_bracket_picks(e, array[1, 3, 3]);
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform submit_bracket_picks(e, array[2, 3, 2]);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform submit_bracket_picks(e, array[1, 4, 1]);
  foreach u in array coalesce(real_users[1:1], '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform submit_bracket_picks(e, array[2, 4, 4]);
  end loop;
  update brackets set picks_deadline = now() - interval '6 days', created_at = now() - interval '8 days' where id = e;
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform enter_bracket_result(e, 1, 1);
  perform enter_bracket_result(e, 2, 3);
  perform enter_bracket_result(e, 3, 3);

  perform set_config('request.jwt.claims', '', true);
end $$;

-- Klore: lore, quotes, Hall of Fame and awards in the same demo group. Pictures are public/demo/*.svg from the web build.
-- One section per feature. Dates are relative to today, so it always looks recent.
do $$
declare
  jay uuid := 'de000000-0000-0000-0000-000000000001';
  kim uuid := 'de000000-0000-0000-0000-000000000002';
  lee uuid := 'de000000-0000-0000-0000-000000000003';
  mx uuid := 'de000000-0000-0000-0000-000000000004';
  g uuid;
  everyone uuid[];
  u uuid;
  trip uuid; cabin uuid; olympics uuid; baseball uuid; arcade uuid; karaoke uuid; roast uuid;
  chars uuid; locs uuid; ideas uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid; l1 uuid; l2 uuid; l3 uuid;
  yr int := extract(year from current_date);
begin
  select id into g from groups where name = 'Wushi Demo' and created_by = jay;
  select array_agg(user_id order by joined_at, user_id) into everyone from group_members where group_id = g;
  update profiles p set display_name = n from (values (jay, 'Jay'), (kim, 'Kim'), (lee, 'Lee'), (mx, 'Max')) v(id, n) where p.id = v.id;

  -- Look: the black and yellow 19.
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  update groups set theme = '{"accent": "yellow", "coinName": "WuCoin", "coinText": "19", "coinStyle": "classic"}' where id = g;

  -- Timeline: a finished trip, a weekend that is up for the vote, and small lore around them.
  trip := (create_lore(g, 'big', 'Neon City Trip', 'Four days, no sleep', current_date - 40, current_date - 37, everyone)).id;
  insert into memories (lore_id, group_id, created_by, kind, caption, path, width, height, created_at) values
    (trip, g, jay, 'photo', 'We made it', 'demo/trip.svg', 800, 600, now() - interval '40 days'),
    (trip, g, kim, 'photo', 'Pizza at 4am', 'demo/pizza.svg', 800, 600, now() - interval '39 days'),
    (trip, g, lee, 'photo', 'The all in', 'demo/cards.svg', 800, 600, now() - interval '39 days'),
    (trip, g, mx, 'photo', 'Lost on the drive', 'demo/road.svg', 800, 600, now() - interval '38 days'),
    (trip, g, mx, 'words', 'Lee told the dealer it was their birthday. It was not. They sang anyway.', null, null, null, now() - interval '38 days');
  insert into stories (lore_id, group_id, memory_id, author_id, body) values
    (trip, g, null, jay, 'Max said they knew the way. Max did not know the way. Three hours later we were eating gas station burritos next to a dinosaur statue, and honestly it was the best part.'),
    (trip, g, null, mx, 'For the record, the map was wrong.');
  insert into stories (lore_id, group_id, memory_id, author_id, body)
    select trip, g, id, lee, 'I had a pair of sevens. Nobody needs to know that.' from memories where lore_id = trip and caption = 'The all in';

  cabin := (create_lore(g, 'big', 'Cabin Weekend', 'No signal, one pan', current_date - 6, current_date - 4, everyone)).id;
  insert into memories (lore_id, group_id, created_by, kind, caption, path, width, height, created_at) values
    (cabin, g, kim, 'photo', 'Home for the weekend', 'demo/cabin.svg', 800, 600, now() - interval '6 days'),
    (cabin, g, lee, 'photo', 'Ghost stories', 'demo/fire.svg', 800, 600, now() - interval '5 days'),
    (cabin, g, jay, 'photo', 'Max fell in right after this', 'demo/lake.svg', 800, 600, now() - interval '5 days'),
    (cabin, g, mx, 'photo', 'Chef Jay', 'demo/pancakes.svg', 800, 600, now() - interval '4 days'),
    (cabin, g, kim, 'words', 'Jay locked the keys in the car. Twice.', null, null, null, now() - interval '4 days');

  baseball := (create_lore(g, 'small', 'Questionable Baseball', 'Home run with a frying pan', current_date - 18, null, array[jay, kim, lee] || everyone[5:])).id;
  insert into memories (lore_id, group_id, created_by, kind, caption, path, width, height) values
    (baseball, g, kim, 'photo', null, 'demo/pan.svg', 800, 600), (baseball, g, lee, 'photo', 'Second base', 'demo/cone.svg', 800, 600);
  arcade := (create_lore(g, 'small', 'Arcade Night', '$40 for one bear', current_date - 2, null, everyone)).id;
  insert into memories (lore_id, group_id, created_by, kind, caption, path, width, height) values
    (arcade, g, mx, 'photo', null, 'demo/arcade.svg', 800, 600), (arcade, g, jay, 'photo', 'The bear', 'demo/claw.svg', 800, 600);
  karaoke := (create_lore(g, 'small', 'Karaoke Until Closing', 'They asked us to leave', current_date - 75, null, array[jay, kim, mx])).id;
  insert into memories (lore_id, group_id, created_by, kind, path, width, height) values (karaoke, g, kim, 'photo', 'demo/karaoke.svg', 800, 600);
  roast := (create_lore(g, 'small', 'The Great Couch Move', null, current_date - 420, null, array[jay, lee, mx])).id;
  insert into memories (lore_id, group_id, created_by, kind, caption) values
    (roast, g, lee, 'words', 'Three flights of stairs. The couch did not fit. It lived in the hallway for a month.');
  insert into lore_fires (lore_id, group_id, user_id) values (baseball, g, jay), (baseball, g, kim), (baseball, g, lee), (arcade, g, kim), (karaoke, g, mx);

  -- The finished football game settled during the cabin weekend, so that event has a coin winner.
  update settlements set settled_at = current_date - 5 + interval '12 hours'
    where ref_id in (select id from sports_bets where group_id = g and game_id = 'demo-nfl-done');

  -- Group and member pages: bios, one nickname, and file sizes so the storage meter has something to show.
  update profiles p set bio = b from (values (jay, 'Holds the keys. Usually.'), (kim, 'Takes the photos'), (lee, 'It is always my birthday'), (mx, 'Knows a shortcut')) v(id, b) where p.id = v.id;
  update profiles p set birthday = d from (values (jay, date '2000-01-09'), (kim, '2000-07-14'), (lee, '2000-02-29')) v(id, d) where p.id = v.id;
  update group_members set nickname = 'Kimbo', bio = 'Official photographer, unpaid' where group_id = g and user_id = kim;
  update memories set bytes = 28000000 where group_id = g and kind = 'photo';

  -- Voting: the trip has been revealed. On the cabin two friends are done, so your swipes are the third set and unlock the reveal.
  -- The one-day olympics keep only 3 of 7 and need nobody else: all four friends are done.
  insert into memory_votes (memory_id, lore_id, user_id, keep)
    select m.id, m.lore_id, f, not (m.caption = 'We made it' and f <> jay) and not (m.caption = 'Home for the weekend' and f = kim)
    from memories m, unnest(array[jay, kim, lee, mx]) f where m.lore_id = trip or (m.lore_id = cabin and f in (jay, kim));
  olympics := (create_lore(g, 'big', 'Backyard Olympics', 'Seven events, zero athletes', current_date - 1, current_date - 1, everyone)).id;
  insert into memories (lore_id, group_id, created_by, kind, caption, path, width, height, created_at) values
    (olympics, g, kim, 'photo', 'The podium was a bookshelf', 'demo/podium.svg', 800, 600, now() - interval '30 hours'),
    (olympics, g, mx, 'photo', 'Opening ceremony', 'demo/hose.svg', 600, 800, now() - interval '29 hours'),
    (olympics, g, jay, 'words', 'Lee trained for a month for the egg race and dropped the egg at the start line.', null, null, null, now() - interval '28 hours'),
    (olympics, g, lee, 'photo', 'Shot put', 'demo/melon.svg', 800, 600, now() - interval '27 hours'),
    (olympics, g, kim, 'photo', 'It was a jar lid', 'demo/medal.svg', 600, 600, now() - interval '26 hours'),
    (olympics, g, jay, 'photo', 'Lane markings', 'demo/cone.svg', 800, 600, now() - interval '25 hours'),
    (olympics, g, mx, 'words', 'Nobody knows who won. Everybody says it was them.', null, null, null, now() - interval '24 hours');
  insert into memory_votes (memory_id, lore_id, user_id, keep)
    select m.id, olympics, v.who, m.caption = any (v.kept) from memories m, (values
      (jay, array['The podium was a bookshelf', 'It was a jar lid', 'Shot put']),
      (kim, array['The podium was a bookshelf', 'Opening ceremony', 'Lee trained for a month for the egg race and dropped the egg at the start line.']),
      (lee, array['Opening ceremony', 'It was a jar lid', 'Nobody knows who won. Everybody says it was them.']),
      (mx, array['The podium was a bookshelf', 'Opening ceremony', 'It was a jar lid'])) v(who, kept)
    where m.lore_id = olympics;
  update lore set cover_id = (select id from memories where lore_id = trip and path = 'demo/trip.svg') where id = trip;
  perform reveal_lore(trip);

  -- Quotes.
  insert into quotes (group_id, created_by, body, said_by, said_by_name, said_on, lore_id) values
    (g, kim, 'I''m not lost, I''m early for somewhere else.', mx, null, current_date - 38, trip),
    (g, jay, 'If it''s on fire it''s cooked.', lee, null, current_date - 5, cabin),
    (g, mx, 'You guys are my last customers. Ever.', null, 'Karaoke guy', current_date - 75, karaoke),
    (g, lee, 'I could beat a goose.', jay, null, current_date - 11, null),
    (g, jay, 'The goose had a plan. I did not have a plan.', jay, null, current_date - 10, null),
    (g, jay, 'I don''t snore, I narrate.', kim, null, current_date - 5, cabin),
    (g, kim, 'If we leave now we''ll only be two hours late, which is basically on time, which means we can still stop for tacos.', mx, null, current_date - 40, trip),
    (g, lee, 'I have a system.', lee, null, current_date - 39, trip),
    (g, mx, 'Lift with your legs. No, your other legs.', lee, null, current_date - 420, roast),
    (g, jay, 'So who measured it?', null, 'Neighbor on two', current_date - 420, roast);

  -- Hall of Fame.
  select id into chars from hof_boards where group_id = g and kind = 'characters';
  select id into locs from hof_boards where group_id = g and kind = 'locations';
  insert into hof_entries (board_id, group_id, name, member_id, why, created_by) values
    (chars, g, 'Max', mx, 'Has never once known the way', jay), (chars, g, 'Karaoke guy', null, 'Quit because of us', kim),
    (chars, g, 'The dealer', null, 'Sang happy birthday to a liar', lee), (chars, g, 'Jay', jay, 'Keys. Car. Twice.', mx),
    (locs, g, 'Dinosaur gas station', null, 'Best burrito of the trip', jay), (locs, g, 'The cabin', null, 'No signal, all lore', kim), (locs, g, 'The hallway couch', null, 'Gone, not forgotten', lee);
  select id into c1 from hof_entries where board_id = chars and name = 'Max';
  select id into c2 from hof_entries where board_id = chars and name = 'Karaoke guy';
  select id into c3 from hof_entries where board_id = chars and name = 'The dealer';
  select id into c4 from hof_entries where board_id = chars and name = 'Jay';
  select id into l1 from hof_entries where board_id = locs and name = 'Dinosaur gas station';
  select id into l2 from hof_entries where board_id = locs and name = 'The cabin';
  select id into l3 from hof_entries where board_id = locs and name = 'The hallway couch';
  update hof_entries set photo_id = (select id from memories where path = 'demo/karaoke.svg' and lore_id = karaoke) where id = c2;
  update hof_entries set photo_id = (select id from memories where path = 'demo/cabin.svg' and lore_id = cabin) where id = l2;
  update hof_entries set photo_id = (select id from memories where path = 'demo/road.svg' and lore_id = trip) where id = l1;
  update hof_entries set photo_id = (select id from memories where path = 'demo/cards.svg' and lore_id = trip) where id = c3;
  insert into hof_boards (group_id, name, created_by) values (g, 'Worst ideas', mx) returning id into ideas;
  insert into hof_entries (board_id, group_id, name, why, photo_id, created_by) values
    (ideas, g, 'Frying pan bat', 'It dented. We kept going.', (select id from memories where path = 'demo/pan.svg' and lore_id = baseball), mx),
    (ideas, g, 'Couch up the stairs', 'Nobody measured', null, lee);
  insert into lore_tags (lore_id, entry_id, group_id)
    select case name when 'Frying pan bat' then baseball else roast end, id, g from hof_entries where board_id = ideas;
  insert into lore_tags (lore_id, entry_id, group_id) values (trip, c1, g), (trip, c3, g), (trip, l1, g), (cabin, l2, g), (cabin, c4, g), (karaoke, c2, g), (roast, l3, g);
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform set_hof_picks(chars, array[c1, c2, c3]); perform set_hof_picks(locs, array[l1, l2, l3]);
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform set_hof_picks(chars, array[c2, c1, c4]); perform set_hof_picks(locs, array[l2, l1]);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform set_hof_picks(chars, array[c1, c4, c2, c3]); perform set_hof_picks(locs, array[l1, l3, l2]);
  perform set_hof_picks(ideas, array(select id from hof_entries where board_id = ideas order by name desc));

  -- Awards: this year is up for the vote (friends have voted), last year is done.
  perform start_award_season(g, yr - 1);
  insert into award_nominations (award_id, group_id, nominated_by, name, member_id, lore_id, why)
    select a.id, g, jay, v.name, v.member, v.proof, v.why from season_awards a join (values
      ('Core Memory of the Year', 'The Great Couch Move', null::uuid, roast, 'It is still talked about'),
      ('New Lore Character of the Year', 'The couch', null, roast, 'Main character energy'),
      ('Lore Location of the Year', 'The hallway', null, roast, 'Home of the couch'),
      ('Greatest Comeback', 'Lee', lee, null, 'Dead last in May, champion by fall')) v(award, name, member, proof, why)
      on v.award = a.name where a.group_id = g and a.year = yr - 1;
  perform advance_award_season(g, yr - 1, 'vote');
  insert into award_votes (award_id, nomination_id, user_id) select n.award_id, n.id, f from award_nominations n, unnest(array[jay, kim, mx]) f where n.group_id = g;
  perform advance_award_season(g, yr - 1, 'revealed');
  perform start_award_season(g, yr);
  insert into season_awards (group_id, year, name) values (g, yr, 'Worst Decision');
  insert into award_nominations (award_id, group_id, nominated_by, name, member_id, lore_id, why, created_at)
    select a.id, g, v.by_user, v.name, v.member, v.proof, v.why, now() + v.n * interval '1 second' from season_awards a join (values
      (1, 'Core Memory of the Year', kim, 'Neon City Trip', null::uuid, trip, 'The dinosaur. The burritos.'),
      (2, 'Core Memory of the Year', lee, 'Questionable Baseball', null, baseball, 'A frying pan home run'),
      (3, 'New Lore Character of the Year', jay, 'Karaoke guy', null, karaoke, 'Quit his job because of us'),
      (4, 'New Lore Character of the Year', mx, 'The dealer', null, trip, 'Sang to a liar'),
      (5, 'Lore Location of the Year', jay, 'Dinosaur gas station', null, trip, 'Best burrito of the trip'),
      (6, 'Lore Location of the Year', kim, 'The cabin', null, cabin, 'No signal, all lore'),
      (7, 'Greatest Comeback', kim, 'Max', mx, trip, 'Found the hotel in the end'),
      (8, 'Greatest Comeback', lee, 'Jay', jay, cabin, 'Got the keys out. Then again.'),
      (9, 'Worst Decision', lee, '$40 for one bear', null, arcade, 'It was not even a big bear'),
      (10, 'Worst Decision', kim, 'Trusting Max with the map', null, trip, 'Three hours. Wrong state.')) v(n, award, by_user, name, member, proof, why)
      on v.award = a.name where a.group_id = g and a.year = yr;
  update award_nominations n set photo_id = m.id from memories m join (values
    ('Neon City Trip', 'trip'), ('Max', 'pizza'), ('Dinosaur gas station', 'road'), ('The dealer', 'cards'), ('Trusting Max with the map', 'road'),
    ('Jay', 'pancakes'), ('$40 for one bear', 'claw')) v(nominee, picture) on m.path = 'demo/' || v.picture || '.svg'
    where n.group_id = g and n.name = v.nominee and m.lore_id = n.lore_id;
  perform advance_award_season(g, yr, 'vote');
  insert into award_votes (award_id, nomination_id, user_id)
    select distinct on (n.award_id, f) n.award_id, n.id, f from award_nominations n join season_awards a on a.id = n.award_id, unnest(array[jay, kim, lee]) f
    where a.group_id = g and a.year = yr and n.member_id is distinct from f order by n.award_id, f, n.created_at;

  -- Notifications: spread over the last days, the newest still unread. Nothing here may buzz a real phone.
  set constraints all immediate; -- writes the notices of the bets settled above
  delete from notices where group_id = g and kind = 'awards' and path = '/awards/' || (yr - 1);
  update notices n set pushed_at = now(), created_at = now() - v.age
    from (select id, row_number() over (partition by user_id order by case kind when 'quoted' then 0 when 'bet' then 1 when 'tagged' then 2 else 3 end, id) * interval '7 hours' as age
      from notices where group_id = g) v
    where v.id = n.id;
  update group_members set notices_seen_at = now() - interval '1 day' where group_id = g;

  perform set_config('request.jwt.claims', '', true);
end $$;
