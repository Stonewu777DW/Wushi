import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { Avatar } from '../../lib/Avatar';
import { today, type Lore, type Quote } from '../../lib/klore';
import { useMembers } from '../../lib/members';
import { cleanQuote, dayLabel, parsePastDate, quoteType, yesterday } from '../../lib/quotes';
import { useSession } from '../../lib/session';
import { SubmitButton } from '../../lib/SubmitButton';
import { supabase } from '../../lib/supabase';
import { colors, placeholder, ui } from '../../lib/ui';

type Event = Pick<Lore, 'id' | 'title' | 'starts_on' | 'ends_on'>;
const FEW_EVENTS = 5;

// ?id= edits that quote, ?lore= starts with that event picked, ?back=1 returns to the screen that opened it.
export default function QuoteScreen() {
  const { id, lore, back } = useLocalSearchParams<{ id?: string; lore?: string; back?: string }>();
  const { group, loading } = useActiveGroup();
  const userId = useSession().session?.user.id;
  const groupId = group?.id;
  const [loaded, setLoaded] = useState<{ events: Event[]; quote: Quote | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!groupId) return;
    let current = true;
    async function load(g: string) {
      const [events, quote] = await Promise.all([
        supabase.from('lore').select('id, title, starts_on, ends_on').eq('group_id', g).lte('starts_on', today())
          .order('starts_on', { ascending: false }).returns<Event[]>(),
        id ? supabase.from('quotes').select('*').eq('id', id).eq('group_id', g).maybeSingle<Quote>() : null,
      ]);
      if (!current) return;
      if (quote?.error) return setError("Couldn't load this quote. Check your connection.");
      if (id && !quote?.data) return setError('This quote is gone.');
      if (quote?.data && quote.data.created_by !== userId) return setError('Only the person who added a quote can change it.');
      // Without events the quote can still be saved: attaching one is optional.
      setLoaded({ events: events.data ?? [], quote: quote?.data ?? null });
    }
    void load(groupId);
    return () => { current = false; };
  }, [groupId, id, userId]);

  return (
    <>
      <Stack.Screen options={{ title: id ? 'Edit quote' : 'Add a quote' }} />
      {!loading && !group ? (
        <View style={ui.screen}>
          <Text style={ui.muted}>Join or create a group first.</Text>
          <Link href="/groups" replace style={ui.link}>Go to groups</Link>
        </View>
      ) : error ? (
        <View style={ui.screen}>
          <Text style={ui.error}>{error}</Text>
          <Link href="/quotes" replace style={ui.link}>See all quotes</Link>
        </View>
      ) : !loaded || !groupId ? (
        <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>
      ) : (
        <QuoteForm groupId={groupId} events={loaded.events} quote={loaded.quote} startLore={lore} goBack={!!id || !!back} />
      )}
    </>
  );
}

function QuoteForm({ groupId, events, quote, startLore, goBack }: {
  groupId: string;
  events: Event[];
  quote: Quote | null;
  startLore?: string;
  goBack: boolean;
}) {
  const { members } = useMembers();
  const [body, setBody] = useState(quote?.body ?? '');
  const [saidBy, setSaidBy] = useState(quote?.said_by ?? null);
  const [name, setName] = useState(quote?.said_by_name ?? '');
  const [loreId, setLoreId] = useState(quote?.lore_id ?? startLore ?? null);
  const [picked, setPicked] = useState<string | null>(quote?.said_on ?? null);
  const [typed, setTyped] = useState('');
  const [allEvents, setAllEvents] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Until a day is chosen, it is the event's day, else today.
  const event = events.find((e) => e.id === loreId);
  const eventDay = event && (event.ends_on >= today() ? today() : event.starts_on);
  const date = typed ? parsePastDate(typed) : picked ?? eventDay ?? today();
  const days = [...new Set([today(), yesterday(), eventDay, picked].filter((d) => d != null))];

  const text = cleanQuote(body);
  const valid = text !== '' && (saidBy !== null || name.trim() !== '') && date !== null;
  const shownEvents = events.filter((e, i) => allEvents || i < FEW_EVENTS || e.id === loreId);

  function leave() {
    if (goBack && router.canGoBack()) router.back();
    else router.dismissTo('/quotes');
  }

  async function save() {
    setError(null);
    const row = { body: text, said_by: saidBy, said_by_name: saidBy ? null : name.trim(), said_on: date, lore_id: event?.id ?? null };
    const { error } = quote
      ? await supabase.from('quotes').update(row).eq('id', quote.id)
      : await supabase.from('quotes').insert({ ...row, group_id: groupId });
    if (error) return setError(`Couldn't save: ${error.message}`);
    leave();
  }

  async function remove(q: Quote) {
    setError(null);
    const { error } = await supabase.from('quotes').delete().eq('id', q.id);
    if (error) return setError(`Couldn't delete: ${error.message}`);
    leave();
  }

  const label = { fontWeight: '700', marginTop: 8 } as const;
  const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
  const pill = (on: boolean) => [ui.pill, { minHeight: 40, justifyContent: 'center', maxWidth: '100%' } as const, on && ui.pillActive];

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12 }} keyboardShouldPersistTaps="handled">
      <TextInput
        autoFocus={!quote}
        multiline
        style={[ui.input, quoteType(body), { height: 132, textAlignVertical: 'top' }]}
        placeholder="What did they say?"
        placeholderTextColor={placeholder}
        accessibilityLabel="Quote"
        maxLength={280}
        value={body}
        onChangeText={setBody}
      />

      <Text style={label}>Who said it</Text>
      <View style={wrap}>
        {members.map((m) => {
          const on = m.id === saidBy;
          return (
            <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={m.name} accessibilityState={{ selected: on }}
              onPress={() => { setSaidBy(on ? null : m.id); setName(''); }}
              style={[pill(on), { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6 }]}>
              <Avatar url={m.avatar_url} name={m.name} size={28} />
              <Text numberOfLines={1} style={[{ flexShrink: 1 }, on && ui.pillActiveText]}>{m.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput style={ui.input} placeholder="Or type a name, e.g. Karaoke guy" placeholderTextColor={placeholder} accessibilityLabel="Name of someone else"
        maxLength={40} value={name} onChangeText={(t) => { setName(t); setSaidBy(null); }} />

      <Text style={label}>When</Text>
      <View style={wrap}>
        {days.map((d) => {
          const on = !typed && d === date;
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setTyped(''); setPicked(d); }} style={pill(on)}>
              <Text style={on && ui.pillActiveText}>{dayLabel(d)}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput style={ui.input} placeholder="Or type a date, e.g. 8/14 or 8/14/2019" placeholderTextColor={placeholder} accessibilityLabel="Date"
        maxLength={10} value={typed} onChangeText={setTyped} />
      {typed !== '' && !date && <Text style={ui.error}>Type a past date like 8/14 or 8/14/2019.</Text>}

      {events.length > 0 && (
        <>
          <Text style={label}>Part of an event? (optional)</Text>
          <View style={wrap}>
            {shownEvents.map((e) => {
              const on = e.id === loreId;
              return (
                <Pressable key={e.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setLoreId(on ? null : e.id)} style={pill(on)}>
                  <Text numberOfLines={1} style={on && ui.pillActiveText}>{e.title}</Text>
                </Pressable>
              );
            })}
            {shownEvents.length < events.length && (
              <Pressable accessibilityRole="button" onPress={() => setAllEvents(true)} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 8 }}>
                <Text style={ui.link}>Show all</Text>
              </Pressable>
            )}
          </View>
        </>
      )}

      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Save quote" disabled={!valid} onPress={save} style={{ marginTop: 8 }} />
      {quote && (confirming ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => setConfirming(false)} style={[ui.button, { flex: 1, backgroundColor: colors.raised }]}>
            <Text style={{ fontWeight: '700' }}>Keep it</Text>
          </Pressable>
          <SubmitButton label="Delete for good" variant="danger" onPress={() => remove(quote)} style={{ flex: 1 }} />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setConfirming(true)} style={{ padding: 14, alignItems: 'center' }}>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>Delete quote</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
