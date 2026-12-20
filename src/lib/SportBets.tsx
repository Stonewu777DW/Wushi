import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { fetchBettable, GameList, useBetSlip, type Bettable } from './GameCard';
import { useSession } from './session';
import { Text } from './Text';
import { colors, ui } from './ui';

// One league's games this week as tap-to-open cards, betting through the slip. Your bets are in My Bets.
export function SportBets({ groupId, sport, label }: { groupId: string; sport: string; label: string }) {
  const { session } = useSession();
  const me = session!.user.id;
  const [data, setData] = useState<Bettable | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchBettable(groupId, me, sport).then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  }, [groupId, me, sport]);
  useFocusEffect(load);
  const slip = useBetSlip(groupId, load);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 16 + slip.bottomPad }}>
        {error && <Text style={ui.error}>{error}</Text>}
        {data && data.games.length === 0 && <Text style={ui.muted}>No {label} games with lines in the next 7 days.</Text>}
        {data && <GameList games={data.games} staked={data.staked} picked={slip.picked} onPick={slip.setPick} />}
      </ScrollView>
      {slip.overlay}
    </View>
  );
}
