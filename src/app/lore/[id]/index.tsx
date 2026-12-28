import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Link, router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Text } from '../../../lib/Text';
import { useActiveGroup } from '../../../lib/activeGroup';
import { AvatarStack } from '../../../lib/Avatar';
import { Section } from '../../../lib/Card';
import { today, votingOpen } from '../../../lib/klore';
import { datesWithYear, deleteLore, fetchLore, fetchTopWinner, fetchVoteProgress, messageOf, MIN_PEOPLE, setPeople, SMALL_LORE_FILES, updateLore, type Draft, type LorePage } from '../../../lib/lore';
import { DateField, datesOk, label, MemoryTray, PeoplePicker, readyDrafts, saveDrafts } from '../../../lib/LoreForms';
import { FireButton, MemoryTile, Picture } from '../../../lib/LoreMedia';
import { LoreQuotes } from '../../../lib/LoreQuotes';
import { LoreTags } from '../../../lib/LoreTags';
import { useMembers, type Member } from '../../../lib/members';
import { MemoryViewer } from '../../../lib/MemoryViewer';
import { FirstReveal } from '../../../lib/Reveal';
import { useSession } from '../../../lib/session';
import { Sheet } from '../../../lib/Sheet';
import { Stories } from '../../../lib/Stories';
import { SubmitButton } from '../../../lib/SubmitButton';
import { coverShade } from '../../../lib/TimelineItems';
import { colors, placeholder, ui } from '../../../lib/ui';
import { WuCoin } from '../../../lib/WuCoin';

const EVENT_FILES = 20; // at a time
const PREVIEW = 9; // memories shown before "See all"

export default function LoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { group, groups, setActive } = useActiveGroup();
  const { members, people: everyone, nameOf } = useMembers();
  const me = useSession().session!.user.id;
  const [lore, setLore] = useState<LorePage | null | undefined>(undefined);
  const [votes, setVotes] = useState<{ user_id: string; done: boolean }[]>([]);
  const [winner, setWinner] = useState<{ user_id: string; net: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'add' | 'edit' | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const [l, w] = await Promise.all([fetchLore(id), fetchTopWinner(id)]);
      setVotes(l && votingOpen(l) ? await fetchVoteProgress(id) : []);
      setLore(l);
      setWinner(w);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  // Opened from a notice or a link: show it in its own group's look and names.
  const groupId = lore?.group_id;
  useEffect(() => {
    if (groupId && group && groupId !== group.id && groups.some((g) => g.id === groupId)) setActive(groupId);
  }, [groupId, group, groups, setActive]);

  if (!lore) {
    return (
      <View style={ui.screen}>
        {error ? <><Text style={ui.error}>{error}</Text><Text accessibilityRole="button" onPress={load} style={ui.link}>Try again</Text></>
          : lore === null ? <><Text style={ui.heading}>This lore is gone</Text><Link href="/" replace style={ui.link}>Back to the timeline</Link></>
          : <ActivityIndicator color={colors.accent} />}
      </View>
    );
  }

  const big = lore.size === 'big';
  const wasThere = lore.people.some((p) => p.user_id === me);
  const people = lore.people.map((p) => ({ name: nameOf(p.user_id), url: everyone.find((m) => m.id === p.user_id)?.avatar_url ?? null }));
  const cover = lore.memories.find((m) => m.id === lore.cover_id) ?? (big ? lore.memories.find((m) => m.kind === 'photo') : undefined);
  const core = lore.memories.filter((m) => m.core).sort((a, b) => Number(b.id === lore.cover_id) - Number(a.id === lore.cover_id));
  const ordered = [...core, ...lore.memories.filter((m) => !m.core)]; // the viewer's order matches the page
  const voting = votingOpen(lore) && lore.memories.length > 0;
  const done = votes.filter((v) => v.done).length;
  const shown = all ? ordered : ordered.slice(0, PREVIEW);
  const files = lore.memories.filter((m) => m.kind !== 'words').length;

  const title = (
    <View style={{ padding: 16, gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, fontSize: big ? 34 : 28, lineHeight: big ? 38 : 33, fontWeight: '800', letterSpacing: -1 }}>{lore.title}</Text>
        {!big && <FireButton key={lore.fires.map((f) => f.user_id).join()} lore={lore} me={me} fires={lore.fires} />}
      </View>
      <Text style={{ fontSize: 15 }}>{datesWithYear(lore)}, {lore.people.length} of you{lore.starts_on > today() ? '' : ' there'}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ headerRight: () => <Text accessibilityRole="button" onPress={() => setSheet('edit')} style={[ui.link, { paddingHorizontal: 16, paddingVertical: 8 }]}>Edit</Text> }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        {cover ? <Picture shot={cover} style={{ height: big ? 340 : 260 }}><View style={[{ flex: 1, justifyContent: 'flex-end' }, coverShade]}>{title}</View></Picture> : title}

        <View style={{ padding: 16, paddingTop: 8, gap: 30 }}>
          <View style={{ gap: 14 }}>
            {lore.caption && <Text style={{ fontSize: 17, lineHeight: 25 }}>{lore.caption}</Text>}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <AvatarStack people={people} size={30} max={6} />
              <Text numberOfLines={2} style={[ui.muted, { flex: 1 }]}>{people.map((p) => p.name).join(', ')}</Text>
            </View>
            <LoreTags lore={lore} />
            {error && <Text style={ui.error}>{error}</Text>}
            {voting && (
              <View style={{ gap: 8 }}>
                {wasThere && (
                  <Pressable accessibilityRole="link" onPress={() => router.push(`/lore/${id}/vote`)} style={({ pressed }) => [ui.button, pressed && { opacity: 0.8 }]}>
                    <Text style={ui.buttonText}>{votes.find((v) => v.user_id === me)?.done ? 'See the vote' : 'Vote on core memories'}</Text>
                  </Pressable>
                )}
                <Text style={ui.muted}>{done} of {votes.length} have voted.</Text>
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {wasThere && <SubmitButton label="Add memories" variant="outline" style={{ flex: 1 }} onPress={async () => setSheet('add')} />}
              <SubmitButton label="Add a quote" variant="outline" style={{ flex: 1 }} onPress={async () => router.push(`/quotes/new?lore=${lore.id}&back=1`)} />
            </View>
            {!wasThere && <Text style={ui.muted}>Only people who were there add memories. Were you? <Text accessibilityRole="button" onPress={() => setSheet('edit')} style={[ui.link, { fontSize: 14 }]}>Fix who was there</Text></Text>}
          </View>

          {core.length > 0 && (
            <Section title="Core memories">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 18 }}>
                {core.map((m, i) => {
                  const wide = i === 0 || (i === core.length - 1 && core.length % 2 === 0); // no half-empty last row
                  return (
                    <View key={m.id} style={{ width: wide ? '100%' : '48.5%', gap: 7 }}>
                      <MemoryTile memory={m} large={wide} onPress={() => setOpen(m.id)} style={{ height: wide ? 224 : 140, borderRadius: 10 }} />
                      <Text style={{ fontSize: 15, fontWeight: '700' }}>
                        {m.kind !== 'words' && m.caption ? `${m.caption} ` : ''}
                        {(wide || m.kind === 'words' || !m.caption) && <Text style={{ fontSize: 15, color: colors.muted }}>added by {m.created_by === me ? 'you' : nameOf(m.created_by)}</Text>}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Section>
          )}

          <Section title="How it went">
            <Stories lore={lore} memoryId={null} me={me} nameOf={nameOf} onChanged={load} />
          </Section>

          <LoreQuotes loreId={lore.id} />

          {winner && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 14 }}>
              <Text style={{ flex: 1, fontSize: 15 }}>{lore.starts_on === lore.ends_on ? 'Won the most that day' : 'Won the most those days'}</Text>
              <Text style={{ color: colors.accent, fontWeight: '800' }}>{winner.user_id === me ? 'You' : nameOf(winner.user_id)}</Text>
              <WuCoin amount={winner.net} signed />
            </View>
          )}

          <Section title={lore.memories.length ? lore.memories.length === 1 ? '1 memory' : `All ${lore.memories.length} memories` : 'No memories yet'}>
            {lore.memories.length === 0 && <Text style={ui.muted}>{lore.starts_on > today() ? 'Fill it once it starts.' : 'Photos, a short video or just words.'}</Text>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {shown.map((m) => (
                <View key={m.id} style={{ width: '32.6%' }}>
                  <MemoryTile memory={m} onPress={() => setOpen(m.id)} style={{ aspectRatio: 1, borderRadius: 6 }} />
                </View>
              ))}
            </View>
            {ordered.length > shown.length && <Text accessibilityRole="button" onPress={() => setAll(true)} style={ui.link}>See all {ordered.length}</Text>}
          </Section>
        </View>
      </ScrollView>

      {open && lore.memories.some((m) => m.id === open) && (
        <MemoryViewer lore={lore} memories={ordered} start={open} me={me} nameOf={nameOf} onChanged={load} onClose={() => setOpen(null)} />
      )}
      {sheet === 'add' && <AddSheet lore={lore} me={me} limit={big ? EVENT_FILES : SMALL_LORE_FILES - files} onChanged={load} onClose={() => setSheet(null)} />}
      {sheet === 'edit' && <EditSheet lore={lore} me={me} members={members} onChanged={load} onClose={() => setSheet(null)} />}
      <FirstReveal lore={lore} />
    </View>
  );
}

function AddSheet({ lore, me, limit, onChanged, onClose }: { lore: LorePage; me: string; limit: number; onChanged: () => Promise<void>; onClose: () => void }) {
  const [room] = useState(limit); // the page reloads behind this sheet while files save
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saved, setSaved] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = readyDrafts(drafts).length;

  async function save() {
    setError(null);
    setSaving(true);
    try {
      await saveDrafts(drafts, { groupId: lore.group_id, loreId: lore.id, userId: me }, (left) => { setDrafts(left); setSaved((n) => n + 1); });
      await onChanged();
      onClose();
    } catch (e) {
      setError(messageOf(e));
      setSaving(false);
    }
  }

  const close = () => {
    if (saving) return;
    if (saved) void onChanged();
    onClose();
  };

  return (
    <Sheet title={`Add to ${lore.title}`} onClose={close}>
      <MemoryTray drafts={drafts} onChange={setDrafts} limit={room - (saving ? 0 : saved)} disabled={saving} />
      {error && <Text style={ui.error}>{error}</Text>}
      {saving && <Text style={ui.muted}>Saving, {waiting} to go. Keep this open.</Text>}
      <SubmitButton label={error ? 'Try again' : 'Add'} disabled={!waiting} onPress={save} />
    </Sheet>
  );
}

function EditSheet({ lore, me, members, onChanged, onClose }: { lore: LorePage; me: string; members: Member[]; onChanged: () => Promise<void>; onClose: () => void }) {
  const [title, setTitle] = useState(lore.title);
  const [caption, setCaption] = useState(lore.caption ?? '');
  const [starts, setStarts] = useState(lore.starts_on);
  const [ends, setEnds] = useState(lore.ends_on);
  const [picked, setPicked] = useState(lore.people.map((p) => p.user_id));
  const [cover, setCover] = useState(lore.cover_id);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const big = lore.size === 'big';
  const last = big ? ends : starts;
  const dated = datesOk(lore.size, starts, last);
  const photos = lore.memories.filter((m) => m.kind === 'photo');
  // Deleting takes everyone's memories with it, so it is only for lore nobody else has added to.
  const canDelete = lore.created_by === me && lore.memories.every((m) => m.created_by === me) && lore.stories.every((s) => s.author_id === me);

  async function save() {
    setError(null);
    try {
      await setPeople(lore.id, picked);
      await updateLore(lore.id, { title: title.trim(), caption: caption.trim() || null, starts_on: starts, ends_on: last, cover_id: cover });
      await onChanged();
      onClose();
    } catch (e) {
      setError(messageOf(e));
    }
  }

  async function remove() {
    setError(null);
    try {
      await deleteLore(lore);
      router.dismissTo('/');
    } catch (e) {
      setError(messageOf(e));
    }
  }

  return (
    <Sheet title="Edit" onClose={onClose}>
      <TextInput style={ui.input} accessibilityLabel="Title" placeholder="Title" placeholderTextColor={placeholder} maxLength={60} value={title} onChangeText={setTitle} />
      <TextInput style={ui.input} accessibilityLabel="One line about it" placeholder="One line about it" placeholderTextColor={placeholder} maxLength={140} value={caption} onChangeText={setCaption} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}><Text style={ui.muted}>{big ? 'First day' : 'Day'}</Text><DateField name="First day" value={starts} max={big ? undefined : today()} onChange={setStarts} /></View>
        {big && <View style={{ flex: 1, gap: 4 }}><Text style={ui.muted}>Last day</Text><DateField name="Last day" value={ends} min={starts} onChange={setEnds} /></View>}
      </View>
      {!dated && <Text style={ui.error}>Check the dates.</Text>}
      <Text style={label}>Who was there</Text>
      <PeoplePicker members={members} picked={picked} onChange={setPicked} />
      {picked.length < MIN_PEOPLE && <Text style={ui.muted}>Lore needs at least {MIN_PEOPLE} people.</Text>}
      {photos.length > 0 && (
        <>
          <Text style={label}>Cover</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            {photos.map((m) => (
              <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ checked: cover === m.id }} accessibilityLabel={m.caption ?? 'Photo'} onPress={() => setCover(m.id)}>
                <Picture shot={m} style={{ width: 92, height: 92, borderRadius: 10, borderWidth: 3, borderColor: cover === m.id ? colors.accent : colors.bg }} />
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Save" disabled={!title.trim() || !dated || picked.length < MIN_PEOPLE} onPress={save} />
      {canDelete && (deleting ? (
        <View style={{ gap: 10 }}>
          <Text>Delete {lore.title} and everything in it?</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <SubmitButton label="Keep it" variant="outline" style={{ flex: 1 }} onPress={async () => setDeleting(false)} />
            <SubmitButton label="Delete" variant="danger" style={{ flex: 1 }} onPress={remove} />
          </View>
        </View>
      ) : <Text accessibilityRole="button" onPress={() => setDeleting(true)} style={{ color: colors.danger, fontWeight: '600', textAlign: 'center', padding: 8 }}>Delete</Text>)}
    </Sheet>
  );
}
