import { Image, View } from 'react-native';
import { Text } from './Text';
import { colors } from './ui';

export function Avatar({ url, name, size = 40, ring }: { url: string | null; name: string; size?: number; ring?: string }) {
  const style = { width: size, height: size, borderRadius: size / 2, borderWidth: ring ? 2 : 0, borderColor: ring };
  if (url) return <Image source={{ uri: url }} style={style} />;
  return (
    <View style={[style, { backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: colors.accent, fontSize: size / 2.2, fontWeight: '800' }}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

// Overlapping faces for who's in, with a +N tile past max. Each face gets a black ring so the overlap reads.
export function AvatarStack({ people, size = 26, max = 4 }: { people: { name: string; url: string | null }[]; size?: number; max?: number }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <View style={{ flexDirection: 'row' }}>
      {shown.map((p, i) => (
        <View key={i} style={{ marginLeft: i ? -size * 0.3 : 0 }}>
          <Avatar url={p.url} name={p.name} size={size} ring={colors.bg} />
        </View>
      ))}
      {extra > 0 && (
        <View style={{ marginLeft: -size * 0.3, width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: colors.bg, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: size * 0.38, fontWeight: '700' }}>+{extra}</Text>
        </View>
      )}
    </View>
  );
}
