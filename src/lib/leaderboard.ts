import { supabase } from './supabase';
import type { Award, Profile, Standing } from './types';

export type Period = 'month' | 'year' | 'all';

type Score = { user_id: string; score: number };
type Member = Pick<Profile, 'username' | 'display_name' | 'avatar_url'>;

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
  const [scores, members] = await Promise.all([
    fetchScores(groupId, period),
    supabase.from('group_members').select('user_id, profiles(username, display_name, avatar_url)').eq('group_id', groupId),
  ]);
  if (members.error) throw members.error;
  const scoreOf = new Map(scores.map((s) => [s.user_id, s.score]));
  return (members.data ?? [])
    .map((m) => {
      const p = m.profiles as unknown as Member;
      return {
        user_id: m.user_id as string,
        name: p.display_name ?? p.username,
        avatar_url: p.avatar_url,
        balance: scoreOf.get(m.user_id as string) ?? 0,
      };
    })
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
