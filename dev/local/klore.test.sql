-- Rules of migrations 0015 and up, run against the local stack: psql -h localhost -p 5433 -U postgres -v ON_ERROR_STOP=1 -f dev/local/klore.test.sql app
-- Everything is rolled back. No output but "klore rules ok" means it passed.
\set QUIET on
\set ON_ERROR_STOP on
begin;
create temp table t (k text primary key, v uuid); grant all on t to authenticated, anon;
create function pg_temp.id(key text) returns uuid language sql as $$ select v from t where k = key $$;
create function pg_temp.act(username text) returns void language sql security definer as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from profiles p where p.username = act.username), 'role', 'authenticated')::text, true) $$;
create function pg_temp.fails(cmd text, expected text) returns void language plpgsql as $$
begin
  begin execute cmd; exception when others then
    if sqlerrm not like '%' || expected || '%' then raise exception 'wrong error for [%]: %', cmd, sqlerrm; end if;
    return;
  end;
  raise exception 'should have failed: %', cmd;
end $$;
create function pg_temp.ok(passed boolean, what text) returns void language plpgsql as $$
begin if passed is not true then raise exception 'failed: %', what; end if; end $$;
do $$ begin execute format('grant execute on all functions in schema %s to anon, authenticated', pg_my_temp_schema()::regnamespace); end $$;

insert into t select replace(username, 'demo_', ''), id from profiles;
insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'x', '{"username": "outsider"}');
insert into t select 'g', id from groups where name = 'Wushi Demo';

set local role authenticated;

-- Look: any member changes it, everyone gets a notice, nothing else on the group can change.
select pg_temp.act('demo_kim');
update groups set theme = '{"accent": "blue"}' where id = pg_temp.id('g');
select pg_temp.ok((select theme ->> 'accent' = 'blue' from groups where id = pg_temp.id('g')), 'member sets theme');
select pg_temp.ok(exists (select 1 from notices where body like '%changed the group''s look'), 'look notice');
select pg_temp.fails('update groups set starting_coins = 5', 'permission denied');

-- Nicknames: your own only.
update group_members set nickname = 'Test' where group_id = pg_temp.id('g');
select pg_temp.ok((select count(*) = 1 and bool_and(user_id = pg_temp.id('kim')) from group_members where nickname = 'Test'), 'only your own nickname changes');

-- Lore: 3 people or nothing.
select pg_temp.fails(format('select create_lore(%L, ''big'', ''Trip'', null, current_date - 3, current_date - 1, %L)', pg_temp.id('g'), array[pg_temp.id('jay'), pg_temp.id('kim')]), 'at least 3');
insert into t select 'l', (create_lore(pg_temp.id('g'), 'big', 'Trip', null, current_date - 3, current_date - 1, array[pg_temp.id('jay'), pg_temp.id('kim'), pg_temp.id('lee')])).id;
select pg_temp.fails('insert into lore (group_id, size, title, starts_on, ends_on) select id, ''small'', ''x'', current_date, current_date from groups', 'permission denied');
insert into memories (lore_id, group_id, kind, caption) select pg_temp.id('l'), pg_temp.id('g'), 'words', 'm' || i from generate_series(1, 12) i;
insert into t select caption, id from memories where lore_id = pg_temp.id('l');
select pg_temp.fails(format('insert into memories (lore_id, group_id, kind, caption, core) values (%L, %L, ''words'', ''x'', true)', pg_temp.id('l'), pg_temp.id('g')), 'row-level security');
select pg_temp.fails('update memories set core = true', 'permission denied');
select pg_temp.act('demo_max'); -- in the group, wasn't there
select pg_temp.fails(format('insert into memories (lore_id, group_id, kind, caption) values (%L, %L, ''words'', ''x'')', pg_temp.id('l'), pg_temp.id('g')), 'row-level security');
select pg_temp.fails(format('insert into memory_votes (memory_id, lore_id, keep) values (%L, %L, true)', pg_temp.id('m1'), pg_temp.id('l')), 'row-level security');
insert into stories (lore_id, group_id, body) values (pg_temp.id('l'), pg_temp.id('g'), 'I heard about it');
select pg_temp.fails(format('insert into stories (lore_id, group_id, body) values (%L, %L, ''again'')', pg_temp.id('l'), pg_temp.id('g')), 'duplicate key');

-- Voting: secret, needs 3 people, keeps the top 10 of a trip.
select pg_temp.act('demo_jay');
insert into memory_votes (memory_id, lore_id, keep) select id, lore_id, true from memories where lore_id = pg_temp.id('l');
select pg_temp.fails(format('select reveal_lore(%L)', pg_temp.id('l')), 'At least 3 people');
select pg_temp.act('demo_kim');
select pg_temp.ok((select count(*) = 0 from memory_votes where lore_id = pg_temp.id('l')), 'votes are secret');
select pg_temp.ok((select count(*) filter (where done) = 1 from vote_progress(pg_temp.id('l'))), 'progress shows who is done');
insert into memory_votes (memory_id, lore_id, keep) select id, lore_id, caption <> 'm1' from memories where lore_id = pg_temp.id('l');
select pg_temp.act('demo_lee');
insert into memory_votes (memory_id, lore_id, keep) select id, lore_id, caption <> 'm2' from memories where lore_id = pg_temp.id('l');
select reveal_lore(pg_temp.id('l')) \g /dev/null
select pg_temp.ok((select count(*) = 10 from memories where lore_id = pg_temp.id('l') and core), 'trip keeps 10');
select pg_temp.ok((select not bool_or(core) from memories where id in (pg_temp.id('m1'), pg_temp.id('m2'))), 'least kept are dropped');
insert into t select 'l2', (create_lore(pg_temp.id('g'), 'big', 'Day', null, current_date, current_date, array[pg_temp.id('jay'), pg_temp.id('kim'), pg_temp.id('lee')])).id;
insert into memories (lore_id, group_id, kind, caption) values (pg_temp.id('l2'), pg_temp.id('g'), 'words', 'loved'), (pg_temp.id('l2'), pg_temp.id('g'), 'words', 'meh');
insert into memory_votes (memory_id, lore_id, keep) select id, lore_id, true from memories where lore_id = pg_temp.id('l2');
select pg_temp.act('demo_kim'); insert into memory_votes (memory_id, lore_id, keep) select id, lore_id, caption = 'loved' from memories where lore_id = pg_temp.id('l2');
select pg_temp.act('demo_jay'); insert into memory_votes (memory_id, lore_id, keep) select id, lore_id, caption = 'loved' from memories where lore_id = pg_temp.id('l2');
select reveal_lore(pg_temp.id('l2')) \g /dev/null
select pg_temp.ok((select array_agg(caption) = array['loved'] from memories where lore_id = pg_temp.id('l2') and core), 'fewer than half keeping it is not core');
select pg_temp.act('demo_lee');
select pg_temp.fails(format('select reveal_lore(%L)', pg_temp.id('l')), 'not open');

-- Hall of Fame: default boards, 5 points for first place.
insert into hof_entries (board_id, group_id, name) select b.id, b.group_id, n from hof_boards b, (values ('A'), ('B')) v(n) where b.group_id = pg_temp.id('g') and b.kind = 'characters';
insert into t select 'e' || name, id from hof_entries where name in ('A', 'B') and group_id = pg_temp.id('g');
insert into t select 'b', id from hof_boards where group_id = pg_temp.id('g') and kind = 'characters';
select set_hof_picks(pg_temp.id('b'), array[pg_temp.id('eB'), pg_temp.id('eA')]) \g /dev/null
select set_hof_picks(pg_temp.id('b'), array[pg_temp.id('eA'), pg_temp.id('eB')]) \g /dev/null
select pg_temp.ok((select points = 5 from hof_rankings where entry_id = pg_temp.id('eA')), 'first place is 5 points');

-- Awards: phases, 8 categories at most, no voting for yourself, winner fixed at the reveal.
select start_award_season(pg_temp.id('g'), 2020) \g /dev/null
insert into t select 'a', id from season_awards where year = 2020 and name = 'Greatest Comeback' and group_id = pg_temp.id('g');
insert into award_nominations (award_id, group_id, name, member_id) values (pg_temp.id('a'), pg_temp.id('g'), 'Lee', pg_temp.id('lee')), (pg_temp.id('a'), pg_temp.id('g'), 'Jay', pg_temp.id('jay'));
select pg_temp.fails(format('insert into award_nominations (award_id, group_id, name) values (%L, %L, ''lee'')', pg_temp.id('a'), pg_temp.id('g')), 'duplicate key');
insert into season_awards (group_id, year, name) select pg_temp.id('g'), 2020, 'Extra ' || i from generate_series(1, 4) i;
select pg_temp.fails(format('insert into season_awards (group_id, year, name) values (%L, 2020, ''Ninth'')', pg_temp.id('g')), 'row-level security');
delete from season_awards where year = 2020 and name = 'Extra 4' and group_id = pg_temp.id('g');
select pg_temp.fails(format('insert into season_awards (group_id, year, name) values (%L, 2020, ''extra 1'')', pg_temp.id('g')), 'duplicate key');
insert into t select 'n' || name, id from award_nominations where award_id = pg_temp.id('a');
select pg_temp.fails(format('insert into award_votes (award_id, nomination_id) values (%L, %L)', pg_temp.id('a'), pg_temp.id('nJay')), 'row-level security');
select pg_temp.ok(advance_award_season(pg_temp.id('g'), 2020, 'vote') = 'vote', 'nominate then vote');
select pg_temp.fails(format('select advance_award_season(%L, 2020, ''vote'')', pg_temp.id('g')), 'already moved on');
select pg_temp.fails(format('insert into award_votes (award_id, nomination_id) values (%L, %L)', pg_temp.id('a'), pg_temp.id('nLee')), 'row-level security');
insert into award_votes (award_id, nomination_id) values (pg_temp.id('a'), pg_temp.id('nJay'));
select pg_temp.fails(format('select advance_award_season(%L, 2020, ''revealed'')', pg_temp.id('g')), 'At least 3');
select pg_temp.act('demo_kim'); insert into award_votes (award_id, nomination_id) values (pg_temp.id('a'), pg_temp.id('nJay'));
select pg_temp.act('demo_max'); insert into award_votes (award_id, nomination_id) values (pg_temp.id('a'), pg_temp.id('nLee'));
select pg_temp.ok((select count(*) = 1 from award_votes where award_id = pg_temp.id('a')), 'award votes are secret');
select pg_temp.ok((select count(*) = 3 from award_voters(pg_temp.id('g'), 2020)), 'everyone sees who voted');
select pg_temp.ok(advance_award_season(pg_temp.id('g'), 2020, 'revealed') = 'revealed', 'vote then reveal');
select pg_temp.ok((select winner_id = pg_temp.id('nJay') from season_awards where id = pg_temp.id('a')), 'most votes wins');

-- Quotes and notices: only the person quoted is told. now() is this transaction, so demo notices don't count.
insert into quotes (group_id, body, said_by) values (pg_temp.id('g'), 'trust me', pg_temp.id('lee'));
select pg_temp.act('demo_kim');
select pg_temp.ok((select count(*) = 0 from notices where created_at = now() and body like '%quoted you'), 'not for others');
select pg_temp.act('demo_lee');
select pg_temp.ok((select count(*) >= 1 from notices where created_at = now() and body like '%quoted you'), 'for the person quoted');

-- Bets: the maker is asked for the result, bettors to confirm it, then everyone hears what they won. Never the subject.
select pg_temp.act('demo_kim');
insert into t select 'bet', (create_friendly_bet(pg_temp.id('g'), 'Will Max be late?', 'Yes', 'No', pg_temp.id('max'), now() + interval '1 hour', 'small', true)).id;
select pg_temp.act('demo_jay'); select place_friendly_wager(pg_temp.id('bet'), 'a', 20) \g /dev/null
select pg_temp.act('demo_lee'); select place_friendly_wager(pg_temp.id('bet'), 'b', 30) \g /dev/null
select pg_temp.fails('select notify_due()', 'permission denied');
select pg_temp.fails('select * from claim_pushes()', 'permission denied');
reset role;
update friendly_bets set closes_at = now() where id = pg_temp.id('bet');
select set_config('request.jwt.claims', '', true) \g /dev/null
select notify_due() \g /dev/null
select notify_due() \g /dev/null
create function pg_temp.told(username text, msg text) returns bigint language sql as $$ select count(*) from notices where user_id = pg_temp.id(username) and body = msg $$;
select pg_temp.ok(pg_temp.told('kim', 'Betting closed, say who won: Will Max be late?') = 1, 'maker asked once');
set local role authenticated;
select pg_temp.act('demo_kim'); select propose_friendly_bet_result(pg_temp.id('bet'), 'a') \g /dev/null
select pg_temp.act('demo_jay'); select confirm_friendly_bet_result(pg_temp.id('bet'), 'a') \g /dev/null
reset role;
set constraints all immediate;
select pg_temp.ok(pg_temp.told('lee', 'Confirm who won: Will Max be late?') = 1 and pg_temp.told('jay', 'Confirm who won: Will Max be late?') = 1, 'bettors asked to confirm');
select pg_temp.ok(pg_temp.told('lee', 'You lost 30: Will Max be late?') = 1, 'loser told');
select pg_temp.ok(pg_temp.told('jay', 'You won 20: Will Max be late?') = 0, 'whoever confirmed already knows');
select pg_temp.ok(not exists (select 1 from notices where user_id = pg_temp.id('max') and body like '%Will Max be late?'), 'subject never told');

-- Voting: asked once the event is over and a day old, and only while something is left to swipe.
insert into t select 'v', id from lore where group_id = pg_temp.id('g') and title = 'Cabin Weekend';
delete from notices where key like 'vote:%';
update lore set created_at = now() where id = pg_temp.id('v');
select notify_due() \g /dev/null
select pg_temp.ok(not exists (select 1 from notices where key like 'vote:' || pg_temp.id('v') || '%'), 'a day to add memories');
update lore set created_at = now() - interval '2 days' where id = pg_temp.id('v');
delete from memory_votes where lore_id = pg_temp.id('v');
insert into memory_votes (memory_id, lore_id, user_id, keep) select id, lore_id, pg_temp.id('jay'), true from memories where lore_id = pg_temp.id('v');
select notify_due() \g /dev/null
select pg_temp.ok((select count(*) from notices where key like 'vote:' || pg_temp.id('v') || '%') = (select count(*) - 1 from lore_people where lore_id = pg_temp.id('v')), 'everyone but the one who is done');

-- Monthly winner: last month's best, told to the whole group once.
insert into settlements (ref_id, settled_at) select id, date_trunc('month', now()) - interval '2 days' from (values (pg_temp.id('m1'))) v(id);
insert into ledger_entries (group_id, user_id, amount, reason, ref_id) values (pg_temp.id('g'), pg_temp.id('lee'), 99999, 'bet_payout', pg_temp.id('m1'));
delete from notices where kind = 'month';
select notify_due() \g /dev/null
select notify_due() \g /dev/null
select pg_temp.ok((select count(*) = 1 and min(body) like 'Lee won % with +%' from notices where group_id = pg_temp.id('g') and key like 'month:%'), 'month winner');

-- Phones: grouped per phone, never about your own doing, never the look, never twice.
set local role authenticated;
select pg_temp.act('demo_jay'); select save_push_subscription('https://push.test/shared', '{}') \g /dev/null
select pg_temp.act('demo_lee'); select save_push_subscription('https://push.test/shared', '{}') \g /dev/null
select pg_temp.ok((select count(*) = 1 from push_subscriptions), 'a shared phone follows who is signed in');
select pg_temp.fails('select save_push_subscription(''http://inside'', ''{}'')', 'check constraint');
select pg_temp.act('demo_max'); select save_push_subscription('https://push.test/max', '{}') \g /dev/null
reset role;
update notices set pushed_at = now();
insert into notices (group_id, user_id, actor_id, kind, body, path) values
  (pg_temp.id('g'), null, pg_temp.id('max'), 'reveal', 'one', '/lore/1'), (pg_temp.id('g'), pg_temp.id('lee'), null, 'bet', 'two', '/my-bets'), (pg_temp.id('g'), null, null, 'look', 'three', '/group');
create temp table sent as select * from claim_pushes();
select pg_temp.ok((select count(*) = 1 and min(endpoint) = 'https://push.test/shared' and min(body) = E'one\ntwo' and min(path) = '/notifications' from sent), 'one grouped push');
select pg_temp.ok((select count(*) = 0 from claim_pushes()), 'sent once');
set local role authenticated;

-- Someone outside the group sees and does nothing.
select pg_temp.act('outsider');
select pg_temp.ok((select count(*) = 0 from lore) and (select count(*) = 0 from memories) and (select count(*) = 0 from quotes)
  and (select count(*) = 0 from notices) and (select count(*) = 0 from hof_entries) and (select count(*) = 0 from groups), 'outsider reads nothing');
select pg_temp.ok((select count(*) = 0 from vote_progress(pg_temp.id('l'))), 'outsider sees no progress');
select pg_temp.ok((select count(*) = 0 from award_voters(pg_temp.id('g'), 2020)), 'outsider sees no award voters');
select pg_temp.fails(format('insert into quotes (group_id, body) values (%L, ''hi'')', pg_temp.id('g')), 'row-level security');
select pg_temp.fails(format('insert into storage.objects (bucket_id, name) values (''lore'', ''%s/%s/x.jpg'')', pg_temp.id('g'), pg_temp.id('lee')), 'row-level security');

-- Recovery question: anyone may read the question, only the answer resets the password.
reset role; delete from recovery_questions; set local role authenticated; -- start.sh made one for everybody
select pg_temp.act('demo_lee');
select pg_temp.ok(recovery_question('demo_lee') is null, 'no question yet');
select pg_temp.fails($$select set_recovery_question('Who cried at the movies?', 'Max')$$, 'at least 4');
select pg_temp.fails($$select set_recovery_question('Who cried at the movies?', ' Movies ')$$, 'in the question');
select pg_temp.fails($$select set_recovery_question('What is my name?', 'demo_LEE')$$, 'your username');
reset role; update auth.users set created_at = now() - interval '2 hours' where id = pg_temp.id('lee'); set local role authenticated;
select pg_temp.ok(not set_recovery_question('Who cried at the movies?', 'Uncle Max'), 'an older account needs the password for its first question too');
reset role; update auth.users set created_at = now() where id = pg_temp.id('lee'); set local role authenticated;
select pg_temp.ok(set_recovery_question('Who cried at the movies?', '  Uncle   MAX '), 'right after sign up it needs no password');
select pg_temp.ok(not set_recovery_question('Who is it now?', 'somebody'), 'changing it needs the password');
select pg_temp.ok(set_recovery_question('Who cried at the movies?', 'Uncle Max', 'password'), 'changed with the password');
select pg_temp.fails('select * from recovery_questions', 'permission denied');
set local role anon;
select pg_temp.fails($$select set_recovery_question('Who is it now?', 'somebody')$$, 'permission denied');
select set_config('request.jwt.claims', '', true) \g /dev/null
select pg_temp.ok(recovery_question(' Demo_Lee ') = 'Who cried at the movies?' and recovery_question('nobody_here') is null, 'question readable signed out');
select pg_temp.fails($$select reset_password('nobody_here', 'uncle max', 'newpassword!')$$, 'No question');
select pg_temp.ok(reset_password('demo_lee', 'aunt max', 'newpassword!') = 'wrong', 'wrong answer');
-- The right answer waits for the owner. They hear about it once, however often it is asked.
select pg_temp.ok(reset_password('Demo_Lee', 'uncle  max', 'newpassword!') = 'waiting' and reset_password('demo_lee', 'uncle max', 'newpassword!') = 'waiting', 'right answer, spelled loosely, waits');
select pg_temp.fails('select answer_reset_request(true)', 'permission denied');
reset role;
select pg_temp.ok((select encrypted_password = extensions.crypt('password', encrypted_password) from auth.users where id = pg_temp.id('lee')), 'nothing changed yet');
select pg_temp.ok((select count(*) = 1 from notices where user_id = pg_temp.id('lee') and path = '/reset-request'), 'the owner is asked once');
set local role authenticated; select pg_temp.act('demo_kim');
select pg_temp.ok((select count(*) = 0 from reset_requests), 'nobody else sees the request');
select answer_reset_request(true) \g /dev/null
set local role anon;
select pg_temp.ok(reset_password('demo_lee', 'uncle max', 'newpassword!') = 'waiting', 'nobody else can approve it');
-- No: blocked until the question changes.
set local role authenticated; select pg_temp.act('demo_lee');
select pg_temp.ok((select count(*) = 1 from reset_requests), 'the owner sees it');
select answer_reset_request(false) \g /dev/null
set local role anon;
select pg_temp.fails($$select reset_password('demo_lee', 'uncle max', 'newpassword!')$$, 'said no');
set local role authenticated;
select pg_temp.ok(set_recovery_question('Who cried at the movies?', 'Uncle Max', 'password'), 'changed again');
-- Yes: goes through, for an hour.
set local role anon; select pg_temp.ok(reset_password('demo_lee', 'uncle max', 'newpassword!') = 'waiting', 'asked again');
set local role authenticated; select answer_reset_request(true) \g /dev/null
reset role; update reset_requests set approved_at = now() - interval '2 hours'; set local role anon;
select pg_temp.ok(reset_password('demo_lee', 'uncle max', 'newpassword!') = 'waiting', 'an old yes is a new request');
set local role authenticated; select answer_reset_request(true) \g /dev/null
set local role anon;
select pg_temp.ok(reset_password('demo_lee', 'uncle max', 'newpassword!') = 'done', 'approved');
-- No reply: open after 24 hours, and a new request after a week.
select pg_temp.ok(reset_password('demo_lee', 'uncle max', 'newpassword!') = 'waiting', 'each reset is asked');
reset role; update reset_requests set asked_at = now() - interval '8 days'; set local role anon;
select pg_temp.ok(reset_password('demo_lee', 'uncle max', 'newpassword!') = 'waiting', 'a forgotten request starts over');
reset role; update reset_requests set asked_at = now() - interval '25 hours'; set local role anon;
select pg_temp.ok(reset_password('demo_lee', 'uncle max', 'newpassword!') = 'done', 'open after a day');
select set_config('request.jwt.claims', '', true) \g /dev/null
-- Five wrong answers in a day lock it, also for the right one, and tell the owner. The count starts over after a right one.
select pg_temp.ok(bool_and(reset_password('demo_lee', 'guess ' || n, 'newpassword!') = 'wrong'), 'five wrong') from generate_series(1, 5) n;
select pg_temp.fails($$select reset_password('demo_lee', 'uncle max', 'newpassword!')$$, 'Too many');
reset role;
select pg_temp.ok((select count(*) = 1 from notices where user_id = pg_temp.id('lee') and path = '/recovery'), 'the owner hears about it');
update recovery_tries set since = now() - interval '25 hours';
set local role anon;
select pg_temp.ok(reset_password('demo_lee', 'guess again', 'newpassword!') = 'wrong', 'open again a day later');

-- Guessing the password on an open phone runs into the same limit.
reset role; delete from recovery_tries; set local role authenticated; select pg_temp.act('demo_lee');
select pg_temp.ok(not bool_or(set_recovery_question('Who is it now?', 'somebody', 'guess ' || n)), 'five wrong passwords') from generate_series(1, 5) n;
select pg_temp.fails($$select set_recovery_question('Who is it now?', 'somebody', 'newpassword!')$$, 'Too many');
select pg_temp.fails('select * from recovery_tries', 'permission denied');
reset role; delete from recovery_tries; select set_config('request.jwt.claims', '', true) \g /dev/null

-- Invite preview: works signed out, says nothing for a wrong code.
reset role;
select invite_code as invite from groups where id = pg_temp.id('g') \gset
set local role anon;
select pg_temp.ok((select name = 'Wushi Demo' and member_count >= 5 and jsonb_array_length(faces) = 4 and not joined from preview_invite(lower(:'invite'))), 'invite preview signed out');
select pg_temp.ok((select count(*) = 0 from preview_invite('nope')), 'wrong invite shows nothing');
reset role;
select pg_temp.ok((select encrypted_password = extensions.crypt('newpassword!', encrypted_password) from auth.users where email like 'demo_lee%'), 'password changed');
-- Password rule and signing out other devices on a reset.
set local role authenticated; select pg_temp.act('demo_lee');
reset role;
insert into auth.sessions (user_id) values (pg_temp.id('lee')), (pg_temp.id('kim'));
insert into push_subscriptions (endpoint, user_id, keys) values ('https://push.test/lee', pg_temp.id('lee'), '{}');
set local role anon;
select pg_temp.fails($$select reset_password('demo_lee', 'uncle max', 'short1!')$$, 'at least 8 characters');
select pg_temp.fails($$select reset_password('demo_lee', 'uncle max', 'longenough1')$$, 'special character');
select reset_password('demo_lee', 'uncle max', 'longenough1!') \g /dev/null
reset role; update reset_requests set asked_at = now() - interval '25 hours'; set local role anon;
select reset_password('demo_lee', 'uncle max', 'longenough1!') \g /dev/null
reset role;
select pg_temp.ok((select count(*) = 0 from auth.sessions where user_id = pg_temp.id('lee')), 'reset signs out every device');
select pg_temp.ok((select count(*) = 1 from auth.sessions where user_id = pg_temp.id('kim')), 'and nobody else');
select pg_temp.ok((select count(*) = 0 from push_subscriptions where user_id = pg_temp.id('lee')), 'reset stops phone notifications too');

-- Profiles: yourself and people you share a group with.
set local role authenticated;
select pg_temp.act('outsider');
select pg_temp.ok((select array_agg(username) = '{outsider}' from profiles), 'a stranger sees only their own profile');
select pg_temp.ok((select count(*) = 0 from fantasy_teams), 'a stranger sees no fantasy teams');
select pg_temp.act('demo_kim');
select pg_temp.ok(not exists (select 1 from profiles where username = 'outsider') and exists (select 1 from profiles where username = 'demo_lee'), 'members see each other only');

-- Someone different in every group: name, photo and bio there, else the main ones.
reset role; update profiles set avatar_url = 'main.jpg', bio = 'Main bio' where username = 'demo_kim'; set local role authenticated;
select pg_temp.act('demo_kim');
update group_members set nickname = 'The Shark', avatar_url = 'shark.jpg', bio = 'Never folds' where group_id = pg_temp.id('g') and user_id = auth.uid();
select pg_temp.act('demo_jay');
select pg_temp.ok((select name = 'The Shark' and avatar_url = 'shark.jpg' from group_people(pg_temp.id('g')) where id = pg_temp.id('kim')), 'group photo and name');
select pg_temp.ok((select bio = 'Never folds' from group_members where group_id = pg_temp.id('g') and user_id = pg_temp.id('kim')), 'group mates read the group bio');
update group_members set bio = 'hacked' where user_id = pg_temp.id('kim');
select pg_temp.ok((select bio = 'Never folds' from group_members where group_id = pg_temp.id('g') and user_id = pg_temp.id('kim')), 'only your own');
reset role; update group_members set joined_at = '2020-01-01' where group_id = pg_temp.id('g') and user_id = pg_temp.id('kim'); set local role authenticated;
select pg_temp.ok((select faces -> 0 = '{"name": "The Shark", "url": "shark.jpg"}' from preview_invite((select invite_code from groups where id = pg_temp.id('g')))), 'the invite shows it too');
reset role; update group_members set nickname = null, avatar_url = null, bio = null where user_id = pg_temp.id('kim'); set local role authenticated;
select pg_temp.ok((select avatar_url = 'main.jpg' from group_people(pg_temp.id('g')) where id = pg_temp.id('kim')), 'else the main photo');

-- Birthdays: the day without a year, for people who share a group.
select pg_temp.act('demo_kim');
update profiles set birthday = '2000-02-29' where id = auth.uid();
select pg_temp.fails($$update profiles set birthday = '1999-02-28' where id = auth.uid()$$, 'check constraint');
select pg_temp.act('demo_jay');
update profiles set birthday = '2000-01-01' where id = pg_temp.id('kim');
select pg_temp.ok((select birthday = '2000-02-29' from profiles where id = pg_temp.id('kim')), 'group mates read it, and cannot change it');
select pg_temp.act('outsider');
select pg_temp.ok((select count(*) = 0 from profiles where id = pg_temp.id('kim')), 'outsiders do not');

-- Owner: the maker of the group.
select pg_temp.act('outsider');
insert into t select 'n', id from create_group('New crew');
select pg_temp.ok((select owner_id = auth.uid() from groups where id = pg_temp.id('n')), 'the maker owns the group');
select pg_temp.ok((select invite_expires_at between now() + interval '6 days' and now() + interval '7 days' from groups where id = pg_temp.id('n')), 'an invite lasts 7 days');
select pg_temp.fails('update groups set owner_id = auth.uid()', 'permission denied');
select pg_temp.fails('update groups set invite_expires_at = now()', 'permission denied');

-- Invites: a new link kills the old one, an expired one shows and joins nothing.
select invite_code as old from groups where id = pg_temp.id('n') \gset
select pg_temp.act('demo_kim');
select pg_temp.fails(format('select new_invite(%L)', pg_temp.id('n')), 'Not a member');
select pg_temp.act('outsider');
select invite_code as fresh from new_invite(pg_temp.id('n')) \gset
select pg_temp.ok(:'fresh' <> :'old' and length(:'fresh') = 16, 'new invite code');
select pg_temp.act('demo_kim');
select pg_temp.fails(format('select join_group(%L)', :'old'), 'expired');
select join_group(:'fresh') \g /dev/null
select pg_temp.act('demo_lee'); select join_group(:'fresh') \g /dev/null
reset role; update groups set invite_expires_at = now() - interval '1 minute' where id = pg_temp.id('n'); set local role authenticated;
select pg_temp.act('demo_max');
select pg_temp.fails(format('select join_group(%L)', :'fresh'), 'expired');
select pg_temp.ok((select count(*) = 0 from preview_invite(:'fresh')), 'expired invite shows nothing');
select pg_temp.act('demo_kim');
select pg_temp.ok((select joined and started_by = 'outsider' and memory_count = 0 from preview_invite(:'fresh')), 'members can still open it');

-- Removing: owner only, and the link they know stops working. Bets they ran are called off, stakes go back.
insert into t select 'fb', id from create_friendly_bet(pg_temp.id('n'), 'Kim is late', 'Yes', 'No', null, now() + interval '1 day', 'small', true);
reset role; update profiles set avatar_url = 'kim.jpg' where username = 'demo_kim'; set local role authenticated;
-- Lee hosts games Kim joins: one of each kind still open to changes, one of each kind already on.
select pg_temp.act('demo_lee');
insert into t select 'e_next', id from create_event(pg_temp.id('n'), 'Golf next week', 'golf', 100, '{1}');
insert into t select 'e_live', id from create_event(pg_temp.id('n'), 'Golf today', 'golf', 50, '{1}');
insert into t select 'k_open', id from create_bracket(pg_temp.id('n'), 'Open picks', '{A,B,C,D}', 30, now() + interval '1 day');
insert into t select 'k_locked', id from create_bracket(pg_temp.id('n'), 'Locked picks', '{A,B,C,D}', 20, now() + interval '1 day');
select pg_temp.act('demo_kim');
select join_event(pg_temp.id('e_next')), join_event(pg_temp.id('e_live')), join_bracket(pg_temp.id('k_open')), join_bracket(pg_temp.id('k_locked')) \g /dev/null
select pg_temp.act('demo_lee'); select start_event(pg_temp.id('e_live')) \g /dev/null
reset role; update brackets set picks_deadline = now() - interval '1 minute' where id = pg_temp.id('k_locked'); set local role authenticated;
select pg_temp.act('demo_lee');
select place_friendly_wager(pg_temp.id('fb'), 'a', 20) \g /dev/null
select pg_temp.fails(format('select remove_member(%L, %L)', pg_temp.id('n'), pg_temp.id('kim')), 'Only the owner');
select pg_temp.fails(format('select set_owner(%L, %L)', pg_temp.id('n'), pg_temp.id('lee')), 'Only the owner');
select pg_temp.act('outsider');
select pg_temp.fails(format('select remove_member(%L, auth.uid())', pg_temp.id('n')), 'Leave the group instead');
select invite_code as before from new_invite(pg_temp.id('n')) \gset
select remove_member(pg_temp.id('n'), pg_temp.id('kim')) \g /dev/null
select pg_temp.ok(not exists (select 1 from group_members where group_id = pg_temp.id('n') and user_id = pg_temp.id('kim')), 'removed');
select pg_temp.ok((select invite_code <> :'before' from groups where id = pg_temp.id('n')), 'removing changes the link');
select pg_temp.ok((select balance = 1000 from group_balances where group_id = pg_temp.id('n') and user_id = pg_temp.id('lee')), 'stake refunded');
-- Kim is out of the games that had not begun, with the buy-in back, and stays in the ones that had.
select pg_temp.ok((select array_agg(event_id) = array[pg_temp.id('e_live')] from event_players where user_id = pg_temp.id('kim') and event_id in (pg_temp.id('e_next'), pg_temp.id('e_live'))), 'left the event that had not started');
select pg_temp.ok((select array_agg(bracket_id) = array[pg_temp.id('k_locked')] from bracket_players where user_id = pg_temp.id('kim') and bracket_id in (pg_temp.id('k_open'), pg_temp.id('k_locked'))), 'left the bracket with open picks');
select pg_temp.ok((select sum(amount) = 930 from ledger_entries where group_id = pg_temp.id('n') and user_id = pg_temp.id('kim')), 'only open buy-ins come back');
select pg_temp.act('demo_lee');
select complete_event(pg_temp.id('e_live'), array[pg_temp.id('kim')]) \g /dev/null
select pg_temp.ok((select payout = 50 from event_players where event_id = pg_temp.id('e_live') and user_id = pg_temp.id('kim')), 'a started event still pays them');

-- The group still knows Kim's name and picture, but not the profile. Someone who was never in it is not listed.
select pg_temp.ok((select name = 'Kim' and avatar_url = 'kim.jpg' from group_people(pg_temp.id('n')) where id = pg_temp.id('kim')), 'past member keeps their name');
select pg_temp.ok((select count(*) = 3 from group_people(pg_temp.id('n'))), 'everyone once, nobody else');
select pg_temp.act('demo_kim');
select pg_temp.ok((select count(*) = 0 from group_people(pg_temp.id('n'))), 'a removed member gets no names');
select pg_temp.ok(not exists (select 1 from groups where id = pg_temp.id('n')) and not exists (select 1 from profiles where username = 'outsider'), 'a removed member sees nothing');
select pg_temp.fails(format('select join_group(%L)', :'before'), 'expired');

-- Leaving: anyone, but the owner hands over first. Coming back gives no second set of starting coins.
select pg_temp.act('outsider');
select pg_temp.fails(format('select leave_group(%L)', pg_temp.id('n')), 'new owner');
select pg_temp.fails(format('select set_owner(%L, %L)', pg_temp.id('n'), pg_temp.id('kim')), 'not in this group');
select set_owner(pg_temp.id('n'), pg_temp.id('lee')) \g /dev/null
select invite_code as fresh from groups where id = pg_temp.id('n') \gset
select leave_group(pg_temp.id('n')) \g /dev/null
select pg_temp.ok((select count(*) = 0 from groups), 'left');
select join_group(:'fresh') \g /dev/null
select pg_temp.ok((select balance = 1000 from group_balances where group_id = pg_temp.id('n') and user_id = auth.uid()), 'starting coins once');
select leave_group(pg_temp.id('n')) \g /dev/null
select pg_temp.act('demo_lee'); select leave_group(pg_temp.id('n')) \g /dev/null
reset role;
select pg_temp.ok((select owner_id is null from groups where id = pg_temp.id('n')), 'the last one out may be the owner');
set local role anon;
select pg_temp.fails(format('select leave_group(%L)', pg_temp.id('n')), 'permission denied');
select pg_temp.fails(format('select * from group_people(%L)', pg_temp.id('n')), 'permission denied');
-- Backup contact: only its owner reads or writes it.
set local role authenticated;
select pg_temp.act('demo_max');
insert into recovery_contacts (user_id, contact) values (auth.uid(), 'max@example.com');
update recovery_contacts set contact = '+15555550100';
select pg_temp.ok((select contact = '+15555550100' from recovery_contacts), 'own contact');
select pg_temp.fails($$update recovery_contacts set contact = 'hello'$$, 'check constraint');
select pg_temp.fails($$update recovery_contacts set created_at = now()$$, 'permission denied');
select pg_temp.fails(format('insert into recovery_contacts (user_id, contact) values (%L, %L)', pg_temp.id('jay'), 'a@b.co'), 'row-level security');
select pg_temp.act('demo_jay');
select pg_temp.ok((select count(*) = 0 from recovery_contacts), 'group mates see no contact');
delete from recovery_contacts;
select pg_temp.act('demo_max');
select pg_temp.ok((select count(*) = 1 from recovery_contacts), 'nobody else can delete it');
delete from recovery_contacts;
select pg_temp.ok((select count(*) = 0 from recovery_contacts), 'own contact deleted');
reset role; set local role anon;
select pg_temp.fails('select * from recovery_contacts', 'permission denied');

-- Signed out, sign in can tell a wrong username from a wrong password.
select pg_temp.ok(username_exists(' Demo_Kim ') and not username_exists('nobody_here'), 'username check ignores case and spaces');
reset role;

-- Security (0017). Signed out: these functions and no more, now and for functions added later.
create function public.added_later() returns int language sql as 'select 1';
select pg_temp.ok((select array_agg(proname::text order by proname) = '{preview_invite,recovery_question,reset_password,username_exists}' from pg_proc
  where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')), 'what signed-out callers can run');
select pg_temp.ok(has_function_privilege('authenticated', 'added_later()', 'execute')
  and not has_function_privilege('authenticated', 'settle_parlays()', 'execute'), 'signed-in callers keep theirs, internals stay closed');

-- Usernames are fixed and unique whatever the capitals.
set local role authenticated;
select pg_temp.act('demo_kim');
select pg_temp.fails('update profiles set username = ''someone''', 'permission denied');
update profiles set display_name = 'Kimmy', bio = null, avatar_url = null where id = auth.uid();
reset role;
select pg_temp.fails('insert into auth.users (email, raw_user_meta_data) values (''y'', ''{"username": "DEMO_KIM"}'')', 'duplicate key');

-- Uploads stop once a person's pictures or a group's files reach the limit.
set local role authenticated;
insert into storage.objects (bucket_id, name, metadata) values ('avatars', auth.uid() || '/1.jpg', '{"size": 26214400}');
select pg_temp.fails('insert into storage.objects (bucket_id, name) values (''avatars'', auth.uid() || ''/2.jpg'')', 'row-level security');
insert into storage.objects (bucket_id, name, metadata) values ('lore', format('%s/%s/1.mp4', pg_temp.id('g'), auth.uid()), '{"size": 524287999}');
insert into storage.objects (bucket_id, name, metadata) values ('lore', format('%s/%s/2.mp4', pg_temp.id('g'), auth.uid()), '{"size": 1}');
select pg_temp.act('demo_lee');
select pg_temp.fails(format('insert into storage.objects (bucket_id, name) values (''lore'', ''%s/%s/3.mp4'')', pg_temp.id('g'), pg_temp.id('lee')), 'row-level security');
reset role;
rollback;
\echo klore rules ok
