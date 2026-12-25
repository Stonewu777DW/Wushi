import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useFocusEffect, type Href } from 'expo-router';
import { Text } from '../lib/Text';
import { useActiveGroup } from '../lib/activeGroup';
import { useSession } from '../lib/session';
import { fetchActivities, myBetsTab, type Activity, type MyBetsTab } from '../lib/activity';
import { Card, KindIcon, Tap } from '../lib/Card';
import { colors, kinds, ui } from '../lib/ui';
import { WuCoin } from '../lib/WuCoin';

const TABS: { key: MyBetsTab; label: string; empty: string }[] = [
  { key: 'ongoing', label: 'Open', empty: 'Nothing open right now.' },
  { key: 'awaiting', label: 'Waiting', empty: 'Nothing waiting on a result.' },
  { key: 'history', label: 'History', empty: 'No settled bets yet.' },
];

const STATUS_LABELS: Record<Activity['status'], string> = {
  upcoming: 'Open', // 'Upcoming' for events, see BetCard
  live: 'Live',
  awaiting_result: 'Waiting on the result',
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
      // Mine only: things I made, host, bet on or play in. Open invitations live on the Wushi tab.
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
  const riding = shown.reduce((n, a) => n + (a.stake ?? 0), 0);

  return (
    <View style={ui.screen}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {TABS.map((t) => (
          <Tap key={t.key} onPress={() => setTab(t.key)} style={[ui.pill, { flexGrow: 1, alignItems: 'center', paddingHorizontal: 8 }, tab === t.key && ui.pillActive]}>
            <Text numberOfLines={1} style={[{ fontSize: 14 }, tab === t.key && ui.pillActiveText]}>
              {t.label}{counts.get(t.key) ? ` ${counts.get(t.key)}` : ''}
            </Text>
          </Tap>
        ))}
      </View>
      {error ? (
        <Card onPress={load}>
          <Text style={ui.error}>Couldn’t load your bets: {error}</Text>
          <Text style={ui.link}>Try again</Text>
        </Card>
      ) : items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(a) => `${a.type}:${a.id}`}
          contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
          ListHeaderComponent={
            riding > 0 && tab !== 'history' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={ui.muted}>Riding on these</Text>
                <WuCoin amount={riding} size={18} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={{ gap: 12 }}>
              <Text style={ui.muted}>{current.empty}</Text>
              {tab === 'ongoing' && <Tap href={`/group/${group.id}/friendly/new` as Href} style={ui.button}><Text style={ui.buttonText}>Make a bet</Text></Tap>}
            </View>
          }
          renderItem={({ item }) => <BetCard a={item} />}
        />
      )}
    </View>
  );
}

function BetCard({ a }: { a: Activity }) {
  const position = a.userPosition ?? (a.userRole === 'host' ? 'Host' : a.userRole === 'maker' ? 'Maker' : a.type === 'event' || a.type === 'bracket' ? 'Playing' : null);
  const live = a.status === 'live';
  return (
    <Card kind={a.type} href={a.deepLink as Href} style={live && { borderColor: colors.danger, borderTopColor: colors.danger }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <KindIcon kind={a.type} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700' }}>{a.title}</Text>
          <Text style={[ui.muted, { fontSize: 13 }, live && { color: colors.danger, fontWeight: '700' }]}>
            {kinds[a.type].label}, {(a.type === 'event' && a.status === 'upcoming' ? 'Upcoming' : STATUS_LABELS[a.status]).toLowerCase()}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '600' }}>{position ?? ''}</Text>
        {a.stake !== null && <WuCoin amount={a.stake} size={18} />}
      </View>
      {a.result && a.payout !== null && <ResultLine a={a} />}
      {a.requiresAction && <Text style={ui.link}>{a.actionLabel}</Text>}
    </Card>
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
