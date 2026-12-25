import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { AvatarStack } from '../../lib/Avatar';
import { Tap } from '../../lib/Card';
import { fetchMoments, fetchTimeline, messageOf, type TimelineLore } from '../../lib/lore';
import { useMembers } from '../../lib/members';
import { QuotesView } from '../../lib/QuotesView';
import { useSession } from '../../lib/session';
import { BigLore, SmallLore } from '../../lib/TimelineItems';
import { colors, ui } from '../../lib/ui';

const PAGE = 30;
type Mode = 'timeline' | 'quotes';

export default function TimelineScreen() {
  const { group, loading, error } = useActiveGroup();
  const { members } = useMembers();
  const [view, setView] = useState<Mode>('timeline');

  if (loading) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;
  if (!group) {
    return (
      <View style={ui.screen}>
        {error && <Text style={ui.error}>{error}</Text>}
        <Text style={ui.muted}>Join or create a group first.</Text>
        <Link href="/groups" style={ui.link}>Go to groups</Link>
      </View>
    );
  }

  const tab = (v: Mode, label: string) => (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: view === v }} onPress={() => setView(v)} hitSlop={8}>
      <Text style={[ui.title, view !== v && { color: colors.muted }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 16, paddingVertical: 12 }}>
        <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row', gap: 18 }}>
          {tab('timeline', 'Timeline')}
          {tab('quotes', 'Quotes')}
        </View>
        <Link href="/group" asChild>
          <Pressable accessibilityRole="link" accessibilityLabel={`${members.length} members`}>
            <AvatarStack people={members.map((m) => ({ name: m.name, url: m.avatar_url }))} size={30} max={3} />
          </Pressable>
        </Link>
      </View>
      {view === 'quotes' ? <View style={{ flex: 1 }}><QuotesView /></View> : <Timeline key={group.id} groupId={group.id} />}
    </View>
  );
}

function Timeline({ groupId }: { groupId: string }) {
  const me = useSession().session!.user.id;
  const [data, setData] = useState<{ lore: TimelineLore[]; more: boolean; moments: Set<string> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const limit = useRef(PAGE);
  const loading = useRef(false);

  const load = useCallback(async () => {
    loading.current = true;
    try {
      const [timeline, moments] = await Promise.all([fetchTimeline(groupId, limit.current), fetchMoments(groupId)]);
      setData({ ...timeline, moments });
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
    loading.current = false;
  }, [groupId]);
  useFocusEffect(useCallback(() => void load(), [load]));

  if (!data) {
    return (
      <View style={ui.screen}>
        {error ? <><Text style={ui.error}>{error}</Text><Text accessibilityRole="button" onPress={load} style={ui.link}>Try again</Text></> : <ActivityIndicator color={colors.accent} />}
      </View>
    );
  }

  const { lore, more, moments } = data;
  const yearOf = (l: TimelineLore) => l.starts_on.slice(0, 4);
  return (
    <FlatList
      data={lore}
      keyExtractor={(l) => l.id}
      onEndReachedThreshold={1}
      onEndReached={() => {
        if (!more || loading.current) return;
        limit.current += PAGE;
        void load();
      }}
      ListHeaderComponent={error ? <Text style={[ui.error, { paddingHorizontal: 16 }]}>{error}</Text> : undefined}
      ListEmptyComponent={
        <View style={{ padding: 16, paddingTop: 48, gap: 12 }}>
          <Text style={ui.title}>No lore yet</Text>
          <Text style={{ color: colors.muted, lineHeight: 23 }}>Start with the story you all still tell. It can be from years ago, and it doesn't need a photo.</Text>
          <Tap href="/lore/new?size=small" style={[ui.button, { marginTop: 8 }]}><Text style={ui.buttonText}>Add a memory</Text></Tap>
          <Tap href="/lore/new?size=big" style={ui.buttonOutline}><Text style={ui.buttonOutlineText}>Add a big event</Text></Tap>
        </View>
      }
      ListFooterComponent={more ? <ActivityIndicator color={colors.accent} style={{ padding: 24 }} /> : <View style={{ height: 40 }} />}
      renderItem={({ item, index }) => {
        const first = index === 0 || yearOf(lore[index - 1]) !== yearOf(item);
        return (
          <>
            {first && <Text accessibilityRole="header" style={{ fontSize: 34, fontWeight: '800', letterSpacing: -1, paddingHorizontal: 16, paddingTop: index ? 28 : 4, paddingBottom: 12 }}>{yearOf(item)}</Text>}
            {item.size === 'big' ? <BigLore lore={item} /> : <SmallLore lore={item} me={me} moment={moments.has(item.id)} first={first} />}
          </>
        );
      }}
    />
  );
}
