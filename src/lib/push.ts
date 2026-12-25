// Phone notifications (web push). Works in the web build only; everything here is a no-op elsewhere.
// The send side is supabase/functions/send-push. Until that is deployed there is no public key, and the app hides
// everything about phone notifications.
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// unavailable: not set up, or this browser can't. install: iPhone only allows it from the home screen.
export type PushStatus = 'unavailable' | 'install' | 'off' | 'on' | 'blocked';

const DECLINED = 'klore.pushDeclined'; // said "Not now" or turned it off here: don't ask or switch it on again

const supported = () => Platform.OS === 'web' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIPhone = () => Platform.OS === 'web' && /iPhone|iPad|iPod/.test(navigator.userAgent);

let keyRequest: Promise<string | null> | undefined;
const publicKey = () =>
  (keyRequest ??= fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/send-push`)
    .then(async (res) => (res.ok ? ((await res.json()) as { publicKey?: string }).publicKey ?? null : null))
    .catch(() => {
      keyRequest = undefined; // offline: try again next time
      return null;
    }));

const currentSubscription = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

async function getStatus(): Promise<PushStatus> {
  if (!supported() && !isIPhone()) return 'unavailable';
  if (!(await publicKey())) return 'unavailable';
  if (!supported()) return 'install';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await currentSubscription()) ? 'on' : 'off';
}

async function subscribe() {
  const key = await publicKey();
  if (!key) throw new Error('Phone notifications are not set up yet');
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', { p_endpoint: endpoint, p_keys: keys });
  if (error) throw new Error(error.message);
}

export function usePush() {
  const [status, setStatus] = useState<PushStatus | null>(null); // null while checking
  const [declined, setDeclined] = useState(false);

  const refresh = useCallback(async () => {
    setDeclined((await AsyncStorage.getItem(DECLINED)) !== null);
    setStatus(await getStatus());
  }, []);
  useEffect(() => void refresh().catch(() => setStatus('unavailable')), [refresh]);

  // Must run straight from a tap, with nothing awaited before the question: browsers refuse it otherwise.
  const turnOn = async () => {
    if ((await Notification.requestPermission()) === 'granted') {
      await subscribe();
      await AsyncStorage.removeItem(DECLINED);
    }
    await refresh();
  };
  const turnOff = async () => {
    const subscription = await currentSubscription();
    if (subscription) {
      const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
      if (error) throw new Error(error.message);
      await subscription.unsubscribe();
    }
    await decline();
  };
  const decline = async () => {
    await AsyncStorage.setItem(DECLINED, '1');
    await refresh();
  };
  return { status, declined, turnOn, turnOff, decline };
}

// Once, at the root: opens what a tapped notification points at, and keeps this phone tied to whoever is signed in.
export function usePushSetup(userId: string | undefined, loading: boolean) {
  useEffect(() => {
    if (!supported()) return;
    const onMessage = (e: MessageEvent<{ url?: string }>) => e.data.url && router.push(e.data.url as Href);
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!supported() || loading) return;
    async function sync() {
      // Signed out: stop the phone showing that person's notices. Their dead row goes at the next send.
      if (!userId) return void (await (await currentSubscription())?.unsubscribe());
      if (Notification.permission === 'granted' && !(await AsyncStorage.getItem(DECLINED)) && (await publicKey())) await subscribe();
    }
    sync().catch((e) => console.warn('Phone notifications:', e)); // the bell still has everything
  }, [userId, loading]);
}
