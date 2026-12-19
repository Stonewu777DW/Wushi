// The bracket drawn as columns, one per round, scrolling sideways. Used for picking, for showing someone's
// picks against the real results, and for the results themselves.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './Text';
import { participants, points, roundCount, roundMatches, roundName, type Winners } from './brackets';
import { colors, kinds } from './ui';

const ROW = 30;
const MATCH_GAP = 14;
const COLUMN = 122; // three rounds (8 entrants) fit a phone; 16 scrolls sideways

export function BracketView({ entrants, slots, results, highlight, onPick }: {
  entrants: string[]; // seed order
  slots: Winners; // decides who meets in later rounds and which entrant is marked as the winner
  results?: Winners; // when given, each marked winner is checked against it (right or wrong)
  highlight?: number; // match to outline, e.g. the next result to enter
  onPick?: (match: number, seed: number) => void; // makes entrants tappable
}) {
  const size = entrants.length;
  const height = (size / 2) * (ROW * 2 + MATCH_GAP);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {Array.from({ length: roundCount(size) }, (_, i) => i + 1).map((round) => (
        <View key={round} style={{ width: COLUMN }}>
          <Text style={styles.roundName}>{roundName(size, round)}</Text>
          <Text style={styles.roundPts}>{points(round)} {points(round) === 1 ? 'pt' : 'pts'} each</Text>
          <View style={{ height, justifyContent: 'space-around' }}>
            {roundMatches(size, round).map((m) => (
              <View key={m} style={[styles.match, highlight === m && styles.highlight]}>
                {participants(size, m, slots).map((seed, i) => {
                  const chosen = seed !== undefined && slots[m - 1] === seed;
                  const actual = results?.[m - 1];
                  const right = chosen && actual !== undefined && actual === seed;
                  const wrong = chosen && actual !== undefined && actual !== seed;
                  return (
                    <Pressable
                      key={i}
                      disabled={!onPick || seed === undefined}
                      onPress={() => seed !== undefined && onPick?.(m, seed)}
                      style={({ pressed }) => [
                        styles.row,
                        i === 0 && styles.divider,
                        chosen && !wrong && styles.chosen,
                        wrong && styles.wrong,
                        pressed && { opacity: 0.6 },
                      ]}
                    >
                      <Text style={styles.seed}>{seed ?? ''}</Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.name,
                          seed === undefined && { color: colors.muted },
                          chosen && !wrong && { color: colors.accent, fontWeight: '800' },
                          wrong && { color: colors.danger, textDecorationLine: 'line-through' },
                        ]}
                      >
                        {seed === undefined ? 'TBD' : entrants[seed - 1]}
                      </Text>
                      {right && <Ionicons name="checkmark-circle" size={15} color={colors.accent} />}
                      {wrong && <Ionicons name="close-circle" size={15} color={colors.danger} />}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  roundName: { fontWeight: '800', fontSize: 13, color: kinds.bracket.color },
  roundPts: { fontSize: 12, color: colors.muted, marginBottom: 6 },
  match: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.surface, overflow: 'hidden' },
  highlight: { borderColor: colors.accent, boxShadow: '0 0 14px rgba(255, 204, 0, 0.25)' },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  divider: { borderBottomWidth: 1, borderColor: colors.border },
  chosen: { backgroundColor: colors.accentDim },
  wrong: { backgroundColor: colors.dangerDim },
  seed: { width: 16, fontSize: 11, color: colors.muted, fontVariant: ['tabular-nums'] },
  name: { flex: 1, fontSize: 14 },
});
