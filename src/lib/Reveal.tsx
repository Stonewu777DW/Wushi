// The reveal: a big event's core memories, one by one, each developing out of the dark like a photo.
// The event page renders <FirstReveal lore={lore} /> last in its root View; /lore/[id]/vote replays <Reveal />.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatDates, type Lore, type Memory } from './klore';
import { useMediaUrl } from './media';
import { useMembers } from './members';
import { MemoryPrint, type Size } from './MemoryPrint';
import { useSession } from './session';
import { supabase } from './supabase';
import { Text } from './Text';
import { colors, ui } from './ui';

type Winner = { memory: Memory; keeps: number };
type Result = { winners: Winner[]; voters: number }; // winners: fewest keeps first, so the favorite comes last

async function fetchResult(loreId: string): Promise<Result> {
  const [memories, votes] = await Promise.all([
    supabase.from('memories').select('*').eq('lore_id', loreId).eq('core', true).order('created_at').returns<Memory[]>(),
    supabase.from('memory_votes').select('memory_id, user_id, keep').eq('lore_id', loreId).returns<{ memory_id: string; user_id: string; keep: boolean }[]>(),
  ]);
  if (memories.error) throw memories.error;
  if (votes.error) throw votes.error;
  const keeps = (m: Memory) => votes.data.filter((v) => v.memory_id === m.id && v.keep).length;
  // Same order as reveal_lore: most keeps, then earliest.
  const ranked = memories.data.map((memory) => ({ memory, keeps: keeps(memory) })).sort((a, b) => b.keeps - a.keeps);
  return { winners: ranked.reverse(), voters: new Set(votes.data.map((v) => v.user_id)).size };
}

const seenKey = (userId: string, loreId: string) => `klore.revealSeen.${userId}.${loreId}`;

// Plays the reveal once, the first time someone opens the event after it. Renders nothing otherwise.
export function FirstReveal({ lore }: { lore: Lore }) {
  const userId = useSession().session!.user.id;
  const [show, setShow] = useState<boolean | null>(null); // null while checking
  useEffect(() => {
    if (lore.revealed_at) void AsyncStorage.getItem(seenKey(userId, lore.id)).then((seen) => setShow(!seen));
  }, [lore.id, lore.revealed_at, userId]);
  if (!lore.revealed_at || show === false) return null;
  // Covers the page while checking too, so it can't give the winners away.
  return <View style={[StyleSheet.absoluteFill, styles.stage, { zIndex: 10 }]}>{show && <Reveal lore={lore} onDone={() => setShow(false)} />}</View>;
}

export function Reveal({ lore, onDone }: { lore: Lore; onDone: () => void }) {
  const userId = useSession().session!.user.id;
  const { nameOf } = useMembers();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0); // 0: the opening, 1..n: a winner, n + 1: all of them together
  const [room, setRoom] = useState<Size | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchResult(lore.id).then(setResult, (e: Error) => setError(e.message));
  }, [lore.id]);
  useEffect(load, [load]);

  const count = result?.winners.length ?? 0;
  const last = step > count;
  const next = useCallback(() => {
    if (last || count === 0) return onDone();
    setStep((s) => s + 1);
  }, [last, count, onDone]);

  // Seen once every winner has been shown, or when there are none to show.
  useEffect(() => {
    if (result && (last || count === 0)) void AsyncStorage.setItem(seenKey(userId, lore.id), '1');
  }, [result, last, count, userId, lore.id]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !result) return;
    const onKey = (e: KeyboardEvent) => {
      // A focused button handles space and Enter itself.
      const pressed = e.key === 'ArrowRight' || ([' ', 'Enter'].includes(e.key) && document.activeElement === document.body);
      if (pressed && !e.repeat) next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, result]);

  if (error)
    return (
      <View style={[styles.stage, styles.center]}>
        <Text style={ui.error}>Couldn't load the core memories. {error}</Text>
        <Button label="Try again" onPress={load} />
      </View>
    );
  if (!result) return <View style={[styles.stage, styles.center]}><ActivityIndicator color={colors.accent} /></View>;

  if (count === 0)
    return (
      <View style={[styles.stage, styles.center]}>
        <Text style={styles.big}>Nothing made the cut</Text>
        <Text style={styles.sub}>Everyone skipped every memory. They are all still on the event.</Text>
        <Button label="Open the event" onPress={onDone} />
      </View>
    );

  if (step === 0)
    return (
      <View style={[styles.stage, styles.center]}>
        <Text style={styles.big}>The votes are in</Text>
        <Text style={styles.sub}>{lore.title}, {formatDates(lore)}. {count === 1 ? 'One core memory' : `${count} core memories`}, picked by {result.voters} of you.</Text>
        <Button label="Show me" onPress={next} />
      </View>
    );

  if (last)
    return (
      <View style={styles.stage}>
        <ScrollView contentContainerStyle={styles.finale}>
          <Text style={styles.big}>{lore.title}</Text>
          <Text style={[ui.muted, { fontSize: 16 }]}>{count === 1 ? 'Your core memory' : `Your ${count} core memories`}</Text>
          <View style={styles.wall}>
            {[...result.winners].reverse().map(({ memory }, i) => <Tile key={memory.id} memory={memory} wide={i === 0} />)}
          </View>
        </ScrollView>
        <View style={styles.foot}><Button label="Open the event" onPress={next} /></View>
      </View>
    );

  const { memory, keeps } = result.winners[step - 1];
  const favorite = step === count && count > 1 && keeps > result.winners[count - 2].keeps; // a tie has no favorite
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={next} style={styles.stage}>
      <View style={styles.head}>
        <Text style={ui.heading}>{favorite ? 'The favorite' : 'Core memory'}</Text>
        <Text style={[ui.muted, ui.number]}>{step} of {count}</Text>
      </View>
      <View style={styles.center} onLayout={({ nativeEvent: { layout } }) => setRoom({ width: layout.width - 32, height: layout.height - 16 })}>
        {room && (
          <Develop key={memory.id}>
            <MemoryPrint memory={memory} room={room} by={nameOf(memory.created_by)} style={favorite && { borderColor: colors.accent }} />
          </Develop>
        )}
      </View>
      <View style={styles.foot}>
        <Text style={styles.keeps}>{keeps === result.voters ? `Kept by all ${keeps} of you` : `Kept by ${keeps} of ${result.voters}`}</Text>
        <Text style={ui.muted}>{step === count ? 'Tap to see them all' : 'Tap for the next one'}</Text>
      </View>
    </Pressable>
  );
}

// Fades its content up from black, slightly settling. Instant with reduce motion.
function Develop({ children }: { children: React.ReactNode }) {
  const light = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) =>
      Animated.timing(light, { toValue: 1, duration: reduce ? 0 : 1100, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }).start(),
    );
  }, [light]);
  return (
    <Animated.View style={{ opacity: light, transform: [{ scale: light.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] }) }] }}>{children}</Animated.View>
  );
}

function Tile({ memory: m, wide }: { memory: Memory; wide: boolean }) {
  const url = useMediaUrl(m.kind === 'photo' ? (m.thumb_path ?? m.path) : null);
  return (
    <View style={[styles.tile, wide && styles.wideTile]}>
      {url ? <Image source={{ uri: url }} style={styles.tileImage} accessibilityLabel={m.caption ?? 'Photo'} /> : <Text numberOfLines={5} style={styles.tileText}>{m.caption ?? 'Video'}</Text>}
    </View>
  );
}

const Button = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [ui.button, { alignSelf: 'stretch' }, pressed && { transform: [{ scale: 0.97 }] }]}>
    <Text style={ui.buttonText}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  big: { fontSize: 38, lineHeight: 42, fontWeight: '800', letterSpacing: -1.2, alignSelf: 'stretch' },
  sub: { color: colors.muted, fontSize: 17, lineHeight: 24, alignSelf: 'stretch', marginBottom: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', padding: 16 },
  foot: { padding: 16, paddingBottom: 28, alignItems: 'center', gap: 4 },
  keeps: { fontSize: 18, fontWeight: '700' },
  finale: { padding: 16, paddingTop: 24, gap: 6 },
  wall: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
  tile: { flexGrow: 1, flexBasis: '45%', aspectRatio: 4 / 3, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface, justifyContent: 'center' },
  wideTile: { flexBasis: '100%' },
  tileImage: { width: '100%', height: '100%' },
  tileText: { padding: 14, fontWeight: '600', lineHeight: 21 },
});
