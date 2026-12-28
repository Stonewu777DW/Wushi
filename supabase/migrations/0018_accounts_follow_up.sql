-- People who left a group: old lore keeps their name and picture, and they drop out of games that have not begun.

-- Everyone who is or was in the group (starting coins are paid once per person, on joining), as the group sees them.
-- Members only. Name and picture and nothing more: a past member's profile stays private.
create function group_people(g uuid) returns table (id uuid, name text, avatar_url text)
language sql stable security definer set search_path = public as $$
  select p.id, member_name(g, p.id), p.avatar_url from profiles p
  where is_member(g) and (
    exists (select 1 from group_members m where m.group_id = g and m.user_id = p.id)
    or exists (select 1 from ledger_entries l where l.group_id = g and l.user_id = p.id and l.reason = 'starting_coins'));
$$;
revoke execute on function group_people(uuid) from public, anon;
grant execute on function group_people(uuid) to authenticated;

-- 0016's depart, plus the games they joined but don't host. Same line as leave_event and join_bracket: before the
-- event starts or picks lock they are out and get the buy-in back; after that they stay in and are paid as usual.
create or replace function depart(g uuid, u uuid) returns void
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

  for e in select * from events where group_id = g and status = 'open' and started_at is null
    and exists (select 1 from event_players where event_id = events.id and user_id = u) for update loop
    delete from event_players where event_id = e.id and user_id = u;
    delete from golf_rounds where event_id = e.id and user_id = u;
    insert into ledger_entries (group_id, user_id, amount, reason, ref_id) values (g, u, e.buy_in, 'event_refund', e.id);
  end loop;
  for k in select * from brackets where group_id = g and status = 'open' and picks_deadline > now()
    and exists (select 1 from bracket_players where bracket_id = brackets.id and user_id = u) for update loop
    delete from bracket_players where bracket_id = k.id and user_id = u; -- their picks go with it
    insert into ledger_entries (group_id, user_id, amount, reason, ref_id) values (g, u, k.buy_in, 'bracket_refund', k.id);
  end loop;

  delete from group_members where group_id = g and user_id = u;
end $$;

-- Lets sign in say which one was wrong, the username or the password. Sign up already tells anyone that a username is taken.
create function username_exists(name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where lower(username) = lower(trim(name)));
$$;
revoke execute on function username_exists(text) from public;
grant execute on function username_exists(text) to anon, authenticated;

-- An email or phone number to get back into an account with one day. Its own table because group mates read every column of
-- profiles. Unverified: nothing may reset a password with it before the person proves it is theirs.
create table recovery_contacts (
  user_id uuid primary key references profiles on delete cascade,
  contact text not null check (length(contact) <= 254 and (contact ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or contact ~ '^\+[0-9]{8,15}$')),
  created_at timestamptz not null default now()
);
alter table recovery_contacts enable row level security;
create policy "only your own" on recovery_contacts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on recovery_contacts from public, anon, authenticated;
grant select, delete, insert (user_id, contact), update (user_id, contact) on recovery_contacts to authenticated;

-- ---------------------------------------------------------------- Recovery question, instead of the recovery code

drop function reset_password(text, text, text);
drop function create_recovery_code();
drop function recovery_code_made();
drop function new_recovery_code(uuid);
drop table recovery_codes;

create table recovery_questions (
  user_id uuid primary key references profiles on delete cascade,
  question text not null check (length(question) between 5 and 120), -- anyone who knows the username can read it
  answer_hash text not null
);
create table recovery_tries (
  user_id uuid primary key references profiles on delete cascade,
  wrong int not null default 0, -- wrong answers and passwords since then
  since timestamptz not null default now()
);
-- No policies: only the functions below touch them.
alter table recovery_questions enable row level security;
alter table recovery_tries enable row level security;
revoke all on recovery_questions, recovery_tries from public, anon, authenticated;

-- "  Uncle   MAX " and "uncle max" are the same answer.
create function clean_answer(answer text) returns text language sql immutable as $$
  select lower(trim(regexp_replace(answer, '\s+', ' ', 'g')));
$$;
-- Slow on purpose: answers are short, so a fast hash could be guessed.
create function hash_answer(answer text) returns text language sql set search_path = public as $$
  select extensions.crypt(clean_answer(answer), extensions.gen_salt('bf'));
$$;

alter table notices drop constraint notices_kind_check;
alter table notices add constraint notices_kind_check check (kind in ('look', 'tagged', 'quoted', 'reveal', 'awards', 'bet', 'month', 'todo', 'security'));

-- Five wrong tries in 24 hours, then nothing works until they are over, not even the right one. Call check_tries first: it
-- makes tries at the same moment wait for each other. After count_wrong_try, return false and never raise: raising would
-- undo the count and leave guesses unlimited.
create function check_tries(u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t recovery_tries;
begin
  insert into recovery_tries (user_id) values (u) on conflict do nothing;
  select * into t from recovery_tries where user_id = u for update;
  if t.since <= now() - interval '24 hours' then update recovery_tries set wrong = 0, since = now() where user_id = u;
  elsif t.wrong >= 5 then raise exception 'Too many wrong tries. Try again tomorrow.'; end if;
end $$;

create function count_wrong_try(u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare tries int;
begin
  update recovery_tries set wrong = wrong + 1, since = case when wrong = 0 then now() else since end where user_id = u returning wrong into tries;
  if tries = 5 then
    insert into notices (group_id, user_id, kind, body, path)
      select group_id, u, 'security', 'Someone got your secret question or password wrong 5 times', '/recovery' from group_members where user_id = u;
  end if;
end $$;

create function recovery_question(for_username text) returns text
language sql stable security definer set search_path = public as $$
  select q.question from recovery_questions q join profiles p on p.id = q.user_id where lower(p.username) = lower(trim(for_username));
$$;

-- Needs the password, or a borrowed phone would be enough to take the account. Only the first question in the hour after
-- sign up doesn't, because the password was typed a moment ago. False: wrong password.
create function set_recovery_question(new_question text, answer text, password text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare a text := clean_answer(answer);
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(trim(new_question)) not between 5 and 120 then raise exception 'Question: 5 to 120 characters'; end if;
  if length(a) < 4 then raise exception 'Answer: at least 4 characters'; end if;
  if octet_length(a) > 72 then raise exception 'Answer: too long'; end if; -- bcrypt ignores the rest
  if a = (select lower(username) from profiles where id = auth.uid()) then raise exception 'The answer can''t be your username'; end if;
  if position(a in lower(new_question)) > 0 then raise exception 'The answer is in the question'; end if;
  perform check_tries(auth.uid());
  if not exists (select 1 from auth.users where id = auth.uid() and (
    encrypted_password = extensions.crypt(password, encrypted_password)
    or (created_at > now() - interval '1 hour' and not exists (select 1 from recovery_questions where user_id = auth.uid())))) then
    perform count_wrong_try(auth.uid());
    return false;
  end if;
  insert into recovery_questions (user_id, question, answer_hash) values (auth.uid(), trim(new_question), hash_answer(answer))
    on conflict (user_id) do update set question = excluded.question, answer_hash = excluded.answer_hash;
  delete from reset_requests where user_id = auth.uid();
  return true;
end $$;

-- A right answer is not enough, because friends may know it: the owner is asked on the devices they are signed in on.
create table reset_requests (
  user_id uuid primary key references profiles on delete cascade,
  asked_at timestamptz not null default now(),
  approved_at timestamptz,
  blocked boolean not null default false -- until they change the question, since someone else knows the answer
);
alter table reset_requests enable row level security;
create policy "only your own" on reset_requests for select to authenticated using (user_id = auth.uid());
revoke all on reset_requests from public, anon, authenticated;
grant select on reset_requests to authenticated;

-- "Was this you?"
create function answer_reset_request(mine boolean) returns void
language sql security definer set search_path = public as $$
  update reset_requests set approved_at = case when mine then now() end, blocked = not mine where user_id = auth.uid();
$$;

-- Called signed out. 'wrong': wrong answer. 'waiting': right, and asked again later with the same answer it goes through once
-- the owner said yes (within the hour), or 24 hours after the first time without a reply. 'done': changed, every device is
-- signed out and gets no more notifications.
create function reset_password(for_username text, answer text, new_password text) returns text
language plpgsql security definer set search_path = public as $$
declare r recovery_questions; req reset_requests;
begin
  if length(new_password) < 8 then raise exception 'Password: at least 8 characters'; end if;
  if new_password !~ '[^a-zA-Z0-9]' then raise exception 'Password: add a special character, like ! or ?'; end if;
  select q.* into r from recovery_questions q join profiles p on p.id = q.user_id where lower(p.username) = lower(trim(for_username));
  if r.user_id is null then raise exception 'No question for this username'; end if;
  perform check_tries(r.user_id);

  if r.answer_hash is distinct from extensions.crypt(clean_answer(answer), r.answer_hash) then
    perform count_wrong_try(r.user_id);
    return 'wrong';
  end if;

  select * into req from reset_requests where user_id = r.user_id;
  if req.blocked then raise exception 'The owner said no to this reset'; end if;
  if (req.approved_at > now() - interval '1 hour' or (req.approved_at is null and req.asked_at between now() - interval '7 days' and now() - interval '24 hours')) is not true then
    if req.user_id is null or req.approved_at is not null or req.asked_at < now() - interval '7 days' then
      insert into reset_requests (user_id) values (r.user_id) on conflict (user_id) do update set asked_at = now(), approved_at = null;
      insert into notices (group_id, user_id, kind, body, path)
        select group_id, r.user_id, 'security', 'Someone is resetting your password. Was this you?', '/reset-request' from group_members where user_id = r.user_id;
    end if;
    return 'waiting';
  end if;

  delete from reset_requests where user_id = r.user_id;
  delete from recovery_tries where user_id = r.user_id;
  update auth.users set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')) where id = r.user_id;
  delete from auth.sessions where user_id = r.user_id;
  delete from push_subscriptions where user_id = r.user_id;
  return 'done';
end $$;

revoke execute on function clean_answer, hash_answer, check_tries, count_wrong_try from public, anon, authenticated;
revoke execute on function recovery_question, set_recovery_question, reset_password, answer_reset_request from public, anon;
grant execute on function recovery_question, reset_password to anon, authenticated;
grant execute on function set_recovery_question, answer_reset_request to authenticated;
