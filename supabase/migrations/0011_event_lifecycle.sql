-- Event lifecycle: when and where an event happens, host-controlled start and end, and RSVPs.
--
-- Lifecycle is derived from columns, not stored as a status (the client does it in src/lib/activity.ts):
--   upcoming         status open, started_at null
--   live             status open, started_at set, ended_at null
--   awaiting_result  status open, ended_at set
--   completed        status completed (cancelled stays cancelled)
-- "Invited" is not an event status. It is a member's RSVP: invited (no answer), going (joined) or declined.
--
-- RSVP: joining (join_event, which takes the buy-in) means going. Declining is a row in
-- event_declines, so event_players still means "paid in" and payouts are untouched.

alter table events
  add column starts_at timestamptz,
  add column location text check (length(location) <= 80),
  add column started_at timestamptz,
  add column ended_at timestamptz;
update events set starts_at = created_at;
alter table events alter column starts_at set not null, alter column starts_at set default now();

create table event_declines (
  event_id uuid not null references events on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  primary key (event_id, user_id)
);
alter table event_declines enable row level security;
create policy "members read event declines" on event_declines for select to authenticated
  using (is_member((select group_id from events where id = event_id)));

-- Same as 0007's create_event plus when and where. Old signature dropped so calls stay unambiguous.
drop function create_event(uuid, text, event_kind, int, int[]);
create function create_event(g uuid, event_name text, event_type event_kind, buy_in_amount int, shares int[] default null,
                             event_starts_at timestamptz default now(), event_location text default null) returns events
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  if not is_member(g) then raise exception 'Not a member of this group'; end if;
  if event_type = 'poker' then
    shares := null;
  elsif shares is null or (select bool_or(s is null or s < 0) from unnest(shares) s) or shares[1] is null or shares[1] <= 0 then
    raise exception 'Payout shares must be whole numbers with a positive first place';
  end if;
  insert into events (group_id, host_id, name, kind, buy_in, payout_shares, starts_at, location)
    values (g, auth.uid(), event_name, event_type, buy_in_amount, shares, coalesce(event_starts_at, now()), nullif(trim(event_location), ''))
    returning * into e;
  return e;
end $$;

-- Joining after the event has ended is not possible; joining a live event is (late buy-in).
create or replace function join_event(e_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = e_id for update;
  if e.id is null or not is_member(e.group_id) then raise exception 'Event not found'; end if;
  if e.status <> 'open' or e.ended_at is not null then raise exception 'Event is not open'; end if;
  perform 1 from group_members where group_id = e.group_id and user_id = auth.uid() for update;
  if (select coalesce(sum(amount), 0) from ledger_entries where group_id = e.group_id and user_id = auth.uid()) < e.buy_in then
    raise exception 'Not enough WuCoins';
  end if;
  if exists (select 1 from event_players where event_id = e.id and user_id = auth.uid()) then
    raise exception 'You have already joined this event';
  end if;
  delete from event_declines where event_id = e.id and user_id = auth.uid();
  insert into event_players (event_id, user_id) values (e.id, auth.uid());
  insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
    values (e.group_id, auth.uid(), -e.buy_in, 'event_buy_in', e.id);
end $$;

-- Leaving refunds the buy-in, so it is only possible before the host starts the event.
create or replace function leave_event(e_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = e_id for update;
  if e.id is null or not is_member(e.group_id) then raise exception 'Event not found'; end if;
  if e.status <> 'open' or e.started_at is not null then raise exception 'Event has already started'; end if;
  delete from event_players where event_id = e.id and user_id = auth.uid();
  if not found then raise exception 'You have not joined this event'; end if;
  delete from golf_rounds where event_id = e.id and user_id = auth.uid();
  insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
    values (e.group_id, auth.uid(), e.buy_in, 'event_refund', e.id);
end $$;

-- Decline an invitation. Anyone who already joined must leave first (leave_event refunds them).
create function decline_event(e_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = e_id for update;
  if e.id is null or not is_member(e.group_id) then raise exception 'Event not found'; end if;
  if e.status <> 'open' or e.ended_at is not null then raise exception 'Event is not open'; end if;
  if exists (select 1 from event_players where event_id = e.id and user_id = auth.uid()) then
    raise exception 'Leave the event first';
  end if;
  insert into event_declines (event_id, user_id) values (e.id, auth.uid()) on conflict do nothing;
end $$;

create function start_event(e_id uuid) returns events
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = e_id for update;
  if e.id is null or not is_member(e.group_id) then raise exception 'Event not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can start the event'; end if;
  if e.status <> 'open' or e.started_at is not null then raise exception 'Event is already started'; end if;
  update events set started_at = now() where id = e.id returning * into e;
  return e;
end $$;

-- Ends play. Results are then entered with complete_event / complete_poker_event.
create function end_event(e_id uuid) returns events
language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select * into e from events where id = e_id for update;
  if e.id is null or not is_member(e.group_id) then raise exception 'Event not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can end the event'; end if;
  if e.status <> 'open' or e.started_at is null or e.ended_at is not null then raise exception 'Event is not live'; end if;
  update events set ended_at = now() where id = e.id returning * into e;
  return e;
end $$;

-- Hosts may still enter results without start/end; completing fills in any missing timestamps.
create or replace function pay_out_event(e events) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into ledger_entries (group_id, user_id, amount, reason, ref_id)
    select e.group_id, user_id, payout, 'event_payout', e.id
    from event_players where event_id = e.id and payout > 0;
  update events set status = 'completed', completed_at = now(),
    started_at = coalesce(started_at, now()), ended_at = coalesce(ended_at, now()) where id = e.id;
  insert into settlements (ref_id) values (e.id);
end $$;

revoke execute on function create_event, decline_event, start_event, end_event from anon;
