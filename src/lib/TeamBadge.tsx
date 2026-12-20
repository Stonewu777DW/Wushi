import { useState } from 'react';
import { Image, View } from 'react-native';
import { Text } from './Text';
import { logoUrl, team } from './teams';
import { colors } from './ui';

// Team logo when we know one (pass sport), else a team-colour disc with the short code.
// A light ring keeps dark team colours visible on black. A logo that fails to load falls back to the disc.
export function TeamBadge({ name, sport, size = 30 }: { name: string; sport?: string; size?: number }) {
  const { code, color } = team(name);
  const logo = sport ? logoUrl(name, sport) : null;
  const [failed, setFailed] = useState(false);
  if (logo && !failed) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
        <Image source={{ uri: logo }} onError={() => setFailed(true)} style={{ width: size * 0.78, height: size * 0.78 }} accessibilityLabel={name} />
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.22)' }}>
      <Text style={{ color: '#fff', fontSize: size * (code.length > 2 ? 0.3 : 0.36), fontWeight: '900', letterSpacing: -0.3 }}>{code}</Text>
    </View>
  );
}
