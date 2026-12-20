// Leagues offered for sports bets, in priority order: sync-sports pulls odds only for the first 4 in season. Keys are The Odds API sport keys and must match SPORTS in supabase/functions/sync-sports.
export const SPORTS = [
  { key: 'americanfootball_nfl', label: 'NFL' },
  { key: 'americanfootball_ncaaf', label: 'CFB' },
  { key: 'basketball_nba', label: 'NBA' },
  { key: 'basketball_ncaab', label: 'NCAAB' },
  { key: 'baseball_mlb', label: 'MLB' },
  { key: 'icehockey_nhl', label: 'NHL' },
] as const;
