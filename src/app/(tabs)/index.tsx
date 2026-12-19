import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Link, useFocusEffect, type Href } from 'expo-router';
import { Text } from '../../lib/Text';
import { supabase } from '../../lib/supabase';
import { Avatar } from '../../lib/Avatar';
import { useActiveGroup } from '../../lib/activeGroup';
import { useSession } from '../../lib/session';
import { GroupForms } from '../../lib/GroupForms';
import { InstallHint } from '../../lib/InstallHint';
import { fetchActivities, type Activity } from '../../lib/activity';
import { ActionCard, EventCard, FriendlyCard, LiveCard, ResultCard, recentResults, useNow, type Names } from '../../lib/ActivityCards';
import { fetchStandings } from '../../lib/leaderboard';
import { SPORTS } from '../../lib/sports';
import type { FantasyMatchup, Game, Standing } from '../../lib/types';
import { colors, ui } from '../../lib/ui';
import { WuCoin } from '../../lib/WuCoin';

type HomeGame = Pick<Game, 'id' | 'home_team' | 'away_team' | 'commence_time'> & { sport: string };
type HomeMatchup = Pick<FantasyMatchup, 'id' | 'starts_at' | 'team1_name' | 'team2_name'>;

type HomeData = {
  activities: Activity[];
  games: HomeGame[];
  matchups: HomeMatchup[];
  standings: Standing[]; // every member, ranked this month; also the name lookup
};

const leagueOf = (teamKey: string) => teamKey.split('.t.')[0];

// Upcoming fantasy matchups in the leagues this group's members have linked.
async function fetchMatchups(memberIds: string[]): Promise<HomeMatchup[]> {
  const teams = await supabase.from('fantasy_teams').select('team_key').in('user_id', memberIds);
  if (teams.error) throw teams.error;
  const leagues = [...new Set((teams.data ?? []).map((t) => leagueOf(t.team_key as string)))];
  if (leagues.length === 0) return [];
  const { data, error } = await supabase
    .from('fantasy_matchups')
    .select('id, starts_at, team1_name, team2_name')
    .in('league_key', leagues)
    .eq('completed', false)
    .order('starts_at')
    .limit(10);
  if (error) throw error;
  return (data ?? []) as HomeMatchup[];
}

async function fetchHome(groupId: string, me: string): Promise<HomeData> {
  const now = new Date();
  const weekOut = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  const [activities, games, standings] = await Promise.all([
    fetchActivities(groupId, me),
    supabase
      .from('games')
      .select('id, sport, home_team, away_team, commence_time')
      .gt('commence_time', now.toISOString())
      .lt('commence_time', weekOut.toISOString())
      .order('commence_time')
      .limit(200),
    fetchStandings(groupId, 'month'),
  ]);
  if (games.error) throw games.error;
  const matchups = await fetchMatchups(standings.map((s) => s.user_id));
  return { activities, games: (games.data ?? []) as HomeGame[], matchups, standings };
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
  gameCard: { ...StyleSheet.flatten(ui.card), width: 180 },
});

const gameTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

function GameRow({ title, href, empty, cards }: { title: string; href: Href; empty: string; cards: { id: string; top: string; bottom: string; at: string }[] }) {
  return (
    <Section title={title} href={href}>
      {cards.length === 0 ? (
        <Text style={ui.muted}>{empty}</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {cards.map((c) => (
            <Link key={c.id} href={href} asChild>
              <Pressable style={styles.gameCard}>
                <Text numberOfLines={1} style={{ fontWeight: '600' }}>{c.top}</Text>
                <Text numberOfLines={1} style={{ fontWeight: '600' }}>{c.bottom}</Text>
                <Text style={ui.muted}>{gameTime(c.at)}</Text>
              </Pressable>
            </Link>
          ))}
        </ScrollView>
      )}
    </Section>
  );
}

export default function HomeScreen() {
  const { group, loading, reload: reloadGroups } = useActiveGroup();
  const { session } = useSession();
  const me = session!.user.id; // tabs are only mounted when signed in
  const now = useNow();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const groupId = group?.id;

  const load = useCallback(async () => {
    if (!groupId) return;
    try {
      setData(await fetchHome(groupId, me));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [groupId, me]);
  useFocusEffect(useCallback(() => void load(), [load]));

  // After an RSVP, start or end: reload Home and the balance in the top bar (buy-ins move coins).
  const onDone = useCallback(() => {
    void load();
    void reloadGroups();
  }, [load, reloadGroups]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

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
  const names: Names = new Map(data?.standings.map((s) => [s.user_id, s.user_id === me ? 'You' : s.name]));
  const queue = data?.activities.filter((a) => a.requiresAction) ?? [];
  const live = data?.activities.filter((a) => a.type === 'event' && a.status === 'live') ?? [];
  const featured = data?.activities.filter((a) => a.featured && a.status === 'upcoming') ?? [];
  const results = data ? recentResults(data.activities, 5) : [];
  const gameCards = (sport: string) =>
    (data?.games ?? [])
      .filter((g) => g.sport === sport)
      .slice(0, 10)
      .map((g) => ({ id: g.id, top: g.away_team, bottom: `@ ${g.home_team}`, at: g.commence_time }));
  const fantasyCards = (data?.matchups ?? []).map((m) => ({ id: m.id, top: m.team1_name, bottom: `vs ${m.team2_name}`, at: m.starts_at }));

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, gap: 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
    >
      {error && (
        <Pressable onPress={refresh} style={ui.card}>
          <Text style={ui.error}>{error}</Text>
          <Text style={ui.link}>Tap to retry</Text>
        </Pressable>
      )}
      {!data && !error && <ActivityIndicator color={colors.accent} />}

      {data && (
        <>
          {queue.length > 0 && (
            <Section title="To do">
              {queue.map((a) => <ActionCard key={a.id} a={a} onDone={onDone} />)}
            </Section>
          )}

          {live.length > 0 && (
            <Section title="Live now">
              {live.map((a) => <LiveCard key={a.id} a={a} names={names} onDone={onDone} />)}
            </Section>
          )}

          <Section title="Group activity" href={`${base}/events` as Href}>
            {featured.length === 0 && (
              <Link href={`${base}/friendly/new` as Href} asChild>
                <Pressable style={ui.card}>
                  <Text style={ui.muted}>Nothing on yet. Make a line, or tap + to host an event.</Text>
                </Pressable>
              </Link>
            )}
            {featured.slice(0, 8).map((a) =>
              a.type === 'event'
                ? <EventCard key={a.id} a={a} names={names} now={now} onDone={onDone} />
                : <FriendlyCard key={a.id} a={a} now={now} />,
            )}
          </Section>

          {SPORTS.map((s) => (
            <View key={s.key} style={{ gap: 24 }}>
              <GameRow title={s.label} href={`${base}/${s.key}` as Href} empty={`No ${s.label} games with lines this week.`} cards={gameCards(s.key)} />
              {s.key === 'americanfootball_nfl' && (
                <GameRow title="Fantasy Football" href={`${base}/fantasy` as Href} empty="No fantasy matchups. Link your Yahoo team." cards={fantasyCards} />
              )}
            </View>
          ))}

          {results.length > 0 && (
            <Section title="Recent results">
              {results.map((a) => <ResultCard key={a.id} a={a} names={names} />)}
            </Section>
          )}

          <Section title="Leaderboard" href="/leaderboard">
            <Text style={ui.muted}>This month</Text>
            {data.standings.slice(0, 3).map((s, i) => (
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
