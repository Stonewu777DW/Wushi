import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from '../../../../lib/Text';
import { supabase } from '../../../../lib/supabase';
import { KINDS, ordinal, payouts } from '../../../../lib/events';
import type { EventKind, GroupEvent } from '../../../../lib/types';
import { colors, placeholder, ui } from '../../../../lib/ui';
import { useCoinName } from '../../../../lib/coinName';
import { WuCoin } from '../../../../lib/WuCoin';
import { SubmitButton } from '../../../../lib/SubmitButton';
import { parseTime } from '../../../../lib/dateInput';
import { DayPicker } from '../../../../lib/DayPicker';

// Payout shares by place, typed as "4/3/1". Places past the end of the list get nothing.
const SPLITS = [
  { label: 'Top half', shares: '4/3/1' },
  { label: 'Top 2', shares: '3/2' },
  { label: 'Winner takes all', shares: '1' },
];
const parseShares = (text: string) => {
  const parts = text.split('/').map((x) => Number(x.trim()));
  return parts.every((n) => Number.isInteger(n) && n >= 0) && parts[0] > 0 ? parts : null;
};

export default function NewEventScreen() {
  const coin = useCoinName();
  // The Create sheet passes ?kind=golf|poker|other.
  const { id: groupId, kind: kindParam } = useLocalSearchParams<{ id: string; kind?: string }>();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<EventKind>(KINDS.find((k) => k.key === kindParam)?.key ?? 'golf');
  const [buyIn, setBuyIn] = useState('');
  const [split, setSplit] = useState(SPLITS[0].shares);
  const [day, setDay] = useState<Date | null>(new Date());
  const [time, setTime] = useState('7pm');
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);

  const coins = Number(buyIn);
  const clock = parseTime(time);
  const shares = kind === 'poker' ? [1] : parseShares(split);
  const startsAt = clock && day && new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock.h, clock.m);
  const valid = name.trim().length > 0 && Number.isInteger(coins) && coins > 0 && !!startsAt && shares !== null;
  // Preview for a foursome, the common case.
  const preview = payouts((valid ? coins : 100) * 4, shares ?? [1], 4);

  async function create() {
    setError(null);
    const { data, error } = await supabase
      .rpc('create_event', {
        g: groupId,
        event_name: name.trim(),
        event_type: kind,
        buy_in_amount: coins,
        shares: kind === 'poker' ? null : shares,
        event_starts_at: startsAt!.toISOString(),
        event_location: location.trim() || null,
      })
      .single<GroupEvent>();
    if (error) return setError(coin.fixError(error.message));
    router.replace(`/group/${groupId}/events/${data.id}`);
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {KINDS.map((k) => (
          <Pressable key={k.key} onPress={() => setKind(k.key)} style={[ui.pill, kind === k.key && ui.pillActive]}>
            <Text style={kind === k.key ? ui.pillActiveText : undefined}>{k.label}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput style={ui.input} placeholder="Name, e.g. Saturday at Pebble" placeholderTextColor={placeholder} maxLength={60} value={name} onChangeText={setName} />
      <TextInput style={ui.input} placeholder={`Buy-in per player (${coin.many})`} placeholderTextColor={placeholder} keyboardType="number-pad" value={buyIn} onChangeText={setBuyIn} />

      <Text style={{ fontWeight: '700' }}>When</Text>
      <DayPicker onChange={setDay} />
      <TextInput style={ui.input} placeholder="Time, e.g. 7pm or 19:30" placeholderTextColor={placeholder} maxLength={8} value={time} onChangeText={setTime} />
      {!clock && <Text style={ui.error}>Enter a time like 7pm, 7:30 pm or 19:30.</Text>}
      <TextInput style={ui.input} placeholder="Location (optional)" placeholderTextColor={placeholder} maxLength={80} value={location} onChangeText={setLocation} />

      {kind === 'poker' ? (
        <Text style={ui.muted}>Enter chip counts at the end. Pot splits by chips.</Text>
      ) : (
        <>
          <Text style={{ fontWeight: '700' }}>Payout</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SPLITS.map((s) => (
              <Pressable key={s.label} onPress={() => setSplit(s.shares)} style={[ui.pill, s.shares === split && ui.pillActive]}>
                <Text style={s.shares === split ? ui.pillActiveText : undefined}>{s.label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput style={ui.input} placeholder="Or type shares, e.g. 5/3/2" placeholderTextColor={placeholder} maxLength={30} value={split} onChangeText={setSplit} />
          {!shares && <Text style={ui.error}>Type whole numbers like 5/3/2, first place above 0.</Text>}
          <Text style={ui.muted}>
            {kind === 'golf' ? 'Lowest net score wins.' : 'You rank everyone at the end.'} With 4 players at{' '}
            {valid ? coins : 100} each:
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {preview.map((amount, i) => (
              <View key={i} style={[ui.card, { flex: 1, alignItems: 'center', gap: 4 }]}>
                <Text style={ui.muted}>{ordinal(i + 1)}</Text>
                <WuCoin amount={amount} size={16} />
              </View>
            ))}
          </View>
        </>
      )}

      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Create" disabled={!valid} onPress={create} />
    </ScrollView>
  );
}
