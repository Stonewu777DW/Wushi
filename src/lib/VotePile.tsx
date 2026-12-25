// The pile of memories to vote on: swipe the top one right to keep it, left to skip it.
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import type { Memory } from './klore';
import { MemoryPrint, type Size } from './MemoryPrint';
import { Text } from './Text';
import { colors } from './ui';

const SWIPE_DISTANCE = 100;
const SWIPE_SPEED = 0.5;

export type Swiper = { swipe: (keep: boolean) => void };

export function VotePile({ memories, at, nameOf, onVote, ref }: {
  memories: Memory[];
  at: number;
  nameOf: (id: string | null) => string;
  onVote: (m: Memory, keep: boolean) => void;
  ref: Ref<Swiper>;
}) {
  const [room, setRoom] = useState<Size | null>(null);
  // The next memory sits under the top one, already loaded. Keys keep it mounted when it becomes the top.
  const pile = memories.slice(at, at + 2).reverse();
  return (
    <View
      style={[styles.pile, noScroll]}
      onLayout={({ nativeEvent: { layout } }) => setRoom({ width: layout.width - 24, height: layout.height - 16 })}
    >
      {room &&
        pile.map((m) => {
          const top = m === memories[at];
          return (
            <PileCard key={m.id} ref={top ? ref : null} top={top} tilt={memories.indexOf(m) % 2 ? 3 : -3} onVote={(keep) => onVote(m, keep)}>
              <MemoryPrint memory={m} room={room} by={nameOf(m.created_by)} play={top} />
            </PileCard>
          );
        })}
    </View>
  );
}

function PileCard({ top, tilt, onVote, children, ref }: {
  top: boolean;
  tilt: number;
  onVote: (keep: boolean) => void;
  children: React.ReactNode;
  ref: Ref<Swiper>;
}) {
  const { width } = useWindowDimensions();
  const away = Math.min(width, 430) * 1.3;
  const x = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(top ? 1 : 0)).current;
  const leaving = useRef(false);
  const reduceMotion = useRef(false);
  useEffect(() => void AccessibilityInfo.isReduceMotionEnabled().then((on) => (reduceMotion.current = on)), []);
  useEffect(() => {
    Animated.timing(lift, { toValue: top ? 1 : 0, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [top, lift]);

  function swipe(keep: boolean) {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(x, { toValue: keep ? away : -away, duration: reduceMotion.current ? 0 : 200, useNativeDriver: Platform.OS !== 'web' }).start(() => onVote(keep));
  }
  useImperativeHandle(ref, () => ({ swipe }));

  // PanResponder is made once, so it reads the latest swipe through a ref.
  const latest = useRef(swipe);
  latest.current = swipe;
  const back = () => Animated.spring(x, { toValue: 0, bounciness: 6, useNativeDriver: Platform.OS !== 'web' }).start();
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => !leaving.current && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_e, g) => x.setValue(g.dx),
      onPanResponderRelease: (_e, g) =>
        Math.abs(g.dx) > SWIPE_DISTANCE || (Math.abs(g.vx) > SWIPE_SPEED && g.vx * g.dx > 0) ? latest.current(g.dx > 0) : back(),
      onPanResponderTerminate: back,
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;

  const stamp = (keep: boolean) => ({
    opacity: x.interpolate({ inputRange: keep ? [20, SWIPE_DISTANCE] : [-SWIPE_DISTANCE, -20], outputRange: keep ? [0, 1] : [1, 0], extrapolate: 'clamp' }),
  });
  return (
    <Animated.View
      {...(top ? pan.panHandlers : {})}
      accessibilityElementsHidden={!top}
      aria-hidden={!top}
      style={[
        styles.card,
        !top && { pointerEvents: 'none' },
        {
          opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
          transform: [
            { translateX: x },
            { rotate: x.interpolate({ inputRange: [-away, away], outputRange: ['-14deg', '14deg'] }) },
            { rotate: lift.interpolate({ inputRange: [0, 1], outputRange: [`${tilt}deg`, '0deg'] }) },
            { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
          ],
        },
      ]}
    >
      {children}
      <Animated.View style={[styles.stamp, styles.keep, stamp(true)]}><Text style={styles.keepText}>Keep</Text></Animated.View>
      <Animated.View style={[styles.stamp, styles.skip, stamp(false)]}><Text style={styles.skipText}>Skip</Text></Animated.View>
    </Animated.View>
  );
}

// Web only, so React Native's types don't know it: a phone browser must not scroll the page during a swipe.
const noScroll = { userSelect: 'none', touchAction: 'none' } as ViewStyle;

const styles = StyleSheet.create({
  pile: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  card: { position: 'absolute' },
  stamp: { position: 'absolute', top: 14, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 14 },
  keep: { left: 14, backgroundColor: colors.accent },
  keepText: { color: colors.onAccent, fontSize: 22, fontWeight: '800' },
  skip: { right: 14, backgroundColor: colors.raised },
  skipText: { fontSize: 22, fontWeight: '800' },
});
