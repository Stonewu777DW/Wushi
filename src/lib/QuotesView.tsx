// The Quotes channel. It scrolls by itself: give it a box with flex: 1. An event's own quotes are in LoreQuotes.tsx.
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import { useActiveGroup } from './activeGroup';
import { Avatar } from './Avatar';
import { Tap } from './Card';
import type { Member } from './members';
import { dayLabel, fetchQuotes, quoteType, speakerOf, type QuoteRow } from './quotes';
import { useSession } from './session';
import { colors, ui } from './ui';

const MAX_PEOPLE = 6; // filter pills; anyone else is one tap on their name away

type Loaded = { key: string; quotes: QuoteRow[]; members: Member[] };

// Reloads on every visit, so a quote just added, edited or deleted is right.
export function useQuotes(loreId?: string) {
  const groupId = useActiveGroup().group?.id;
  const key = `${groupId}/${loreId}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!groupId) return;
      let current = true;
      setError(false);
      fetchQuotes(groupId, loreId).then(
        (data) => current && setLoaded({ key, ...data }),
        () => current && setError(true),
      );
      return () => { current = false; };
    }, [groupId, loreId, key, attempt]),
  );
  // After a group switch the old group's quotes must not show.
  return { data: loaded?.key === key ? loaded : null, error, retry: () => setAttempt((n) => n + 1) };
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Text style={ui.error}>Couldn't load quotes. Check your connection.</Text>
      <Tap onPress={onRetry} style={ui.buttonOutline}><Text style={ui.buttonOutlineText}>Try again</Text></Tap>
    </View>
  );
}

export function QuoteItem({ quote: q, members, onSpeaker, inChannel = false }: {
  quote: QuoteRow;
  members: Member[];
  onSpeaker?: (key: string) => void;
  inChannel?: boolean; // under a year heading, away from its event
}) {
  const mine = useSession().session?.user.id === q.created_by;
  const speaker = speakerOf(q, members);
  const name = <Text style={{ fontWeight: '700', fontSize: 15 }}>{speaker.name}</Text>;
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Avatar url={speaker.url} name={speaker.name} size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={quoteType(q.body)}>“{q.body}”</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
          {onSpeaker ? <Tap onPress={() => onSpeaker(speaker.key)} label={`Only ${speaker.name}`} style={{ paddingVertical: 8 }}>{name}</Tap> : name}
          <Text style={ui.muted}>{inChannel ? dayLabel(q.said_on, false) : dayLabel(q.said_on)}</Text>
          {inChannel && q.lore ? (
            <Link href={`/lore/${q.lore_id}`} numberOfLines={1} style={[ui.link, { flex: 1, fontSize: 14, paddingVertical: 8 }]}>{q.lore.title}</Link>
          ) : <View style={{ flex: 1 }} />}
          {mine && (
            <Tap href={`/quotes/new?id=${q.id}`} label="Edit quote" style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="pencil-outline" size={18} color={colors.muted} />
            </Tap>
          )}
        </View>
      </View>
    </View>
  );
}

export function QuotesView() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <Channel />
    </ScrollView>
  );
}

function Channel() {
  const { group, loading, error: groupError } = useActiveGroup();
  const { data, error, retry } = useQuotes();
  const [who, setWho] = useState<string | null>(null);

  if (!loading && !group) {
    return (
      <View style={{ gap: 12 }}>
        {groupError ? <Text style={ui.error}>{groupError}</Text> : <Text style={ui.muted}>Join or create a group first.</Text>}
        <Link href="/groups" style={ui.link}>Go to groups</Link>
      </View>
    );
  }
  if (error) return <LoadError onRetry={retry} />;
  if (!data) return <ActivityIndicator color={colors.accent} style={{ padding: 32 }} />;

  const { quotes, members } = data;
  const add = (
    <Tap href="/quotes/new?back=1" style={ui.button}><Text style={ui.buttonText}>Add a quote</Text></Tap>
  );
  if (quotes.length === 0) {
    return (
      <View style={{ gap: 20, paddingTop: 24 }}>
        <View style={{ gap: 6 }}>
          <Text style={quoteType('')}>“Someone should write that down.”</Text>
          <Text style={ui.muted}>Save the first thing a friend should never live down.</Text>
        </View>
        {add}
      </View>
    );
  }

  // Everyone quoted, most quoted first.
  const people = new Map<string, { key: string; name: string; url: string | null; count: number }>();
  for (const q of quotes) {
    const s = speakerOf(q, members);
    people.set(s.key, { ...s, count: (people.get(s.key)?.count ?? 0) + 1 });
  }
  const ranked = [...people.values()].sort((a, b) => b.count - a.count);
  const active = who !== null && people.has(who) ? who : null; // their last quote may just have been deleted
  const pills = ranked.filter((p, i) => i < MAX_PEOPLE || p.key === active);

  const shown = active === null ? quotes : quotes.filter((q) => speakerOf(q, members).key === active);
  const years = [...new Set(shown.map((q) => q.said_on.slice(0, 4)))];

  return (
    <View style={{ gap: 24 }}>
      {add}
      {ranked.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {pills.map((p) => {
            const on = p.key === active;
            return (
              <Tap key={p.key} onPress={() => setWho(on ? null : p.key)} label={on ? 'Show everyone' : `Only ${p.name}`}
                style={[ui.pill, { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, maxWidth: '100%' }, on && ui.pillActive]}>
                <Text numberOfLines={1} style={[{ flexShrink: 1 }, on && ui.pillActiveText]}>{p.name}</Text>
                <Text style={[ui.number, { fontSize: 14, color: on ? colors.onAccent : colors.muted }]}>{p.count}</Text>
                {on && <Icon name="close" size={16} color={colors.onAccent} />}
              </Tap>
            );
          })}
        </View>
      )}
      {years.map((year) => (
        <View key={year} style={{ gap: 22 }}>
          <Text style={ui.title}>{year}</Text>
          {shown.filter((q) => q.said_on.startsWith(year)).map((q) => (
            <QuoteItem key={q.id} quote={q} members={members} inChannel
              onSpeaker={(key) => setWho(key === active ? null : key)} />
          ))}
        </View>
      ))}
    </View>
  );
}
