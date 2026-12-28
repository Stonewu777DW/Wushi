import { router } from 'expo-router';
import { openPendingInvite } from './invite';
import { supabase } from './supabase';

// Username + password only. Supabase Auth needs an email, so each username maps to an
// address nobody receives mail at. "Confirm email" is off, so no email is ever sent.
const loginEmail = (username: string) => `${username.trim().toLowerCase()}@users.wushi.app`;

// For new passwords. Accounts from before this rule keep signing in with what they have. reset_password (0018) checks the same.
export const PASSWORD_RULES = [
  { label: '8 or more characters', ok: (p: string) => p.length >= 8 },
  { label: 'A special character, like ! or ?', ok: (p: string) => /[^a-zA-Z0-9]/.test(p) },
];
export const passwordOk = (p: string) => PASSWORD_RULES.every((r) => r.ok(p));

// The backup for getting back into an account: an email, or a phone number with its country code ("+15551234567").
// A number without one is taken as American. Null when it is neither. The database (0018) checks the same shapes.
export function parseContact(text: string) {
  const t = text.trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)) return t.toLowerCase();
  if (!/^\+?[\d\s().-]+$/.test(t)) return null;
  const digits = t.replace(/\D/g, '');
  const phone = t.startsWith('+') || (digits.length === 11 && digits.startsWith('1')) ? `+${digits}` : digits.length === 10 ? `+1${digits}` : '';
  return /^\+\d{8,15}$/.test(phone) ? phone : null;
}
export const BAD_CONTACT = 'Enter an email or a phone number.';

// contact: from parseContact, or null to remove it.
export async function saveContact(userId: string, contact: string | null) {
  const { error } = contact
    ? await supabase.from('recovery_contacts').upsert({ user_id: userId, contact })
    : await supabase.from('recovery_contacts').delete().eq('user_id', userId);
  return error;
}

// Both return what to tell the user when it fails, or null when it worked.

export async function signIn(username: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(username), password });
  if (!error) return null;
  if (error.code !== 'invalid_credentials') return error.message;
  // Supabase never says which one was wrong.
  const { data: exists, error: failed } = await supabase.rpc('username_exists', { name: username });
  if (failed) return 'Invalid username or password';
  return exists ? 'Invalid password' : 'Invalid username';
}

export async function signUp(username: string, password: string, contact: string) {
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim())) return 'Username: 3 to 20 letters, numbers or underscores.';
  // A database trigger creates the profile from this username.
  const { data, error } = await supabase.auth.signUp({ email: loginEmail(username), password, options: { data: { username: username.trim() } } });
  if (!error) {
    // The account exists either way. If this fails, the profile shows the field empty.
    await saveContact(data.user!.id, contact);
    return null;
  }
  return error.code === 'user_already_exists' ? 'That username is taken.' : error.message;
}

// Whether someone answered this account's secret question and the owner has not said yes or no.
export async function resetAsked() {
  const { count } = await supabase.from('reset_requests').select('*', { count: 'exact', head: true }).is('approved_at', null).eq('blocked', false);
  return !!count;
}

// Runs each time the app opens signed in. An account without a secret question, new or from before Klore, makes one first.
// A failed check changes nothing: it runs again next time.
let later = false; // left setup with the back arrow: asked again when the app next opens
export async function continueSetup() {
  if (later) return;
  const { data: { session } } = await supabase.auth.getSession();
  const { data, error } = await supabase.rpc('recovery_question', { for_username: session!.user.email!.split('@')[0] });
  if (data === null && !error) router.replace('/recovery?first=1');
  else if (await resetAsked()) router.push('/reset-request');
  else await openPendingInvite();
}

export async function leaveSetup() {
  later = true;
  await finishSetup();
}

// The end of the setup steps: on to the invite that brought them here, or into the app.
export async function finishSetup() {
  if (!(await openPendingInvite())) router.replace('/');
}
