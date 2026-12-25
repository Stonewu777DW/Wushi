// The awards night: one award at a time, name first, then a tap opens the winner. Fills the screen.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pictureOf, winsOf, type Season, type Win } from './awards';
import { NomineePicture } from './AwardNominee';
import { Tap } from './Card';
import type { Member } from './members';
import { Text } from './Text';
import { colors, ui } from './ui';

const big = { fontSize: 44, lineHeight: 47, fontWeight: '800', letterSpacing: -1.4 } as const;

function Winner({ win, member }: { win: Win; member?: Member }) {
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) enter.setValue(1);
      else Animated.timing(enter, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    });
  }, [enter]);
  // The picture arrives first, then the name.
  const name = enter.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0, 1] });
  return (
    <>
      <Animated.View style={{ flex: 1, opacity: enter, transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) }] }}>
        <NomineePicture photo={pictureOf(win.winner)} member={member} name={win.winner.name} style={{ flex: 1 }} />
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%', backgroundImage: `linear-gradient(180deg, transparent, ${colors.bg})` }} />
      </Animated.View>
      <Animated.View style={{ paddingHorizontal: 20, gap: 8, opacity: name, transform: [{ translateY: enter.interpolate({ inputRange: [0, 0.35, 1], outputRange: [24, 24, 0] }) }] }}>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>{win.name}</Text>
        <Text style={big}>{win.winner.name}</Text>
        {win.winner.why && <Text style={{ fontSize: 18, lineHeight: 25 }}>{win.winner.why}</Text>}
      </Animated.View>
    </>
  );
}

export function AwardReveal({ season, members, onDone }: { season: Season; members: Member[]; onDone: () => void }) {
  const { top } = useSafeAreaInsets();
  const wins = winsOf(season);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const win = wins[at];
  const last = at === wins.length - 1;

  function next() {
    if (!open) return setOpen(true);
    if (last) return onDone();
    setOpen(false);
    setAt(at + 1);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Pressable accessibilityRole="button" onPress={next} style={{ flex: 1, paddingBottom: 40, gap: 28 }}>
        {open ? (
          <Winner key={win.id} win={win} member={members.find((m) => m.id === win.winner.member_id)} />
        ) : (
          <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20, gap: 20 }}>
            <Text style={big}>{win.name}</Text>
            <View style={{ gap: 4 }}>
              {season.nominees.filter((n) => n.award_id === win.id).map((n) => (
                <Text key={n.id} style={{ color: colors.muted, fontSize: 20 }}>{n.name}</Text>
              ))}
            </View>
          </View>
        )}
        <View style={[ui.button, { marginHorizontal: 20 }]}>
          <Text style={ui.buttonText}>{!open ? 'Open' : last ? 'See all winners' : 'Next award'}</Text>
        </View>
      </Pressable>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top + 90, backgroundImage: `linear-gradient(180deg, ${colors.bg}, transparent)` }} />
      <View style={{ position: 'absolute', top: top + 14, left: 20, right: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
          {wins.map((w, i) => (
            <View key={w.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i < at || (i === at && open) ? colors.accent : colors.edge }} />
          ))}
        </View>
        <Tap onPress={onDone} style={{ padding: 8, margin: -8 }}>
          <Text style={{ fontWeight: '700' }}>Skip</Text>
        </Tap>
      </View>
    </View>
  );
}
