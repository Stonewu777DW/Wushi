import { supabase } from './supabase';

// Username + password only. Supabase Auth needs an email, so each username maps to an
// address nobody receives mail at. "Confirm email" is off, so no email is ever sent.
const loginEmail = (username: string) => `${username.trim().toLowerCase()}@users.wushi.app`;

// Each returns what to tell the user when it fails, or null when it worked.

export async function signIn(username: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(username), password });
  if (!error) return null;
  return error.code === 'invalid_credentials' ? 'Wrong username or password.' : error.message;
}

// Signing up swaps the signed-out screens for the signed-in ones at once, so the tabs layout asks here
// whether to show the new account its recovery code.
let justSignedUp = false;
export function takeJustSignedUp() {
  const was = justSignedUp;
  justSignedUp = false;
  return was;
}

export async function signUp(username: string, password: string) {
  justSignedUp = true;
  // A database trigger creates the profile from this username.
  const { error } = await supabase.auth.signUp({ email: loginEmail(username), password, options: { data: { username: username.trim() } } });
  if (!error) return null;
  justSignedUp = false;
  return error.code === 'user_already_exists' ? 'That username is taken.' : error.message;
}

export function accountProblem(username: string, password: string) {
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim())) return 'Username: 3 to 20 letters, numbers or underscores.';
  if (password.length < 6) return 'Password: at least 6 characters.';
  return null;
}
