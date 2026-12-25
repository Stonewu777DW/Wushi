import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { InstallHint } from './InstallHint';
import type { usePush } from './push';
import { SubmitButton } from './SubmitButton';
import { Text } from './Text';
import { colors, ui } from './ui';

// Phone notifications, asked for in words first: the browser's own question can be refused only once.
// A card until it is answered, then one quiet line to change your mind. Renders nothing until push is set up.
// A screen calls usePush once and places both parts: the card where it is noticed, the line at the bottom.
export function PushCard({ push, part }: { push: ReturnType<typeof usePush>; part: 'ask' | 'setting' }) {
  const { status, declined, turnOn, turnOff, decline } = push;
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => () => {
    setError(null);
    return fn().catch((e: Error) => setError(e.message));
  };
  if (status === null || status === 'unavailable') return null;

  const asking = !declined && (status === 'off' || status === 'install');
  if (asking !== (part === 'ask')) return null;

  if (asking) {
    return (
      <View style={ui.card}>
        <View style={styles.row}>
          <View style={styles.tile}><Icon name="bell-ring-outline" size={20} color={colors.accent} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', fontSize: 16 }}>Hear about it on your phone</Text>
            <Text style={ui.muted}>Only when it’s about you, or the group is waiting on you.</Text>
          </View>
        </View>
        {status === 'install' && <InstallHint />}
        <View style={styles.row}>
          {status === 'off' && <SubmitButton style={styles.button} label="Turn on" onPress={run(turnOn)} />}
          <SubmitButton style={styles.button} variant="outline" label="Not now" onPress={run(decline)} />
        </View>
        {error && <Text style={ui.error}>{error}</Text>}
      </View>
    );
  }

  return (
    <View style={{ gap: 6, marginTop: 12 }}>
      <View style={styles.row}>
        <Text style={[ui.muted, { flex: 1 }]}>
          {status === 'on' ? 'Phone notifications are on'
            : status === 'blocked' ? 'Phone notifications are blocked. Allow them for Klore in your browser or phone settings.'
            : status === 'install' ? 'Phone notifications need Klore on your home screen'
            : 'Phone notifications are off'}
        </Text>
        {status === 'on' && <SubmitButton style={styles.small} variant="outline" label="Turn off" onPress={run(turnOff)} />}
        {status === 'off' && <SubmitButton style={styles.small} variant="outline" label="Turn on" onPress={run(turnOn)} />}
      </View>
      {error && <Text style={ui.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tile: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentDim },
  button: { flex: 1, padding: 10 },
  small: { paddingVertical: 7, paddingHorizontal: 12 },
});
