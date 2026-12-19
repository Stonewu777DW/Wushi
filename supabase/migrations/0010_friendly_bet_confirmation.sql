-- Friendly bets: the maker's reward depends on who wins, so the maker no longer settles alone.
-- The maker proposes the winning side once betting has closed, and another member confirms it
-- before anyone is paid. The confirmer can't be the maker or the subject.
-- While a result is waiting for confirmation the bet is still 'open', so the subject still can't see it.

alter table friendly_bets add column proposed_side bet_side; -- the maker's proposed winner, until confirmed

drop function resolve_friendly_bet(uuid, bet_side);

-- The maker can propose again while nobody has confirmed, to fix a mistake.
create function propose_friendly_bet_result(p_bet_id uuid, p_winning_side bet_side) returns friendly_bets
language plpgsql security definer set search_path = public as $$
declare b friendly_bets;
begin
  select * into b from friendly_bets where id = p_bet_id for update;
  if b.id is null or b.maker_id <> auth.uid() then raise exception 'Only the maker can propose the result'; end if;
  if b.status <> 'open' then raise exception 'Bet is already settled'; end if;
  if b.closes_at > now() then raise exception 'Betting has not closed yet'; end if;
  update friendly_bets set proposed_side = p_winning_side where id = b.id returning * into b;
  return b;
end $$;

-- p_winning_side is the side the confirmer saw proposed, so a proposal changed in the meantime is never confirmed by accident.
create function confirm_friendly_bet_result(p_bet_id uuid, p_winning_side bet_side) returns friendly_bets
language plpgsql security definer set search_path = public as $$
declare b friendly_bets;
begin
  select * into b from friendly_bets where id = p_bet_id for update;
  -- The subject gets the same answer as a stranger: they can't know the bet exists.
  if b.id is null or not is_member(b.group_id) or b.subject_id = auth.uid() then raise exception 'Bet not found'; end if;
  if b.maker_id = auth.uid() then raise exception 'The maker cannot confirm their own result'; end if;
  if b.status <> 'open' then raise exception 'Bet is already settled'; end if;
  if b.proposed_side is null then raise exception 'No result has been proposed yet'; end if;
  if b.proposed_side <> p_winning_side then raise exception 'The proposed result changed; review it again'; end if;
  return settle_friendly_bet(b, b.proposed_side);
end $$;

revoke execute on function propose_friendly_bet_result, confirm_friendly_bet_result from anon;
