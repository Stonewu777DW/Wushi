// The bell: to-dos worked out live from Wushi and open votes, plus the group's notices (table notices, written by
// database triggers). To-dos count until they are done; notices count until the bell has been opened, on any device.
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { fetchActivities, type Activity } from './activity';
import { today, type Notice } from './klore';
import { supabase } from './supabase';

const LATEST = 50;

export type VoteTodo = { id: string; title: string; left: number }; // a big event with memories you haven't swiped on
export type Bell = { bets: Activity[]; votes: VoteTodo[]; notices: Notice[]; seenAt: string };

type VoteRow = { id: string; title: string; memories: { id: string; memory_votes: { user_id: string }[] }[] };

async function fetchVotes(groupId: string, me: string): Promise<VoteTodo[]> {
  const { data, error } = await supabase
    .from('lore')
    .select('id, title, lore_people!inner(user_id), memories!memories_lore_id_group_id_fkey(id, memory_votes(user_id))')
    .eq('group_id', groupId)
    .eq('size', 'big')
    .is('revealed_at', null)
    .lte('ends_on', today())
    .eq('lore_people.user_id', me)
    .returns<VoteRow[]>();
  if (error) throw new Error(error.message);
  // Votes are secret until the reveal, so the only ones readable here are your own.
  return data
    .map((l) => ({ id: l.id, title: l.title, left: l.memories.filter((m) => m.memory_votes.length === 0).length }))
    .filter((v) => v.left > 0);
}

export async function fetchBell(groupId: string, me: string): Promise<Bell> {
  const [activities, votes, notices, member] = await Promise.all([
    fetchActivities(groupId, me),
    fetchVotes(groupId, me),
    supabase.from('notices').select('*').eq('group_id', groupId).neq('kind', 'todo').order('created_at', { ascending: false }).limit(LATEST).returns<Notice[]>(),
    supabase.from('group_members').select('notices_seen_at').eq('group_id', groupId).eq('user_id', me).single<{ notices_seen_at: string }>(),
  ]);
  const error = notices.error ?? member.error;
  if (error) throw new Error(error.message);
  return { bets: activities.filter((a) => a.requiresAction), votes, notices: notices.data!, seenAt: member.data!.notices_seen_at };
}

// Your own doings are listed but never count as news.
export const isNew = (n: Notice, seenAt: string, me: string) => n.created_at > seenAt && n.actor_id !== me;

export async function markSeen(groupId: string, me: string, { notices, seenAt }: Bell) {
  if (!notices[0] || notices[0].created_at <= seenAt) return;
  const { error } = await supabase.from('group_members').update({ notices_seen_at: notices[0].created_at }).eq('group_id', groupId).eq('user_id', me);
  if (error) throw new Error(error.message);
}

// Count for the bell, refreshed whenever the screen showing it comes into focus.
export function useUnreadCount(groupId: string | undefined, me: string) {
  const [count, setCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!groupId) return setCount(0);
      let live = true;
      fetchBell(groupId, me)
        .then((b) => live && setCount(b.bets.length + b.votes.length + b.notices.filter((n) => isNew(n, b.seenAt, me)).length))
        .catch(() => live && setCount(0)); // a failed count just hides the badge
      return () => {
        live = false;
      };
    }, [groupId, me]),
  );
  return count;
}
