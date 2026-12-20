// Two modes, both run on a schedule (see README). Secrets: ODDS_API_KEY, CRON_SECRET.
//   ?mode=odds   (daily)  games and lines from The Odds API on a fixed per-league schedule. Scores come from The Odds API only for games
//                         ESPN failed to settle.
//   ?mode=scores (hourly) final scores from ESPN's free scoreboard, only for games with open bets that have
//                         probably finished. Costs no Odds API credits. Then settles bets.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

// Must match SPORTS in src/lib/sports.ts. Listed in priority order; at most MAX_LEAGUES in-season leagues are
// pulled per run (3 credits each). Each league has a fixed pull schedule (UTC), so credits are predictable.
const MAX_LEAGUES = 5;
const SPORTS = ['americanfootball_nfl', 'americanfootball_ncaaf', 'basketball_nba', 'basketball_ncaab', 'baseball_mlb', 'icehockey_nhl'];
const EVERY_OTHER_DAY = (d: Date) => Math.floor(d.getTime() / 86_400_000) % 2 === 0;
const SCHEDULE: Record<string, (d: Date) => boolean> = {
  americanfootball_nfl: (d) => [2, 4, 0].includes(d.getUTCDay()), // Tue (next week's lines incl. Thu game), Thu, Sun
  americanfootball_ncaaf: (d) => [3, 5].includes(d.getUTCDay()), // Wed + Fri (Saturday games)
  basketball_nba: EVERY_OTHER_DAY,
  basketball_ncaab: EVERY_OTHER_DAY,
  baseball_mlb: EVERY_OTHER_DAY,
  icehockey_nhl: EVERY_OTHER_DAY,
};
// Free tier is 500 credits/month. Routine pulls stop when the Odds API says this few remain, extra pulls
// (flex) stop sooner, and the open-bet score fallback goes lowest. Nothing ever spends below FALLBACK_FLOOR.
const ROUTINE_FLOOR = 100;
const FLEX_FLOOR = 60;
const FALLBACK_FLOOR = 20;
let remaining: number | null = null; // from the x-requests-remaining header of the latest response
const canSpend = (floor: number) => remaining === null || remaining > floor;
const BOOKMAKER = 'draftkings'; // preferred book; falls back to the first US book listed
const API = 'https://api.the-odds-api.com/v4/sports';
const ESPN: Record<string, string> = {
  americanfootball_nfl: 'football/nfl',
  americanfootball_ncaaf: 'football/college-football',
  basketball_nba: 'basketball/nba',
  basketball_ncaab: 'basketball/mens-college-basketball',
  baseball_mlb: 'baseball/mlb',
  icehockey_nhl: 'hockey/nhl',
};
const GAME_HOURS = 4; // a game that started this long ago is probably over

type Outcome = { name: string; price: number; point?: number };
type OddsEvent = {
  id: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: { key: string; markets: { key: 'h2h' | 'spreads' | 'totals'; outcomes: Outcome[] }[] }[];
};
type ScoreEvent = {
  id: string;
  completed: boolean;
  home_team: string;
  away_team: string;
  scores: { name: string; score: string }[] | null;
};

async function fetchJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const query = new URLSearchParams({ apiKey: Deno.env.get('ODDS_API_KEY')!, ...params });
  const res = await fetch(`${API}${path}?${query}`);
  if (!res.ok) throw new Error(`Odds API ${path}: ${res.status} ${await res.text()}`);
  const left = res.headers.get('x-requests-remaining');
  if (left !== null) remaining = Number(left);
  console.log(`Odds API ${path} credits remaining: ${remaining}`);
  return res.json();
}

async function syncSport(db: SupabaseClient, sport: string) {
  const odds = await fetchJson<OddsEvent[]>(`/${sport}/odds`, { regions: 'us', markets: 'h2h,spreads,totals', oddsFormat: 'american' });
  const games = odds.map((e) => ({ id: e.id, sport, home_team: e.home_team, away_team: e.away_team, commence_time: e.commence_time }));
  const lines = odds.flatMap((e) => {
    const book = e.bookmakers.find((b) => b.key === BOOKMAKER) ?? e.bookmakers[0];
    return (book?.markets ?? []).flatMap((m) =>
      m.outcomes.map((o) => ({
        game_id: e.id,
        market: m.key,
        outcome: o.name === e.home_team ? 'home' : o.name === e.away_team ? 'away' : o.name.toLowerCase(), // Over/Under
        point: o.point ?? null,
        price: o.price,
        updated_at: new Date().toISOString(),
      })),
    );
  });

  const gamesRes = await db.from('games').upsert(games);
  if (gamesRes.error) throw gamesRes.error;
  const linesRes = await db.from('game_lines').upsert(lines);
  if (linesRes.error) throw linesRes.error;
  return { sport, games: games.length, lines: lines.length };
}

type Finished = { id: string; sport: string; home_team: string; away_team: string; commence_time: string };

// Games with open bets that should be over by now but have no final score yet.
async function unfinishedGames(db: SupabaseClient, hoursAgo: number): Promise<Finished[]> {
  const cutoff = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  const { data, error } = await db
    .from('games')
    .select('id, sport, home_team, away_team, commence_time, sports_bets!inner(status)')
    .eq('completed', false)
    .eq('sports_bets.status', 'open')
    .lt('commence_time', cutoff);
  if (error) throw error;
  return data;
}

async function saveFinal(db: SupabaseClient, id: string, home_score: number, away_score: number) {
  const { error } = await db.from('games').update({ home_score, away_score, completed: true }).eq('id', id).eq('completed', false);
  if (error) throw error;
}

const day = (d: Date) => d.toISOString().slice(0, 10).replaceAll('-', '');

// ESPN names teams like The Odds API ("Los Angeles Rams"); a game it can't match is reported, not guessed.
async function scoresFromEspn(db: SupabaseClient, games: Finished[]) {
  let settled = 0;
  const unmatched: string[] = [];
  for (const sport of new Set(games.map((g) => g.sport))) {
    const mine = games.filter((g) => g.sport === sport);
    const times = mine.map((g) => new Date(g.commence_time).getTime());
    const range = `${day(new Date(Math.min(...times) - 86_400_000))}-${day(new Date(Math.max(...times) + 86_400_000))}`;
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${ESPN[sport]}/scoreboard?dates=${range}&limit=300`);
    if (!res.ok) throw new Error(`ESPN ${sport}: ${res.status}`);
    const { events } = await res.json();
    for (const g of mine) {
      const done = (events ?? []).find((e: any) => {
        const teams = e.competitions[0].competitors;
        const home = teams.find((t: any) => t.homeAway === 'home');
        const away = teams.find((t: any) => t.homeAway === 'away');
        return e.status.type.completed && home.team.displayName === g.home_team && away.team.displayName === g.away_team
          && Math.abs(new Date(e.date).getTime() - new Date(g.commence_time).getTime()) < 86_400_000;
      });
      if (!done) { unmatched.push(`${g.away_team} @ ${g.home_team}`); continue; }
      const score = (side: string) => Number(done.competitions[0].competitors.find((t: any) => t.homeAway === side).score);
      await saveFinal(db, g.id, score('home'), score('away'));
      settled++;
    }
  }
  return { settled, unmatched };
}

// Fallback: The Odds API scores, only for sports that still have stuck games (2 credits each).
async function scoresFromOdds(db: SupabaseClient, games: Finished[]) {
  for (const sport of new Set(games.map((g) => g.sport))) {
    if (!canSpend(FALLBACK_FLOOR)) break;
    const scores = await fetchJson<ScoreEvent[]>(`/${sport}/scores`, { daysFrom: '3' });
    for (const s of scores.filter((s) => s.completed && s.scores)) {
      const score = (team: string) => Number(s.scores!.find((x) => x.name === team)!.score);
      await saveFinal(db, s.id, score(s.home_team), score(s.away_team));
    }
  }
}

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) {
    return new Response('Forbidden', { status: 403 });
  }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const mode = new URL(req.url).searchParams.get('mode');
  const out: Record<string, unknown> = {};

  if (mode === 'odds') {
    // The /sports listing is free (it also reports the credits left). Pull only in-season leagues that are due today.
    const now = new Date();
    const active = new Set((await fetchJson<{ key: string; active: boolean }[]>('')).filter((s) => s.active).map((s) => s.key));
    out.synced = [];
    for (const sport of SPORTS.filter((s) => active.has(s) && SCHEDULE[s](now)).slice(0, MAX_LEAGUES)) {
      if (!canSpend(ROUTINE_FLOOR)) { out.skipped = `credits at ${remaining}, routine pulls stopped`; break; }
      (out.synced as unknown[]).push(await syncSport(db, sport));
    }
    const stuck = await unfinishedGames(db, 12); // ESPN had half a day to settle these
    await scoresFromOdds(db, stuck);
  } else if (mode === 'scores') {
    Object.assign(out, await scoresFromEspn(db, await unfinishedGames(db, GAME_HOURS)));
  } else {
    return new Response('mode must be odds or scores', { status: 400 });
  }

  const settled = await db.rpc('settle_sports_bets');
  if (settled.error) throw settled.error;
  return Response.json({ ...out, settled: settled.data, creditsRemaining: remaining });
});
