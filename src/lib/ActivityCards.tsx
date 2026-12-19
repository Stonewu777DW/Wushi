// Cards for Activity items on Home and the notifications list. Every write goes through an RPC in events.ts,
// with SubmitButton blocking double taps; onDone reloads the screen so finished items drop out.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Link, type Href } from 'expo-router';
import { Text } from './Text';
import { SubmitButton } from './SubmitButton';
import { WuCoin } from './WuCoin';
import { rsvpDecline, rsvpGoing, rsvpLeave, startEvent, endEvent } from './events';
import type { Activity, ActivityStatus } from './activity';
import { colors, ui } from './ui';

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

function people(ids: string[], names: Names, max = 3) {
  if (ids.length === 0) return 'Nobody yet';
  const shown = ids.slice(0, max).map((id) => names.get(id) ?? '?');
  return ids.length > max ? `${shown.join(', ')} +${ids.length - max}` : shown.join(', ');
}

const small = { padding: 8, flex: 1 };

// The Promise each button runs: call the RPC, show its error, reload on success.
function useRun(onDone: () => void) {
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => async () => {
    setError(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return { error, run };
}

function Title({ a }: { a: Activity }) {
  return (
    <Link href={a.deepLink as Href} style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
      {a.title}
    </Link>
  );
}

// RSVP for an event that hasn't started: Going takes the buy-in, Leave refunds it.
function Rsvp({ a, onDone }: { a: Activity; onDone: () => void }) {
  const { error, run } = useRun(onDone);
  if (a.status !== 'upcoming') return null;
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {a.rsvp !== 'going' && (
          <SubmitButton style={small} label={`Going · ${a.buyIn} coins`} onPress={run(() => rsvpGoing(a.id))} />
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

// Link asChild passes style straight to the DOM on web, so the Pressable gets one flat style object.
const openStyle = StyleSheet.flatten([ui.buttonOutline, { padding: 8 }]);

function OpenButton({ a, label }: { a: Activity; label: string }) {
  return (
    <Link href={a.deepLink as Href} asChild>
      <Pressable style={openStyle}>
        <Text style={ui.buttonOutlineText}>{label}</Text>
      </Pressable>
    </Link>
  );
}

// Action Queue row: what the user has to do, with the button that does it.
export function ActionCard({ a, onDone }: { a: Activity; onDone: () => void }) {
  return (
    <View style={[ui.card, { borderColor: colors.accent }]}>
      <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>{a.actionLabel?.toUpperCase()}</Text>
      <Title a={a} />
      {a.action === 'rsvp' && <Rsvp a={a} onDone={onDone} />}
      {(a.action === 'start_event' || a.action === 'end_event') && <HostControls a={a} onDone={onDone} />}
      {(a.action === 'propose_result' || a.action === 'confirm_result' || a.action === 'enter_result') && (
        <OpenButton a={a} label={a.actionLabel!} />
      )}
    </View>
  );
}

export function LiveCard({ a, names, onDone }: { a: Activity; names: Names; onDone: () => void }) {
  return (
    <View style={[ui.card, { borderColor: colors.danger, borderWidth: 2 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ backgroundColor: colors.danger, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800', fontSize: 12 }}>LIVE</Text>
        </View>
        {a.location && <Text style={ui.muted}>{a.location}</Text>}
      </View>
      <Title a={a} />
      <Text style={ui.muted}>{people(a.participantIds, names, 6)}</Text>
      <OpenButton a={a} label="Enter or update results" />
      <HostControls a={a} onDone={onDone} />
    </View>
  );
}

export function EventCard({ a, names, now, onDone }: { a: Activity; names: Names; now: number; onDone: () => void }) {
  const rsvp = a.rsvp === 'going' ? 'Going' : a.rsvp === 'declined' ? 'Declined' : 'Invited';
  return (
    <View style={ui.card}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.accent, fontWeight: '600' }}>
          {a.status === 'upcoming' && a.sortAt ? countdown(a.sortAt, now) : STATUS_LABELS[a.status]}
        </Text>
        <View style={[ui.pill, { paddingVertical: 2 }, a.rsvp === 'going' && ui.pillActive]}>
          <Text style={[{ fontSize: 12 }, a.rsvp === 'going' && ui.pillActiveText]}>{rsvp}</Text>
        </View>
      </View>
      <Title a={a} />
      {a.sortAt && <Text style={ui.muted}>{when(a.sortAt)}{a.location ? ` · ${a.location}` : ''}</Text>}
      <Text style={ui.muted}>Host: {(a.creatorId && names.get(a.creatorId)) ?? '?'}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[ui.muted, { flex: 1 }]} numberOfLines={1}>{people(a.participantIds, names)}</Text>
        {a.buyIn !== null && a.buyIn > 0 && <WuCoin amount={a.buyIn} size={16} />}
      </View>
      <Rsvp a={a} onDone={onDone} />
      <HostControls a={a} onDone={onDone} />
    </View>
  );
}

export function FriendlyCard({ a, now }: { a: Activity; now: number }) {
  return (
    <View style={ui.card}>
      <Text style={{ color: colors.accent, fontWeight: '600' }}>
        {a.status === 'upcoming' && a.sortAt ? `Closes ${countdown(a.sortAt, now)}` : STATUS_LABELS[a.status]}
      </Text>
      <Title a={a} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={ui.muted}>
          {a.userPosition ? `Your pick: ${a.userPosition}` : a.userRole === 'maker' ? 'Your line' : 'No bet yet'} · {a.participantIds.length} in
        </Text>
        {a.stake !== null && <WuCoin amount={a.stake} size={16} />}
      </View>
    </View>
  );
}

// Recent Results row: winners, and what the current user got.
export function ResultCard({ a, names }: { a: Activity; names: Names }) {
  const winners = a.winnerIds.length > 0 ? `Won by ${people(a.winnerIds, names)}` : a.result === 'won' ? 'You won' : a.result === 'push' ? 'Push' : a.result === 'lost' ? 'You lost' : 'Completed';
  return (
    <View style={[ui.card, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Title a={a} />
        <Text style={ui.muted} numberOfLines={1}>{winners}</Text>
      </View>
      {a.payout !== null && a.stake !== null && <WuCoin amount={a.payout - a.stake} size={16} signed />}
    </View>
  );
}

// Completed items, newest first, for Recent Results and the notifications list.
export const recentResults = (all: Activity[], n: number) =>
  all.filter((a) => a.status === 'completed').sort((x, y) => (y.sortAt ?? '').localeCompare(x.sortAt ?? '')).slice(0, n);
