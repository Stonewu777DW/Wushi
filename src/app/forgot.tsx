import { useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { LoreHeader } from '../lib/LoreHeader';
import { PasswordInput } from '../lib/PasswordInput';
import { RecoveryCode } from '../lib/Recovery';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { passwordOk, signIn } from '../lib/account';
import { supabase } from '../lib/supabase';
import { colors, placeholder, ui } from '../lib/ui';

// A new password with the recovery code. The code is used up, so the next one shows before signing in.
export default function ForgotScreen() {
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [nextCode, setNextCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = !!username.trim() && !!code.trim() && passwordOk(password);

  async function reset() {
    const { data, error } = await supabase.rpc('reset_password', { for_username: username, code, new_password: password });
    setError(error?.message ?? null);
    if (data) setNextCode(data);
  }

  if (nextCode) {
    return (
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 16 }}>
        <LoreHeader title="Password changed">
          <Text style={ui.muted}>You're signed out everywhere else. Your old recovery code is used up, so save this new one.</Text>
        </LoreHeader>
        <RecoveryCode code={nextCode} />
        {error && <Text style={ui.error}>{error}</Text>}
        <SubmitButton label="I saved it, sign me in" onPress={async () => setError(await signIn(username, password))} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <LoreHeader title="Reset your password"><Text style={ui.muted}>Use the recovery code you saved. This signs you out on every device.</Text></LoreHeader>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Username" autoCapitalize="none" autoCorrect={false}
        autoComplete="username" maxLength={20} value={username} onChangeText={setUsername} />
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Recovery code" autoCapitalize="characters" autoCorrect={false}
        autoComplete="off" value={code} onChangeText={setCode} />
      <PasswordInput isNew placeholder="New password" value={password} onChangeText={setPassword} onSubmitEditing={ready ? reset : undefined} />
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Set new password" disabled={!ready} onPress={reset} />
      <Text style={[ui.muted, { textAlign: 'center' }]}>No code? Ask Stone to reset it.</Text>
    </ScrollView>
  );
}
