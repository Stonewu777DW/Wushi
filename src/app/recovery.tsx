import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { PasswordInput } from '../lib/PasswordInput';
import { SetupSteps } from '../lib/SetupSteps';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { finishSetup } from '../lib/account';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import { colors, placeholder, ui } from '../lib/ui';

// Your own question and answer, for a forgotten password. ?first=1 is the step an account without one is sent to.
export default function RecoveryScreen() {
  const first = useLocalSearchParams<{ first?: string }>().first === '1';
  const { id: me, created_at } = useSession().session!.user;
  const justSignedUp = first && Date.now() - new Date(created_at).getTime() < 3_600_000; // as in set_recovery_question
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false); // no name yet: a new account, with the profile step still to come
  const ready = !!question.trim() && !!answer.trim() && (justSignedUp || !!password);

  useEffect(() => {
    if (first) void supabase.from('profiles').select('display_name').eq('id', me).single().then(({ data }) => setNeedsProfile(data?.display_name === null));
  }, [first, me]);

  async function save() {
    const { data: saved, error } = await supabase.rpc('set_recovery_question', { new_question: question, answer, password: justSignedUp ? null : password });
    if (error) return setError(error.message);
    if (!saved) return setError('Invalid password');
    if (!first) return router.canGoBack() ? router.back() : router.replace('/profile');
    if (needsProfile) router.replace('/create-profile');
    else await finishSetup();
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 24 }} keyboardShouldPersistTaps="handled">
      {needsProfile && <SetupSteps step={2} />}
      <Text accessibilityRole="header" style={ui.title}>Your secret question</Text>
      <View style={{ gap: 12 }}>
        <TextInput style={ui.input} accessibilityLabel="Question" placeholderTextColor={placeholder} placeholder="What did I name my first car?" maxLength={120}
          value={question} onChangeText={setQuestion} />
        <TextInput style={ui.input} accessibilityLabel="Answer" placeholderTextColor={placeholder} placeholder="Answer only you know" autoCapitalize="none" autoCorrect={false}
          autoComplete="off" maxLength={60} value={answer} onChangeText={setAnswer} />
        {!justSignedUp && <PasswordInput placeholder="Current password" value={password} onChangeText={setPassword} />}
        <Text style={ui.muted}>Anyone can see the question. If a friend knows the answer, they can get into your account.</Text>
      </View>
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Save" disabled={!ready} onPress={save} />
    </ScrollView>
  );
}
