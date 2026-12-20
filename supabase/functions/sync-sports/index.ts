// Two modes, both run on a schedule (see README). Secrets: ODDS_API_KEY, CRON_SECRET.
//   ?mode=odds   (daily)  games and lines from The Odds API on a fixed per-league schedule. Scores come from The Odds API only for games
//                         ESPN failed to settle.
//   ?mode=scores (hourly) final scores from ESPN's free scoreboard, only for games with open bets that have
//                         probably finished. Costs no Odds API credits. Then settles bets.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

// Must match SPORTS in src/lib/sports.ts. Every in-season league is pulled (3 credits each) on its own fixed
// schedule (UTC), so credits are predictable. The credit guard below is the only limit.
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
// Player props (extra credits: 1 per market returned, per game). Only for these games, pulled once, within 24h of kickoff.
//   NFL: every game not played on a Sunday (Thursday, Saturday, Monday, Thanksgiving, Christmas...) and any Sunday game
//   kicking off 7pm ET or later (SNF), automatically, plus PROP_PICKS. Days and times are America/New_York.
//   CFB: playoff games, found from ESPN's game label (see isPlayoff).
//   PROP_PICKS: hand-kept list, one Sunday-afternoon Game of the Week per week. A game matches when both team
//   names (as The Odds API writes them, either order) appear in it; the date comes from the synced games.
const PROP_MARKETS = ['player_pass_yds', 'player_pass_tds', 'player_rush_yds', 'player_reception_yds', 'player_field_goals', 'player_pass_interceptions', 'player_anytime_td'];
const PROP_HOURS = 24;
const PROP_PICKS: [string, string][] = [
  ['Kansas City Chiefs', 'San Francisco 49ers'], // week 16
  ['Detroit Lions', 'Chicago Bears'], // week 17
  // A week with no entry here still gets one pick, see weekPick.
];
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

const espnEvents = async (sport: string, games: Finished[]) => {
  const times = games.map((g) => new Date(g.commence_time).getTime());
  const range = `${day(new Date(Math.min(...times) - 86_400_000))}-${day(new Date(Math.max(...times) + 86_400_000))}`;
  const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${ESPN[sport]}/scoreboard?dates=${range}&limit=300`);
  if (!res.ok) throw new Error(`ESPN ${sport}: ${res.status}`);
  return ((await res.json()).events ?? []) as any[];
};

// ESPN names teams like The Odds API ("Los Angeles Rams"); a game it can't match is reported, not guessed.
const sameTeams = (e: any, g: Finished) => {
  const teams = e.competitions[0].competitors;
  const home = teams.find((t: any) => t.homeAway === 'home');
  const away = teams.find((t: any) => t.homeAway === 'away');
  return home.team.displayName === g.home_team && away.team.displayName === g.away_team
    && Math.abs(new Date(e.date).getTime() - new Date(g.commence_time).getTime()) < 86_400_000;
};
const sameGame = (e: any, g: Finished) => e.status.type.completed && sameTeams(e, g);

async function scoresFromEspn(db: SupabaseClient, games: Finished[]) {
  let settled = 0;
  const unmatched: string[] = [];
  for (const sport of new Set(games.map((g) => g.sport))) {
    const mine = games.filter((g) => g.sport === sport);
    const events = await espnEvents(sport, mine);
    for (const g of mine) {
      const done = events.find((e) => sameGame(e, g));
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

// ---- Player props ----

// ESPN labels playoff games in the scoreboard's competitions[0].notes[].headline, e.g. "College Football Playoff First Round Game".
// (Field name from memory of ESPN's JSON; confirm on the first real CFP game: the response lists `props` per game.)
const isPlayoff = (e: any) => (e.competitions[0].notes ?? []).some((n: any) => /playoff|\bCFP\b|national championship/i.test(n.headline ?? ''));

async function playoffGameIds(games: Finished[]) {
  if (!games.length) return new Set<string>();
  const events = await espnEvents('americanfootball_ncaaf', games);
  return new Set(games.filter((g) => events.some((e) => sameTeams(e, g) && isPlayoff(e))).map((g) => g.id));
}

const isPick = (g: Finished) => PROP_PICKS.some(([a, b]) => [a, b].sort().join() === [g.home_team, g.away_team].sort().join());
const et = (g: Finished) => new Date(new Date(g.commence_time).toLocaleString('en-US', { timeZone: 'America/New_York' }));
const isPropGame = (g: Finished, playoff: Set<string>) =>
  isPick(g) || playoff.has(g.id) || (g.sport === 'americanfootball_nfl' && (et(g).getDay() !== 0 || et(g).getHours() >= 19));

// Sunday late window: kickoff 4pm or 5pm ET (4:05 and 4:25).
const lateSunday = (g: Finished) => et(g).getDay() === 0 && (et(g).getHours() === 16 || et(g).getHours() === 17);

// A week with no PROP_PICKS game gets its first Sunday late-window game, so Game of the Week never needs a hand entry.
async function weekPick(db: SupabaseClient, g: Finished) {
  if (g.sport !== 'americanfootball_nfl' || !lateSunday(g)) return false;
  const t = new Date(g.commence_time).getTime();
  const { data, error } = await db.from('games').select('id, sport, home_team, away_team, commence_time')
    .eq('sport', g.sport).gte('commence_time', new Date(t - 6 * 86_400_000).toISOString()).lt('commence_time', new Date(t + 2 * 86_400_000).toISOString());
  if (error) throw error;
  const week = data as Finished[];
  if (week.some(isPick)) return false;
  const first = week.filter(lateSunday).sort((a, b) => a.commence_time.localeCompare(b.commence_time) || a.id.localeCompare(b.id))[0];
  if (first?.id === g.id) console.log(`No Game of the Week entry this week; picked ${g.away_team} @ ${g.home_team}`);
  return first?.id === g.id;
}

// Same normalization on both sides (odds lines and box scores): "Odell Beckham Jr." -> "odell beckham".
const playerKey = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ')
    .split(/\s+/).filter((t) => t && !['jr', 'sr', 'ii', 'iii', 'iv', 'v'].includes(t)).join(' ');

type PropEvent = { bookmakers: { key: string; markets: { key: string; outcomes: { name: string; description?: string; price: number; point?: number }[] }[] }[] };

async function syncProps(db: SupabaseClient) {
  const sports = ['americanfootball_nfl', 'americanfootball_ncaaf'];
  const until = new Date(Date.now() + PROP_HOURS * 3_600_000).toISOString();
  const { data: games, error } = await db.from('games').select('id, sport, home_team, away_team, commence_time')
    .in('sport', sports).gt('commence_time', new Date().toISOString()).lt('commence_time', until);
  if (error) throw error;
  const { data: have } = await db.from('game_props').select('game_id').in('game_id', games.map((g) => g.id));
  const done = new Set((have ?? []).map((r) => r.game_id));
  const playoff = await playoffGameIds(games.filter((g) => g.sport === 'americanfootball_ncaaf' && !done.has(g.id)));
  const pulled: unknown[] = [];
  for (const g of games.filter((g) => !done.has(g.id))) {
    if (!isPropGame(g, playoff) && !(await weekPick(db, g))) continue;
    if (!canSpend(FLEX_FLOOR + PROP_MARKETS.length)) { pulled.push({ skipped: `credits at ${remaining}` }); break; }
    const ev = await fetchJson<PropEvent>(`/${g.sport}/events/${g.id}/odds`, { regions: 'us', markets: PROP_MARKETS.join(','), oddsFormat: 'american' });
    const book = ev.bookmakers.find((b) => b.key === BOOKMAKER) ?? ev.bookmakers[0];
    const rows = (book?.markets ?? []).flatMap((m) =>
      m.outcomes.filter((o) => o.description && (m.key === 'player_anytime_td' ? o.name === 'Yes' : o.name === 'Over' || o.name === 'Under')).map((o) => ({
        game_id: g.id, market: m.key, player: o.description!, player_key: playerKey(o.description!),
        outcome: o.name.toLowerCase(), point: o.point ?? null, price: o.price, updated_at: new Date().toISOString(),
      })));
    if (rows.length) {
      const res = await db.from('game_props').upsert(rows, { onConflict: 'game_id,market,player_key,outcome' });
      if (res.error) throw res.error;
    }
    pulled.push({ game: g.id, props: rows.length });
  }
  return pulled;
}

// Final stats from the ESPN box score for completed games that have open prop bets (or open parlay prop legs) and no stats yet.
const num = (x: string) => Number(x.split('/')[0]) || 0;
async function propResultsFromEspn(db: SupabaseClient) {
  const cols = 'id, sport, home_team, away_team, commence_time';
  const [bets, legs] = await Promise.all([
    db.from('games').select(`${cols}, prop_bets!inner(status)`).eq('completed', true).eq('prop_bets.status', 'open'),
    db.from('games').select(`${cols}, parlay_legs!inner(status, player_key)`).eq('completed', true).eq('parlay_legs.status', 'open').not('parlay_legs.player_key', 'is', null),
  ]);
  if (bets.error) throw bets.error;
  if (legs.error) throw legs.error;
  const games = [...new Map([...bets.data, ...legs.data].map((g) => [g.id, g])).values()];
  const unmatched: string[] = [];
  for (const g of games as Finished[]) {
    const { count } = await db.from('prop_results').select('*', { count: 'exact', head: true }).eq('game_id', g.id);
    if (count) continue;
    const event = (await espnEvents(g.sport, [g])).find((e: any) => sameGame(e, g));
    if (!event) { unmatched.push(`${g.away_team} @ ${g.home_team}`); continue; }
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${ESPN[g.sport]}/summary?event=${event.id}`);
    if (!res.ok) throw new Error(`ESPN summary ${g.sport}: ${res.status}`);
    const stats = new Map<string, number>(); // `${market}|${key}` -> value
    const add = (market: string, name: string, v: number) => {
      const k = `${market}|${playerKey(name)}`;
      stats.set(k, (stats.get(k) ?? 0) + v);
    };
    for (const team of (await res.json()).boxscore?.players ?? []) {
      for (const cat of team.statistics ?? []) {
        const col = (label: string) => (cat.labels ?? []).indexOf(label);
        for (const a of cat.athletes ?? []) {
          const name = a.athlete.displayName, st: string[] = a.stats;
          if (cat.name === 'passing') {
            add('player_pass_yds', name, num(st[col('YDS')])); add('player_pass_tds', name, num(st[col('TD')])); add('player_pass_interceptions', name, num(st[col('INT')]));
          } else if (cat.name === 'rushing') {
            add('player_rush_yds', name, num(st[col('YDS')])); add('player_anytime_td', name, num(st[col('TD')]));
          } else if (cat.name === 'receiving') {
            add('player_reception_yds', name, num(st[col('YDS')])); add('player_anytime_td', name, num(st[col('TD')]));
          } else if (cat.name === 'kicking') {
            add('player_field_goals', name, num(st[col('FG')]));
          }
        }
      }
    }
    const rows = [...stats].map(([k, value]) => { const [market, player_key] = k.split('|'); return { game_id: g.id, market, player_key, value }; });
    const ins = await db.from('prop_results').upsert(rows);
    if (ins.error) throw ins.error;
    // Bets whose player has no stat line are refunded after 24h by settle_prop_bets; report them so name misses show up.
    const { data: open } = await db.from('prop_bets').select('player, player_key, market').eq('game_id', g.id).eq('status', 'open');
    for (const b of open ?? []) if (!stats.has(`${b.market}|${b.player_key}`)) unmatched.push(`${b.player} (${b.market})`);
  }
  return unmatched;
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
    for (const sport of SPORTS.filter((s) => active.has(s) && SCHEDULE[s](now))) {
      if (!canSpend(ROUTINE_FLOOR)) { out.skipped = `credits at ${remaining}, routine pulls stopped`; break; }
      (out.synced as unknown[]).push(await syncSport(db, sport));
    }
    out.props = await syncProps(db);
    const stuck = await unfinishedGames(db, 12); // ESPN had half a day to settle these
    await scoresFromOdds(db, stuck);
  } else if (mode === 'scores') {
    Object.assign(out, await scoresFromEspn(db, await unfinishedGames(db, GAME_HOURS)));
    out.unmatchedProps = await propResultsFromEspn(db);
  } else {
    return new Response('mode must be odds or scores', { status: 400 });
  }

  const settled = await db.rpc('settle_sports_bets');
  if (settled.error) throw settled.error;
  const props = await db.rpc('settle_prop_bets');
  if (props.error) throw props.error;
  const parlays = await db.rpc('settle_parlays');
  if (parlays.error) throw parlays.error;
  return Response.json({ ...out, settled: settled.data, settledProps: props.data, settledParlays: parlays.data, creditsRemaining: remaining });
});
