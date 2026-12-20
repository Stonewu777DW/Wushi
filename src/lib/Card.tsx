// Building blocks shared by every screen: a pressable card with tap feedback, a titled section,
// and the icon tile that tells each kind of activity apart.
import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Link, router, type Href } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import type { ActivityType } from './activity';
import { colors, kinds, ui } from './ui';

type IconName = keyof typeof Icon.glyphMap;

// Pressable that sinks slightly while held, so every tap visibly lands. With href it navigates.
export function Tap({ href, onPress, disabled, style, children, label }: {
  href?: Href;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole={href ? 'link' : 'button'}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={href ? () => router.push(href) : onPress}
      style={({ pressed }) => [style, pressed && { transform: [{ scale: 0.98 }], opacity: 0.85 }]}
    >
      {children}
    </Pressable>
  );
}

// A card: ui.card, plus an optional kind edge on the left and tap feedback when it opens something.
export function Card({ kind, href, onPress, style, children }: {
  kind?: ActivityType | 'bracket';
  href?: Href;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const box = [ui.card, kind && { borderLeftWidth: 3, borderLeftColor: kinds[kind].color }, style];
  if (!href && !onPress) return <View style={box}>{children}</View>;
  return <Tap href={href} onPress={onPress} style={box}>{children}</Tap>;
}

export function Section({ title, href, children }: { title: string; href?: Href; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={ui.heading}>{title}</Text>
        {href && <Link href={href} style={ui.link}>See all</Link>}
      </View>
      {children}
    </View>
  );
}

const KIND_ICONS: Record<ActivityType | 'bracket', IconName> = {
  friendly: 'handshake',
  event: 'calendar',
  sports: 'scoreboard',
  fantasy: 'football-helmet',
  bracket: 'tournament',
};

// Rounded tile with the kind's icon on a tint of its colour. icon overrides the default (e.g. golf, poker).
export function KindIcon({ kind, icon, size = 34 }: { kind: ActivityType | 'bracket'; icon?: IconName; size?: number }) {
  const color = kinds[kind].color;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center', backgroundColor: `${color}22` }}>
      <Icon name={icon ?? KIND_ICONS[kind]} size={size * 0.55} color={color} />
    </View>
  );
}
