import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { colors, ui } from './ui';

const VARIANTS = {
  primary: { box: ui.button, text: ui.buttonText, spinner: colors.onAccent },
  outline: { box: ui.buttonOutline, text: ui.buttonOutlineText, spinner: colors.accent },
  danger: { box: [ui.buttonOutline, { borderColor: colors.danger }], text: [ui.buttonOutlineText, { color: colors.danger }], spinner: colors.danger },
};

// A button for anything that writes to Supabase. It ignores taps while its onPress is running,
// so a double tap can't submit twice, and shows a spinner meanwhile.
export function SubmitButton({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
  style,
}: {
  label: string;
  onPress: () => Promise<unknown>;
  disabled?: boolean;
  variant?: keyof typeof VARIANTS;
  style?: StyleProp<ViewStyle>;
}) {
  const running = useRef(false); // a ref, because two taps can land before a re-render
  const [busy, setBusy] = useState(false);
  const v = VARIANTS[variant];

  async function press() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await onPress();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={press}
      style={({ pressed }) => [v.box, pressed && { transform: [{ scale: 0.97 }] }, (disabled || busy) && { opacity: 0.4 }, style]}
    >
      {busy ? <ActivityIndicator color={v.spinner} /> : <Text style={v.text}>{label}</Text>}
    </Pressable>
  );
}
