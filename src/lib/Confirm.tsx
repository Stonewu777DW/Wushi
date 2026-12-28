import { useState } from 'react';
import { View } from 'react-native';
import { Tap } from './Card';
import { SubmitButton } from './SubmitButton';
import { Text } from './Text';
import { ui } from './ui';

// An action that asks first, in place. onConfirm returns what went wrong, or null. Without onConfirm it only explains
// why it can't be done now.
export function Confirm({ label, question, action, danger = false, onConfirm }: {
  label: string;
  question: string;
  action?: string;
  danger?: boolean;
  onConfirm?: () => Promise<string | null>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return <Tap onPress={() => setOpen(true)} style={{ paddingVertical: 10 }}><Text style={danger ? [ui.error, { fontWeight: '600' }] : ui.link}>{label}</Text></Tap>;
  }
  return (
    <View style={[ui.card, { gap: 12 }]}>
      <Text>{question}</Text>
      {error && <Text style={ui.error}>{error}</Text>}
      {onConfirm && (
        <SubmitButton label={action ?? label} variant={danger ? 'danger' : 'primary'} onPress={async () => {
          const problem = await onConfirm();
          setError(problem);
          if (!problem) setOpen(false);
        }} />
      )}
      <Tap onPress={() => { setOpen(false); setError(null); }} style={{ alignItems: 'center', paddingVertical: 6 }}>
        <Text style={ui.muted}>{onConfirm ? 'Cancel' : 'OK'}</Text>
      </Tap>
    </View>
  );
}
