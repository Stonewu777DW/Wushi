import { Image, View } from 'react-native';
import { Text } from './Text';
import { ACCENTS, DEFAULT_THEME } from './theme';
import type { Group } from './types';
import { colors } from './ui';

export const groupAccent = (g: Pick<Group, 'theme'>) => ACCENTS[g.theme.accent ?? DEFAULT_THEME.accent];

// A group's icon, or its initial in its own accent (not the active group's, so groups tell apart in a list).
export function GroupBadge({ group, size = 48 }: { group: Pick<Group, 'name' | 'theme' | 'icon_url'>; size?: number }) {
  const box = { width: size, height: size, borderRadius: size * 0.28 };
  if (group.icon_url) return <Image source={{ uri: group.icon_url }} style={box} />;
  return (
    <View style={[box, { backgroundColor: groupAccent(group), alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: colors.onAccent, fontSize: size * 0.5, fontWeight: '800' }}>{group.name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}
