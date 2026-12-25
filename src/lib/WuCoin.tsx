import { View } from 'react-native';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { Text } from './Text';
import { useGroupTheme } from './activeGroup';
import { ACCENTS, type GroupTheme } from './theme';
import { colors, ui } from './ui';

// The group's coin, drawn from its theme: a poker chip in the group's accent with its text in the middle.
export function Coin({ theme, size }: { theme: GroupTheme; size: number }) {
  const accent = ACCENTS[theme.accent];
  const solid = theme.coinStyle === 'solid';
  const base = solid ? accent : '#0a0a0a';
  const ink = solid ? '#0a0a0a' : accent;
  const text = theme.coinText.slice(0, 3);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx={50} cy={50} r={48} fill={base} stroke={accent} strokeWidth={3} />
      {/* Eight edge spots: a dashed ring whose dash and gap split the circle evenly. */}
      {theme.coinStyle !== 'ring' && <Circle cx={50} cy={50} r={41} fill="none" stroke={ink} strokeWidth={11} strokeDasharray={`${(Math.PI * 82) / 16}`} />}
      <Circle cx={50} cy={50} r={31} fill={base} stroke={ink} strokeWidth={3} />
      {text ? (
        <SvgText x={50} y={50} dy="0.36em" textAnchor="middle" fill={ink} fontSize={text.length > 2 ? 22 : 30} fontWeight="800" fontFamily="Inter, Helvetica, Arial, sans-serif">{text}</SvgText>
      ) : (
        <Circle cx={50} cy={50} r={8} fill={ink} />
      )}
    </Svg>
  );
}

// Coins in the active group. Without amount it renders just the coin.
// signed shows a + on gains, tinted with the accent; losses go red.
export function WuCoin({ amount, size = 20, signed = false }: { amount?: number; size?: number; signed?: boolean }) {
  const chip = <Coin theme={useGroupTheme()} size={size} />;
  if (amount === undefined) return chip;
  const color = !signed || amount === 0 ? colors.text : amount > 0 ? colors.accent : colors.danger;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.3 }}>
      {chip}
      <Text style={[ui.number, { fontSize: size * 0.8, color }]}>{signed && amount > 0 ? '+' : ''}{amount.toLocaleString()}</Text>
    </View>
  );
}
