import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tap } from '../lib/Card';
import { InstallHint } from '../lib/InstallHint';
import { LoreHeader } from '../lib/LoreHeader';
import { PasswordInput } from '../lib/PasswordInput';
import { RecoveryCode } from '../lib/Recovery';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { accountProblem, signIn, signUp } from '../lib/account';
import { supabase } from '../lib/supabase';
import { colors, placeholder, ui } from '../lib/ui';

type Mode = 'in' | 'up' | 'forgot';

const COPY: Record<Mode, { title: string; hint: string; submit: string }> = {
  in: { title: 'Klore', hint: "Your group's lore, kept in one place.", submit: 'Sign in' },
  up: { title: 'Create your account', hint: 'Just a username and a password. No email.', submit: 'Create account' },
  forgot: { title: 'Reset your password', hint: 'Use the recovery code you saved when you signed up.', submit: 'Set new password' },
};

// ?mode=up opens on sign up, for a friend coming from an invite.
export default function SignIn() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'up' ? 'up' : 'in');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [nextCode, setNextCode] = useState<string | null>(null); // after a reset, before signing in
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[mode];
  const { top } = useSafeAreaInsets();

  function go(to: Mode) {
    setMode(to);
    setPassword('');
    setError(null);
  }

  async function submit() {
    const problem = accountProblem(username, password);
    if (problem) return setError(problem);
    if (mode === 'in') return setError(await signIn(username, password));
    if (mode === 'up') return setError(await signUp(username, password));
    const { data, error } = await supabase.rpc('reset_password', { for_username: username, code, new_password: password });
    setError(error?.message ?? null);
    if (data) setNextCode(data);
  }

  if (nextCode) {
    return (
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingTop: 16 + top, gap: 16 }}>
        <LoreHeader title="Password changed">
          <Text style={ui.muted}>Your old recovery code is used up. This is your new one.</Text>
        </LoreHeader>
        <RecoveryCode code={nextCode} />
        <SubmitButton label="I saved it, sign me in" onPress={async () => setError(await signIn(username, password))} />
        {error && <Text style={ui.error}>{error}</Text>}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingTop: 16 + top, gap: 12 }} keyboardShouldPersistTaps="handled">
      <LoreHeader title={copy.title}><Text style={ui.muted}>{copy.hint}</Text></LoreHeader>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Username" autoCapitalize="none" autoCorrect={false}
        autoComplete="username" maxLength={20} value={username} onChangeText={setUsername} />
      {mode === 'forgot' && (
        <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Recovery code" autoCapitalize="characters" autoCorrect={false}
          autoComplete="off" value={code} onChangeText={setCode} />
      )}
      <PasswordInput
        key={mode}
        placeholder={mode === 'in' ? 'Password' : mode === 'up' ? 'Password (6+ characters)' : 'New password (6+ characters)'}
        autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label={copy.submit} disabled={!username.trim() || !password || (mode === 'forgot' && !code.trim())} onPress={submit} />
      {mode === 'in' && <TextLink label="Forgot password?" onPress={() => go('forgot')} />}
      {mode === 'forgot' && <Text style={[ui.muted, { textAlign: 'center' }]}>No code? Ask Stone to reset it.</Text>}
      <View style={{ borderTopWidth: 1, borderColor: colors.border, marginTop: 8, paddingTop: 20, gap: 12 }}>
        {mode === 'in' ? (
          <Tap style={ui.buttonOutline} onPress={() => go('up')}><Text style={ui.buttonOutlineText}>Create an account</Text></Tap>
        ) : (
          <TextLink label={mode === 'up' ? 'I already have an account' : 'Back to sign in'} onPress={() => go('in')} />
        )}
        <InstallHint />
      </View>
    </ScrollView>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return <Tap onPress={onPress} style={{ paddingVertical: 10, alignItems: 'center' }}><Text style={ui.link}>{label}</Text></Tap>;
}
