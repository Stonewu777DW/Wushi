import { Image } from 'react-native';
import { DEFAULT_THEME } from './theme';
import type { Group } from './types';
import { colors } from './ui';
import { Coin } from './WuCoin';

// The group's own icon, or its coin until someone picks one.
export function GroupIcon({ group, size }: { group: Pick<Group, 'icon_url' | 'theme'>; size: number }) {
  if (!group.icon_url) return <Coin theme={{ ...DEFAULT_THEME, ...group.theme }} size={size} />;
  return <Image source={{ uri: group.icon_url }} style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: colors.raised }} />;
}
