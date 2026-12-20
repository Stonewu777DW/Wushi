import { useCallback, useState } from 'react';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { FantasyBets } from '../../../lib/FantasyBets';
import { Pager } from '../../../lib/Pager';
import { SportBets } from '../../../lib/SportBets';
import { SPORTS } from '../../../lib/sports';
import { supabase } from '../../../lib/supabase';
import { colors } from '../../../lib/ui';

// Every league on one screen: tabs on top, swipe between them. /group/<id>/<sport key> and
// /group/<id>/fantasy open on that tab. A league with no games this week has no tab.
export default function SportsScreen() {
  const { id, sport } = useLocalSearchParams<{ id: string; sport: string }>();
  const [opened] = useState(sport); // the tab this screen opened on keeps its tab even when empty
  const [leagues, setLeagues] = useState<Set<string> | null>(null);

  const load = useCallback(() => {
    void (async () => {
      const now = new Date();
      const weekOut = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
      const [games, members] = await Promise.all([
        supabase.from('games').select('sport').gt('commence_time', now.toISOString()).lt('commence_time', weekOut.toISOString()),
        supabase.from('group_members').select('user_id').eq('group_id', id),
      ]);
      const teams = await supabase.from('fantasy_teams').select('team_key').in('user_id', (members.data ?? []).map((m) => m.user_id as string)).limit(1);
      const found = new Set((games.data ?? []).map((g) => g.sport as string));
      if ((teams.data ?? []).length > 0) found.add('fantasy');
      setLeagues(found);
    })();
  }, [id]);
  useFocusEffect(load);

  const shown = (key: string) => key === opened || leagues?.has(key);
  const pages = [
    ...SPORTS.filter((s) => shown(s.key)).map((s) => ({ key: s.key, label: s.label, render: () => <SportBets groupId={id} sport={s.key} label={s.label} /> })),
    ...(shown('fantasy') ? [{ key: 'fantasy', label: 'Fantasy', render: () => <FantasyBets groupId={id} /> }] : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Sports' }} />
      {leagues && <Pager fill pages={pages} initial={opened} onChange={(key) => router.setParams({ sport: key })} />}
    </View>
  );
}
