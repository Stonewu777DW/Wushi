import { useCallback, useState } from 'react';
import { Image, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Section, Tap } from '../../../lib/Card';
import { ENTRY_COLUMNS, fetchBoard, useLoad, type Entry, type Photo } from '../../../lib/hall';
import { Loading, Portrait } from '../../../lib/HallParts';
import { formatDates, type Lore } from '../../../lib/klore';
import { useMediaUrl } from '../../../lib/media';
import { useMembers } from '../../../lib/members';
import { useSession } from '../../../lib/session';
import { SubmitButton } from '../../../lib/SubmitButton';
import { supabase } from '../../../lib/supabase';
import { Text } from '../../../lib/Text';
import { colors, placeholder, ui } from '../../../lib/ui';

type Photos = Photo & { kind: string };
type TaggedLore = Pick<Lore, 'id' | 'title' | 'caption' | 'starts_on' | 'ends_on' | 'cover_id'> & { memories: Photos[] };

async function fetchEntry(id: string) {
  const [entry, tags] = await Promise.all([
    supabase.from('hof_entries').select(ENTRY_COLUMNS).eq('id', id).maybeSingle<Entry>(),
    supabase
      .from('lore_tags')
      .select('lore(id, title, caption, starts_on, ends_on, cover_id, memories!memories_lore_id_group_id_fkey(id, kind, path, thumb_path))')
      .eq('entry_id', id)
      .returns<{ lore: TaggedLore }[]>(),
  ]);
  if (entry.error ?? tags.error) throw entry.error ?? tags.error;
  if (!entry.data) return 'gone';
  const board = await fetchBoard(entry.data.board_id);
  const lore = tags.data!.map((t) => t.lore).sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  return { entry: entry.data, board: board!, lore };
}

const photosOf = (l: TaggedLore) => l.memories.filter((m) => m.kind === 'photo');

export default function EntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { members, people } = useMembers();
  const [editing, setEditing] = useState(false);
  const { data, error, reload } = useLoad(useCallback(() => fetchEntry(id), [id]));

  if (!data) return <Loading error={error} retry={reload} />;
  if (data === 'gone') return <View style={ui.screen}><Text style={ui.muted}>This one is gone from the board.</Text></View>;
  const { entry, board, lore } = data;
  const place = board.top.findIndex((e) => e.id === entry.id) + 1;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 48, gap: 28 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: board.name }} />
      <Portrait entry={entry} people={people} height={320}>
        <Text style={[ui.title, { fontSize: 34 }]}>{entry.name}</Text>
        {entry.why && <Text>{entry.why}</Text>}
        {place > 0 && <Text style={ui.link}>Number {place} in {board.name}</Text>}
      </Portrait>
      <View style={{ paddingHorizontal: 16, gap: 28 }}>
        {editing ? (
          <EditEntry entry={entry} lore={lore} close={() => setEditing(false)} reload={reload} />
        ) : (
          <View style={{ flexDirection: 'row', gap: 24 }}>
            {members.some((m) => m.id === entry.member_id) && <Tap href={`/member/${entry.member_id}`}><Text style={ui.link}>See their page</Text></Tap>}
            <Tap onPress={() => setEditing(true)}><Text style={ui.link}>Edit</Text></Tap>
          </View>
        )}
        <Section title="The lore">
          {lore.length === 0 && <Text style={ui.muted}>None yet. Open an event on the timeline and tag {entry.name}.</Text>}
          <View>{lore.map((l) => <LoreRow key={l.id} lore={l} />)}</View>
        </Section>
      </View>
    </ScrollView>
  );
}

function LoreRow({ lore }: { lore: TaggedLore }) {
  const photos = photosOf(lore);
  return (
    <Tap href={`/lore/${lore.id}`} style={styles.lore}>
      <Thumb photo={photos.find((p) => p.id === lore.cover_id) ?? photos[0]} style={styles.loreThumb} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontWeight: '700' }}>{lore.title}</Text>
        {lore.caption && <Text numberOfLines={1} style={ui.muted}>{lore.caption}</Text>}
        <Text style={ui.muted}>{formatDates(lore)}, {lore.starts_on.slice(0, 4)}</Text>
      </View>
    </Tap>
  );
}

function Thumb({ photo, style }: { photo?: Photo; style: object }) {
  const url = useMediaUrl(photo?.thumb_path ?? photo?.path);
  return url ? <Image source={{ uri: url }} resizeMode="cover" style={style} /> : <View style={[style, { backgroundColor: colors.raised }]} />;
}

// Any member can fix the words and pick a photo from the tagged lore. Only whoever added the entry can remove it.
function EditEntry({ entry, lore, close, reload }: { entry: Entry; lore: TaggedLore[]; close: () => void; reload: () => Promise<void> }) {
  const me = useSession().session!.user.id;
  const [name, setName] = useState(entry.name);
  const [why, setWhy] = useState(entry.why ?? '');
  const [photoId, setPhotoId] = useState(entry.photo_id);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photos = lore.flatMap(photosOf);

  async function save() {
    const { error } = await supabase.from('hof_entries').update({ name: name.trim(), why: why.trim() || null, photo_id: photoId }).eq('id', entry.id);
    if (error) return setError(error.message);
    await reload();
    close();
  }

  async function remove() {
    const { error } = await supabase.from('hof_entries').delete().eq('id', entry.id);
    if (error) return setError(error.message);
    router.replace(`/hall/${entry.board_id}`);
  }

  return (
    <View style={{ gap: 10 }}>
      <TextInput style={ui.input} aria-label="Name" placeholderTextColor={placeholder} placeholder="Name" maxLength={40} value={name} onChangeText={setName} />
      <TextInput style={ui.input} aria-label="Why" placeholderTextColor={placeholder} placeholder="Why?" maxLength={140} value={why} onChangeText={setWhy} />
      {photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {photos.map((p, i) => (
            <Tap key={p.id} label={`Photo ${i + 1}`} onPress={() => setPhotoId(photoId === p.id ? null : p.id)} style={[styles.photo, photoId === p.id && { borderColor: colors.accent }]}>
              <Thumb photo={p} style={{ width: 84, height: 84, borderRadius: 8 }} />
            </Tap>
          ))}
        </ScrollView>
      ) : (
        <Text style={ui.muted}>Tag {entry.name} on an event to pick a photo from it.</Text>
      )}
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Save" onPress={save} disabled={!name.trim()} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
        <Tap onPress={close}><Text style={ui.muted}>Cancel</Text></Tap>
        {entry.created_by === me && !removing && <Tap onPress={() => setRemoving(true)}><Text style={ui.error}>Remove from board</Text></Tap>}
      </View>
      {removing && <SubmitButton variant="danger" label={`Remove ${entry.name}`} onPress={remove} />}
    </View>
  );
}

const styles = StyleSheet.create({
  lore: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border },
  loreThumb: { width: 84, height: 64, borderRadius: 8 },
  photo: { borderWidth: 2, borderColor: colors.bg, borderRadius: 11 },
});
