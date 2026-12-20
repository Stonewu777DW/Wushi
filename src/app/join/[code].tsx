import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Text } from '../../lib/Text';
import { supabase } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { useActiveGroup } from '../../lib/activeGroup';
import { savePendingInvite } from '../../lib/invite';
import type { Group } from '../../lib/types';
import { colors, ui } from '../../lib/ui';

// An invite link: /join/CODE. Signed out, it keeps the code and sends you to sign up;
// signed in, it joins the group, makes it active and opens Home.
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session } = useSession();
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!session) void savePendingInvite(code).then(() => setSaved(true));
  }, [session, code]);

  if (session) return <Join code={code} />;
  return saved ? <Redirect href="/sign-in" /> : null;
}

function Join({ code }: { code: string }) {
  const { setActive, reload } = useActiveGroup();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.rpc('join_group', { code }).single<Group>().then(async ({ data, error }) => {
      if (error) return setError(error.message);
      setActive(data.id);
      await reload();
      router.replace('/');
    });
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[ui.screen, { alignItems: 'center', justifyContent: 'center' }]}>
      {error ? <Text style={ui.error}>{error}</Text> : <ActivityIndicator color={colors.accent} />}
    </View>
  );
}
