import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Tap } from '../lib/Card';
import { PasswordInput } from '../lib/PasswordInput';
import { SetupSteps } from '../lib/SetupSteps';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { BAD_CONTACT, parseContact, passwordOk, signUp } from '../lib/account';
import { colors, placeholder, ui } from '../lib/ui';

// Step 1 of a new account. Once it exists the app opens signed in, and continueSetup leads to step 2.
export default function SignUpScreen() {
  const [username, setUsername] = useState('');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ready = !!username.trim() && !!contact.trim() && passwordOk(password);
  async function submit() {
    const backup = parseContact(contact);
    setError(backup ? await signUp(username, password, backup) : BAD_CONTACT);
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 24 }} keyboardShouldPersistTaps="handled">
      <SetupSteps step={1} />
      <Text accessibilityRole="header" style={ui.title}>Create account</Text>
      <View style={{ gap: 12 }}>
        <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Username" autoCapitalize="none" autoCorrect={false}
          autoComplete="username" maxLength={20} value={username} onChangeText={setUsername} />
        <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Email or phone" autoCapitalize="none" autoCorrect={false}
          autoComplete="email" maxLength={254} value={contact} onChangeText={setContact} />
        <PasswordInput isNew placeholder="Password" value={password} onChangeText={setPassword} onSubmitEditing={ready ? submit : undefined} />
      </View>
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Create account" disabled={!ready} onPress={submit} />
      <Tap onPress={() => router.replace('/sign-in')} style={{ alignItems: 'center', paddingVertical: 10 }}>
        <Text style={ui.muted}>Have an account? <Text style={[ui.link, { fontSize: 14 }]}>Sign in</Text></Text>
      </Tap>
    </ScrollView>
  );
}
