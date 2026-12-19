import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { useSession } from '../lib/session';
import { fetchActivities, type Activity } from '../lib/activity';
import { ActionCard, ResultCard, recentResults, type Names } from '../lib/ActivityCards';
import { memberNames } from '../lib/events';
import { colors, ui } from '../lib/ui';

// Notifications v1: derived from the active group's Action Queue and recent results. No table, no push.
export default function NotificationsScreen() {
  const { group, reload: reloadGroups } = useActiveGroup();
  const { session } = useSession();
  const me = session!.user.id;
  const [data, setData] = useState<{ activities: Activity[]; names: Names } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groupId = group?.id;

  const load = useCallback(async () => {
    if (!groupId) return;
    try {
      const [activities, names] = await Promise.all([fetchActivities(groupId, me), memberNames(groupId)]);
      setData({ activities, names: names.set(me, 'You') });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [groupId, me]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const onDone = useCallback(() => {
    void load();
    void reloadGroups();
  }, [load, reloadGroups]);

  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join a group to get notifications.</Text></View>;

  const queue = data?.activities.filter((a) => a.requiresAction) ?? [];
  const results = data ? recentResults(data.activities, 10) : [];

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {error && <Text style={ui.error}>{error}</Text>}
      {!data && !error && <ActivityIndicator color={colors.accent} />}
      {data && (
        <>
          <Text style={{ fontSize: 20, fontWeight: '700' }}>To do</Text>
          {queue.length === 0 && <Text style={ui.muted}>All clear.</Text>}
          {queue.map((a) => <ActionCard key={a.id} a={a} onDone={onDone} />)}
          <Text style={{ fontSize: 20, fontWeight: '700', marginTop: 12 }}>Recent results</Text>
          {results.length === 0 && <Text style={ui.muted}>No results yet.</Text>}
          {results.map((a) => <ResultCard key={a.id} a={a} names={data.names} />)}
        </>
      )}
    </ScrollView>
  );
}
