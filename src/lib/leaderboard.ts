import { supabase } from './supabase';
import { fetchMembers } from './members';
import type { Award, Standing } from './types';

export type Period = 'month' | 'year' | 'all';

type Score = { user_id: string; score: number };

// Without generated Supabase types the rows are untyped, so they are shaped here once.
async function fetchScores(groupId: string, period: Period): Promise<Score[]> {
  if (period === 'all') {
    const { data, error } = await supabase.from('group_balances').select('user_id, balance').eq('group_id', groupId);
    if (error) throw error;
    return (data ?? []).map((r) => ({ user_id: r.user_id, score: r.balance }));
  }
  const { data, error } = await supabase.rpc('period_standings', { g: groupId, period });
  if (error) throw error;
  return ((data ?? []) as { user_id: string; net: number }[]).map((r) => ({ user_id: r.user_id, score: r.net }));
}

// Every group member ranked by the period's score (net won for month/year, balance for all).
export async function fetchStandings(groupId: string, period: Period): Promise<Standing[]> {
  const [scores, members] = await Promise.all([fetchScores(groupId, period), fetchMembers(groupId)]);
  const scoreOf = new Map(scores.map((s) => [s.user_id, s.score]));
  return members
    .map((m) => ({ user_id: m.id, name: m.name, avatar_url: m.avatar_url, balance: scoreOf.get(m.id) ?? 0 }))
    .sort((a, b) => b.balance - a.balance);
}

export async function fetchAwards(groupId: string): Promise<Award[]> {
  const { data, error } = await supabase
    .from('awards')
    .select('user_id, kind, period_start, net')
    .eq('group_id', groupId)
    .order('period_start', { ascending: false })
    .returns<Award[]>();
  if (error) throw error;
  return data ?? [];
}

// period_start is a plain date ("2026-10-01"); read it as UTC so the label matches the database period.
export function awardLabel(a: Award) {
  const d = new Date(a.period_start);
  if (a.kind === 'year') return `${d.getUTCFullYear()} champion`;
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// Someone's place, 1 for first. Equal scores share a place: 1, 2, 2, 4.
export const placeOf = (standings: Standing[], userId: string) => {
  const mine = standings.find((s) => s.user_id === userId);
  return mine ? 1 + standings.filter((s) => s.balance > mine.balance).length : 0;
};

// "7 days left in December". Months end on the database clock (UTC).
export function monthLeft(now = new Date()) {
  const days = Math.ceil((Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - now.getTime()) / 86_400_000);
  const month = now.toLocaleDateString(undefined, { month: 'long', timeZone: 'UTC' });
  return days === 1 ? `Last day of ${month}` : `${days} days left in ${month}`;
}
