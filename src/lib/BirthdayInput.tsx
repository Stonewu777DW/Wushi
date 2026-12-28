import { useRef } from 'react';
import { TextInput, View, type TextInputInstance } from 'react-native';
import { Text } from './Text';
import { colors, placeholder, ui } from './ui';

// Month and day, with the slash already there. The value is "7/14", or empty.
export function BirthdayInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const dayBox = useRef<TextInputInstance>(null);
  const [month = '', day = ''] = value.split('/');
  const set = (m: string, d: string) => onChange(m || d ? `${m}/${d}` : '');
  const digits = (text: string) => text.replace(/\D/g, '');
  const box = { placeholderTextColor: placeholder, inputMode: 'numeric', maxLength: 2, style: [ui.input, { width: 84, textAlign: 'center' }] } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <TextInput {...box} accessibilityLabel="Birthday month" placeholder="Month" value={month}
        onChangeText={(text) => {
          const m = digits(text);
          set(m, day);
          if (m.length > month.length && /^(\d\d|[2-9])$/.test(m)) dayBox.current?.focus(); // no month can go on from here
        }} />
      <Text style={{ fontSize: 20, color: colors.muted }}>/</Text>
      <TextInput {...box} ref={dayBox} accessibilityLabel="Birthday day" placeholder="Day" value={day} onChangeText={(text) => set(month, digits(text))} />
    </View>
  );
}
