import { View } from 'react-native';
import { Text } from './Text';
import { team } from './teams';

// Team-colour disc with the team's short code. A light inner ring keeps dark team colours visible on black.
export function TeamBadge({ name, size = 30 }: { name: string; size?: number }) {
  const { code, color } = team(name);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.22)' }}>
      <Text style={{ color: '#fff', fontSize: size * (code.length > 2 ? 0.3 : 0.36), fontWeight: '900', letterSpacing: -0.3 }}>{code}</Text>
    </View>
  );
}
