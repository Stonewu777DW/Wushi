// Cards for Activity items on Home and the notifications list. Every write goes through an RPC in events.ts,
// with SubmitButton blocking double taps; onDone reloads the screen so finished items drop out.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Link, type Href } from 'expo-router';
import { Text } from './Text';
import { SubmitButton } from './SubmitButton';
import { WuCoin } from './WuCoin';
import { useCoinName } from './coinName';
import { AvatarStack } from './Avatar';
import { Card, KindIcon, Tap } from './Card';
import { rsvpDecline, rsvpGoing, rsvpLeave, startEvent, endEvent } from './events';
import type { Activity, ActivityStatus } from './activity';
import { colors, kinds, ui } from './ui';

export type Names = Map<string, string>;

// Re-renders every 30s so countdowns stay current.
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function countdown(iso: string, now: number) {
  const mins = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (mins <= 0) return 'now';
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  return d > 0 ? `in ${d}d ${h}h` : h > 0 ? `in ${h}h ${mins % 60}m` : `in ${mins}m`;
}

export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const STATUS_LABELS: Record<ActivityStatus, string> = {
  upcoming: 'Upcoming',
  live: 'Live',
  awaiting_result: 'Awaiting result',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const faces = (ids: string[], names: Names) => ids.map((id) => ({ name: names.get(id) ?? '?', url: null }));

function people(ids: string[], names: Names, max = 3) {
  if (ids.length === 0) return 'Nobody yet';
  const shown = ids.slice(0, max).map((id) => names.get(id) ?? '?');
  return ids.length > max ? `${shown.join(', ')} +${ids.length - max}` : shown.join(', ');
}

const small = { padding: 10, flex: 1 };

// The Promise each button runs: call the RPC, show its error, reload on success.
export function useRun(onDone: () => void) {
  const { fixError } = useCoinName();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => async () => {
    setError(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(fixError((e as Error).message));
    }
  };
  return { error, run };
}

function Title({ a, size = 16 }: { a: Activity; size?: number }) {
  return (
    <Link href={a.deepLink as Href} style={{ color: colors.text, fontSize: size, fontWeight: '700' }}>
      {a.title}
    </Link>
  );
}

// RSVP for an event that hasn't started: Going takes the buy-in, Leave refunds it.
function Rsvp({ a, onDone }: { a: Activity; onDone: () => void }) {
  const { error, run } = useRun(onDone);
  const coin = useCoinName();
  if (a.status !== 'upcoming') return null;
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {a.rsvp !== 'going' && (
          <SubmitButton style={small} label={`Going, ${coin.count(a.buyIn ?? 0)}`} onPress={run(() => rsvpGoing(a.id))} />
        )}
        {a.rsvp === 'invited' && <SubmitButton style={small} variant="outline" label="Decline" onPress={run(() => rsvpDecline(a.id))} />}
        {a.rsvp === 'going' && a.userRole !== 'host' && (
          <SubmitButton style={small} variant="outline" label="Can't go (refund)" onPress={run(() => rsvpLeave(a.id))} />
        )}
      </View>
      {error && <Text style={ui.error}>{error}</Text>}
    </>
  );
}

// Host controls: start an upcoming event any time (not only at its scheduled start), end a live one.
function HostControls({ a, onDone }: { a: Activity; onDone: () => void }) {
  const { error, run } = useRun(onDone);
  if (a.userRole !== 'host') return null;
  const button =
    a.status === 'upcoming' ? <SubmitButton style={small} variant="outline" label="Start event" onPress={run(() => startEvent(a.id))} />
    : a.status === 'live' ? <SubmitButton style={small} variant="danger" label="End event" onPress={run(() => endEvent(a.id))} />
    : null;
  if (!button) return null;
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>{button}</View>
      {error && <Text style={ui.error}>{error}</Text>}
    </>
  );
}

function OpenButton({ a, label }: { a: Activity; label: string }) {
  return (
    <Tap href={a.deepLink as Href} style={[ui.buttonOutline, { padding: 10 }]}>
      <Text style={ui.buttonOutlineText}>{label}</Text>
    </Tap>
  );
}

// Action Queue row: what the user has to do, with the button that does it.
export function ActionCard({ a, onDone }: { a: Activity; onDone: () => void }) {
  return (
    <View style={[ui.card, styles.action]}>
      <View style={styles.head}>
        <KindIcon kind={a.type} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{a.action === 'rsvp' ? 'You are invited' : kinds[a.type].label}</Text>
          <Title a={a} />
        </View>
      </View>
      {a.action === 'rsvp' && <Rsvp a={a} onDone={onDone} />}
      {(a.action === 'start_event' || a.action === 'end_event') && <HostControls a={a} onDone={onDone} />}
      {(a.action === 'propose_result' || a.action === 'confirm_result' || a.action === 'enter_result' || a.action === 'make_picks') && (
        <OpenButton a={a} label={a.actionLabel!} />
      )}
    </View>
  );
}

export function LiveCard({ a, names, onDone }: { a: Activity; names: Names; onDone: () => void }) {
  return (
    <View style={[ui.card, styles.live]}>
      <View style={styles.head}>
        <View style={styles.liveTag}>
          <View style={styles.liveDot} />
          <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 13 }}>Live</Text>
        </View>
        {a.location && <Text style={ui.muted} numberOfLines={1}>{a.location}</Text>}
      </View>
      <Title a={a} size={20} />
      <View style={styles.head}>
        <AvatarStack people={faces(a.participantIds, names)} max={6} />
        <Text style={ui.muted} numberOfLines={1}>{people(a.participantIds, names, 6)}</Text>
      </View>
      <OpenButton a={a} label="Enter or update results" />
      <HostControls a={a} onDone={onDone} />
    </View>
  );
}

export function EventCard({ a, names, now, onDone }: { a: Activity; names: Names; now: number; onDone: () => void }) {
  const rsvp = a.rsvp === 'going' ? 'Going' : a.rsvp === 'declined' ? 'Declined' : 'Invited';
  return (
    <Card kind="event">
      <View style={styles.head}>
        <KindIcon kind="event" />
        <View style={{ flex: 1 }}>
          <Title a={a} />
          <Text style={{ color: kinds.event.color, fontWeight: '700', fontSize: 13 }}>
            {a.status === 'upcoming' && a.sortAt ? countdown(a.sortAt, now) : STATUS_LABELS[a.status]}
          </Text>
        </View>
        <View style={[ui.pill, { paddingVertical: 3, paddingHorizontal: 10 }, a.rsvp === 'going' && ui.pillActive]}>
          <Text style={[{ fontSize: 12, fontWeight: '600' }, a.rsvp === 'going' && ui.pillActiveText]}>{rsvp}</Text>
        </View>
      </View>
      {a.sortAt && <Text style={ui.muted}>{when(a.sortAt)}{a.location ? `, ${a.location}` : ''}</Text>}
      <View style={styles.foot}>
        <View style={[styles.head, { flex: 1 }]}>
          <AvatarStack people={faces(a.participantIds, names)} />
          <Text style={ui.muted} numberOfLines={1}>Host {(a.creatorId && names.get(a.creatorId)) ?? '?'}</Text>
        </View>
        {a.buyIn !== null && a.buyIn > 0 && <WuCoin amount={a.buyIn} size={18} />}
      </View>
      <Rsvp a={a} onDone={onDone} />
      <HostControls a={a} onDone={onDone} />
    </Card>
  );
}

export function FriendlyCard({ a, now }: { a: Activity; now: number }) {
  return (
    <Card kind="friendly" href={a.deepLink as Href}>
      <View style={styles.head}>
        <KindIcon kind="friendly" />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700' }}>{a.title}</Text>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>
            {a.status === 'upcoming' && a.sortAt ? `Closes ${countdown(a.sortAt, now)}` : STATUS_LABELS[a.status]}
          </Text>
        </View>
      </View>
      <View style={styles.foot}>
        <Text style={ui.muted}>
          {a.userPosition ? `Your pick: ${a.userPosition}` : a.userRole === 'maker' ? 'Your line' : 'No bet yet'}, {a.participantIds.length} in
        </Text>
        {a.stake !== null && <WuCoin amount={a.stake} size={18} />}
      </View>
    </Card>
  );
}

export const bracketStatus = (a: Activity, now: number) =>
  a.status === 'upcoming' && a.sortAt ? `Picks lock ${countdown(a.sortAt, now)}`
  : a.status === 'live' ? 'Picks locked, results coming in'
  : a.status === 'completed' ? 'Finished'
  : 'Cancelled, refunded';

export function BracketCard({ a, names, now }: { a: Activity; names: Names; now: number }) {
  return (
    <Card kind="bracket" href={a.deepLink as Href}>
      <View style={styles.head}>
        <KindIcon kind="bracket" />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700' }}>{a.title}</Text>
          <Text style={{ color: kinds.bracket.color, fontWeight: '700', fontSize: 13 }}>{bracketStatus(a, now)}</Text>
        </View>
        <WuCoin amount={(a.buyIn ?? 0) * a.participantIds.length} size={18} />
      </View>
      <View style={styles.foot}>
        <View style={[styles.head, { flex: 1 }]}>
          <AvatarStack people={faces(a.participantIds, names)} />
          <Text style={ui.muted} numberOfLines={1}>
            {a.userRole === 'none' ? `Buy-in ${a.buyIn}` : a.action === 'make_picks' ? 'Your picks are due' : a.userRole === 'host' ? 'You host' : 'You’re in'}
          </Text>
        </View>
      </View>
    </Card>
  );
}

// Recent Results row: winners, and what the current user got.
export function ResultCard({ a, names }: { a: Activity; names: Names }) {
  const winners = a.winnerIds.length > 0 ? `Won by ${people(a.winnerIds, names)}` : a.result === 'won' ? 'You won' : a.result === 'push' ? 'Push' : a.result === 'lost' ? 'You lost' : 'Completed';
  return (
    <Card href={a.deepLink as Href} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <KindIcon kind={a.type} size={30} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '700' }} numberOfLines={1}>{a.title}</Text>
        <Text style={ui.muted} numberOfLines={1}>{winners}</Text>
      </View>
      {a.payout !== null && a.stake !== null && <WuCoin amount={a.payout - a.stake} size={18} signed />}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  action: { borderColor: colors.accent, borderTopColor: colors.accent, backgroundImage: `linear-gradient(160deg, ${colors.accentDim} 0%, ${colors.surface} 55%)` },
  live: {
    borderColor: colors.danger,
    borderTopColor: colors.danger,
    backgroundImage: `linear-gradient(160deg, ${colors.dangerDim} 0%, ${colors.surface} 60%)`,
    boxShadow: '0 0 24px rgba(255, 92, 92, 0.22)',
  },
  liveTag: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.dangerDim, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
});

// Completed items, newest first, for Recent Results and the notifications list.
export const recentResults = (all: Activity[], n: number) =>
  all.filter((a) => a.status === 'completed').sort((x, y) => (y.sortAt ?? '').localeCompare(x.sortAt ?? '')).slice(0, n);
