import { Platform, StyleSheet } from 'react-native';
import { DarkTheme, type Theme } from 'expo-router';
import type { ActivityType } from './activity';
import { ACCENTS, DEFAULT_THEME } from './theme';

// The accent is each group's own color. On web (how Klore ships) it is a CSS variable set by applyAccent, so static
// styles follow the active group. Native has no CSS variables: there it stays the default accent for now.
const fallback = ACCENTS[DEFAULT_THEME.accent];
const accentVar = (name: string, native: string) => (Platform.OS === 'web' ? `var(--${name}, ${native})` : native);

// Klore palette: black and grays, plus the group's accent. Use these instead of hex values in screens.
export const colors = {
  bg: '#000000',
  surface: '#131313', // cards, inputs, list rows
  raised: '#1c1c1c', // top of a card's gradient, pressed rows, avatar fill
  border: '#262626',
  edge: '#333333', // a card's top edge: catches the light so cards read as lifted
  text: '#f5f5f5',
  muted: '#8a8a8a',
  accent: accentVar('accent', fallback), // primary buttons, highlights, active states, gains
  accentDim: accentVar('accent-dim', `${fallback}24`), // wash behind accent text
  accentLine: accentVar('accent-line', `${fallback}80`), // the timeline's line, soft borders
  onAccent: '#000000', // text on top of accent
  danger: '#ff5c5c', // errors, losses, live
  dangerDim: 'rgba(255, 92, 92, 0.14)',
  silver: '#c9ced6', // podium 2nd
  bronze: '#d08a4e', // podium 3rd
};

// One colour + icon per kind of activity, so a card says what it is before it is read.
// Kept to a thin edge and an icon tile (dim); the accent stays the app's only loud colour.
export const kinds: Record<ActivityType | 'bracket', { color: string; dim: string; label: string }> = {
  friendly: { color: colors.accent, dim: colors.accentDim, label: 'Friendly' },
  event: { color: '#ff9f43', dim: '#ff9f4322', label: 'Event' },
  sports: { color: '#5ab0ff', dim: '#5ab0ff22', label: 'Sports' },
  fantasy: { color: '#4ade80', dim: '#4ade8022', label: 'Fantasy' },
  bracket: { color: '#a78bfa', dim: '#a78bfa22', label: 'Bracket' },
};

// Header, screen background and back button colors for the navigation stack.
export const navTheme: Theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: colors.accent, background: colors.bg, card: colors.bg, text: colors.text, border: colors.border },
};

// Import Text from src/lib/Text (not react-native): it defaults to colors.text.
export const ui = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  // Section headings on long screens (Home, notifications).
  heading: { color: colors.text, fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  muted: { color: colors.muted, fontSize: 14 },
  // Coin amounts, scores, ranks: figures line up in columns.
  number: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  link: { color: colors.accent, fontWeight: '600' },
  input: { backgroundColor: colors.surface, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, fontSize: 16 },
  button: { backgroundColor: colors.accent, borderRadius: 10, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.onAccent, fontWeight: '800', fontSize: 16 },
  // Secondary action next to a primary button.
  buttonOutline: { borderWidth: 1, borderColor: colors.accent, borderRadius: 10, padding: 14, alignItems: 'center' },
  buttonOutlineText: { color: colors.accent, fontWeight: '700', fontSize: 16 },
  // A soft top-lit gradient and a lighter top edge give every card a little depth on pure black.
  card: {
    backgroundColor: colors.surface,
    backgroundImage: `linear-gradient(180deg, ${colors.raised} 0%, ${colors.surface} 70%)`,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopColor: colors.edge,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border },
  error: { color: colors.danger },
  // Toggle/filter pills (e.g. leaderboard period). Use ui.pillActiveText on the active pill.
  pill: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  pillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  pillActiveText: { color: colors.onAccent, fontWeight: '800' },
});

// Pass as placeholderTextColor on every TextInput.
export const placeholder = colors.muted;
