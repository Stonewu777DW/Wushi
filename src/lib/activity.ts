// One shared model for Home and My Bets. Friendly bets, sports bets, fantasy bets and events are read
// from their existing tables and translated here; nothing is stored in this shape.
import { supabase } from './supabase';
import type { BetSide, Bracket, FantasyBet, FantasyMatchup, FriendlyBet, FriendlyWager, GroupEvent, Parlay, ParlayLeg, PropBet, SportsBet } from './types';

export type ActivityType = 'friendly' | 'sports' | 'fantasy' | 'event' | 'bracket';

// Same lifecycle for everything; an invitation is the user's RSVP, not a status. For bets: upcoming = still open to bet or not yet played,
// live = being played, awaiting_result = played or closed but not settled.
export type ActivityStatus = 'upcoming' | 'live' | 'awaiting_result' | 'completed' | 'cancelled';

export type ActionRequired =
  | 'rsvp' // event invitation: accept (join_event) or decline (decline_event)
  | 'propose_result' // friendly bet closed; you are the maker
  | 'confirm_result' // friendly bet result proposed; you may confirm it
  | 'start_event' // you host an event whose start time has passed
  | 'end_event' // you host a live event
  | 'enter_result' // you host an event that has ended, or a bracket whose picks are locked and not finished
  | 'make_picks'; // you joined a bracket and have not submitted picks before its deadline

export const ACTION_LABELS: Record<ActionRequired, string> = {
  rsvp: 'RSVP',
  propose_result: 'Resolve bet',
  confirm_result: 'Confirm result',
  start_event: 'Start event',
  end_event: 'End event',
  enter_result: 'Enter result',
  make_picks: 'Make picks',
};

export type EventRsvp = 'invited' | 'going' | 'declined';

export type Activity = {
  id: string;
  groupId: string;
  type: ActivityType;
  title: string;
  userRole: 'host' | 'maker' | 'player' | 'bettor' | 'none'; // host/maker = created it; player/bettor = in it
  userPosition: string | null; // the current user's pick (bets); null for events
  rsvp: EventRsvp | null; // events only
  creatorId: string | null; // maker or host; null when the app is the house
  participantIds: string[];
  status: ActivityStatus;
  sortAt: string | null; // event start, game start, fantasy week start or friendly bet close time; sorts and counts down
  location: string | null;
  stake: number | null; // current user's stake or buy-in; null if they have none in it
  buyIn: number | null; // events only: what joining costs
  result: 'won' | 'lost' | 'push' | null; // for the current user, once settled
  payout: number | null; // coins the current user received
  winnerIds: string[]; // who was paid, once completed (friendly bets and events; sports and fantasy are only your own bet)
  action: ActionRequired | null; // what the current user has to do
  requiresAction: boolean; // action !== null
  actionLabel: string | null;
  featured: boolean; // friendly bets and events that are not over
  deepLink: string; // screen that opens it
  subjectId?: string | null; // friendly bets only: who the bet is about
  sides?: { side: BetSide; label: string; amount: number; userIds: string[] }[]; // friendly bets only: who is on each side, and for how much
};

export type MyBetsTab = 'ongoing' | 'awaiting' | 'history';
export const myBetsTab = (a: Activity): MyBetsTab =>
  a.status === 'completed' || a.status === 'cancelled' ? 'history' : a.status === 'awaiting_result' ? 'awaiting' : 'ongoing';

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const winnings = (stake: number, price: number) => stake + Math.floor(price > 0 ? (stake * price) / 100 : (stake * 100) / -price);

// Derived event lifecycle.
export function eventStatus(e: GroupEvent): ActivityStatus {
  if (e.status === 'cancelled') return 'cancelled';
  if (e.status === 'completed') return 'completed';
  if (e.ended_at) return 'awaiting_result';
  if (e.started_at) return 'live';
  return 'upcoming';
}

export type EventRow = GroupEvent & { event_players: { user_id: string; payout: number | null }[]; event_declines: { user_id: string }[] };

export function fromEvent(e: EventRow, me: string): Activity {
  const mine = e.event_players.find((p) => p.user_id === me);
  const rsvp: EventRsvp = mine ? 'going' : e.event_declines.some((d) => d.user_id === me) ? 'declined' : 'invited';
  const status = eventStatus(e);
  const host = e.host_id === me;
  const action: ActionRequired | null =
    status === 'upcoming' && rsvp === 'invited' ? 'rsvp'
    : host && status === 'upcoming' && new Date(e.starts_at) <= new Date() ? 'start_event'
    : host && status === 'live' ? 'end_event'
    : host && status === 'awaiting_result' ? 'enter_result'
    : null;
  const done = status === 'completed' && mine;
  return {
    id: e.id,
    groupId: e.group_id,
    type: 'event',
    title: e.name,
    userRole: host ? 'host' : mine ? 'player' : 'none',
    userPosition: null,
    rsvp,
    creatorId: e.host_id,
    participantIds: e.event_players.map((p) => p.user_id),
    status,
    sortAt: e.starts_at,
    location: e.location,
    stake: mine ? e.buy_in : null,
    buyIn: e.buy_in,
    // Several people can be paid (poker splits by chips), so winning means getting back more than you put in.
    result: !done ? null : (mine.payout ?? 0) > e.buy_in ? 'won' : mine.payout === e.buy_in ? 'push' : 'lost',
    payout: done ? mine.payout ?? 0 : null,
    winnerIds: status === 'completed' ? e.event_players.filter((p) => (p.payout ?? 0) > e.buy_in).map((p) => p.user_id) : [],
    action,
    requiresAction: action !== null,
    actionLabel: action && ACTION_LABELS[action],
    featured: status !== 'completed' && status !== 'cancelled',
    deepLink: `/group/${e.group_id}/events/${e.id}`,
  };
}

export type FriendlyRow = FriendlyBet & { friendly_wagers: Pick<FriendlyWager, 'user_id' | 'side' | 'amount' | 'payout'>[] };

export function fromFriendlyBet(b: FriendlyRow, me: string, now = new Date()): Activity {
  const closed = new Date(b.closes_at) <= now;
  const status: ActivityStatus = b.status === 'resolved' ? 'completed' : b.status === 'cancelled' ? 'cancelled' : closed ? 'awaiting_result' : 'upcoming';
  const mine = b.friendly_wagers.find((w) => w.user_id === me);
  const action: ActionRequired | null =
    status !== 'awaiting_result' ? null
    : b.maker_id === me ? (b.proposed_side ? null : 'propose_result')
    : b.proposed_side && b.subject_id !== me ? 'confirm_result'
    : null;
  return {
    id: b.id,
    groupId: b.group_id,
    type: 'friendly',
    title: b.title,
    userRole: b.maker_id === me ? 'maker' : mine ? 'bettor' : 'none',
    userPosition: mine ? (mine.side === 'a' ? b.side_a : b.side_b) : null,
    rsvp: null,
    creatorId: b.maker_id,
    participantIds: [...new Set([b.maker_id, ...b.friendly_wagers.map((w) => w.user_id)])],
    status,
    sortAt: b.closes_at,
    location: null,
    stake: mine?.amount ?? null,
    buyIn: null,
    result: status === 'completed' && mine ? (mine.side === b.winning_side ? 'won' : 'lost') : null,
    payout: status === 'completed' && mine ? mine.payout ?? 0 : null,
    winnerIds: status === 'completed' ? b.friendly_wagers.filter((w) => w.side === b.winning_side).map((w) => w.user_id) : [],
    action,
    requiresAction: action !== null,
    actionLabel: action && ACTION_LABELS[action],
    featured: status !== 'completed' && status !== 'cancelled',
    deepLink: `/group/${b.group_id}/friendly/${b.id}`,
    subjectId: b.subject_id,
    sides: (['a', 'b'] as const).map((side) => {
      const on = b.friendly_wagers.filter((w) => w.side === side);
      return { side, label: side === 'a' ? b.side_a : b.side_b, amount: on.reduce((n, w) => n + w.amount, 0), userIds: [...new Set(on.map((w) => w.user_id))] };
    }),
  };
}

export type SportsBetRow = SportsBet & { group_id: string; games: { sport: string; home_team: string; away_team: string; commence_time: string; completed: boolean } };

export function fromSportsBet(b: SportsBetRow, now = new Date()): Activity {
  const team = b.outcome === 'home' ? b.games.home_team : b.games.away_team;
  const selection =
    b.market === 'totals' ? `${b.outcome === 'over' ? 'Over' : 'Under'} ${b.point}`
    : b.market === 'spreads' ? `${team} ${signed(b.point ?? 0)}`
    : `${team} ML`;
  return houseBet(b, selection, now);
}

type HouseBetRow = Pick<SportsBet, 'id' | 'price' | 'stake' | 'status'> & { group_id: string; games: SportsBetRow['games'] };

// Sports and prop bets: the app is the house, so both settle the same way.
function houseBet(b: HouseBetRow, selection: string, now: Date): Activity {
  const g = b.games;
  const status: ActivityStatus =
    b.status !== 'open' ? 'completed' : g.completed ? 'awaiting_result' : new Date(g.commence_time) <= now ? 'live' : 'upcoming';
  return {
    id: b.id,
    groupId: b.group_id,
    type: 'sports',
    title: `${g.away_team} @ ${g.home_team}`,
    userRole: 'bettor',
    userPosition: selection,
    rsvp: null,
    creatorId: null,
    participantIds: [],
    status,
    sortAt: g.commence_time,
    location: null,
    stake: b.stake,
    buyIn: null,
    result: b.status === 'open' ? null : b.status,
    payout: b.status === 'won' ? winnings(b.stake, b.price) : b.status === 'push' ? b.stake : b.status === 'lost' ? 0 : null,
    winnerIds: [],
    action: null,
    requiresAction: false,
    actionLabel: null,
    featured: false,
    deepLink: `/group/${b.group_id}/${g.sport}`,
  };
}

export type PropBetRow = PropBet & { games: SportsBetRow['games'] };

const PROP_LABELS: Record<PropBet['market'], string> = {
  player_pass_yds: 'passing yards',
  player_pass_tds: 'passing TDs',
  player_pass_interceptions: 'interceptions',
  player_rush_yds: 'rushing yards',
  player_reception_yds: 'receiving yards',
  player_field_goals: 'field goals',
  player_anytime_td: 'anytime TD',
};

export function fromPropBet(b: PropBetRow, now = new Date()): Activity {
  const selection = b.outcome === 'yes' ? `${b.player} anytime TD` : `${b.player} ${b.outcome === 'over' ? 'Over' : 'Under'} ${b.point} ${PROP_LABELS[b.market]}`;
  return houseBet(b, selection, now);
}

export type ParlayRow = Parlay & { parlay_legs: (ParlayLeg & { games: SportsBetRow['games'] })[] };

function legLabel(l: ParlayRow['parlay_legs'][number]): string {
  const team = l.outcome === 'home' ? l.games.home_team : l.games.away_team;
  if (l.player) return l.outcome === 'yes' ? `${l.player} anytime TD` : `${l.player} ${l.outcome === 'over' ? 'Over' : 'Under'} ${l.point}`;
  if (l.market === 'totals') return `${l.outcome === 'over' ? 'Over' : 'Under'} ${l.point}`;
  return l.market === 'spreads' ? `${team} ${signed(l.point ?? 0)}` : `${team} ML`;
}

export function fromParlay(p: ParlayRow, now = new Date()): Activity {
  const games = p.parlay_legs.map((l) => l.games);
  const first = games.map((g) => g.commence_time).sort()[0];
  const status: ActivityStatus =
    p.status !== 'open' ? 'completed' : games.every((g) => g.completed) ? 'awaiting_result' : new Date(first) <= now ? 'live' : 'upcoming';
  return {
    id: p.id,
    groupId: p.group_id,
    type: 'sports',
    title: `Parlay, ${p.parlay_legs.length} legs`,
    userRole: 'bettor',
    userPosition: p.parlay_legs.map(legLabel).join(' + '),
    rsvp: null,
    creatorId: null,
    participantIds: [],
    status,
    sortAt: first,
    location: null,
    stake: p.stake,
    buyIn: null,
    result: p.status === 'open' ? null : p.status,
    payout: p.payout,
    winnerIds: [],
    action: null,
    requiresAction: false,
    actionLabel: null,
    featured: false,
    deepLink: `/group/${p.group_id}/${games[0].sport}`,
  };
}

export type FantasyBetRow = FantasyBet & {
  fantasy_matchups: Pick<FantasyMatchup, 'week' | 'starts_at' | 'completed' | 'team1_key' | 'team1_name' | 'team2_name'>;
};

export function fromFantasyBet(b: FantasyBetRow, now = new Date()): Activity {
  const m = b.fantasy_matchups;
  const team = b.team_key === m.team1_key ? m.team1_name : m.team2_name;
  const selection = b.market === 'spread' ? `${team} ${signed(b.point)}` : `${team} ${b.market} ${b.point}`;
  const status: ActivityStatus =
    b.status !== 'open' ? 'completed' : m.completed ? 'awaiting_result' : new Date(m.starts_at) <= now ? 'live' : 'upcoming';
  return {
    id: b.id,
    groupId: b.group_id,
    type: 'fantasy',
    title: `${m.team1_name} vs ${m.team2_name} (wk ${m.week})`,
    userRole: 'bettor',
    userPosition: selection,
    rsvp: null,
    creatorId: null,
    participantIds: [],
    status,
    sortAt: m.starts_at,
    location: null,
    stake: b.stake,
    buyIn: null,
    result: b.status === 'open' ? null : b.status,
    payout: b.status === 'won' ? b.stake + Math.floor((b.stake * 100) / -b.price) : b.status === 'push' ? b.stake : b.status === 'lost' ? 0 : null,
    winnerIds: [],
    action: null,
    requiresAction: false,
    actionLabel: null,
    featured: false,
    deepLink: `/group/${b.group_id}/fantasy`,
  };
}

export type BracketRow = Bracket & { bracket_players: { user_id: string; picks_submitted_at: string | null; payout: number | null }[] };

// upcoming = picks open; live = picks locked, host entering results; completed = final entered.
export function fromBracket(b: BracketRow, me: string, now = new Date()): Activity {
  const locked = new Date(b.picks_deadline) <= now;
  const status: ActivityStatus = b.status === 'cancelled' ? 'cancelled' : b.status === 'completed' ? 'completed' : locked ? 'live' : 'upcoming';
  const mine = b.bracket_players.find((p) => p.user_id === me);
  const host = b.host_id === me;
  const action: ActionRequired | null =
    status === 'upcoming' && mine && !mine.picks_submitted_at ? 'make_picks' : status === 'live' && host ? 'enter_result' : null;
  return {
    id: b.id,
    groupId: b.group_id,
    type: 'bracket',
    title: b.title,
    userRole: host ? 'host' : mine ? 'player' : 'none',
    userPosition: null,
    rsvp: null,
    creatorId: b.host_id,
    participantIds: b.bracket_players.map((p) => p.user_id),
    status,
    sortAt: b.picks_deadline,
    location: null,
    stake: mine ? b.buy_in : null,
    buyIn: b.buy_in,
    result: status === 'completed' && mine ? (mine.payout ? 'won' : 'lost') : null,
    payout: status === 'completed' && mine ? mine.payout ?? 0 : null,
    winnerIds: status === 'completed' ? b.bracket_players.filter((p) => (p.payout ?? 0) > 0).map((p) => p.user_id) : [],
    action,
    requiresAction: action !== null,
    actionLabel: action && ACTION_LABELS[action],
    featured: status !== 'completed' && status !== 'cancelled',
    deepLink: `/group/${b.group_id}/brackets/${b.id}`,
  };
}

async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

// Everything in the group as Activity, soonest first. RLS still decides what each bet shows
// (a friendly bet about you is simply not returned). Home and My Bets filter this list.
export async function fetchActivities(groupId: string, me: string): Promise<Activity[]> {
  const [friendly, sports, props, parlays, fantasy, events, brackets] = await Promise.all([
    rows<FriendlyRow>(supabase.from('friendly_bets').select('*, friendly_wagers(user_id, side, amount, payout)').eq('group_id', groupId)),
    rows<SportsBetRow>(supabase.from('sports_bets').select('*, games(sport, home_team, away_team, commence_time, completed)').eq('group_id', groupId).eq('user_id', me)),
    rows<PropBetRow>(supabase.from('prop_bets').select('*, games(sport, home_team, away_team, commence_time, completed)').eq('group_id', groupId).eq('user_id', me)),
    rows<ParlayRow>(
      supabase.from('parlays').select('*, parlay_legs(*, games(sport, home_team, away_team, commence_time, completed))').eq('group_id', groupId).eq('user_id', me),
    ),
    rows<FantasyBetRow>(
      supabase.from('fantasy_bets').select('*, fantasy_matchups(week, starts_at, completed, team1_key, team1_name, team2_name)').eq('group_id', groupId).eq('user_id', me),
    ),
    rows<EventRow>(supabase.from('events').select('*, event_players(user_id, payout), event_declines(user_id)').eq('group_id', groupId)),
    rows<BracketRow>(supabase.from('brackets').select('*, bracket_players(user_id, picks_submitted_at, payout)').eq('group_id', groupId)),
  ]);
  const now = new Date();
  return [
    ...friendly.map((b) => fromFriendlyBet(b, me, now)),
    ...sports.map((b) => fromSportsBet(b, now)),
    ...props.map((b) => fromPropBet(b, now)),
    ...parlays.map((p) => fromParlay(p, now)),
    ...fantasy.map((b) => fromFantasyBet(b, now)),
    ...events.map((e) => fromEvent(e, me)),
    ...brackets.map((b) => fromBracket(b, me, now)),
  ].sort((a, b) => (a.sortAt ?? '').localeCompare(b.sortAt ?? ''));
}
