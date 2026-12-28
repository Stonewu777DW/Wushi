import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Section, Tap } from '../../lib/Card';
import { fetchBoard, fetchMyPicks, TOP, useLoad, type Board } from '../../lib/hall';
import { EntryRow, Loading } from '../../lib/HallParts';
import { useMembers, type Member, type Person } from '../../lib/members';
import { useSession } from '../../lib/session';
import { SubmitButton } from '../../lib/SubmitButton';
import { supabase } from '../../lib/supabase';
import { Text } from '../../lib/Text';
import { colors, placeholder, ui } from '../../lib/ui';

export default function BoardScreen() {
  const { board: id } = useLocalSearchParams<{ board: string }>();
  const me = useSession().session!.user.id;
  const { members, people } = useMembers();
  const { data, error, reload } = useLoad(
    useCallback(async () => {
      const [board, picks] = await Promise.all([fetchBoard(id), fetchMyPicks(id, me)]);
      return { board, picks };
    }, [id, me]),
  );

  if (!data) return <Loading error={error} retry={reload} />;
  const { board, picks } = data;
  if (!board) return <View style={ui.screen}><Text style={ui.muted}>This board is gone.</Text></View>;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 32 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: board.name }} />
      {error && <Text style={ui.error}>{error}</Text>}
      {board.entries.length > 0 && (
        <>
          <Section title="Group top 5">
            {board.top.length === 0 && <Text style={ui.muted}>No picks yet. Yours can be the first.</Text>}
            <View>{board.top.map((e, i) => <EntryRow key={e.id} entry={e} people={people} rank={i + 1} />)}</View>
          </Section>
          <MyTop board={board} saved={picks} people={people} reload={reload} />
        </>
      )}
      <AddEntry board={board} members={members} reload={reload} />
      {board.kind === 'custom' && board.created_by === me && <DeleteBoard board={board} />}
    </ScrollView>
  );
}

function MyTop({ board, saved, people, reload }: { board: Board; saved: string[]; people: Person[]; reload: () => Promise<void> }) {
  const [draft, setDraft] = useState<string[] | null>(null); // null: same as saved
  const [error, setError] = useState<string | null>(null);
  const entryOf = new Map(board.entries.map((e) => [e.id, e]));
  // An entry deleted by its maker meanwhile drops out.
  const mine = (draft ?? saved).filter((id) => entryOf.has(id));
  const others = board.entries.filter((e) => !mine.includes(e.id));
  const full = mine.length >= TOP;

  const swap = (i: number) => {
    const next = [...mine];
    [next[i], next[i + 1]] = [next[i + 1], next[i]];
    setDraft(next);
  };

  async function save() {
    const { error } = await supabase.rpc('set_hof_picks', { b: board.id, entries: mine });
    if (error) return setError(error.message);
    setError(null);
    await reload();
    setDraft(null);
  }

  return (
    <Section title="Your top 5">
      {mine.length === 0 && <Text style={ui.muted}>Tap your favorite first.</Text>}
      <View>
        {mine.map((id, i) => {
          const e = entryOf.get(id)!;
          return (
            <EntryRow
              key={id}
              entry={e}
              people={people}
              rank={i + 1}
              right={
                <View style={{ flexDirection: 'row' }}>
                  <IconButton name="chevron-up" label={`Move ${e.name} up`} disabled={i === 0} onPress={() => swap(i - 1)} />
                  <IconButton name="chevron-down" label={`Move ${e.name} down`} disabled={i === mine.length - 1} onPress={() => swap(i)} />
                  <IconButton name="close" label={`Take ${e.name} out`} onPress={() => setDraft(mine.filter((x) => x !== id))} />
                </View>
              }
            />
          );
        })}
      </View>
      {others.length > 0 && (
        <View style={styles.chips}>
          {others.map((e) => (
            <Tap key={e.id} disabled={full} onPress={() => setDraft([...mine, e.id])} label={`Add ${e.name} to your top 5`} style={[styles.chip, full && { opacity: 0.4 }]}>
              <Icon name="plus" size={16} color={colors.accent} />
              <Text>{e.name}</Text>
            </Tap>
          ))}
        </View>
      )}
      {error && <Text style={ui.error}>{error}</Text>}
      {draft && <SubmitButton label="Save your top 5" onPress={save} />}
    </Section>
  );
}

function IconButton({ name, label, disabled, onPress }: { name: 'chevron-up' | 'chevron-down' | 'close'; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Tap label={label} disabled={disabled} onPress={onPress} style={[styles.icon, disabled && { opacity: 0.25 }]}>
      <Icon name={name} size={22} color={colors.text} />
    </Tap>
  );
}

const NEW_LABEL = { characters: 'Someone the group met', locations: 'Place', custom: 'Name' };

function AddEntry({ board, members, reload }: { board: Board; members: Member[]; reload: () => Promise<void> }) {
  const empty = board.entries.length === 0;
  const [open, setOpen] = useState(empty);
  const [member, setMember] = useState<Member | null>(null);
  const [name, setName] = useState('');
  const [why, setWhy] = useState('');
  const [error, setError] = useState<string | null>(null);

  const entryName = member?.name ?? name.trim();
  const free = members.filter((m) => !board.entries.some((e) => e.member_id === m.id));
  const taken = !member && board.entries.some((e) => e.name.toLowerCase() === entryName.toLowerCase());

  async function add() {
    const { error } = await supabase
      .from('hof_entries')
      .insert({ board_id: board.id, group_id: board.group_id, name: entryName, member_id: member?.id ?? null, why: why.trim() || null });
    if (error) return setError(error.message);
    setError(null);
    setMember(null);
    setName('');
    setWhy('');
    setOpen(false);
    await reload();
  }

  if (!open) return <Tap onPress={() => setOpen(true)} style={ui.buttonOutline}><Text style={ui.buttonOutlineText}>Add to this board</Text></Tap>;
  return (
    <Section title={empty ? 'Add the first one' : 'Add to this board'}>
      {board.kind === 'characters' && free.length > 0 && (
        <View style={styles.chips}>
          {free.map((m) => {
            const on = member?.id === m.id;
            return (
              <Tap key={m.id} onPress={() => setMember(on ? null : m)} style={[ui.pill, on && ui.pillActive]}>
                <Text style={on && ui.pillActiveText}>{m.name}</Text>
              </Tap>
            );
          })}
        </View>
      )}
      {!member && <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder={NEW_LABEL[board.kind]} maxLength={40} value={name} onChangeText={setName} />}
      <TextInput style={ui.input} placeholderTextColor={placeholder} placeholder="Why? (optional)" maxLength={140} value={why} onChangeText={setWhy} />
      {taken && <Text style={ui.error}>{entryName} is already on this board.</Text>}
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Add" onPress={add} disabled={!entryName || taken} />
    </Section>
  );
}

function DeleteBoard({ board }: { board: Board }) {
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    const { error } = await supabase.from('hof_boards').delete().eq('id', board.id);
    if (error) return setError(error.message);
    router.replace('/hall');
  }

  if (!sure) return <Tap onPress={() => setSure(true)} style={{ alignItems: 'center', padding: 8 }}><Text style={ui.muted}>Delete board</Text></Tap>;
  return (
    <View style={{ gap: 10 }}>
      <Text>Delete {board.name} and everyone's picks on it?</Text>
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Delete board" variant="danger" onPress={remove} />
      <Tap onPress={() => setSure(false)} style={{ alignItems: 'center', padding: 8 }}><Text style={ui.muted}>Keep it</Text></Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 8, paddingLeft: 10, paddingRight: 14 },
  icon: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
});
