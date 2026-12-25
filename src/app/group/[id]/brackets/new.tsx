import { useCoinName } from '../../../../lib/coinName';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from '../../../../lib/Text';
import { supabase } from '../../../../lib/supabase';
import type { Bracket } from '../../../../lib/types';
import { parseTime } from '../../../../lib/dateInput';
import { DayPicker } from '../../../../lib/DayPicker';
import { colors, placeholder, ui } from '../../../../lib/ui';
import { SubmitButton } from '../../../../lib/SubmitButton';

const SIZES = [4, 8, 16] as const;

export default function NewBracketScreen() {
  const coin = useCoinName();
  const { id: groupId } = useLocalSearchParams<{ id: string }>();
  const [title, setTitle] = useState('');
  const [size, setSize] = useState<number>(8);
  const [entrants, setEntrants] = useState<string[]>(Array(16).fill('')); // keeps names when the size changes
  const [buyIn, setBuyIn] = useState('');
  const [day, setDay] = useState<Date | null>(() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); return d; });
  const [time, setTime] = useState('7pm');
  const [error, setError] = useState<string | null>(null);

  const names = entrants.slice(0, size).map((n) => n.trim());
  const coins = Number(buyIn);
  const clock = parseTime(time);
  const deadline = clock && day && new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock.h, clock.m);
  const dupes = new Set(names.map((n) => n.toLowerCase())).size !== size;
  const valid = title.trim().length > 0 && names.every((n) => n.length > 0) && !dupes && Number.isInteger(coins) && coins > 0 && !!deadline;

  async function create() {
    setError(null);
    const { data, error } = await supabase
      .rpc('create_bracket', { g: groupId, bracket_title: title.trim(), bracket_entrants: names, buy_in_amount: coins, deadline: deadline!.toISOString() })
      .single<Bracket>();
    if (error) return setError(coin.fixError(error.message));
    router.replace(`/group/${groupId}/brackets/${data.id}`);
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <TextInput style={ui.input} placeholder="Title, e.g. Best pizza in town" placeholderTextColor={placeholder} maxLength={60} value={title} onChangeText={setTitle} />
      <TextInput style={ui.input} placeholder={`Buy-in per player (${coin.many})`} placeholderTextColor={placeholder} keyboardType="number-pad" value={buyIn} onChangeText={setBuyIn} />

      <Text style={{ fontWeight: '700' }}>Entrants</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {SIZES.map((s) => (
          <Pressable key={s} onPress={() => setSize(s)} style={[ui.pill, size === s && ui.pillActive]}>
            <Text style={size === s ? ui.pillActiveText : undefined}>{s}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={ui.muted}>1 plays 2, 3 plays 4, and so on.</Text>
      {names.map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={[ui.muted, ui.number, { width: 22, textAlign: 'right' }]}>{i + 1}</Text>
          <TextInput
            style={[ui.input, { flex: 1, padding: 10 }]}
            placeholder={`Entrant ${i + 1}`}
            placeholderTextColor={placeholder}
            maxLength={30}
            value={entrants[i]}
            onChangeText={(v) => setEntrants(entrants.map((n, j) => (j === i ? v : n)))}
          />
        </View>
      ))}
      {dupes && names.every((n) => n.length > 0) && <Text style={ui.error}>Entrant names must be different.</Text>}

      <Text style={{ fontWeight: '700' }}>Picks lock</Text>
      <DayPicker initial={1} onChange={setDay} />
      <TextInput style={ui.input} placeholder="Time, e.g. 7pm or 19:30" placeholderTextColor={placeholder} maxLength={8} value={time} onChangeText={setTime} />
      {!clock && <Text style={ui.error}>Enter a time like 7pm, 7:30 pm or 19:30.</Text>}
      <Text style={ui.muted}>
        Picks stay hidden till they lock. Most points takes the pot.
      </Text>

      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Create bracket" disabled={!valid} onPress={create} />
    </ScrollView>
  );
}
