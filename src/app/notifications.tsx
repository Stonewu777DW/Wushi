import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { useSession } from '../lib/session';
import { fetchActivities, type Activity } from '../lib/activity';
import { ActionCard, ResultCard, type Names } from '../lib/ActivityCards';
import { markSeen, notificationItems } from '../lib/notifications';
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
      const { queue, results } = notificationItems(activities);
      void markSeen([...queue, ...results]); // the bell's badge clears once this list has been shown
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

  const { queue, results } = notificationItems(data?.activities ?? []);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {error && <Text style={ui.error}>{error}</Text>}
      {!data && !error && <ActivityIndicator color={colors.accent} />}
      {data && (
        <>
          <Text style={ui.heading}>To do</Text>
          {queue.length === 0 && <Text style={ui.muted}>All clear.</Text>}
          {queue.map((a) => <ActionCard key={a.id} a={a} onDone={onDone} />)}
          <Text style={[ui.heading, { marginTop: 12 }]}>Recent results</Text>
          {results.length === 0 && <Text style={ui.muted}>No results yet.</Text>}
          {results.map((a) => <ResultCard key={a.id} a={a} names={data.names} />)}
        </>
      )}
    </ScrollView>
  );
}
