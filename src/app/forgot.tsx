import { useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { LoreHeader } from '../lib/LoreHeader';
import { PasswordInput } from '../lib/PasswordInput';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { passwordOk, signIn } from '../lib/account';
import { supabase } from '../lib/supabase';
import { colors, placeholder, ui } from '../lib/ui';

// Username first, then that account's own question. The right answer sets a new password and signs in.
export default function ForgotScreen() {
  const [username, setUsername] = useState('');
  const [question, setQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    const { data, error } = await supabase.rpc('recovery_question', { for_username: username });
    setError(error?.message ?? (data ? null : 'No question for this username'));
    setQuestion(data);
  }

  async function reset() {
    const { data: right, error } = await supabase.rpc('reset_password', { for_username: username, answer, new_password: password });
    setError(error?.message ?? (right ? await signIn(username, password) : 'Wrong answer'));
  }

  const ready = !!answer.trim() && passwordOk(password);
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
