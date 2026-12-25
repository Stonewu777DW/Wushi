import { View } from 'react-native';
import { Text } from './Text';
import { Avatar } from './Avatar';
import { WuCoin } from './WuCoin';
import type { Standing } from './types';
import { colors, ui } from './ui';

const PLACES = [
  { medal: colors.accent, wash: colors.accentDim, height: 70, avatar: 64 },
  { medal: colors.silver, wash: `${colors.silver}33`, height: 48, avatar: 52 },
  { medal: colors.bronze, wash: `${colors.bronze}33`, height: 34, avatar: 52 },
];

// Top three on steps, winner in the middle. signed shows scores as +/- (period standings).
export function Podium({ top, signed, compact = false }: { top: Standing[]; signed: boolean; compact?: boolean }) {
  const order = [1, 0, 2].filter((i) => i < top.length);
  const scale = compact ? 0.75 : 1;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      {order.map((i) => {
        const s = top[i];
        const p = PLACES[i];
        return (
          <View key={s.user_id} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <Avatar url={s.avatar_url} name={s.name} size={p.avatar * scale} ring={p.medal} />
            <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 15 }}>{s.name}</Text>
            <WuCoin amount={s.balance} size={compact ? 14 : 16} signed={signed} />
            <View
              style={{
                alignSelf: 'stretch',
                height: p.height * scale,
                borderTopLeftRadius: 10,
                borderTopRightRadius: 10,
                borderTopWidth: 2,
                borderColor: p.medal,
                backgroundImage: `linear-gradient(180deg, ${p.wash} 0%, rgba(0, 0, 0, 0) 100%)`,
                alignItems: 'center',
                paddingTop: 4,
              }}
            >
              <Text style={[ui.number, { color: p.medal, fontSize: (i === 0 ? 26 : 20) * scale }]}>{i + 1}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
