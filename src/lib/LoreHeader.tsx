import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { colors, ui } from './ui';

const LINE = 2;

// One stop on the timeline's line: a two-row date on the left, content on the right, the line running on below.
export function LoreStop({ top, bottom, line = colors.accentLine, children }: { top: string; bottom: string; line?: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 18 }}>
      <View style={{ width: 44, alignItems: 'center' }}>
        <Text style={[ui.number, { fontSize: top.length > 2 ? 19 : 26, lineHeight: 28 }]}>{top}</Text>
        <Text style={[ui.muted, { fontWeight: '600' }]}>{bottom}</Text>
        <View style={{ width: LINE, flex: 1, minHeight: 12, backgroundColor: line, marginVertical: 8 }} />
      </View>
      <View style={{ flex: 1, gap: 6, paddingBottom: 20 }}>{children}</View>
    </View>
  );
}

// The top of every account screen: the timeline's line running down to today, because that is where you come in.
// line is the color to draw it in, for an invite in another group's accent.
export function LoreHeader({ title, line = colors.accentLine, children }: { title: string; line?: string; children?: ReactNode }) {
  const today = new Date();
  return (
    <View style={{ marginTop: -16 }}>
      <View style={{ width: LINE, height: 60, backgroundColor: line, marginLeft: 22 - LINE / 2, marginBottom: 8 }} />
      <LoreStop top={String(today.getDate())} bottom={today.toLocaleDateString('en-US', { month: 'short' })} line={line}>
        <Text accessibilityRole="header" style={[ui.title, { fontSize: 32, lineHeight: 36, marginTop: -3 }]}>{title}</Text>
        {children}
      </LoreStop>
    </View>
  );
}
