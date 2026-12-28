import { router } from 'expo-router';
import { openPendingInvite } from './invite';
import { supabase } from './supabase';

// Username + password only. Supabase Auth needs an email, so each username maps to an
// address nobody receives mail at. "Confirm email" is off, so no email is ever sent.
const loginEmail = (username: string) => `${username.trim().toLowerCase()}@users.wushi.app`;

// For new passwords. Accounts from before this rule keep signing in with what they have. reset_password (0016) checks the same.
export const PASSWORD_RULES = [
  { label: '8 or more characters', ok: (p: string) => p.length >= 8 },
  { label: 'A special character, like ! or ?', ok: (p: string) => /[^a-zA-Z0-9]/.test(p) },
];
export const passwordOk = (p: string) => PASSWORD_RULES.every((r) => r.ok(p));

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

export async function signUp(username: string, password: string) {
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim())) return 'Username: 3 to 20 letters, numbers or underscores.';
  // A database trigger creates the profile from this username.
  const { error } = await supabase.auth.signUp({ email: loginEmail(username), password, options: { data: { username: username.trim() } } });
  if (!error) return null;
  return error.code === 'user_already_exists' ? 'That username is taken.' : error.message;
}

// Runs each time the app opens signed in. An account without a recovery code, new or from before Klore, saves one first.
// A failed check changes nothing: it runs again next time.
export async function continueSetup() {
  const { data, error } = await supabase.rpc('recovery_code_made');
  if (data === null && !error) router.replace('/recovery?first=1');
  else await openPendingInvite();
}

// The end of the setup steps: on to the invite that brought them here, or into the app.
export async function finishSetup() {
  if (!(await openPendingInvite())) router.replace('/');
}
