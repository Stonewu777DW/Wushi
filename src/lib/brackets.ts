// Bracket maths, mirroring migration 0012. Matches are numbered 1..size-1 round by round; in a bracket of 8,
// matches 1-4 are round 1 (seeds 1v2, 3v4, 5v6, 7v8), 5-6 round 2, 7 the final. A pick or result is a seed (1..size).
// Arrays here are 0-based: winners[m - 1] is the winning seed of match m, undefined if not picked yet.
import { supabase } from './supabase';

export type Winners = (number | undefined)[];

export const roundCount = (size: number) => Math.log2(size);

// Matches of a round, in order.
export function roundMatches(size: number, round: number): number[] {
  const before = size - size / 2 ** (round - 1); // matches in earlier rounds
  return Array.from({ length: size / 2 ** round }, (_, i) => before + i + 1);
}

export function matchRound(size: number, match: number): { round: number; pos: number } {
  let round = 1;
  let start = 0;
  let cnt = size / 2;
  while (match > start + cnt) {
    start += cnt;
    cnt /= 2;
    round++;
  }
  return { round, pos: match - start };
}

// The two seeds meeting in a match; a later-round slot is undefined until its feeder match has a winner.
export function participants(size: number, match: number, winners: Winners): [number | undefined, number | undefined] {
  const { round, pos } = matchRound(size, match);
  if (round === 1) return [2 * pos - 1, 2 * pos];
  const prevStart = size - size / 2 ** (round - 2);
  return [winners[prevStart + 2 * pos - 2], winners[prevStart + 2 * pos - 1]];
}

export const points = (round: number) => 2 ** (round - 1);

export function roundName(size: number, round: number) {
  const left = roundCount(size) - round;
  return left === 0 ? 'Final' : left === 1 ? 'Semifinals' : left === 2 ? 'Quarterfinals' : `Round of ${size / 2 ** (round - 1)}`;
}

// Sets one pick and clears any later pick that no longer has that entrant in its match.
export function setPick(size: number, winners: Winners, match: number, seed: number): Winners {
  const next = [...winners];
  next[match - 1] = seed;
  for (let m = match + 1; m < size; m++) {
    if (next[m - 1] !== undefined && !participants(size, m, next).includes(next[m - 1])) next[m - 1] = undefined;
  }
  return next;
}

// Rows from bracket_picks or bracket_results into a winners array.
export function toWinners(size: number, rows: { match: number; winner: number }[]): Winners {
  const w: Winners = Array(size - 1).fill(undefined);
  for (const r of rows) w[r.match - 1] = r.winner;
  return w;
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
}

export const joinBracket = (id: string) => rpc('join_bracket', { b_id: id });
export const submitPicks = (id: string, winners: number[]) => rpc('submit_bracket_picks', { b_id: id, winners });
export const enterResult = (id: string, match: number, winner: number) =>
  rpc('enter_bracket_result', { b_id: id, result_match: match, result_winner: winner });
export const cancelBracket = (id: string) => rpc('cancel_bracket', { b_id: id });
