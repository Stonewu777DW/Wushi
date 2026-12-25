// The two sizes of lore on the timeline: a big event is a full-width card, small lore hangs on the line.
import { View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Tap } from './Card';
import { Text } from './Text';
import { formatDate, formatDates, today, votingOpen } from './klore';
import type { TimelineLore } from './lore';
import { FireButton, Picture } from './LoreMedia';
import { colors, ui } from './ui';

const RAIL = 72; // the column with dates and the line

// Darkens the lower part of a cover so the title on it stays readable on any photo.
export const coverShade = { backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0) 30%, rgba(0,0,0,0.88) 100%)' };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function eventStatus(l: TimelineLore) {
  if (l.starts_on > today()) return 'Coming up';
  if (l.ends_on > today()) return 'Happening now';
  if (votingOpen(l) && l.total[0].count > 0) return 'Voting is open';
  return null;
}

export function BigLore({ lore }: { lore: TimelineLore }) {
  const photo = lore.cover ?? lore.shots.find((s) => s.kind !== 'words');
  const status = eventStatus(lore);
  const kept = lore.core[0].count;
  const total = lore.total[0].count;
  const count = kept ? plural(kept, 'core memory', 'core memories') : total ? plural(total, 'memory', 'memories') : 'no memories yet';
  const words = (
    <View style={{ padding: 16, gap: 4 }}>
      {status && (
        <View style={{ alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 4 }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800', fontSize: 13 }}>{status}</Text>
        </View>
      )}
      <Text style={{ fontSize: 34, lineHeight: 38, fontWeight: '800', letterSpacing: -1 }}>{lore.title}</Text>
      <Text style={{ fontSize: 15 }}>{formatDates(lore)}, {count}</Text>
    </View>
  );
  return (
    <Tap href={`/lore/${lore.id}`} label={`${lore.title}, ${formatDates(lore)}`}>
      {photo ? (
        <Picture shot={photo} style={{ height: 320 }}>
          <View style={[{ flex: 1, justifyContent: 'flex-end' }, coverShade]}>{words}</View>
        </Picture>
      ) : (
        <View style={{ minHeight: 190, justifyContent: 'flex-end', backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.accentLine }}>{words}</View>
      )}
    </Tap>
  );
}

const line = { width: 2, backgroundColor: colors.accentLine };

export function SmallLore({ lore, me, moment, first }: { lore: TimelineLore; me: string; moment: boolean; first: boolean }) {
  const shots = lore.shots.filter((s) => s.kind !== 'words');
  const words = lore.shots.find((s) => s.kind === 'words');
  const hidden = lore.total[0].count - lore.shots.length;
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: RAIL, alignItems: 'center' }}>
        <View style={[line, { height: 14 }, first && { opacity: 0 }]} />
        <Text style={[ui.number, { fontSize: 24, lineHeight: 28 }]}>{Number(lore.starts_on.slice(8))}</Text>
        <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>{formatDate(lore.starts_on, { month: 'short' })}</Text>
        <View style={[line, { flex: 1 }]} />
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingTop: 14, paddingRight: 16, paddingBottom: 26, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tap href={`/lore/${lore.id}`} style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4 }}>{lore.title}</Text>
            {lore.caption && <Text style={{ color: colors.muted, fontSize: 15 }}>{lore.caption}</Text>}
            {moment && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
                <Icon name="trophy-variant" size={15} color={colors.accent} />
                <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 14 }}>Moment of the month</Text>
              </View>
            )}
          </Tap>
          <FireButton key={lore.fires.map((f) => f.user_id).join()} lore={lore} me={me} fires={lore.fires} />
        </View>
        {shots.length > 0 ? (
          <Tap href={`/lore/${lore.id}`} label={`Photos of ${lore.title}`} style={{ flexDirection: 'row', gap: 6 }}>
            {[0, 1, 2].map((i) => {
              const s = shots[i];
              if (!s) return <View key={i} style={{ flex: 1 }} />;
              return (
                <Picture key={s.id} shot={s} style={{ flex: 1, aspectRatio: 1, borderRadius: 8 }}>
                  {i === 2 && hidden > 0 && (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' }}>
                      <Text style={{ fontWeight: '800', fontSize: 18 }}>+{hidden}</Text>
                    </View>
                  )}
                </Picture>
              );
            })}
          </Tap>
        ) : words && (
          <Tap href={`/lore/${lore.id}`}><Text numberOfLines={4} style={{ lineHeight: 23 }}>{words.caption}</Text></Tap>
        )}
      </View>
    </View>
  );
}
