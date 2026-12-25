import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { colors, ui } from './ui';

// The top of every account screen: the timeline's line running down to today, because that is where you come in.
// line is the color to draw it in, for an invite in another group's accent.
export function LoreHeader({ title, line = colors.accentLine, children }: { title: string; line?: string; children?: ReactNode }) {
  const today = new Date();
  return (
    <View style={{ flexDirection: 'row', gap: 18, marginTop: -16, marginBottom: 12 }}>
      <View style={{ width: 44, alignItems: 'center' }}>
        <View style={{ width: 2, height: 84, backgroundColor: line, marginBottom: 8 }} />
        <Text style={[ui.number, { fontSize: 26, lineHeight: 28 }]}>{today.getDate()}</Text>
        <Text style={[ui.muted, { fontWeight: '600' }]}>{today.toLocaleDateString('en-US', { month: 'short' })}</Text>
        <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: line, marginTop: 8 }} />
      </View>
      <View style={{ flex: 1, paddingTop: 88, gap: 6 }}>
        <Text accessibilityRole="header" style={[ui.title, { fontSize: 32, lineHeight: 36 }]}>{title}</Text>
        {children}
      </View>
    </View>
  );
}
