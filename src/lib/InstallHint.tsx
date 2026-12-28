import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import { colors, ui } from './ui';

// Chrome/Android fires this event when the site can be installed; it isn't in the TS DOM types.
type InstallPromptEvent = Event & { prompt: () => Promise<void> };

// Tells web visitors how to put Klore on their home screen. Hidden once it runs installed.
export function InstallHint() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const installed = Platform.OS !== 'web' || window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;

  useEffect(() => {
    if (installed) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, [installed]);

  if (installed) return null;

  if (prompt) {
    return (
      <Pressable style={ui.button} onPress={() => prompt.prompt().then(() => setPrompt(null))}>
        <Text style={ui.buttonText}>Install Klore on this phone</Text>
      </Pressable>
    );
  }

  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (!ios && !/Android/.test(navigator.userAgent)) return null; // a computer has no home screen
  const steps: { icon: keyof typeof Icon.glyphMap; text: string }[] = ios
    ? [
        { icon: 'export-variant', text: 'In Safari, tap Share' },
        { icon: 'plus-box-outline', text: 'Tap "Add to Home Screen"' },
        { icon: 'login', text: 'Open Klore from there and sign in once more' }, // Safari logins don't carry over
      ]
    : [
        { icon: 'dots-vertical', text: 'Open the browser menu' },
        { icon: 'cellphone-arrow-down', text: 'Tap "Install app" or "Add to Home screen"' },
      ];
  return (
    <View style={ui.card}>
      <Text style={{ fontWeight: '700' }}>Put Klore on your home screen</Text>
      {steps.map((s) => (
        <View key={s.icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name={s.icon} size={18} color={colors.muted} />
          <Text style={[ui.muted, { flex: 1 }]}>{s.text}</Text>
        </View>
      ))}
    </View>
  );
}
