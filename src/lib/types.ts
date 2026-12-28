// Mirrors supabase/migrations. Replace with `supabase gen types typescript` once a project exists.
import type { GroupTheme } from './theme';

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  birthday: string | null; // a date in 2000: the year is not known
};

export type Group = {
  id: string;
  name: string;
  invite_code: string;
  invite_expires_at: string;
  owner_id: string | null; // null only once everyone has left
  starting_coins: number;
  created_by: string;
  created_at: string;
  theme: Partial<GroupTheme>; // see theme.ts
  icon_url: string | null;
};

// What an invite link shows before joining (preview_invite).
export type InvitePreview = Pick<Group, 'name' | 'theme' | 'icon_url'> & {
  member_count: number;
  faces: { name: string; url: string | null }[]; // the first few members
  joined: boolean;
  started_on: string; // a plain date
  started_by: string;
  memory_count: number;
};

export type Standing = { user_id: string; name: string; avatar_url: string | null; balance: number };

export type Award = { user_id: string; kind: 'month' | 'year'; period_start: string; net: number };

export type SportsMarket = 'h2h' | 'spreads' | 'totals';
export type SportsOutcome = 'home' | 'away' | 'over' | 'under';

export type GameLine = { market: SportsMarket; outcome: SportsOutcome; point: number | null; price: number };

export type Game = {
  id: string;
  sport: string;
  home_team: string;
  away_team: string;
  commence_time: string;
  home_score: number | null;
  away_score: number | null;
  completed: boolean;
  game_lines: GameLine[];
};

export type PropMarket =
  | 'player_pass_yds' | 'player_pass_tds' | 'player_rush_yds' | 'player_reception_yds'
  | 'player_field_goals' | 'player_pass_interceptions' | 'player_anytime_td';
export type PropOutcome = 'over' | 'under' | 'yes';

// One side of a player prop line (0013). Anytime TD has outcome 'yes' and no point.
export type GameProp = { id: string; market: PropMarket; player: string; outcome: PropOutcome; point: number | null; price: number };

export type PropBet = {
  id: string;
  group_id: string;
  game_id: string;
  market: PropMarket;
  player: string;
  outcome: PropOutcome;
  point: number | null;
  price: number;
  stake: number;
  status: 'open' | 'won' | 'lost' | 'push';
  created_at: string;
};

// A parlay (0014): legs on different games, each a game line or a player prop.
export type ParlayLeg = {
  game_id: string;
  market: SportsMarket | PropMarket;
  outcome: SportsOutcome | PropOutcome;
  player: string | null;
  point: number | null;
  price: number;
  status: 'open' | 'won' | 'lost' | 'push';
};
export type Parlay = {
  id: string;
  group_id: string;
  stake: number;
  status: 'open' | 'won' | 'lost' | 'push';
  payout: number | null;
  created_at: string;
};

export type SportsBet = {
  id: string;
  game_id: string;
  market: SportsMarket;
  outcome: SportsOutcome;
  point: number | null;
  price: number;
  stake: number;
  status: 'open' | 'won' | 'lost' | 'push';
  created_at: string;
  games: Pick<Game, 'home_team' | 'away_team'>;
};

export type FantasyTeam = {
  team_key: string;
  user_id: string;
  team_name: string;
  league_name: string;
  logo_url: string | null;
  wins: number;
  losses: number;
  ties: number;
  rank: number | null;
  points_for: number;
  synced_at: string;
};

export type FantasyMatchup = {
  id: string;
  league_key: string;
  league_name: string;
  week: number;
  starts_at: string;
  completed: boolean;
  team1_key: string;
  team1_name: string;
  team1_points: number;
  team1_projected: number | null;
  team2_key: string;
  team2_name: string;
  team2_points: number;
  team2_projected: number | null;
};

export type FantasyBet = {
  id: string;
  group_id: string;
  user_id: string;
  matchup_id: string;
  market: 'spread' | 'over' | 'under';
  team_key: string;
  point: number;
  price: number;
  stake: number;
  status: 'open' | 'won' | 'lost' | 'push';
  created_at: string;
  settled_at: string | null;
};

export type BetSide = 'a' | 'b';

export type FriendlyBet = {
  id: string;
  group_id: string;
  maker_id: string;
  subject_id: string | null;
  title: string;
  side_a: string;
  side_b: string;
  closes_at: string;
  status: 'open' | 'resolved' | 'cancelled';
  winning_side: BetSide | null;
  proposed_side: BetSide | null;
  app_banks: boolean;
  significance: 'small' | 'medium' | 'big';
  reward_multiplier: number;
  min_wager: number;
  max_wager: number;
  escrow_held: number;
  maker_reward: number | null;
  created_at: string;
};

export type FriendlyWager = {
  id: string;
  bet_id: string;
  user_id: string;
  side: BetSide;
  amount: number;
  payout: number | null;
  created_at: string;
};

export type EventKind = 'other' | 'golf' | 'poker';

export type GroupEvent = {
  id: string;
  group_id: string;
  host_id: string;
  name: string;
  kind: EventKind;
  buy_in: number;
  payout_shares: number[] | null; // parts by place, e.g. [4, 3, 1, 0]; null for poker
  status: 'open' | 'completed' | 'cancelled';
  created_at: string;
  completed_at: string | null;
  starts_at: string;
  location: string | null;
  started_at: string | null; // set by start_event
  ended_at: string | null; // set by end_event, or on completion
};

export type Bracket = {
  id: string;
  group_id: string;
  host_id: string;
  title: string;
  entrants: string[]; // seed order
  buy_in: number;
  picks_deadline: string;
  status: 'open' | 'completed' | 'cancelled';
  created_at: string;
  completed_at: string | null;
};

export type EventPlayer = { event_id: string; user_id: string; chips: number | null; place: number | null; payout: number | null };

export type GolfRound = {
  id: string;
  group_id: string;
  user_id: string;
  event_id: string | null;
  course: string;
  par: number;
  score: number;
  played_on: string;
};

export type GolfStanding = { user_id: string; score: number; handicap: number; net: number };

export type BracketPlayer = {
  bracket_id: string;
  user_id: string;
  picks_submitted_at: string | null;
  score: number | null; // set on completion
  payout: number | null;
};

// A pick (bracket_picks) or a host's result (bracket_results): the winning seed of a match.
export type BracketWin = { match: number; winner: number };
