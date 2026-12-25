// A group's look: stored in groups.theme, chosen from sets so every combination stays readable.
import { Platform } from 'react-native';

export const ACCENTS = {
  plain: '#f5f5f5',
  yellow: '#ffcc00',
  orange: '#ff9f43',
  red: '#ff6b6b',
  pink: '#ff7ab8',
  purple: '#b794ff',
  blue: '#5ab0ff',
  teal: '#3fd6c6',
  green: '#4ade80',
  lime: '#c3f53c',
} as const;
export type Accent = keyof typeof ACCENTS;

export const COIN_STYLES = ['classic', 'ring', 'solid'] as const;
export type CoinStyle = (typeof COIN_STYLES)[number];

export type GroupTheme = {
  accent: Accent;
  coinName: string; // singular: "WuCoin"
  coinText: string; // up to 3 characters on the chip; '' shows a dot
  coinStyle: CoinStyle;
};

// Every new group starts here. A group's stored theme holds only what it changed.
export const DEFAULT_THEME: GroupTheme = { accent: 'plain', coinName: 'Coin', coinText: '', coinStyle: 'classic' };

// ui.ts colors point at these CSS variables, so one call recolors every screen at once.
export function applyAccent(accent: Accent) {
  if (Platform.OS !== 'web') return;
  const hex = ACCENTS[accent];
  const root = document.documentElement.style;
  root.setProperty('--accent', hex);
  root.setProperty('--accent-dim', `${hex}24`);
  root.setProperty('--accent-line', `${hex}80`);
}
