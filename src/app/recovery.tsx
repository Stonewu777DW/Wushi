import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { RecoveryCode } from '../lib/Recovery';
import { SetupSteps } from '../lib/SetupSteps';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { finishSetup } from '../lib/account';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import { colors, ui } from '../lib/ui';

// Makes a recovery code. ?first=1 is the step an account without one is sent to: the code is already there, and Done moves on.
export default function RecoveryScreen() {
  const first = useLocalSearchParams<{ first?: string }>().first === '1';
  const me = useSession().session!.user.id;
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false); // no name yet: a new account, with the profile step still to come

  const make = useCallback(async () => {
    const { data, error } = await supabase.rpc('create_recovery_code');
    setError(error?.message ?? null);
    if (data) setCode(data);
  }, []);

  useEffect(() => {
    if (!first) return;
    void supabase.from('profiles').select('display_name').eq('id', me).single().then(({ data }) => setNeedsProfile(data?.display_name === null));
    void make();
  }, [first, make, me]);

  async function done() {
    if (first) {
      if (needsProfile) router.replace('/create-profile');
      else await finishSetup();
    } else if (router.canGoBack()) router.back();
    else router.replace('/profile');
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 24 }}>
      {first && needsProfile && <SetupSteps step={2} />}
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={ui.title}>{code || first ? 'Save this code' : 'Get a new code'}</Text>
        <Text style={ui.muted}>
          {code || first ? "Klore has no email to reach you, so this is the only way back in if you forget your password." : 'It gets you back in if you forget your password. Your old code stops working.'}
        </Text>
      </View>
      {code && <RecoveryCode code={code} />}
      {error && <Text style={ui.error}>{error}</Text>}
      {code ? <SubmitButton label="I saved it" onPress={done} />
        : first && !error ? <ActivityIndicator color={colors.accent} />
        : <SubmitButton label={error ? 'Try again' : 'Make a new code'} onPress={make} />}
      {first && error && <SubmitButton variant="outline" label="Skip for now" onPress={done} />}
    </ScrollView>
  );
}
