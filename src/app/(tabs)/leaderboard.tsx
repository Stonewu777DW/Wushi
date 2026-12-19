import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Text } from '../../lib/Text';
import { supabase } from '../../lib/supabase';
import { Avatar } from '../../lib/Avatar';
import { useActiveGroup } from '../../lib/activeGroup';
import { awardLabel, fetchAwards, fetchStandings, type Period } from '../../lib/leaderboard';
import type { Award, FantasyTeam, Standing } from '../../lib/types';
import { record } from '../../lib/YahooFantasy';
import { colors, ui } from '../../lib/ui';
import { WuCoin } from '../../lib/WuCoin';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'Balance' },
];

export default function LeaderboardScreen() {
  const { group } = useActiveGroup();
  const [period, setPeriod] = useState<Period>('month');
  const [standings, setStandings] = useState<Standing[] | null>(null);
  const [teams, setTeams] = useState<Map<string, FantasyTeam>>(new Map());
  const [awards, setAwards] = useState<Award[]>([]);
  const [error, setError] = useState<string | null>(null);
  const groupId = group?.id;

  const load = useCallback(() => {
    if (!groupId) return;
    Promise.all([fetchStandings(groupId, period), fetchAwards(groupId)])
      .then(async ([rows, a]) => {
        setStandings(rows);
        setAwards(a);
        setError(null);
        const { data } = await supabase.from('fantasy_teams').select('*').in('user_id', rows.map((r) => r.user_id));
        setTeams(new Map((data ?? []).map((t: FantasyTeam) => [t.user_id, t])));
      })
      .catch((e: Error) => setError(e.message));
  }, [groupId, period]);
  useFocusEffect(load);

  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join a group to see its leaderboard.</Text></View>;

  const nameOf = new Map((standings ?? []).map((s) => [s.user_id, s.name]));
  const trophies = (userId: string) => {
    const mine = awards.filter((a) => a.user_id === userId);
    const years = mine.filter((a) => a.kind === 'year').length;
    const months = mine.length - years;
    return `${'🏆'.repeat(years)}${months ? ` 🏅${months}` : ''}`.trim();
  };

  return (
    <View style={ui.screen}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {PERIODS.map((p) => (
          <Pressable key={p.key} onPress={() => setPeriod(p.key)} style={[ui.pill, period === p.key && ui.pillActive]}>
            <Text style={period === p.key ? ui.pillActiveText : undefined}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      {period !== 'all' && <Text style={ui.muted}>Net WuCoins won on bets settled this {period}.</Text>}
      {error && <Text style={ui.error}>{error}</Text>}
      {!standings && !error && <ActivityIndicator color={colors.accent} />}
      <FlatList
        data={standings ?? []}
        keyExtractor={(s) => s.user_id}
        renderItem={({ item, index }) => (
          <View style={[ui.row, { alignItems: 'center' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Text style={ui.muted}>{index + 1}.</Text>
              <Avatar url={item.avatar_url} name={item.name} size={32} />
              <View style={{ flexShrink: 1 }}>
                <Text>{item.name}</Text>
                {teams.has(item.user_id) && (
                  <Text style={ui.muted}>{teams.get(item.user_id)!.team_name} · {record(teams.get(item.user_id)!)}</Text>
                )}
              </View>
              <Text>{trophies(item.user_id)}</Text>
            </View>
            <WuCoin amount={item.balance} size={18} signed={period !== 'all'} />
          </View>
        )}
        ListFooterComponent={
          awards.length > 0 ? (
            <View style={{ marginTop: 24, gap: 4 }}>
              <Text style={ui.title}>Hall of fame</Text>
              {awards.map((a) => (
                <View key={`${a.kind}-${a.period_start}-${a.user_id}`} style={ui.row}>
                  <Text style={a.kind === 'year' ? { fontWeight: '700' } : undefined}>
                    {a.kind === 'year' ? '🏆' : '🏅'} {awardLabel(a)}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text>{nameOf.get(a.user_id)}</Text>
                    <WuCoin amount={a.net} size={16} signed />
                  </View>
                </View>
              ))}
            </View>
          ) : undefined
        }
      />
    </View>
  );
}
