import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { applyAccent, DEFAULT_THEME, type GroupTheme } from './theme';
import type { Group } from './types';

// The active group is the app's context: every tab shows this group, in its look.
// Its id is stored so the app reopens on the last group used.
const STORAGE_KEY = 'wushi.activeGroupId';

type ActiveGroupState = {
  groups: Group[];
  group: Group | null; // null only while loading or when the user has no groups
  balance: number; // the user's WuCoins in the active group
  loading: boolean;
  error: string | null;
  setActive: (groupId: string) => void;
  reload: () => Promise<void>;
};

const ActiveGroupContext = createContext<ActiveGroupState | null>(null);

export function ActiveGroupProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [{ data, error }, stored] = await Promise.all([
      supabase.from('groups').select('*').order('created_at').returns<Group[]>(),
      AsyncStorage.getItem(STORAGE_KEY),
    ]);
    setError(error?.message ?? null);
    const list = data ?? [];
    setGroups(list);
    // Keep the current group if still a member, else the stored one, else the first.
    setActiveId((current) => [current, stored].find((id) => list.some((g) => g.id === id)) ?? list[0]?.id ?? null);
    setLoading(false);
  }, []);

  useEffect(() => void reload(), [reload]);

  useEffect(() => {
    if (!activeId) return;
    supabase
      .from('group_balances')
      .select('balance')
      .eq('group_id', activeId)
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => setBalance(data?.balance ?? 0));
  }, [activeId, userId, groups]); // groups changes on every reload, so the balance refreshes with it

  // After creating or joining a group, call reload() too: the new group isn't in the list yet.
  const setActive = useCallback((groupId: string) => {
    setActiveId(groupId);
    void AsyncStorage.setItem(STORAGE_KEY, groupId);
  }, []);

  const group = groups.find((g) => g.id === activeId) ?? null;
  const accent = group?.theme?.accent ?? DEFAULT_THEME.accent;
  useLayoutEffect(() => {
    applyAccent(accent);
    return () => applyAccent(DEFAULT_THEME.accent); // signed out: back to the plain look
  }, [accent]);

  return (
    <ActiveGroupContext.Provider value={{ groups, group, balance, loading, error, setActive, reload }}>
      {children}
    </ActiveGroupContext.Provider>
  );
}

export function useActiveGroup() {
  const ctx = useContext(ActiveGroupContext);
  if (!ctx) throw new Error('useActiveGroup must be used inside ActiveGroupProvider');
  return ctx;
}

// The active group's look with defaults filled in. Works signed out too (the default look).
export function useGroupTheme(): GroupTheme {
  return { ...DEFAULT_THEME, ...useContext(ActiveGroupContext)?.group?.theme };
}
