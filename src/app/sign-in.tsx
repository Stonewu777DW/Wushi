import { useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { router } from 'expo-router';
import { Tap } from '../lib/Card';
import { LoreHeader } from '../lib/LoreHeader';
import { PasswordInput } from '../lib/PasswordInput';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { signIn } from '../lib/account';
import { colors, placeholder, ui } from '../lib/ui';

export default function SignInScreen() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ready = !!username.trim() && !!password;
  const submit = async () => setError(await signIn(username, password));

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <LoreHeader title="Welcome back"><Text style={ui.muted}>You stay signed in on this device.</Text></LoreHeader>
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Username" autoCapitalize="none" autoCorrect={false}
        autoComplete="username" maxLength={20} value={username} onChangeText={setUsername} />
      <PasswordInput placeholder="Password" value={password} onChangeText={setPassword} onSubmitEditing={ready ? submit : undefined} />
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Sign in" disabled={!ready} onPress={submit} />
      <Tap href="/forgot" style={{ alignItems: 'center', paddingVertical: 10 }}><Text style={ui.link}>Forgot password?</Text></Tap>
      <Tap onPress={() => router.replace('/sign-up')} style={{ alignItems: 'center', paddingVertical: 10 }}>
        <Text style={ui.muted}>New here? <Text style={[ui.link, { fontSize: 14 }]}>Create account</Text></Text>
      </Tap>
    </ScrollView>
  );
}
