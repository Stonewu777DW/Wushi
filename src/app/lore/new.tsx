import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { today } from '../../lib/klore';
import { createLore, datesWithYear, fetchSameDay, messageOf, MIN_PEOPLE, setPeople, SMALL_LORE_FILES, type Draft, type SameDayLore } from '../../lib/lore';
import { Chip, DateField, datesOk, label, MemoryTray, newDraft, PeoplePicker, readyDrafts, saveDrafts } from '../../lib/LoreForms';
import { useMembers } from '../../lib/members';
import { useSession } from '../../lib/session';
import { SubmitButton } from '../../lib/SubmitButton';
import { colors, placeholder, ui } from '../../lib/ui';

const EVENT_FILES = 20; // at a time

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA');
};

export default function NewLoreScreen() {
  const params = useLocalSearchParams<{ size?: string }>();
  const size = params.size === 'big' ? 'big' : 'small';
  const { group, loading } = useActiveGroup();
  const { members } = useMembers();
  const me = useSession().session!.user.id;

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [starts, setStarts] = useState(today);
  const [ends, setEnds] = useState(today);
  const [people, setPicked] = useState([me]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [sameDay, setSameDay] = useState<SameDayLore[]>([]);
  const [joining, setJoining] = useState<SameDayLore | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const created = useRef<string | null>(null); // saved, but some memories still have to upload

  const last = size === 'big' ? ends : starts;
  const dated = datesOk(size, starts, last);
  useEffect(() => {
    if (!group || !dated) return setSameDay([]);
    let live = true;
    // Only a hint: if it can't load, adding still works.
    fetchSameDay(group.id, size, starts, last).then((l) => live && setSameDay(l), () => live && setSameDay([]));
    return () => {
      live = false;
    };
  }, [group, size, starts, last, dated]);

  if (loading) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;
  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join or create a group first.</Text><Link href="/groups" style={ui.link}>Go to groups</Link></View>;
  const groupId = group.id;
  if (members.length > 0 && members.length < MIN_PEOPLE) {
    return (
      <View style={ui.screen}>
        <Text style={ui.heading}>It takes {MIN_PEOPLE} to make lore</Text>
        <Text style={ui.muted}>Get more of your friends in here first.</Text>
        <Link href="/group" style={ui.link}>Invite friends</Link>
      </View>
    );
  }

  // Joining keeps what was already typed: it becomes a words memory.
  function join(l: SameDayLore) {
    const typed = [title.trim(), caption.trim()].filter(Boolean).join('. ');
    if (typed) setDrafts([newDraft(null, typed), ...drafts]);
    setTitle('');
    setCaption('');
    setError(null);
    setJoining(l);
  }

  async function submit() {
    setError(null);
    setSaving(true);
    try {
      let id = joining?.id ?? created.current;
      if (joining) {
        const there = joining.people.map((p) => p.user_id);
        if (!there.includes(me)) await setPeople(joining.id, [...there, me]);
      }
      id ??= created.current = await createLore(groupId, { size, title: title.trim(), caption, starts_on: starts, ends_on: last, people });
      await saveDrafts(drafts, { groupId, loreId: id, userId: me }, setDrafts);
      router.replace(`/lore/${id}`);
    } catch (e) {
      setError(created.current ? `${messageOf(e)} It's on the timeline, but these memories aren't saved yet.` : messageOf(e));
      setSaving(false);
    }
  }

  const limit = joining ? (joining.size === 'big' ? EVENT_FILES : SMALL_LORE_FILES - joining.files[0].count) : size === 'big' ? EVENT_FILES : SMALL_LORE_FILES;
  const ready = joining || created.current ? readyDrafts(drafts).length > 0 : title.trim() !== '' && dated && people.length >= MIN_PEOPLE;
  const waiting = readyDrafts(drafts).length;
  const tray = <MemoryTray drafts={drafts} onChange={setDrafts} limit={limit} disabled={saving} />;
  const button = (
    <>
      {error && <Text style={ui.error}>{error}</Text>}
      {saving && waiting > 0 && <Text style={ui.muted}>Saving, {waiting} to go. Keep this open.</Text>}
      <SubmitButton label={created.current ? 'Try again' : joining ? `Add to ${joining.title}` : 'Add to timeline'} disabled={!ready} onPress={submit} />
      {created.current && !saving && <Link href={`/lore/${created.current}`} replace style={[ui.link, { textAlign: 'center' }]}>Leave them out</Link>}
    </>
  );

  if (joining || created.current) {
    return (
      <ScrollView keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <View style={{ gap: 2 }}>
          <Text style={ui.title}>{joining?.title ?? title}</Text>
          <Text style={ui.muted}>{datesWithYear(joining ?? { starts_on: starts, ends_on: last })}</Text>
        </View>
        {tray}
        {button}
        {joining && !saving && <Text accessibilityRole="button" onPress={() => setJoining(null)} style={[ui.link, { textAlign: 'center' }]}>No, make a new one</Text>}
      </ScrollView>
    );
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: 40 }}>
      <View style={{ gap: 10 }}>
        <Text style={ui.title}>{size === 'big' ? 'Big event' : 'What happened?'}</Text>
        <TextInput style={ui.input} accessibilityLabel="Title" placeholder={size === 'big' ? 'Name it, like Las Vegas Trip' : 'Name it, like Questionable Baseball'} placeholderTextColor={placeholder} maxLength={60} value={title} onChangeText={setTitle} />
        <TextInput style={ui.input} accessibilityLabel="One line about it" placeholder="One line about it, if you want" placeholderTextColor={placeholder} maxLength={140} value={caption} onChangeText={setCaption} />
      </View>

      <View style={{ gap: 10 }}>
        <Text style={label}>When</Text>
        {size === 'big' ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1, gap: 4 }}><Text style={ui.muted}>First day</Text><DateField name="First day" value={starts} onChange={(d) => { setStarts(d); if (d > ends) setEnds(d); }} /></View>
            <View style={{ flex: 1, gap: 4 }}><Text style={ui.muted}>Last day</Text><DateField name="Last day" value={ends} min={starts} onChange={setEnds} /></View>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip text="Today" on={starts === today()} onPress={() => setStarts(today())} />
              <Chip text="Yesterday" on={starts === daysAgo(1)} onPress={() => setStarts(daysAgo(1))} />
            </View>
            <DateField key={starts === today() || starts === daysAgo(1) ? starts : 'typed'} name="Date" value={starts} max={today()} onChange={setStarts} />
          </>
        )}
        {!dated && <Text style={ui.error}>{size === 'small' && starts > today() ? 'Pick a day that already happened.' : size === 'big' && starts && ends ? 'The last day is before the first.' : 'Pick a date.'}</Text>}
        {sameDay.map((l) => (
          <View key={l.id} style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>{l.title}</Text>
              <Text style={ui.muted}>{datesWithYear(l)}. Part of this one?</Text>
            </View>
            <Chip text="Add to it" on={false} onPress={() => join(l)} />
          </View>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <Text style={label}>Who was there</Text>
        <PeoplePicker members={members} picked={people} locked={me} onChange={setPicked} />
        {people.length < MIN_PEOPLE && <Text style={ui.muted}>Lore needs at least {MIN_PEOPLE} people.</Text>}
      </View>

      <View style={{ gap: 10 }}>
        <Text style={label}>{size === 'big' ? 'First memories, if there are any yet' : 'Memories'}</Text>
        {tray}
      </View>
      <View style={{ gap: 10 }}>{button}</View>
    </ScrollView>
  );
}
