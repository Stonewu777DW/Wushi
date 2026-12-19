import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from '../../../../lib/Text';
import { supabase } from '../../../../lib/supabase';
import { KINDS, ordinal, payouts } from '../../../../lib/events';
import type { EventKind, GroupEvent } from '../../../../lib/types';
import { colors, placeholder, ui } from '../../../../lib/ui';
import { WuCoin } from '../../../../lib/WuCoin';
import { SubmitButton } from '../../../../lib/SubmitButton';

// Payout shares by place. Places past the end of the list get nothing.
const SPLITS = [
  { label: 'Top half', shares: [4, 3, 1, 0] },
  { label: 'Top 2', shares: [3, 2] },
  { label: 'Winner takes all', shares: [1] },
];

// The next 7 days as pills; the time is typed, e.g. "7pm", "7:30 pm" or "19:30".
const nextDays = () => Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + i);
  return { date: d, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) };
});

function parseTime(text: string): { h: number; m: number } | null {
  const t = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text.trim());
  if (!t) return null;
  let h = Number(t[1]);
  const m = Number(t[2] ?? 0);
  const ampm = t[3]?.toLowerCase();
  if (ampm) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ampm === 'pm' ? 12 : 0);
  }
  return h < 24 && m < 60 ? { h, m } : null;
}

export default function NewEventScreen() {
  // The Create sheet passes ?kind=golf|poker|other.
  const { id: groupId, kind: kindParam } = useLocalSearchParams<{ id: string; kind?: string }>();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<EventKind>(KINDS.find((k) => k.key === kindParam)?.key ?? 'golf');
  const [buyIn, setBuyIn] = useState('');
  const [shares, setShares] = useState(SPLITS[0].shares);
  const [days] = useState(nextDays); // computed on open, so "Today" is right even if the app stayed open overnight
  const [day, setDay] = useState(days[0].date);
  const [time, setTime] = useState('7pm');
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);

  const coins = Number(buyIn);
  const clock = parseTime(time);
  const startsAt = clock && new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock.h, clock.m);
  const valid = name.trim().length > 0 && Number.isInteger(coins) && coins > 0 && startsAt !== null;
  // Preview for a foursome, the common case.
  const preview = payouts((valid ? coins : 100) * 4, shares, 4);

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
    if (error) return setError(error.message);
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
      <TextInput style={ui.input} placeholder="Buy-in per player (WuCoins)" placeholderTextColor={placeholder} keyboardType="number-pad" value={buyIn} onChangeText={setBuyIn} />

      <Text style={{ fontWeight: '700' }}>When</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {days.map((d) => (
          <Pressable key={d.label} onPress={() => setDay(d.date)} style={[ui.pill, d.date === day && ui.pillActive]}>
            <Text style={d.date === day ? ui.pillActiveText : undefined}>{d.label}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput style={ui.input} placeholder="Time, e.g. 7pm or 19:30" placeholderTextColor={placeholder} maxLength={8} value={time} onChangeText={setTime} />
      {!clock && <Text style={ui.error}>Enter a time like 7pm, 7:30 pm or 19:30.</Text>}
      <TextInput style={ui.input} placeholder="Location (optional)" placeholderTextColor={placeholder} maxLength={80} value={location} onChangeText={setLocation} />

      {kind === 'poker' ? (
        <Text style={ui.muted}>Everyone enters their final chip count and the pot is split in proportion to chips.</Text>
      ) : (
        <>
          <Text style={{ fontWeight: '700' }}>Payout</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SPLITS.map((s) => (
              <Pressable key={s.label} onPress={() => setShares(s.shares)} style={[ui.pill, s.shares === shares && ui.pillActive]}>
                <Text style={s.shares === shares ? ui.pillActiveText : undefined}>{s.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={ui.muted}>
            {kind === 'golf' ? 'Ranked by net score (score minus handicap).' : 'You rank the players when it’s over.'} With 4 players at{' '}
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
