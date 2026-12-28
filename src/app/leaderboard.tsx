import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from '../lib/Text';
import { supabase } from '../lib/supabase';
import { Avatar } from '../lib/Avatar';
import { useActiveGroup } from '../lib/activeGroup';
import { useCoinName } from '../lib/coinName';
import { awardLabel, fetchAwards, fetchStandings, monthLeft, placeOf, type Period } from '../lib/leaderboard';
import { fetchNames } from '../lib/members';
import type { Award, FantasyTeam, Standing } from '../lib/types';
import { record } from '../lib/YahooFantasy';
import { colors, ui } from '../lib/ui';
import { WuCoin } from '../lib/WuCoin';
import { Card, Section, Tap } from '../lib/Card';
import { Podium } from '../lib/Podium';
import { useSession } from '../lib/session';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'Balance' },
];

type Board = { period: Period; standings: Standing[]; awards: Award[]; teams: Map<string, FantasyTeam>; names: Map<string, string> };

async function fetchBoard(groupId: string, period: Period): Promise<Board> {
  const [standings, awards, names] = await Promise.all([fetchStandings(groupId, period), fetchAwards(groupId), fetchNames(groupId)]);
  const { data, error } = await supabase.from('fantasy_teams').select('*').in('user_id', standings.map((s) => s.user_id)).returns<FantasyTeam[]>();
  if (error) throw error;
  return { period, standings, awards, names, teams: new Map(data.map((t) => [t.user_id, t])) };
}

export default function LeaderboardScreen() {
  const { group } = useActiveGroup();
  const me = useSession().session!.user.id;
  const coin = useCoinName();
  const [period, setPeriod] = useState<Period>('month');
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groupId = group?.id;

  const load = useCallback(() => {
    if (!groupId) return;
    let current = true; // a slow answer for the period you just left must not replace this one
    fetchBoard(groupId, period).then(
      (b) => {
        if (!current) return;
        setBoard(b);
        setError(null);
      },
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [groupId, period]);
  useFocusEffect(load);

  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join a group to see its leaderboard.</Text></View>;

  const shown = board?.period === period ? board : null;
  const signed = period !== 'all';
  const started = shown !== null && (!signed || shown.standings.some((s) => s.balance !== 0));

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {PERIODS.map((p) => (
          <Tap key={p.key} onPress={() => setPeriod(p.key)} style={[ui.pill, period === p.key && ui.pillActive]}>
            <Text style={period === p.key ? ui.pillActiveText : undefined}>{p.label}</Text>
          </Tap>
        ))}
      </View>
      <Text style={ui.muted}>
        {period === 'all' ? `Everyone’s ${coin.many} right now.` : `${coin.many} won minus lost.${period === 'month' ? ` ${monthLeft()}.` : ''}`}
      </Text>
      {error && (
        <Card onPress={load}>
          <Text style={ui.error}>Couldn’t load the leaderboard: {error}</Text>
          <Text style={ui.link}>Try again</Text>
        </Card>
      )}
      {!shown && !error && <ActivityIndicator color={colors.accent} />}
      {shown && !started && (
        <Card>
          <Text style={{ fontWeight: '700' }}>The top spot is open</Text>
          <Text style={ui.muted}>No bets have settled this {period}.</Text>
        </Card>
      )}
      {shown && started && (
        <Card style={{ paddingTop: 20 }}>
          <Podium top={shown.standings.slice(0, 3)} signed={signed} />
        </Card>
      )}
      {shown && (
        <View>
          {shown.standings.map((s) => (
            <Row key={s.user_id} s={s} place={started ? placeOf(shown.standings, s.user_id) : null} mine={s.user_id === me} signed={signed} awards={shown.awards} team={shown.teams.get(s.user_id)} />
          ))}
        </View>
      )}
      {shown && shown.awards.length > 0 && (
        <View style={{ marginTop: 14 }}>
          <Section title="Past winners">
            <View>
              {shown.awards.map((a) => (
                <View key={`${a.kind}-${a.period_start}-${a.user_id}`} style={styles.row}>
                  <Icon name={a.kind === 'year' ? 'trophy' : 'crown'} size={20} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700' }}>{shown.names.get(a.user_id)}</Text>
                    <Text style={[ui.muted, { fontSize: 13 }]}>{awardLabel(a)}</Text>
                  </View>
                  <WuCoin amount={a.net} size={16} signed />
                </View>
              ))}
            </View>
          </Section>
        </View>
      )}
    </ScrollView>
  );
}

// place is null while nobody has scored: everyone would be 1st.
function Row({ s, place, mine, signed, awards, team }: { s: Standing; place: number | null; mine: boolean; signed: boolean; awards: Award[]; team?: FantasyTeam }) {
  const won = awards.filter((a) => a.user_id === s.user_id);
  const years = won.filter((a) => a.kind === 'year').length;
  return (
    <View style={[styles.row, mine && styles.me]}>
      <Text style={[ui.number, { color: colors.muted, width: 22 }]}>{place ?? ''}</Text>
      <Avatar url={s.avatar_url} name={s.name} size={36} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>{s.name}</Text>
          <Wins icon="trophy" n={years} label="yearly wins" />
          <Wins icon="crown" n={won.length - years} label="monthly wins" />
        </View>
        {team && <Text numberOfLines={1} style={[ui.muted, { fontSize: 13 }]}>{team.team_name}, {record(team)}</Text>}
      </View>
      <WuCoin amount={s.balance} size={18} signed={signed} />
    </View>
  );
}

function Wins({ icon, n, label }: { icon: 'trophy' | 'crown'; n: number; label: string }) {
  if (n === 0) return null;
  return (
    <View accessibilityLabel={`${n} ${label}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Icon name={icon} size={15} color={colors.accent} />
      {n > 1 && <Text style={[ui.number, { fontSize: 13, color: colors.accent }]}>{n}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderColor: colors.border },
  // Your own row stands out so you can find yourself at a glance.
  me: { backgroundColor: colors.accentDim, borderRadius: 10, borderBottomWidth: 0 },
});
