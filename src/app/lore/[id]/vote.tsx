// The vote on a big event's memories: swipe through them, wait for the others, reveal. After the reveal it replays the winners.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Avatar } from '../../../lib/Avatar';
import { Tap } from '../../../lib/Card';
import { formatDate, type Lore, type Memory } from '../../../lib/klore';
import { useMembers } from '../../../lib/members';
import { Reveal } from '../../../lib/Reveal';
import { useSession } from '../../../lib/session';
import { SubmitButton } from '../../../lib/SubmitButton';
import { supabase } from '../../../lib/supabase';
import { Text } from '../../../lib/Text';
import { colors, ui } from '../../../lib/ui';
import { VotePile, type Swiper } from '../../../lib/VotePile';

type Progress = { user_id: string; done: boolean };
type Vote = {
  lore: Lore | null; // null: deleted, or not in this group
  open: boolean;
  progress: Progress[]; // one row per person who was there
  memories: Memory[]; // the ones you have voted on first, so you can go back through them
  votes: Record<string, boolean>;
};

const NEEDED = 3; // people done before a reveal, as in reveal_lore
const CHECK_EVERY = 5000;

async function fetchStatus(id: string): Promise<Pick<Vote, 'lore' | 'open' | 'progress'>> {
  const [lore, open, progress] = await Promise.all([
    supabase.from('lore').select('*').eq('id', id).maybeSingle<Lore>(),
    supabase.rpc('voting_open', { l: id }),
    supabase.rpc('vote_progress', { l: id }),
  ]);
  const error = lore.error ?? open.error ?? progress.error;
  if (error) throw error;
  return { lore: lore.data, open: open.data as boolean, progress: progress.data as Progress[] };
}

async function fetchVote(id: string, userId: string): Promise<Vote> {
  const [status, memories, mine] = await Promise.all([
    fetchStatus(id),
    supabase.from('memories').select('*').eq('lore_id', id).order('created_at').returns<Memory[]>(),
    supabase.from('memory_votes').select('memory_id, keep').eq('lore_id', id).eq('user_id', userId).returns<{ memory_id: string; keep: boolean }[]>(),
  ]);
  if (memories.error) throw memories.error;
  if (mine.error) throw mine.error;
  const votes = Object.fromEntries(mine.data.map((v) => [v.memory_id, v.keep]));
  const voted = (m: Memory) => m.id in votes;
  return { ...status, votes, memories: [...memories.data.filter(voted), ...memories.data.filter((m) => !voted(m))] };
}

export default function VoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession().session!.user.id;
  const [vote, setVote] = useState<Vote | null>(null);
  const [at, setAt] = useState(0); // the memory on top of the pile; memories.length once done
  const [error, setError] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const load = useCallback(async () => {
    try {
      const fresh = await fetchVote(id, userId);
      setVote(fresh);
      setAt(Object.keys(fresh.votes).length);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id, userId]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const finished = !!vote?.open && vote.memories.length > 0 && at >= vote.memories.length;

  // While you wait, watch for others finishing, a memory added late, or someone else revealing.
  const check = useCallback(async () => {
    await saving.current;
    const status = await fetchStatus(id).catch(() => null); // a missed check is retried by the next one
    if (!status) return;
    if (status.lore && status.open && !status.progress.find((p) => p.user_id === userId)?.done) return load();
    setVote((v) => v && { ...v, ...status });
  }, [id, userId, load]);
  useFocusEffect(
    useCallback(() => {
      if (!finished) return;
      void check();
      const timer = setInterval(check, CHECK_EVERY);
      return () => clearInterval(timer);
    }, [finished, check]),
  );

  // Moves on at once and saves behind, in order. A vote that didn't save starts you again from what did.
  function cast(m: Memory, keep: boolean) {
    setUnsaved(false);
    setVote((v) => v && { ...v, votes: { ...v.votes, [m.id]: keep } });
    setAt((i) => i + 1);
    saving.current = saving.current.then(async () => {
      const { error } = await supabase.from('memory_votes').upsert({ memory_id: m.id, lore_id: id, keep });
      if (!error) return;
      setUnsaved(true);
      await load();
    });
  }

  const event = { pathname: '/lore/[id]', params: { id } } as const;
  if (error) return <Message title="Couldn't load the vote" body={error} action="Try again" onPress={load} />;
  if (!vote) return <View style={[ui.screen, { justifyContent: 'center' }]}><ActivityIndicator color={colors.accent} /></View>;

  const { lore, open, progress, memories, votes } = vote;
  if (!lore) return <Message title="This event is gone" body="It was deleted, or it belongs to another group." action="Go to the timeline" onPress={async () => router.replace('/')} />;
  if (lore.revealed_at)
    return (
      <>
        <Stack.Screen options={{ title: lore.title }} />
        <Reveal lore={lore} onDone={() => router.dismissTo(event)} />
      </>
    );
  const toEvent = async () => router.dismissTo(event);
  if (lore.size === 'small') return <Message title="No vote on this one" body="Only big events get a vote." action="Open it" onPress={toEvent} />;
  if (!open) return <Message title={`Voting opens ${formatDate(lore.ends_on)}`} body={`That's the last day of ${lore.title}. Keep adding memories until then.`} action="Open the event" onPress={toEvent} />;
  if (memories.length === 0) return <Message title="Nothing to vote on yet" body={`Add photos, videos or words to ${lore.title} first.`} action="Open the event" onPress={toEvent} />;
  if (!progress.some((p) => p.user_id === userId))
    return <Waiting title="You weren't there" body={`Only people who were at ${lore.title} vote. You'll see the winners when they reveal them.`} progress={progress} />;
  if (finished) return <Done lore={lore} progress={progress} onChange={() => setAt(0)} onUndo={() => setAt(at - 1)} onReveal={load} />;

  return <Swipe lore={lore} memories={memories} at={at} votes={votes} unsaved={unsaved} onVote={cast} onUndo={() => setAt(at - 1)} />;
}

function Swipe({ lore, memories, at, votes, unsaved, onVote, onUndo }: {
  lore: Lore;
  memories: Memory[];
  at: number;
  votes: Record<string, boolean>;
  unsaved: boolean;
  onVote: (m: Memory, keep: boolean) => void;
  onUndo: () => void;
}) {
  const { nameOf } = useMembers();
  const pile = useRef<Swiper>(null);
  const undo = useRef(onUndo);
  undo.current = () => at > 0 && onUndo();

  // Computer: left skips, right keeps, Backspace undoes.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web') return;
      const onKey = (e: KeyboardEvent) => {
        if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'ArrowRight') pile.current?.swipe(true);
        else if (e.key === 'ArrowLeft') pile.current?.swipe(false);
        else if (e.key === 'Backspace') undo.current();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []),
  );

  const keeps = lore.starts_on === lore.ends_on ? 3 : 10; // as in reveal_lore
  const earlier = votes[memories[at].id]; // set when you come back to a memory
  const hint =
    earlier !== undefined ? `You ${earlier ? 'kept' : 'skipped'} this one. Swipe again to keep or change that.`
    : `${memories.length > keeps ? `The ${keeps} most kept become core memories.` : 'What at least half of you keep becomes a core memory.'} Votes are secret until the reveal.`;
  return (
    <View style={styles.swipe}>
      <View style={styles.head}>
        <View style={styles.headRow}>
          <Text numberOfLines={1} style={[ui.heading, { flexShrink: 1 }]}>{lore.title}</Text>
          <Text style={[ui.muted, ui.number]}>{at + 1} of {memories.length}</Text>
        </View>
        <View style={styles.track}><View style={[styles.fill, { width: `${(at / memories.length) * 100}%` }]} /></View>
        {unsaved
          ? <Text style={ui.error}>That vote didn't save. Swipe it again.</Text>
          : <Text style={ui.muted}>{hint}</Text>}
      </View>
      <VotePile ref={pile} memories={memories} at={at} nameOf={nameOf} onVote={onVote} />
      <View style={styles.actions}>
        <Tap label="Skip" onPress={() => pile.current?.swipe(false)} style={[styles.action, styles.skip]}>
          <Icon name="close" size={22} color={colors.text} />
          <Text style={styles.actionText}>Skip</Text>
        </Tap>
        <Tap label="Undo" disabled={at === 0} onPress={onUndo} style={[styles.undo, at === 0 && { opacity: 0.3 }]}>
          <Icon name="undo" size={24} color={colors.text} />
        </Tap>
        <Tap label="Keep" onPress={() => pile.current?.swipe(true)} style={[styles.action, styles.keep]}>
          <Icon name="check" size={22} color={colors.onAccent} />
          <Text style={[styles.actionText, { color: colors.onAccent }]}>Keep</Text>
        </Tap>
      </View>
    </View>
  );
}

function Done({ lore, progress, onChange, onUndo, onReveal }: { lore: Lore; progress: Progress[]; onChange: () => void; onUndo: () => void; onReveal: () => Promise<void> }) {
  const { nameOf } = useMembers();
  const [error, setError] = useState<string | null>(null);
  const done = progress.filter((p) => p.done).length;
  const missing = progress.filter((p) => !p.done).map((p) => nameOf(p.user_id));
  const ready = done >= NEEDED;

  async function reveal() {
    const { error } = await supabase.rpc('reveal_lore', { l: lore.id });
    await onReveal(); // also shows the winners when someone else was faster
    setError(error?.message ?? null);
  }

  return (
    <Waiting
      title="Your votes are in"
      body={
        !ready ? `${NEEDED - done} more to go before anyone can reveal the winners.`
        : missing.length === 0 ? 'Everyone has voted. Reveal the winners to the whole group.'
        : `You can reveal now. That ends the vote, so ${missing.length > 2 ? `${missing.length} people` : missing.join(' and ')} won't get a say.`
      }
      progress={progress}
    >
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Reveal core memories" disabled={!ready} onPress={reveal} />
      <View style={styles.links}>
        <Tap onPress={onUndo} style={styles.link}><Text style={ui.link}>Undo last</Text></Tap>
        <Tap onPress={onChange} style={styles.link}><Text style={ui.link}>Change my votes</Text></Tap>
      </View>
    </Waiting>
  );
}

// Who has finished, without how they voted.
function Waiting({ title, body, progress, children }: { title: string; body: string; progress: Progress[]; children?: React.ReactNode }) {
  const { people: everyone, nameOf } = useMembers();
  const people = [...progress].sort((a, b) => Number(b.done) - Number(a.done));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
        <Text style={styles.big}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
        <View style={{ marginTop: 12 }}>
          {people.map((p) => (
            <View key={p.user_id} style={[ui.row, { alignItems: 'center' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1, opacity: p.done ? 1 : 0.55 }}>
                <Avatar url={everyone.find((m) => m.id === p.user_id)?.avatar_url ?? null} name={nameOf(p.user_id)} size={36} />
                <Text numberOfLines={1} style={{ fontWeight: '600', flexShrink: 1 }}>{nameOf(p.user_id)}</Text>
              </View>
              {p.done
                ? <Icon name="check" size={22} color={colors.accent} accessibilityLabel="Done" />
                : <Text style={ui.muted}>Not yet</Text>}
            </View>
          ))}
        </View>
      </ScrollView>
      {children && <View style={styles.foot}>{children}</View>}
    </View>
  );
}

function Message({ title, body, action, onPress }: { title: string; body: string; action: string; onPress: () => Promise<unknown> }) {
  return (
    <View style={[ui.screen, { justifyContent: 'center', padding: 24 }]}>
      <Text style={styles.big}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      <SubmitButton label={action} onPress={onPress} style={{ marginTop: 12 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  swipe: { flex: 1, backgroundColor: colors.bg },
  head: { padding: 16, paddingBottom: 8, gap: 8 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  track: { height: 3, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: colors.accent },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingBottom: 28 },
  action: { flex: 1, height: 56, borderRadius: 28, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 18, fontWeight: '800' },
  skip: { backgroundColor: colors.raised },
  keep: { backgroundColor: colors.accent },
  undo: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  big: { fontSize: 32, lineHeight: 37, fontWeight: '800', letterSpacing: -0.9 },
  body: { color: colors.muted, lineHeight: 23 },
  foot: { padding: 16, paddingBottom: 28, gap: 8, borderTopWidth: 1, borderColor: colors.border },
  links: { flexDirection: 'row', justifyContent: 'space-around' },
  link: { padding: 10 },
});
