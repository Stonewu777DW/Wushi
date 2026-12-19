import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Link, useFocusEffect, type Href } from 'expo-router';
import { Text } from '../../lib/Text';
import { supabase } from '../../lib/supabase';
import { Avatar } from '../../lib/Avatar';
import { useActiveGroup } from '../../lib/activeGroup';
import { GroupForms } from '../../lib/GroupForms';
import { InstallHint } from '../../lib/InstallHint';
import { listBets, timeLeft } from '../../lib/friendlyBets';
import { kindLabel } from '../../lib/events';
import { fetchStandings } from '../../lib/leaderboard';
import { SPORTS } from '../../lib/sports';
import type { FriendlyBet, Game, GroupEvent, Standing } from '../../lib/types';
import { colors, ui } from '../../lib/ui';
import { WuCoin } from '../../lib/WuCoin';

type HomeGame = Pick<Game, 'id' | 'home_team' | 'away_team' | 'commence_time'> & { sport: string };

type HomeData = {
  bets: FriendlyBet[];
  events: Pick<GroupEvent, 'id' | 'name' | 'kind' | 'buy_in'>[];
  games: HomeGame[];
  top: Standing[];
};

async function fetchHome(groupId: string): Promise<HomeData> {
  const now = new Date();
  const weekOut = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  const [bets, events, games, standings] = await Promise.all([
    listBets(groupId),
    supabase.from('events').select('id, name, kind, buy_in').eq('group_id', groupId).eq('status', 'open').order('created_at', { ascending: false }),
    supabase
      .from('games')
      .select('id, sport, home_team, away_team, commence_time')
      .gt('commence_time', now.toISOString())
      .lt('commence_time', weekOut.toISOString())
      .order('commence_time')
      .limit(200),
    fetchStandings(groupId, 'month'),
  ]);
  if (events.error) throw events.error;
  if (games.error) throw games.error;
  return {
    bets: bets.filter((b) => b.status === 'open'),
    events: events.data ?? [],
    games: (games.data ?? []) as HomeGame[],
    top: standings.slice(0, 3),
  };
}

function Section({ title, href, children }: { title: string; href?: Href; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ fontSize: 20, fontWeight: '700' }}>{title}</Text>
        {href && <Link href={href} style={ui.link}>See all</Link>}
      </View>
      {children}
    </View>
  );
}

// Link asChild passes style straight to the DOM on web, so Pressables under it need a single style object.
const styles = StyleSheet.create({
  eventCard: { ...StyleSheet.flatten(ui.card), flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gameCard: { ...StyleSheet.flatten(ui.card), width: 180 },
});

const gameTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export default function HomeScreen() {
  const { group, loading } = useActiveGroup();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groupId = group?.id;

  const load = useCallback(() => {
    if (!groupId) return;
    fetchHome(groupId)
      .then((d) => { setData(d); setError(null); })
      .catch((e: Error) => setError(e.message));
  }, [groupId]);
  useFocusEffect(load);

  if (loading) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;

  // New user: no group yet, so Home is the place to create or join one.
  if (!group) {
    return (
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text style={ui.title}>Welcome to Wushi</Text>
        <Text style={ui.muted}>Create a group for your friends, or join one with an invite code.</Text>
        <GroupForms />
        <InstallHint />
      </ScrollView>
    );
  }

  const base = `/group/${group.id}`;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 24 }}>
      {error && <Text style={ui.error}>{error}</Text>}
      {!data && !error && <ActivityIndicator color={colors.accent} />}

      {data && (
        <>
          <Section title="Friendly wagers" href={`${base}/friendly` as Href}>
            {data.bets.length === 0 && (
              <Link href={`${base}/friendly/new` as Href} asChild>
                <Pressable style={ui.card}>
                  <Text style={ui.muted}>No open wagers. Make the first line.</Text>
                </Pressable>
              </Link>
            )}
            {data.bets.slice(0, 3).map((b) => (
              <Link key={b.id} href={`${base}/friendly/${b.id}` as Href} asChild>
                <Pressable style={ui.card}>
                  <Text style={{ fontWeight: '700' }}>{b.title}</Text>
                  <Text style={ui.muted}>{b.side_a} vs {b.side_b}</Text>
                  <Text style={{ color: colors.accent, fontWeight: '600' }}>{timeLeft(b.closes_at)}</Text>
                </Pressable>
              </Link>
            ))}
          </Section>

          <Section title="Events" href={`${base}/events` as Href}>
            {data.events.length === 0 && <Text style={ui.muted}>No open events. Start a golf round or poker night.</Text>}
            {data.events.slice(0, 3).map((e) => (
              <Link key={e.id} href={`${base}/events/${e.id}` as Href} asChild>
                <Pressable style={styles.eventCard}>
                  <View>
                    <Text style={{ fontWeight: '700' }}>{e.name}</Text>
                    <Text style={ui.muted}>{kindLabel(e.kind)}</Text>
                  </View>
                  {e.buy_in > 0 && <WuCoin amount={e.buy_in} size={16} />}
                </Pressable>
              </Link>
            ))}
          </Section>

          <Link href={`${base}/fantasy` as Href} asChild>
            <Pressable style={ui.card}>
              <Text style={{ fontWeight: '700' }}>Fantasy Football</Text>
              <Text style={ui.muted}>Bet on this week's matchups</Text>
            </Pressable>
          </Link>

          {SPORTS.map((s) => {
            const games = data.games.filter((g) => g.sport === s.key).slice(0, 10);
            return (
              <Section key={s.key} title={s.label} href={`${base}/${s.key}` as Href}>
                {games.length === 0 ? (
                  <Text style={ui.muted}>No {s.label} games with lines this week.</Text>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {games.map((g) => (
                      <Link key={g.id} href={`${base}/${s.key}` as Href} asChild>
                        <Pressable style={styles.gameCard}>
                          <Text numberOfLines={1} style={{ fontWeight: '600' }}>{g.away_team}</Text>
                          <Text numberOfLines={1} style={{ fontWeight: '600' }}>@ {g.home_team}</Text>
                          <Text style={ui.muted}>{gameTime(g.commence_time)}</Text>
                        </Pressable>
                      </Link>
                    ))}
                  </ScrollView>
                )}
              </Section>
            );
          })}

          <Section title="Leaderboard" href="/leaderboard">
            <Text style={ui.muted}>This month</Text>
            {data.top.map((s, i) => (
              <View key={s.user_id} style={[ui.row, { alignItems: 'center' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={ui.muted}>{i + 1}.</Text>
                  <Avatar url={s.avatar_url} name={s.name} size={28} />
                  <Text>{s.name}</Text>
                </View>
                <WuCoin amount={s.balance} size={16} signed />
              </View>
            ))}
          </Section>
        </>
      )}
    </ScrollView>
  );
}
