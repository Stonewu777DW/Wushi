import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput } from 'react-native';
import { LoreHeader } from '../lib/LoreHeader';
import { PasswordInput } from '../lib/PasswordInput';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { passwordOk, signIn } from '../lib/account';
import { supabase } from '../lib/supabase';
import { colors, placeholder, ui } from '../lib/ui';

// Username first, then that account's own question. The right answer waits for a yes on a signed-in device, or 24 hours.
export default function ForgotScreen() {
  const [username, setUsername] = useState('');
  const [question, setQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [password, setPassword] = useState('');
  const [waiting, setWaiting] = useState(false); // right answer, the owner has not replied
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    const { data, error } = await supabase.rpc('recovery_question', { for_username: username });
    setError(error?.message ?? (data ? null : 'No question for this username'));
    setQuestion(data);
  }

  async function reset() {
    const { data, error } = await supabase.rpc('reset_password', { for_username: username, answer, new_password: password });
    setWaiting(data === 'waiting');
    if (error) setError(error.message);
    else if (data === 'done') setError(await signIn(username, password));
    else setError(data === 'wrong' ? 'Wrong answer' : null);
  }

  // Goes through by itself when they say yes while this is open.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(reset, 5000);
    return () => clearInterval(timer);
  });

  const ready = !!answer.trim() && passwordOk(password);
  if (waiting) {
    return (
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <LoreHeader title="Say yes on your phone">
          <Text>Open Klore where you're still signed in.</Text>
          <Text style={ui.muted}>Not signed in anywhere? Come back in 24 hours and answer again.</Text>
        </LoreHeader>
        <ActivityIndicator color={colors.accent} />
      </ScrollView>
    );
  }
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <LoreHeader title={question ?? 'Reset your password'} />
      {question ? (
        <>
          <TextInput style={ui.input} accessibilityLabel="Your answer" placeholderTextColor={placeholder} placeholder="Your answer" autoCapitalize="none" autoCorrect={false}
            autoComplete="off" maxLength={60} value={answer} onChangeText={setAnswer} />
          <PasswordInput isNew placeholder="New password" value={password} onChangeText={setPassword} onSubmitEditing={ready ? reset : undefined} />
        </>
      ) : (
        <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Username" autoCapitalize="none" autoCorrect={false}
          autoComplete="username" maxLength={20} value={username} onChangeText={setUsername} onSubmitEditing={ask} />
      )}
      {error && <Text style={ui.error}>{error}</Text>}
      {question ? <SubmitButton label="Set new password" disabled={!ready} onPress={reset} /> : <SubmitButton label="Next" disabled={!username.trim()} onPress={ask} />}
      <Text style={[ui.muted, { textAlign: 'center' }]}>Stuck? Ask Stone to reset it.</Text>
    </ScrollView>
  );
}
