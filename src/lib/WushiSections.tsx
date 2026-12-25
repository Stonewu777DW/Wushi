// The Wushi tab's own sections, top to bottom: your stack, what needs you, friend bets, leaderboard, fantasy.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import type { Href } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { countdown, useRun } from './ActivityCards';
import type { Activity } from './activity';
import { AvatarStack, Avatar } from './Avatar';
import { Card, KindIcon, Tap } from './Card';
import { useCoinName } from './coinName';
import { endEvent, ordinal, rsvpDecline, rsvpGoing, startEvent } from './events';
import { awardLabel, monthLeft, placeOf } from './leaderboard';
import { Podium } from './Podium';
import { SubmitButton } from './SubmitButton';
import { TeamBadge } from './TeamBadge';
import { Text } from './Text';
import type { Award, FantasyMatchup, Standing } from './types';
import { colors, ui } from './ui';
import { WuCoin } from './WuCoin';

// How you stand against the nearest person: who you are chasing, or who is chasing you.
function chaseLine(standings: Standing[], me: string) {
  const i = standings.findIndex((s) => s.user_id === me);
  if (i < 0 || standings.length < 2 || standings.every((s) => s.balance === 0)) return null;
  const mine = standings[i].balance;
  const tied = standings.find((s) => s.user_id !== me && s.balance === mine);
  if (tied) return `tied with ${tied.name}`;
  const rival = i === 0 ? standings[1] : standings[i - 1];
  const gap = Math.abs(rival.balance - mine).toLocaleString();
  return i === 0 ? `${gap} ahead of ${rival.name}` : `${gap} behind ${rival.name}`;
}

// Your stack and your place this month (opens the leaderboard), with your open bets underneath (opens My bets).
// Rises in once on load, skipped with reduce motion.
export function Hero({ balance, standings, activities, me }: { balance: number; standings: Standing[]; activities: Activity[]; me: string }) {
  const coin = useCoinName();
  const month = standings.find((s) => s.user_id === me)?.balance ?? 0;
  const chase = chaseLine(standings, me);
  const open = activities.filter((a) => a.userRole !== 'none' && a.status !== 'completed' && a.status !== 'cancelled');
  const riding = open.reduce((n, a) => n + (a.stake ?? 0), 0);
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return enter.setValue(1);
      Animated.timing(enter, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    });
  }, [enter]);
  return (
    <Animated.View style={[styles.hero, { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
      <Tap href="/leaderboard" style={styles.heroTop} label="Leaderboard">
        <View style={styles.heroChip}><WuCoin size={132} /></View>
        <Text style={[ui.muted, { fontWeight: '600' }]}>Your {coin.many}</Text>
        <Text style={[ui.number, styles.heroBalance]}>{balance.toLocaleString()}</Text>
        {chase ? (
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
            <Text style={{ fontSize: 18, fontWeight: '800' }}>{ordinal(placeOf(standings, me))}</Text>
            <Text numberOfLines={1} style={[ui.muted, { flexShrink: 1 }]}>
              <Text style={[ui.number, { fontSize: 14, color: month < 0 ? colors.danger : month > 0 ? colors.accent : colors.muted }]}>
                {month > 0 ? '+' : ''}{month.toLocaleString()}
              </Text>{' '}
              this month, {chase}
            </Text>
          </View>
        ) : (
          <Text style={ui.muted}>No one has scored this month yet</Text>
        )}
      </Tap>
      <Tap href="/my-bets" style={styles.heroBets}>
        <Text style={{ fontWeight: '700', flex: 1 }}>My bets</Text>
        <Text style={ui.muted}>{open.length === 0 ? 'None open' : `${open.length} open, ${riding.toLocaleString()} riding`}</Text>
        <Icon name="chevron-right" size={18} color={colors.muted} />
      </Tap>
    </Animated.View>
  );
}

const NEEDS_SHOWN = 3;

const NEED_HINTS: Record<NonNullable<Activity['action']>, string> = {
  rsvp: 'You’re invited',
  propose_result: 'Your line closed. Who won?',
  confirm_result: 'Is the result right?',
  start_event: 'It’s time',
  end_event: 'Still going?',
  enter_result: 'Who won?',
  make_picks: 'Your picks are due',
};
const NEED_BUTTONS: Record<NonNullable<Activity['action']>, string> = {
  rsvp: 'I’m in',
  propose_result: 'Call it',
  confirm_result: 'Check',
  start_event: 'Start',
  end_event: 'End',
  enter_result: 'Enter',
  make_picks: 'Pick',
};

// One quiet card, one line per thing that waits on you. Three at first, so a busy week never buries the friend bets.
export function NeedsYou({ items, onDone }: { items: Activity[]; onDone: () => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, NEEDS_SHOWN);
  return (
    <View style={[ui.card, { gap: 0, paddingVertical: 4 }]}>
      {shown.map((a, i) => <NeedRow key={`${a.type}:${a.id}`} a={a} first={i === 0} onDone={onDone} />)}
      {items.length > NEEDS_SHOWN && (
        <Tap onPress={() => setAll(!all)} style={[styles.needRow, styles.line, { justifyContent: 'center' }]}>
          <Text style={ui.link}>{all ? 'Show less' : `${items.length - NEEDS_SHOWN} more`}</Text>
        </Tap>
      )}
    </View>
  );
}

function NeedRow({ a, first, onDone }: { a: Activity; first: boolean; onDone: () => void }) {
  const coin = useCoinName();
  const { error, run } = useRun(onDone);
  const act = { rsvp: rsvpGoing, start_event: startEvent, end_event: endEvent }[a.action as string];
  const label = NEED_BUTTONS[a.action!];
  return (
    <View style={!first && styles.line}>
      <View style={styles.needRow}>
        <Tap href={a.deepLink as Href} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <KindIcon kind={a.type} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ fontWeight: '700' }}>{a.title}</Text>
            <Text style={[ui.muted, { fontSize: 13 }]}>
              {NEED_HINTS[a.action!]}{a.action === 'rsvp' && a.buyIn ? `, ${coin.count(a.buyIn)} to play` : ''}
            </Text>
          </View>
        </Tap>
        {a.action === 'rsvp' && <SubmitButton style={styles.small} variant="outline" label="Pass" onPress={run(() => rsvpDecline(a.id))} />}
        {act ? (
          <SubmitButton style={styles.small} variant={a.action === 'rsvp' ? 'primary' : 'outline'} label={label} onPress={run(() => act(a.id))} />
        ) : (
          <Tap href={a.deepLink as Href} style={[ui.buttonOutline, styles.small]} label={`${label}: ${a.title}`}>
            <Text style={ui.buttonOutlineText}>{label}</Text>
          </Tap>
        )}
      </View>
      {error && <Text style={[ui.error, { paddingBottom: 10 }]}>{error}</Text>}
    </View>
  );
}

export type People = Map<string, { name: string; url: string | null }>;

// A friend bet as a face-off: both sides, who is on each, and how much. Tapping a side opens the bet with it picked.
export function FriendBetCard({ a, people, me, now }: { a: Activity; people: People; me: string; now: number }) {
  const maker = a.creatorId === me ? 'Your line' : `${people.get(a.creatorId ?? '')?.name ?? 'Someone'}’s line`;
  const about = a.subjectId ? ` about ${people.get(a.subjectId)?.name ?? 'someone'}` : '';
  const waiting = a.status === 'awaiting_result';
  return (
    <Card>
      <Tap href={a.deepLink as Href} style={{ gap: 2 }}>
        <Text style={{ fontSize: 18, fontWeight: '800', letterSpacing: -0.3 }}>{a.title}</Text>
        <Text style={[ui.muted, { fontSize: 13 }]}>{maker}{about}, {waiting ? 'waiting on the result' : `closes ${countdown(a.sortAt!, now)}`}</Text>
      </Tap>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
        {a.sides!.map((s) => {
          const mine = s.userIds.includes(me);
          return (
            <Tap key={s.side} href={`${a.deepLink}?side=${s.side}` as Href} style={[styles.side, mine && styles.sideMine]}>
              <Text numberOfLines={2} style={{ fontWeight: '700', color: mine ? colors.accent : colors.text }}>{s.label}</Text>
              <View style={styles.sideFoot}>
                {s.userIds.length > 0
                  ? <AvatarStack size={24} max={3} people={s.userIds.map((id) => people.get(id) ?? { name: '?', url: null })} />
                  : <Text style={[ui.muted, { fontSize: 13 }]}>No one yet</Text>}
                {s.amount > 0 && <WuCoin amount={s.amount} size={16} />}
              </View>
            </Tap>
          );
        })}
      </View>
    </Card>
  );
}

// The month so far, you if you missed the podium, and who won last time.
export function LeaderboardCard({ standings, lastWinners, me }: { standings: Standing[]; lastWinners: Award[]; me: string }) {
  const started = standings.some((s) => s.balance !== 0);
  const mine = standings.findIndex((s) => s.user_id === me);
  const winners = lastWinners.map((w) => standings.find((s) => s.user_id === w.user_id)?.name ?? 'Someone').join(' and ');
  return (
    <Card href="/leaderboard" style={{ paddingTop: 18, gap: 0 }}>
      {started ? <Podium top={standings.slice(0, 3)} signed compact /> : <Text style={[ui.muted, { paddingBottom: 8 }]}>No bets settled this month. The top spot is open.</Text>}
      {started && mine > 2 && (
        <View style={[styles.boardRow, styles.line]}>
          <Text style={[ui.number, { color: colors.muted, width: 22 }]}>{placeOf(standings, me)}</Text>
          <Avatar url={standings[mine].avatar_url} name={standings[mine].name} size={28} />
          <Text style={{ fontWeight: '700', flex: 1 }}>You</Text>
          <WuCoin amount={standings[mine].balance} size={16} signed />
        </View>
      )}
      {lastWinners.length > 0 && (
        <View style={[styles.boardRow, styles.line]}>
          <Icon name="crown" size={18} color={colors.accent} />
          <Text numberOfLines={1} style={{ flex: 1 }}><Text style={{ fontWeight: '700' }}>{winners}</Text> won {awardLabel(lastWinners[0])}</Text>
        </View>
      )}
      <Text style={[ui.muted, { fontSize: 13, textAlign: 'center', paddingTop: 10 }]}>{monthLeft()}</Text>
    </Card>
  );
}

export type HomeMatchup = Pick<FantasyMatchup, 'id' | 'starts_at' | 'team1_name' | 'team2_name'>;

export function FantasyCard({ matchups, linked, href }: { matchups: HomeMatchup[]; linked: boolean; href: Href }) {
  if (!linked) {
    return (
      <Card href="/profile">
        <Text style={{ fontWeight: '700' }}>Link your Yahoo team</Text>
        <Text style={ui.muted}>Then friends can bet on your matchups.</Text>
      </Card>
    );
  }
  return (
    <Card href={href} style={{ gap: 0, paddingVertical: 4 }}>
      {matchups.length === 0 && <Text style={[ui.muted, { paddingVertical: 10 }]}>No matchups coming up.</Text>}
      {matchups.map((m, i) => (
        <View key={m.id} style={[styles.matchup, i > 0 && styles.line]}>
          <TeamBadge name={m.team1_name} size={26} />
          <Text numberOfLines={2} style={{ flex: 1, fontWeight: '700' }}>{m.team1_name}</Text>
          <Text style={[ui.muted, { fontSize: 13 }]}>vs</Text>
          <Text numberOfLines={2} style={{ flex: 1, fontWeight: '700', textAlign: 'right' }}>{m.team2_name}</Text>
          <TeamBadge name={m.team2_name} size={26} />
        </View>
      ))}
    </Card>
  );
}

// Doors to the full lists of games.
export function GameLinks({ base }: { base: string }) {
  const links = [
    { label: 'Game nights', icon: 'cards-playing', path: 'events' },
    { label: 'Golf rounds', icon: 'golf', path: 'golf' },
    { label: 'Brackets', icon: 'tournament', path: 'brackets' },
  ] as const;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {links.map((l) => (
        <Tap key={l.path} href={`${base}/${l.path}` as Href} style={styles.door}>
          <Icon name={l.icon} size={22} color={colors.accent} />
          <Text style={{ fontWeight: '700', fontSize: 13 }}>{l.label}</Text>
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.accentLine,
    backgroundColor: colors.surface,
    backgroundImage: `radial-gradient(circle at 92% 8%, ${colors.accentDim} 0%, rgba(0, 0, 0, 0) 70%)`,
  },
  heroTop: { padding: 20, paddingTop: 18, gap: 2 },
  heroChip: { position: 'absolute', right: -26, top: -22, transform: [{ rotate: '-14deg' }], opacity: 0.95 },
  heroBalance: { fontSize: 52, letterSpacing: -2, lineHeight: 58 },
  heroBets: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderColor: colors.border },
  line: { borderTopWidth: 1, borderColor: colors.border },
  needRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  small: { paddingVertical: 8, paddingHorizontal: 12 },
  side: { flex: 1, justifyContent: 'space-between', gap: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, padding: 12 },
  sideMine: { borderColor: colors.accent, backgroundColor: colors.accentDim },
  sideFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  matchup: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  door: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});
