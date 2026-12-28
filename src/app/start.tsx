import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tap } from '../lib/Card';
import { InstallHint } from '../lib/InstallHint';
import { LoreHeader, LoreStop } from '../lib/LoreHeader';
import { Text } from '../lib/Text';
import { colors, ui } from '../lib/ui';

// Made up, to show what a timeline holds before there is one.
const EXAMPLES = [
  { day: '12', month: 'Jul', title: 'Beach trip', line: '10 core memories' },
  { day: '3', month: 'Mar', title: '“I know a shortcut”', line: 'Two hours later' },
];

// The first screen for anyone signed out. Sign up and sign in are their own screens behind it.
export default function StartScreen() {
  const { top } = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ flexGrow: 1, padding: 16, paddingTop: 16 + top, gap: 12 }}>
      <View>
        <LoreHeader title="Klore">
          <Text style={{ color: colors.muted, fontSize: 18, lineHeight: 25 }}>Trips, dumb quotes and small moments, on one timeline your friends keep together.</Text>
        </LoreHeader>
        {EXAMPLES.map((e, i) => (
          <View key={e.title} style={{ opacity: 0.6 - i * 0.25 }}>
            <LoreStop top={e.day} bottom={e.month}>
              <Text style={{ fontSize: 18, fontWeight: '700' }}>{e.title}</Text>
              <Text style={ui.muted}>{e.line}</Text>
            </LoreStop>
          </View>
        ))}
      </View>
      <View style={{ marginTop: 'auto', gap: 12, paddingBottom: 16 }}>
        <Tap href="/sign-up" style={ui.button}><Text style={ui.buttonText}>Create account</Text></Tap>
        <Tap href="/sign-in" style={ui.buttonOutline}><Text style={ui.buttonOutlineText}>Sign in</Text></Tap>
        <InstallHint />
      </View>
    </ScrollView>
  );
}
