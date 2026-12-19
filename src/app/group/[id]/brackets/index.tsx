import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Text } from '../../../../lib/Text';
import { useSession } from '../../../../lib/session';
import { supabase } from '../../../../lib/supabase';
import { memberNames } from '../../../../lib/events';
import { fromBracket, type Activity, type BracketRow } from '../../../../lib/activity';
import { bracketStatus, useNow } from '../../../../lib/ActivityCards';
import { AvatarStack } from '../../../../lib/Avatar';
import { Card, KindIcon, Tap } from '../../../../lib/Card';
import { colors, kinds, ui } from '../../../../lib/ui';
import { WuCoin } from '../../../../lib/WuCoin';

export default function BracketsScreen() {
  const { id: groupId } = useLocalSearchParams<{ id: string }>();
  const me = useSession().session!.user.id;
  const now = useNow();
  const [rows, setRows] = useState<Activity[] | null>(null);
  const [names, setNames] = useState(new Map<string, string>());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    supabase
      .from('brackets')
      .select('*, bracket_players(user_id, picks_submitted_at, payout)')
      .eq('group_id', groupId)
      .order('picks_deadline', { ascending: false })
      .returns<BracketRow[]>()
      .then(({ data, error }) => {
        setError(error?.message ?? null);
        const order = { upcoming: 0, live: 1, awaiting_result: 1, completed: 2, cancelled: 3 };
        setRows((data ?? []).map((b) => fromBracket(b, me)).sort((a, b) => order[a.status] - order[b.status]));
      });
    memberNames(groupId).then((n) => setNames(n.set(me, 'You')));
  }, [groupId, me]);
  useFocusEffect(load);

  return (
    <View style={ui.screen}>
      <Tap href={`/group/${groupId}/brackets/new` as Href} style={ui.button}>
        <Text style={ui.buttonText}>New bracket</Text>
      </Tap>
      {error && <Text style={ui.error}>{error}</Text>}
      <FlatList
        data={rows ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ gap: 10 }}
        ListEmptyComponent={rows ? <Text style={ui.muted}>No brackets yet. Start one: pizza places, a pool tournament, anything with 4, 8 or 16 entrants.</Text> : error ? undefined : <ActivityIndicator color={colors.accent} />}
        renderItem={({ item: a }) => (
          <Card kind="bracket" href={a.deepLink as Href}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <KindIcon kind="bracket" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', fontSize: 16 }}>{a.title}</Text>
                <Text style={{ color: a.status === 'upcoming' || a.status === 'live' ? kinds.bracket.color : colors.muted, fontWeight: '700', fontSize: 13 }}>
                  {bracketStatus(a, now)}
                </Text>
              </View>
              <WuCoin amount={(a.buyIn ?? 0) * a.participantIds.length} size={18} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <AvatarStack people={a.participantIds.map((id) => ({ name: names.get(id) ?? '?', url: null }))} />
              <Text style={ui.muted} numberOfLines={1}>
                {a.participantIds.length} in · buy-in {a.buyIn}
                {a.actionLabel ? ` · ${a.actionLabel}` : a.result === 'won' ? ' · You won' : ''}
              </Text>
            </View>
          </Card>
        )}
      />
    </View>
  );
}
