import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Share } from 'react-native';
import type { Group, InvitePreview } from './types';
import { supabase } from './supabase';

// Invites are links: opening one joins the group, signing up first if needed.
const APP_URL = 'https://wushi.expo.app';
const PENDING_KEY = 'wushi.pendingInvite';

export const inviteUrl = (code: string) => `${APP_URL}/join/${code}`;

// Accepts what people actually paste: the bare code, the link, or the whole invite message.
export const parseInvite = (text: string) => (/\/join\/(\w+)/.exec(text)?.[1] ?? text.trim()).toUpperCase();

// Null when the code is wrong. Works signed out.
export async function fetchInvite(code: string): Promise<InvitePreview | null> {
  const { data, error } = await supabase.rpc('preview_invite', { code }).maybeSingle<InvitePreview>();
  if (error) throw error;
  return data;
}

// Opens the share sheet. Where there is none (desktop browsers), copies the link instead.
// Returns 'copied' so the caller can say so.
export async function shareInvite(g: Group): Promise<'shared' | 'copied'> {
  const message = `Join our Klore "${g.name}": ${inviteUrl(g.invite_code)}`;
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
export async function openPendingInvite() {
  const code = await AsyncStorage.getItem(PENDING_KEY);
  if (!code) return false;
  await AsyncStorage.removeItem(PENDING_KEY);
  // The invite may still be open underneath, from before signing up: go back to it rather than open a second one.
  router.dismissTo(`/join/${code}`);
  return true;
}
