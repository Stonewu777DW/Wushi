// Hall of Fame: boards, their entries and the group's combined top 5 (rules in supabase/migrations/0015_klore.sql).
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { HofBoard, HofEntry, HofRanking, Memory } from './klore';
import { supabase } from './supabase';

export const TOP = 5;
export type Photo = Pick<Memory, 'id' | 'path' | 'thumb_path'>;
export type Entry = HofEntry & { photo: Photo | null };
export type Board = HofBoard & { entries: Entry[]; top: Entry[] };

export const ENTRY_COLUMNS = '*, photo:memories(id, path, thumb_path)';

// Loads on focus and again on reload(). data goes back to null when load changes (another group or id).
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ from: unknown; data: T | null; error: string | null }>({ from: load, data: null, error: null });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const run = ++latest.current;
    try {
      const data = await load();
      if (run === latest.current) setState({ from: load, data, error: null });
    } catch (e) {
      if (run === latest.current) setState((s) => ({ from: load, data: s.from === load ? s.data : null, error: (e as Error).message }));
    }
  }, [load]);
  useFocusEffect(useCallback(() => void reload(), [reload]));
  const current = state.from === load;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}

// Only the top 5 is ever ranked, so nobody can be shown as last.
function withTop(board: HofBoard, entries: Entry[], rankings: HofRanking[]): Board {
  const rank = new Map(rankings.map((r) => [r.entry_id, r]));
  const mine = entries.filter((e) => e.board_id === board.id);
  const top = mine
    .filter((e) => rank.has(e.id))
    .sort((a, b) => rank.get(b.id)!.points - rank.get(a.id)!.points || rank.get(b.id)!.voters - rank.get(a.id)!.voters || a.created_at.localeCompare(b.created_at))
    .slice(0, TOP);
  return { ...board, entries: mine, top };
}

// Characters, locations, then the group's own boards, oldest first.
const KIND_ORDER = { characters: 0, locations: 1, custom: 2 };

export async function fetchBoards(groupId: string): Promise<Board[]> {
  const [boards, entries, rankings] = await Promise.all([
    supabase.from('hof_boards').select('*').eq('group_id', groupId).order('created_at').returns<HofBoard[]>(),
    supabase.from('hof_entries').select(ENTRY_COLUMNS).eq('group_id', groupId).order('name').returns<Entry[]>(),
    supabase.from('hof_rankings').select('*').eq('group_id', groupId).returns<HofRanking[]>(),
  ]);
  const error = boards.error ?? entries.error ?? rankings.error;
  if (error) throw error;
  return boards.data!.map((b) => withTop(b, entries.data!, rankings.data!)).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

export async function fetchBoard(id: string): Promise<Board | null> {
  const [board, entries, rankings] = await Promise.all([
    supabase.from('hof_boards').select('*').eq('id', id).maybeSingle<HofBoard>(),
    supabase.from('hof_entries').select(ENTRY_COLUMNS).eq('board_id', id).order('name').returns<Entry[]>(),
    supabase.from('hof_rankings').select('*').eq('board_id', id).returns<HofRanking[]>(),
  ]);
  const error = board.error ?? entries.error ?? rankings.error;
  if (error) throw error;
  return board.data && withTop(board.data, entries.data!, rankings.data!);
}

export async function fetchMyPicks(boardId: string, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from('hof_picks').select('entry_id').eq('board_id', boardId).eq('user_id', userId).order('rank').returns<{ entry_id: string }[]>();
  if (error) throw error;
  return data.map((p) => p.entry_id);
}
