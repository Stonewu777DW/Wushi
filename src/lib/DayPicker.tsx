import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Text } from './Text';
import { nextDays, parseDate } from './dateInput';
import { placeholder, ui } from './ui';

// Quick picks for the next 7 days, or type any date. Reports null while the typed date is invalid.
export function DayPicker({ initial = 0, onChange }: { initial?: number; onChange: (day: Date | null) => void }) {
  const [days] = useState(nextDays); // computed on open, so "Today" is right even if the app stayed open overnight
  const [day, setDay] = useState<Date | null>(days[initial].date);
  const [typed, setTyped] = useState('');

  function pick(d: Date | null) {
    setDay(d);
    onChange(d);
  }

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {days.map((d) => {
          const on = !typed && d.date === day;
          return (
            <Pressable key={d.label} onPress={() => { setTyped(''); pick(d.date); }} style={[ui.pill, on && ui.pillActive]}>
              <Text style={on ? ui.pillActiveText : undefined}>{d.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput style={ui.input} placeholder="Or type a date, e.g. 12/31" placeholderTextColor={placeholder} maxLength={10} value={typed}
        onChangeText={(t) => { setTyped(t); pick(t ? parseDate(t) : days[initial].date); }} />
      {typed !== '' && !day && <Text style={ui.error}>Type a date like 12/31.</Text>}
    </>
  );
}
