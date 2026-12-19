import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { useSession } from '../../lib/session';
import { fetchActivities, myBetsTab, type Activity, type ActivityType, type MyBetsTab } from '../../lib/activity';
import { colors, ui } from '../../lib/ui';
import { WuCoin } from '../../lib/WuCoin';

const TABS: { key: MyBetsTab; label: string; empty: string }[] = [
  { key: 'ongoing', label: 'Ongoing', empty: 'No open bets or upcoming events. Tap + to make one.' },
  { key: 'awaiting', label: 'Awaiting Result', empty: 'Nothing waiting on a result.' },
  { key: 'history', label: 'History', empty: 'No settled bets yet.' },
];

const TYPE_LABELS: Record<ActivityType, string> = { friendly: 'Friendly', sports: 'Sports', fantasy: 'Fantasy', event: 'Event', bracket: 'Bracket' };

const STATUS_LABELS: Record<Activity['status'], string> = {
  upcoming: 'Open', // 'Upcoming' for events, see BetCard
  live: 'Live',
  awaiting_result: 'Awaiting result',
  completed: 'Settled',
  cancelled: 'Cancelled',
};

export default function MyBetsScreen() {
  const { group } = useActiveGroup();
  const me = useSession().session!.user.id;
  const [tab, setTab] = useState<MyBetsTab>('ongoing');
  const [items, setItems] = useState<Activity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groupId = group?.id;

  const load = useCallback(() => {
    if (!groupId) return;
    fetchActivities(groupId, me)
      // Mine only: things I made, host, bet on or play in. Open invitations live on Home.
      .then((all) => {
        setItems(all.filter((a) => a.userRole !== 'none'));
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [groupId, me]);
  useFocusEffect(load);

  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join a group to start betting.</Text></View>;

  const current = TABS.find((t) => t.key === tab)!;
  const counts = new Map<MyBetsTab, number>();
  for (const a of items ?? []) counts.set(myBetsTab(a), (counts.get(myBetsTab(a)) ?? 0) + 1);
  const shown = (items ?? []).filter((a) => myBetsTab(a) === tab);
  // fetchActivities sorts soonest first; history reads best newest first.
  if (tab === 'history') shown.reverse();

  return (
    <View style={ui.screen}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {TABS.map((t) => (
          <Pressable key={t.key} onPress={() => setTab(t.key)} style={[ui.pill, { flexGrow: 1, alignItems: 'center', paddingHorizontal: 8 }, tab === t.key && ui.pillActive]}>
            <Text numberOfLines={1} style={[{ fontSize: 14 }, tab === t.key && ui.pillActiveText]}>
              {t.label}{counts.get(t.key) ? ` ${counts.get(t.key)}` : ''}
            </Text>
          </Pressable>
        ))}
      </View>
      {error ? (
        <View style={{ gap: 8 }}>
          <Text style={ui.error}>Couldn't load your bets: {error}</Text>
          <Pressable onPress={load}><Text style={ui.link}>Try again</Text></Pressable>
        </View>
      ) : items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(a) => `${a.type}:${a.id}`}
          contentContainerStyle={{ gap: 8 }}
          ListEmptyComponent={<Text style={ui.muted}>{current.empty}</Text>}
          renderItem={({ item }) => <BetCard a={item} groupName={group.name} />}
        />
      )}
    </View>
  );
}

function BetCard({ a, groupName }: { a: Activity; groupName: string }) {
  const position = a.userPosition ?? (a.userRole === 'host' ? 'Host' : a.userRole === 'maker' ? 'Maker' : a.type === 'event' ? 'Playing' : null);
  return (
    <Pressable onPress={() => router.push(a.deepLink as Href)} style={[ui.card, a.status === 'live' && { borderColor: colors.danger }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={ui.muted}>{TYPE_LABELS[a.type]} · {groupName}</Text>
        <Text style={[ui.muted, a.status === 'live' && { color: colors.danger, fontWeight: '700' }]}>{a.type === 'event' && a.status === 'upcoming' ? 'Upcoming' : STATUS_LABELS[a.status]}</Text>
      </View>
      <Text style={{ fontSize: 16, fontWeight: '700' }}>{a.title}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text>{position ?? ''}</Text>
        {a.stake !== null && <WuCoin amount={a.stake} size={18} />}
      </View>
      {a.result && a.payout !== null && <ResultLine a={a} />}
      {a.requiresAction && <Text style={ui.link}>{a.actionLabel} →</Text>}
    </Pressable>
  );
}

// Net coins for the user: payout minus what they put in.
function ResultLine({ a }: { a: Activity }) {
  const net = (a.payout ?? 0) - (a.stake ?? 0);
  const label = a.result === 'won' ? 'Won' : a.result === 'lost' ? 'Lost' : 'Push';
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ color: a.result === 'won' ? colors.accent : a.result === 'lost' ? colors.danger : colors.muted, fontWeight: '700' }}>{label}</Text>
      <WuCoin amount={net} size={18} signed />
    </View>
  );
}
