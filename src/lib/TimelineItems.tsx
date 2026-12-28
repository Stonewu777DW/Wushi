// The two sizes of lore on the timeline: a big event is a full-width card, small lore sits under its day.
import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Tap } from './Card';
import { Text } from './Text';
import { formatDates, formatDay, today, votingOpen } from './klore';
import type { Shot, TimelineLore } from './lore';
import { Picture } from './LoreMedia';
import { colors } from './ui';

// Darkens the lower part of a cover so the title on it stays readable on any photo.
export const coverShade = { backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0) 30%, rgba(0,0,0,0.88) 100%)' };

const CARD = 320;

function eventStatus(l: TimelineLore) {
  if (l.starts_on > today()) return 'Coming up';
  if (l.ends_on > today()) return 'Happening now';
  if (votingOpen(l) && l.shots.length > 0) return 'Voting is open';
  return null;
}

// A mouse can't swipe, so it gets arrows.
const hasMouse = Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;

// An event's photos and videos, one at a time, with "1/26" in the corner.
function Photos({ shots, onOpen }: { shots: Shot[]; onOpen: () => void }) {
  const scroller = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const arrow = (step: number, icon: 'chevron-left' | 'chevron-right', label: string) => hasMouse && shots[index + step] && (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => scroller.current?.scrollTo({ x: (index + step) * width, animated: true })} style={{ position: 'absolute', top: CARD / 2 - 20, [step < 0 ? 'left' : 'right']: 8, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <Icon name={icon} size={26} color={colors.text} />
    </Pressable>
  );
  return (
    // data-swipe: see back.ts.
    <View {...{ dataSet: { swipe: shots.length > 1 ? 'own' : undefined } }} style={{ height: CARD }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => width > 0 && setIndex(Math.min(shots.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}
      >
        {shots.map((s, i) => (
          <Pressable key={s.id} onPress={onOpen} style={{ width, height: CARD }}>
            {/* Only the photo on show and its neighbors load. */}
            {Math.abs(i - index) < 2 && <Picture shot={s} style={{ flex: 1 }} />}
          </Pressable>
        ))}
      </ScrollView>
      <View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }, coverShade]} />
      {arrow(-1, 'chevron-left', 'Previous photo')}
      {arrow(1, 'chevron-right', 'Next photo')}
      {shots.length > 1 && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 12, right: 12, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{index + 1}/{shots.length}</Text>
        </View>
      )}
    </View>
  );
}

export function BigLore({ lore }: { lore: TimelineLore }) {
  // The cover first, then the core memories, then the rest.
  const rank = (s: Shot) => (s.id === lore.cover_id ? 0 : s.core ? 1 : 2);
  const files = lore.shots.filter((s) => s.kind !== 'words').sort((a, b) => rank(a) - rank(b));
  const status = eventStatus(lore);
  const open = () => router.push(`/lore/${lore.id}`);
  const words = (
    <View style={{ padding: 16, gap: 4 }}>
      {status && (
        <View style={{ alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 4 }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800', fontSize: 13 }}>{status}</Text>
        </View>
      )}
      <Text style={{ fontSize: 34, lineHeight: 38, fontWeight: '800', letterSpacing: -1 }}>{lore.title}</Text>
      <Text style={{ fontSize: 15 }}>{formatDates(lore)}</Text>
    </View>
  );
  if (files.length === 0) {
    return (
      <Tap onPress={open} label={`${lore.title}, ${formatDates(lore)}`} style={{ minHeight: 190, justifyContent: 'flex-end', backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.accentLine }}>{words}</Tap>
    );
  }
  return (
    <View>
      <Photos shots={files} onOpen={open} />
      {/* Swipes and taps on the title reach the photo under it. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>{words}</View>
    </View>
  );
}

const rule = { flex: 1, height: 1, backgroundColor: colors.border };

export function SmallLore({ lore }: { lore: TimelineLore }) {
  const files = lore.shots.filter((s) => s.kind !== 'words');
  const words = lore.shots.find((s) => s.kind === 'words');
  const hidden = files.length - 3;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 22, paddingBottom: 26, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={rule} />
        <Text style={{ fontSize: 17, fontWeight: '800' }}>{formatDay(lore.starts_on)}</Text>
        <View style={rule} />
      </View>
      <Tap href={`/lore/${lore.id}`} label={`${lore.title}, ${formatDay(lore.starts_on)}`} style={{ gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4 }}>{lore.title}</Text>
          {lore.caption && <Text style={{ color: colors.muted, fontSize: 15 }}>{lore.caption}</Text>}
        </View>
        {files.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[0, 1, 2].map((i) => {
              const s = files[i];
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
          </View>
        ) : words && <Text numberOfLines={4} style={{ lineHeight: 23 }}>{words.caption}</Text>}
      </Tap>
    </View>
  );
}
