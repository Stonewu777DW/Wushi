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
