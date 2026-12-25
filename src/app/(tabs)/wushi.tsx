import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect, type Href } from 'expo-router';
import { Text } from '../../lib/Text';
import { supabase } from '../../lib/supabase';
import { Card, Section, Tap } from '../../lib/Card';
import { fetchBettable, GameList, useBetSlip, type Bettable } from '../../lib/GameCard';
import { useActiveGroup } from '../../lib/activeGroup';
import { useSession } from '../../lib/session';
import { GroupForms } from '../../lib/GroupForms';
import { InstallHint } from '../../lib/InstallHint';
import { fetchActivities, type Activity } from '../../lib/activity';
import { BracketCard, EventCard, LiveCard, ResultCard, recentResults, useNow, type Names } from '../../lib/ActivityCards';
import { fetchAwards, fetchStandings } from '../../lib/leaderboard';
import { SPORTS } from '../../lib/sports';
import { Pager } from '../../lib/Pager';
import type { Award, Group, Standing } from '../../lib/types';
import { colors, ui } from '../../lib/ui';
import { FantasyCard, FriendBetCard, GameLinks, Hero, LeaderboardCard, NeedsYou, type HomeMatchup, type People } from '../../lib/WushiSections';

// How many of each show here before "See all".
const FRIEND_BETS = 5;
const GAMES = 3;
const LINES = 4;

type WushiData = {
  activities: Activity[];
  bettable: Bettable;
  matchups: HomeMatchup[];
  fantasyLinked: boolean; // someone in the group has linked a team
  standings: Standing[]; // every member, ranked this month; also the name lookup
  awards: Award[];
};

const leagueOf = (teamKey: string) => teamKey.split('.t.')[0];

// Upcoming fantasy matchups in the leagues this group's members have linked.
async function fetchFantasy(memberIds: string[]): Promise<Pick<WushiData, 'matchups' | 'fantasyLinked'>> {
  const teams = await supabase.from('fantasy_teams').select('team_key').in('user_id', memberIds);
  if (teams.error) throw teams.error;
  const leagues = [...new Set((teams.data ?? []).map((t) => leagueOf(t.team_key as string)))];
  if (leagues.length === 0) return { matchups: [], fantasyLinked: false };
  const { data, error } = await supabase
    .from('fantasy_matchups')
    .select('id, starts_at, team1_name, team2_name')
    .in('league_key', leagues)
    .eq('completed', false)
    .order('starts_at')
    .limit(4)
    .returns<HomeMatchup[]>();
  if (error) throw error;
  return { matchups: data, fantasyLinked: true };
}

async function fetchWushi(groupId: string, me: string): Promise<WushiData> {
  const [activities, bettable, standings, awards] = await Promise.all([
    fetchActivities(groupId, me),
    fetchBettable(groupId, me),
    fetchStandings(groupId, 'month'),
    fetchAwards(groupId),
  ]);
  return { activities, bettable, standings, awards, ...(await fetchFantasy(standings.map((s) => s.user_id))) };
}

export default function WushiScreen() {
  const { group, loading } = useActiveGroup();
  if (loading) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;
  if (!group) {
    return (
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text style={ui.title}>Welcome to Klore</Text>
        <Text style={ui.muted}>Start a group, or join with a code.</Text>
        <GroupForms />
        <InstallHint />
      </ScrollView>
    );
  }
  // Keyed by group, so switching never shows the last group's bets or slip.
  return <GroupWushi key={group.id} group={group} />;
}

function GroupWushi({ group }: { group: Group }) {
  const { balance, reload: reloadGroups } = useActiveGroup();
  const me = useSession().session!.user.id; // tabs are only mounted when signed in
  const now = useNow();
  const [data, setData] = useState<WushiData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await fetchWushi(group.id, me));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [group.id, me]);
  useFocusEffect(useCallback(() => void load(), [load]));

  // After joining, starting or ending a game: reload, and the balance too (buy-ins move coins).
  const onDone = useCallback(() => {
    void load();
    void reloadGroups();
  }, [load, reloadGroups]);
  const slip = useBetSlip(group.id, () => void load());

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 28, paddingBottom: 32 + slip.bottomPad }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      >
        {error && (
          <Card onPress={refresh}>
            <Text style={ui.error}>Couldn’t load Wushi: {error}</Text>
            <Text style={ui.link}>Try again</Text>
          </Card>
        )}
        {!data && !error && <ActivityIndicator color={colors.accent} />}
        {data && <Sections data={data} balance={balance} base={`/group/${group.id}`} me={me} now={now} slip={slip} onDone={onDone} />}
      </ScrollView>
      {slip.overlay}
    </View>
  );
}

function Sections({ data, balance, base, me, now, slip, onDone }: {
  data: WushiData;
  balance: number;
  base: string;
  me: string;
  now: number;
  slip: ReturnType<typeof useBetSlip>;
  onDone: () => void;
}) {
  const { activities, bettable, standings, awards } = data;
  const people: People = new Map(standings.map((s) => [s.user_id, { name: s.name, url: s.avatar_url }]));
  const names: Names = new Map(standings.map((s) => [s.user_id, s.user_id === me ? 'You' : s.name]));

  // Friend bets first here too. What needs you is not repeated below, except a live game.
  const needs = activities.filter((a) => a.requiresAction).sort((a, b) => Number(b.type === 'friendly') - Number(a.type === 'friendly'));
  const rest = activities.filter((a) => a.featured && !a.requiresAction);
  const friendBets = rest.filter((a) => a.type === 'friendly');
  const live = activities.filter((a) => a.type === 'event' && a.status === 'live');
  // Upcoming ones anyone can join; after that, only the ones you are in.
  const games = rest.filter((a) => (a.type === 'event' || a.type === 'bracket') && (a.status === 'upcoming' || (a.userRole !== 'none' && !live.includes(a))));
  const lastFriendBet = recentResults(activities.filter((a) => a.type === 'friendly'), 1);
  const lastGame = recentResults(activities.filter((a) => a.type === 'event' || a.type === 'bracket'), 1);
  const lastMonth = awards.filter((a) => a.kind === 'month');

  const leagues = SPORTS.map((s) => ({ ...s, games: bettable.games.filter((g) => g.sport === s.key) })).filter((s) => s.games.length > 0);

  return (
    <>
      <Hero balance={balance} standings={standings} activities={activities} me={me} />

      {needs.length > 0 && (
        <Section title="Needs you">
          <NeedsYou items={needs} onDone={onDone} />
        </Section>
      )}

      <Section title="Friend bets" href={`${base}/friendly` as Href}>
        {friendBets.slice(0, FRIEND_BETS).map((a) => <FriendBetCard key={a.id} a={a} people={people} me={me} now={now} />)}
        {friendBets.length === 0 && <Text style={ui.muted}>Nothing open. What will your friends get wrong next?</Text>}
        <Tap href={`${base}/friendly/new` as Href} style={friendBets.length === 0 ? ui.button : ui.buttonOutline}>
          <Text style={friendBets.length === 0 ? ui.buttonText : ui.buttonOutlineText}>Make a bet</Text>
        </Tap>
        {lastFriendBet.map((a) => <ResultCard key={a.id} a={a} names={names} />)}
      </Section>

      <Section title="Leaderboard" href="/leaderboard">
        <LeaderboardCard standings={standings} lastWinners={lastMonth.filter((a) => a.period_start === lastMonth[0].period_start)} me={me} />
      </Section>

      <Section title="Games">
        {live.map((a) => <LiveCard key={a.id} a={a} names={names} onDone={onDone} />)}
        {games.slice(0, GAMES).map((a) =>
          a.type === 'event' ? <EventCard key={a.id} a={a} names={names} now={now} onDone={onDone} /> : <BracketCard key={a.id} a={a} names={names} now={now} />,
        )}
        {lastGame.map((a) => <ResultCard key={a.id} a={a} names={names} />)}
        <GameLinks base={base} />
      </Section>

      <Section title="Fantasy" href={`${base}/fantasy` as Href}>
        <FantasyCard matchups={data.matchups} linked={data.fantasyLinked} href={`${base}/fantasy` as Href} />
      </Section>

      <Section title="Sports lines">
        {leagues.length === 0 && <Text style={ui.muted}>No games with lines this week.</Text>}
        {leagues.length > 0 && (
          <Pager
            pages={leagues.map((l) => ({
              key: l.key,
              label: l.label,
              render: () => (
                <View style={{ gap: 12 }}>
                  <GameList games={l.games.slice(0, LINES)} staked={bettable.staked} picked={slip.picked} onPick={slip.toggle} />
                  {l.games.length > LINES && (
                    <Tap href={`${base}/${l.key}` as Href} style={ui.buttonOutline}>
                      <Text style={ui.buttonOutlineText}>All {l.games.length} {l.label} games</Text>
                    </Tap>
                  )}
                </View>
              ),
            }))}
          />
        )}
      </Section>
    </>
  );
}
