import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Card, Tap } from './Card';
import { supabase } from './supabase';
import { Text } from './Text';
import { colors, ui } from './ui';

// A fresh recovery code. It can't be read again later, only replaced.
export function RecoveryCode({ code }: { code: string }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  return (
    <View style={{ gap: 12 }}>
      <Tap
        label="Copy recovery code"
        onPress={() => void navigator.clipboard.writeText(code).then(() => setCopied('yes'), () => setCopied('failed'))}
        style={[ui.card, { alignItems: 'center', gap: 10, paddingVertical: 22, borderColor: colors.accentLine, borderTopColor: colors.accentLine }]}
      >
        <Text selectable style={[ui.number, { fontSize: 23, textAlign: 'center' }]}>{code}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={copied === 'yes' ? 'check' : 'content-copy'} size={16} color={colors.accent} />
          <Text style={ui.link}>{copied === 'yes' ? 'Copied' : 'Copy'}</Text>
        </View>
      </Tap>
      {copied === 'failed' && <Text style={ui.error}>Copying didn't work. Take a screenshot instead.</Text>}
      <Text style={ui.muted}>Put it in your notes or take a screenshot. You won't see it again, and it works once: using it gives you a new one.</Text>
    </View>
  );
}

// The profile's line about it. Accounts from before Klore have no code until they make one here.
export function RecoveryRow() {
  const [made, setMade] = useState<string | null>();
  useFocusEffect(
    useCallback(() => {
      void supabase.rpc('recovery_code_made').then(({ data, error }) => setMade(error ? undefined : data));
    }, []),
  );
  return (
    <Card href="/recovery" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Icon name="key-variant" size={22} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700' }}>Recovery code</Text>
        <Text style={ui.muted}>
          {made === null ? "You don't have one. Without it, a forgotten password locks you out."
            : made ? `Made ${new Date(made).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Gets you back in if you forget your password'}
        </Text>
      </View>
      <Icon name="chevron-right" size={18} color={colors.muted} />
    </Card>
  );
}
