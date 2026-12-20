import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, type Href } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '../../lib/Text';
import { supabase } from '../../lib/supabase';
import { Card, Section, Tap } from '../../lib/Card';
import { Podium } from '../../lib/Podium';
import { TeamBadge } from '../../lib/TeamBadge';
import { nickname } from '../../lib/teams';
import { useActiveGroup } from '../../lib/activeGroup';
import { useSession } from '../../lib/session';
import { GroupForms } from '../../lib/GroupForms';
import { InstallHint } from '../../lib/InstallHint';
import { fetchActivities, type Activity } from '../../lib/activity';
import { ActionCard, BracketCard, EventCard, FriendlyCard, LiveCard, ResultCard, recentResults, useNow, type Names } from '../../lib/ActivityCards';
import { fetchStandings } from '../../lib/leaderboard';
import { SPORTS } from '../../lib/sports';
import { Pager, type Page } from '../../lib/Pager';
import type { FantasyMatchup, Game, Standing } from '../../lib/types';
import { colors, kinds, ui } from '../../lib/ui';
import { WuCoin } from '../../lib/WuCoin';

type HomeGame = Pick<Game, 'id' | 'sport' | 'home_team' | 'away_team' | 'commence_time' | 'game_lines'>;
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
      .select('id, sport, home_team, away_team, commence_time, game_lines(market, outcome, point, price)')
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

const gameTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

type GameCard = { id: string; top: string; bottom: string; at: string; prices?: [number?, number?] };

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

// One league's tab on Home: the next games, each team with its moneyline, then a link to every line.
function GamesPage({ cards, href, more, kind }: { cards: GameCard[]; href: Href; more: string; kind: 'sports' | 'fantasy' }) {
  return (
    <View style={{ gap: 10 }}>
      {cards.map((c) => (
        <Card key={c.id} href={href} style={{ gap: 10 }}>
          <Text style={[ui.muted, { fontSize: 13 }]}>{gameTime(c.at)}</Text>
          {[c.top, c.bottom].map((name, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TeamBadge name={name} size={28} />
              <Text numberOfLines={1} style={{ fontWeight: '700', flex: 1 }}>{kind === 'sports' ? nickname(name) : name}</Text>
              {c.prices?.[i] !== undefined && <Text style={[ui.number, { fontSize: 15 }]}>{signed(c.prices[i]!)}</Text>}
            </View>
          ))}
        </Card>
      ))}
      <Tap href={href} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <Text style={ui.link}>{more}</Text>
        <Ionicons name="chevron-forward" size={15} color={colors.accent} />
      </Tap>
    </View>
  );
}

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

// The first thing on Home: your stack, where you stand this month and how the month is going.
// Rises in once on load (skipped with reduce motion) and opens the leaderboard.
function Hero({ balance, standings, me }: { balance: number; standings: Standing[]; me: string }) {
  const rank = standings.findIndex((s) => s.user_id === me) + 1;
  const month = standings.find((s) => s.user_id === me)?.balance ?? 0;
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return enter.setValue(1);
      Animated.timing(enter, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    });
  }, [enter]);
  return (
    <Animated.View style={{ opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
      <Tap href="/leaderboard" style={styles.hero} label="Your WuCoins and rank">
        <View style={styles.heroChip}><WuCoin size={132} /></View>
        <Text style={[ui.muted, { fontWeight: '600' }]}>Your stack</Text>
        <Text style={[ui.number, styles.heroBalance]}>{balance.toLocaleString()}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <View style={[styles.stat, { backgroundColor: month < 0 ? colors.dangerDim : colors.accentDim }]}>
            <Text style={[ui.number, { fontSize: 14, color: month < 0 ? colors.danger : colors.accent }]}>
              {month > 0 ? '+' : ''}{month.toLocaleString()}
            </Text>
            <Text style={{ fontSize: 14, color: colors.muted }}>this month</Text>
          </View>
          {rank > 0 && (
            <View style={[styles.stat, { backgroundColor: colors.raised }]}>
              <Ionicons name="trophy" size={14} color={colors.accent} />
              <Text style={[ui.number, { fontSize: 14 }]}>{ordinal(rank)}</Text>
              <Text style={{ fontSize: 14, color: colors.muted }}>of {standings.length}</Text>
            </View>
          )}
        </View>
      </Tap>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 22,
    padding: 20,
    paddingTop: 18,
    gap: 2,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 204, 0, 0.35)',
    backgroundColor: colors.surface,
    backgroundImage: 'radial-gradient(circle at 92% 8%, rgba(255, 204, 0, 0.30) 0%, rgba(255, 204, 0, 0.06) 45%, rgba(0, 0, 0, 0) 70%), linear-gradient(180deg, #1a1a1a 0%, #0c0c0c 100%)',
    boxShadow: '0 10px 40px rgba(255, 204, 0, 0.10)',
  },
  heroChip: { position: 'absolute', right: -26, top: -22, transform: [{ rotate: '-14deg' }], opacity: 0.95 },
  heroBalance: { fontSize: 52, letterSpacing: -2, lineHeight: 58 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
});

export default function HomeScreen() {
  const { group, balance, loading, reload: reloadGroups } = useActiveGroup();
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
  const gameCards = (sport: string): GameCard[] =>
    (data?.games ?? [])
      .filter((g) => g.sport === sport)
      .slice(0, 6)
      .map((g) => {
        const ml = (side: string) => g.game_lines.find((l) => l.market === 'h2h' && l.outcome === side)?.price;
        return { id: g.id, top: g.away_team, bottom: g.home_team, at: g.commence_time, prices: [ml('away'), ml('home')] };
      });
  const fantasyCards = (data?.matchups ?? []).slice(0, 6).map((m) => ({ id: m.id, top: m.team1_name, bottom: m.team2_name, at: m.starts_at }));

  // Featured first, then one tab per league with games this week, then fantasy once someone has linked a team.
  const pages: Page[] = data ? [
    {
      key: 'featured',
      label: 'Featured',
      render: () => (
        <View style={{ gap: 24 }}>
          <View style={{ gap: 10 }}>
            {featured.length === 0 && (
              <Card href={`${base}/friendly/new` as Href}>
                <Text style={ui.muted}>Nothing on yet. Make a line, or tap + to host an event.</Text>
              </Card>
            )}
            {featured.slice(0, 8).map((a) =>
              a.type === 'event' ? <EventCard key={a.id} a={a} names={names} now={now} onDone={onDone} />
              : a.type === 'bracket' ? <BracketCard key={a.id} a={a} names={names} now={now} />
              : <FriendlyCard key={a.id} a={a} now={now} />,
            )}
            <View style={{ flexDirection: 'row', gap: 18 }}>
              <Tap href={`${base}/events` as Href} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="calendar" size={15} color={kinds.event.color} />
                <Text style={ui.link}>All events</Text>
              </Tap>
              <Tap href={`${base}/brackets` as Href} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="git-network" size={15} color={kinds.bracket.color} />
                <Text style={ui.link}>All brackets</Text>
              </Tap>
            </View>
          </View>

          {results.length > 0 && (
            <Section title="Recent results">
              {results.map((a) => <ResultCard key={a.id} a={a} names={names} />)}
            </Section>
          )}

          <Section title="Leaderboard this month" href="/leaderboard">
            <Card href="/leaderboard" style={{ paddingTop: 18 }}>
              <Podium top={data.standings.slice(0, 3)} signed compact />
            </Card>
          </Section>
        </View>
      ),
    },
    ...SPORTS.map((s) => ({ ...s, cards: gameCards(s.key) }))
      .filter((s) => s.cards.length > 0)
      .map((s) => ({
        key: s.key,
        label: s.label,
        render: () => <GamesPage cards={s.cards} href={`${base}/${s.key}` as Href} more={`All ${s.label} lines`} kind="sports" />,
      })),
    ...(fantasyCards.length > 0
      ? [{ key: 'fantasy', label: 'Fantasy', render: () => <GamesPage cards={fantasyCards} href={`${base}/fantasy` as Href} more="All fantasy matchups" kind="fantasy" /> }]
      : []),
  ] : [];

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, gap: 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
    >
      {error && (
        <Card onPress={refresh}>
          <Text style={ui.error}>{error}</Text>
          <Text style={ui.link}>Tap to retry</Text>
        </Card>
      )}
      {!data && !error && <ActivityIndicator color={colors.accent} />}

      {data && (
        <>
          <Hero balance={balance} standings={data.standings} me={me} />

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

          <Pager pages={pages} initial="featured" />
        </>
      )}
    </ScrollView>
  );
}
