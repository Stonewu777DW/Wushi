import { useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { supabase } from '../lib/supabase';
import { colors, ui } from '../lib/ui';

// Someone answered your secret question. Yes lets their new password in; no blocks it until the question changes.
export default function ResetRequestScreen() {
  const [error, setError] = useState<string | null>(null);

  async function reply(mine: boolean) {
    const { error } = await supabase.rpc('answer_reset_request', { mine });
    if (error) return setError(error.message);
    router.replace(mine ? '/' : '/recovery');
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 24 }}>
      <Text accessibilityRole="header" style={ui.title}>Are you resetting your password?</Text>
      <Text>Someone answered your secret question.</Text>
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton variant="danger" label="No, block it" onPress={() => reply(false)} />
      <SubmitButton variant="outline" label="Yes, it's me" onPress={() => reply(true)} />
    </ScrollView>
  );
}
