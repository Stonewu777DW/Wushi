// Notifications v1 are derived from Activity (the To do queue and recent results), so "unread" means an
// item whose current state the user hasn't seen on the notifications screen. Seen keys live on the device.
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchActivities, type Activity } from './activity';
import { recentResults } from './ActivityCards';

const STORAGE_KEY = 'wushi.notificationsSeen';
const KEEP = 500; // newest keys kept, across all groups

// An item's state: a new action or a new result on the same bet shows up as unread again.
const keyOf = (a: Activity) => `${a.id}:${a.action ?? a.status}`;

export const notificationItems = (all: Activity[]) => ({ queue: all.filter((a) => a.requiresAction), results: recentResults(all, 10) });

async function seen(): Promise<string[]> {
  return JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? '[]') as string[];
}

export async function markSeen(items: Activity[]) {
  const keys = [...new Set([...(await seen()), ...items.map(keyOf)])].slice(-KEEP);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
}

// Unread count for the bell, refreshed whenever the screen showing it comes into focus.
export function useUnreadCount(groupId: string | undefined, me: string) {
  const [count, setCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!groupId) return setCount(0);
      let live = true;
      Promise.all([fetchActivities(groupId, me), seen()])
        .then(([all, keys]) => {
          const { queue, results } = notificationItems(all);
          const read = new Set(keys);
          if (live) setCount([...queue, ...results].filter((a) => !read.has(keyOf(a))).length);
        })
        .catch(() => live && setCount(0)); // a failed count just hides the badge
      return () => {
        live = false;
      };
    }, [groupId, me]),
  );
  return count;
}
