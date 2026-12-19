-- Demo data: a "Wushi Demo" group with four fake friends and something on every screen.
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
begin
  if to_regclass('public.friendly_bets') is null or to_regclass('public.events') is null or to_regclass('public.fantasy_bets') is null or to_regclass('public.brackets') is null then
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

  -- Sports: an upcoming game in every league to bet on, plus a finished NFL game with results.
  -- Real accounts get a win on the finished game and an open bet, so "My bets" isn't empty.
  delete from games where id like 'demo-%';
  insert into games (id, sport, home_team, away_team, commence_time) values
    ('demo-nfl-done', 'americanfootball_nfl', 'Seattle Seahawks', 'San Francisco 49ers', now() + interval '1 hour'),
    ('demo-nfl-1', 'americanfootball_nfl', 'Kansas City Chiefs', 'Buffalo Bills', now() + interval '2 days'),
    ('demo-nfl-2', 'americanfootball_nfl', 'Philadelphia Eagles', 'Dallas Cowboys', now() + interval '4 days'),
    ('demo-nba-1', 'basketball_nba', 'Golden State Warriors', 'Los Angeles Lakers', now() + interval '1 day'),
    ('demo-nba-2', 'basketball_nba', 'Boston Celtics', 'New York Knicks', now() + interval '3 days'),
    ('demo-mlb-1', 'baseball_mlb', 'Los Angeles Dodgers', 'New York Yankees', now() + interval '2 days'),
    ('demo-nhl-1', 'icehockey_nhl', 'Seattle Kraken', 'Vancouver Canucks', now() + interval '1 day');
  insert into game_lines (game_id, market, outcome, point, price)
  select id, m.market::sports_market, m.outcome::sports_outcome,
    case when m.market = 'totals' then case sport when 'basketball_nba' then 224.5 when 'baseball_mlb' then 8.5 when 'icehockey_nhl' then 6.5 else 47.5 end
         when m.market = 'spreads' and sport in ('baseball_mlb', 'icehockey_nhl') then sign(m.point) * 1.5
         else m.point end,
    m.price
  from games, (values
    ('h2h', 'home', null::numeric, -130), ('h2h', 'away', null, 110),
    ('spreads', 'home', -3.5, -110), ('spreads', 'away', 3.5, -110),
    ('totals', 'over', null, -110), ('totals', 'under', null, -110)
  ) as m(market, outcome, point, price)
  where games.id like 'demo-%';

  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_sports_bet(g, 'demo-nfl-done', 'h2h', 'home', 120);
  perform place_sports_bet(g, 'demo-nba-1', 'spreads', 'away', 60);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_sports_bet(g, 'demo-nfl-done', 'spreads', 'away', 100);
  perform place_sports_bet(g, 'demo-nfl-1', 'h2h', 'away', 80);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform place_sports_bet(g, 'demo-nhl-1', 'totals', 'over', 50);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform place_sports_bet(g, 'demo-nfl-done', 'h2h', 'home', 100);
    perform place_sports_bet(g, 'demo-nfl-1', 'spreads', 'home', 50);
    perform place_sports_bet(g, 'demo-nba-2', 'totals', 'under', 40);
  end loop;
  update games set commence_time = now() - interval '4 hours', completed = true, home_score = 27, away_score = 20
    where id = 'demo-nfl-done';
  perform settle_sports_bets();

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
    ('demo.l.1.t1', jay, 'Jay''s Juggernauts', 'Demo Fantasy League', 9, 3, 1, 1488.4),
    ('demo.l.1.t2', kim, 'Kim Possible', 'Demo Fantasy League', 8, 4, 2, 1432.7),
    ('demo.l.1.t3', lee, 'Lee''s Leftovers', 'Demo Fantasy League', 5, 7, 3, 1301.2),
    ('demo.l.1.t4', mx, 'Mad Max', 'Demo Fantasy League', 2, 10, 4, 1190.9);
  insert into fantasy_matchups (id, league_key, league_name, week, starts_at, team1_key, team1_name, team1_projected, team2_key, team2_name, team2_projected) values
    ('demo.l.1.t1:13', 'demo.l.1', 'Demo Fantasy League', 13, now() + interval '1 day', 'demo.l.1.t1', 'Jay''s Juggernauts', 118.5, 'demo.l.1.t4', 'Mad Max', 96.0),
    ('demo.l.1.t2:13', 'demo.l.1', 'Demo Fantasy League', 13, now() + interval '1 day', 'demo.l.1.t2', 'Kim Possible', 110.0, 'demo.l.1.t3', 'Lee''s Leftovers', 100.5),
    ('demo.l.1.t1:14', 'demo.l.1', 'Demo Fantasy League', 14, now() + interval '3 days', 'demo.l.1.t1', 'Jay''s Juggernauts', 112.0, 'demo.l.1.t3', 'Lee''s Leftovers', 104.5),
    ('demo.l.1.t2:14', 'demo.l.1', 'Demo Fantasy League', 14, now() + interval '3 days', 'demo.l.1.t2', 'Kim Possible', 107.5, 'demo.l.1.t4', 'Mad Max', 99.0);
  -- Week 13 bets, then the week finishes: Kim wins 121.4 to 94.8, Jay loses 99.7 to 88.2.
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t2:13', 'spread', 'demo.l.1.t2', 90);
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t1:13', 'over', 'demo.l.1.t1', 70);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t1:13', 'spread', 'demo.l.1.t4', 60);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t2:13', 'under', 'demo.l.1.t3', 50);
  foreach u in array coalesce(real_users, '{}') loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    perform place_fantasy_bet(g, 'demo.l.1.t2:13', 'spread', 'demo.l.1.t2', 80); -- wins
    perform place_fantasy_bet(g, 'demo.l.1.t1:13', 'over', 'demo.l.1.t1', 40); -- loses
    perform place_fantasy_bet(g, 'demo.l.1.t1:14', 'spread', 'demo.l.1.t1', 60); -- open
    perform place_fantasy_bet(g, 'demo.l.1.t2:14', 'under', 'demo.l.1.t4', 30); -- open
  end loop;
  update fantasy_matchups set starts_at = now() - interval '5 days', completed = true,
    team1_points = 99.7, team2_points = 88.2 where id = 'demo.l.1.t1:13';
  update fantasy_matchups set starts_at = now() - interval '5 days', completed = true,
    team1_points = 121.4, team2_points = 94.8 where id = 'demo.l.1.t2:13';
  perform settle_fantasy_bets();
  -- Open bets from the friends on week 14, none on their own matchup.
  perform set_config('request.jwt.claims', json_build_object('sub', kim)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t1:14', 'spread', 'demo.l.1.t3', 40);
  perform set_config('request.jwt.claims', json_build_object('sub', lee)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t2:14', 'over', 'demo.l.1.t2', 50);
  perform set_config('request.jwt.claims', json_build_object('sub', jay)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t2:14', 'spread', 'demo.l.1.t4', 35);
  perform set_config('request.jwt.claims', json_build_object('sub', mx)::text, true);
  perform place_fantasy_bet(g, 'demo.l.1.t1:14', 'under', 'demo.l.1.t1', 25);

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
