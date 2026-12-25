import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LoreHeader } from '../lib/LoreHeader';
import { RecoveryCode } from '../lib/Recovery';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { openPendingInvite } from '../lib/invite';
import { supabase } from '../lib/supabase';
import { colors, ui } from '../lib/ui';

// Makes a recovery code. ?first=1 is the step right after sign up: the code is already there, and Done moves on.
export default function RecoveryScreen() {
  const first = useLocalSearchParams<{ first?: string }>().first === '1';
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const make = useCallback(async () => {
    const { data, error } = await supabase.rpc('create_recovery_code');
    setError(error?.message ?? null);
    if (data) setCode(data);
  }, []);

  useEffect(() => {
    if (first) void make();
  }, [first, make]);

  async function done() {
    if (first) {
      if (!(await openPendingInvite())) router.replace('/');
    } else if (router.canGoBack()) router.back();
    else router.replace('/profile');
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <LoreHeader title={code || first ? 'Save this code' : 'Get a new code'}>
        <Text style={ui.muted}>
          {code || first ? "It's the only way back in if you forget your password." : 'It gets you back in if you forget your password. Your old code stops working.'}
        </Text>
      </LoreHeader>
      {code && <RecoveryCode code={code} />}
      {error && <Text style={ui.error}>{error}</Text>}
      {code ? <SubmitButton label="I saved it" onPress={done} />
        : first && !error ? <ActivityIndicator color={colors.accent} />
        : <SubmitButton label={error ? 'Try again' : 'Make a new code'} onPress={make} />}
      {first && error && <SubmitButton variant="outline" label="Skip for now" onPress={done} />}
    </ScrollView>
  );
}
