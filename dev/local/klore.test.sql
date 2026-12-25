-- Rules of migration 0015, run against the local stack: psql -h localhost -p 5433 -U postgres -v ON_ERROR_STOP=1 -f dev/local/klore.test.sql app
-- Everything is rolled back. No output but "klore rules ok" means it passed.
\set QUIET on
\set ON_ERROR_STOP on
begin;
create temp table t (k text primary key, v uuid); grant all on t to authenticated, anon;
create function pg_temp.id(key text) returns uuid language sql as $$ select v from t where k = key $$;
create function pg_temp.act(username text) returns void language sql as $$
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

-- Someone outside the group sees and does nothing.
select pg_temp.act('outsider');
select pg_temp.ok((select count(*) = 0 from lore) and (select count(*) = 0 from memories) and (select count(*) = 0 from quotes)
  and (select count(*) = 0 from notices) and (select count(*) = 0 from hof_entries) and (select count(*) = 0 from groups), 'outsider reads nothing');
select pg_temp.ok((select count(*) = 0 from vote_progress(pg_temp.id('l'))), 'outsider sees no progress');
select pg_temp.ok((select count(*) = 0 from award_voters(pg_temp.id('g'), 2020)), 'outsider sees no award voters');
select pg_temp.fails(format('insert into quotes (group_id, body) values (%L, ''hi'')', pg_temp.id('g')), 'row-level security');
select pg_temp.fails(format('insert into storage.objects (bucket_id, name) values (''lore'', ''%s/%s/x.jpg'')', pg_temp.id('g'), pg_temp.id('lee')), 'row-level security');

-- Recovery code: works signed out, once.
select pg_temp.act('demo_lee');
select pg_temp.ok(recovery_code_made() is null, 'no recovery code yet');
select create_recovery_code() as code \gset
select pg_temp.ok(recovery_code_made() is not null, 'recovery code made');
set local role anon;
select pg_temp.fails('select create_recovery_code()', 'permission denied');
select set_config('request.jwt.claims', '', true) \g /dev/null
select pg_temp.fails('select reset_password(''demo_lee'', ''0000-0000-0000-0000'', ''newpassword'')', 'Wrong username');
select reset_password('Demo_Lee', lower(:'code'), 'newpassword') as next \gset
select pg_temp.fails(format('select reset_password(''demo_lee'', %L, ''another1'')', :'code'), 'Wrong username');
select pg_temp.ok((select count(*) = 0 from recovery_codes), 'codes are unreadable');

-- Invite preview: works signed out, says nothing for a wrong code.
reset role;
select invite_code as invite from groups where id = pg_temp.id('g') \gset
set local role anon;
select pg_temp.ok((select name = 'Wushi Demo' and member_count >= 5 and jsonb_array_length(faces) = 4 and not joined from preview_invite(lower(:'invite'))), 'invite preview signed out');
select pg_temp.ok((select count(*) = 0 from preview_invite('nope')), 'wrong invite shows nothing');
reset role;
select pg_temp.ok((select encrypted_password = extensions.crypt('newpassword', encrypted_password) from auth.users where email like 'demo_lee%'), 'password changed');
rollback;
\echo klore rules ok
