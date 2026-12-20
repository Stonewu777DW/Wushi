import AsyncStorage from '@react-native-async-storage/async-storage';
import { Share } from 'react-native';
import type { Group } from './types';

// Invites are links: opening one joins the group, signing up first if needed.
const APP_URL = 'https://wushi.expo.app';
const PENDING_KEY = 'wushi.pendingInvite';

export const inviteUrl = (code: string) => `${APP_URL}/join/${code}`;

// Opens the share sheet. Where there is none (desktop browsers), copies the link instead.
// Returns 'copied' so the caller can say so.
export async function shareInvite(g: Group): Promise<'shared' | 'copied'> {
  const message = `Join my Wushi group "${g.name}": ${inviteUrl(g.invite_code)}`;
  try {
    await Share.share({ message });
    return 'shared';
  } catch {
    await navigator.clipboard.writeText(message);
    return 'copied';
  }
}

// A signed-out friend who opens an invite signs up first; the code waits here until they're in.
export const savePendingInvite = (code: string) => AsyncStorage.setItem(PENDING_KEY, code);
export async function takePendingInvite() {
  const code = await AsyncStorage.getItem(PENDING_KEY);
  if (code) await AsyncStorage.removeItem(PENDING_KEY);
  return code;
}
