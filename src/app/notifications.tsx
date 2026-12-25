import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import type { ActionRequired } from '../lib/activity';
import { ActionCard } from '../lib/ActivityCards';
import { useActiveGroup } from '../lib/activeGroup';
import { Card, KindIcon, Tap } from '../lib/Card';
import type { Notice } from '../lib/klore';
import { fetchBell, isNew, markSeen, type Bell } from '../lib/notifications';
import { usePush } from '../lib/push';
import { PushCard } from '../lib/PushCard';
import { useSession } from '../lib/session';
import { SubmitButton } from '../lib/SubmitButton';
import { Text } from '../lib/Text';
import { colors, ui } from '../lib/ui';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border },
  tile: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
});

const ICONS: Record<Notice['kind'], keyof typeof Icon.glyphMap> = {
  tagged: 'account-check-outline',
  quoted: 'format-quote-close',
  reveal: 'star-outline',
  awards: 'trophy-outline',
  bet: 'poker-chip',
  month: 'crown-outline',
  look: 'palette-outline',
  todo: 'bell-outline',
};

function ago(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h`;
  if (mins < 7 * 1440) return `${Math.floor(mins / 1440)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function NoticeRow({ n, fresh }: { n: Notice; fresh: boolean }) {
  return (
    <Tap href={n.path as Href} style={styles.notice}>
      <View style={[styles.tile, fresh && { backgroundColor: colors.accentDim }]}>
        <Icon name={ICONS[n.kind]} size={20} color={fresh ? colors.accent : colors.muted} />
      </View>
      <Text style={[{ flex: 1, lineHeight: 20 }, fresh ? { fontWeight: '700' } : { color: colors.muted }]}>{n.body}</Text>
      <Text style={[ui.muted, fresh && { color: colors.accent }]}>{ago(n.created_at)}</Text>
    </Tap>
  );
}

// One tap opens the screen where it gets done.
function TodoRow({ icon, title, what, href }: { icon: ReactNode; title: string; what: string; href: Href }) {
  return (
    <Card href={href} style={[styles.row, { borderColor: colors.accent, borderTopColor: colors.accent }]}>
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 16 }}>{title}</Text>
        <Text style={{ color: colors.accent, fontWeight: '600', fontSize: 14 }}>{what}</Text>
      </View>
      <Icon name="chevron-right" size={22} color={colors.accent} />
    </Card>
  );
}

const voteIcon = <View style={[styles.tile, { backgroundColor: colors.accentDim }]}><Icon name="cards-outline" size={20} color={colors.accent} /></View>;

// These are done with a button right here (ActionCard); the rest open their own screen.
const INLINE: ActionRequired[] = ['rsvp', 'start_event', 'end_event'];

export default function NotificationsScreen() {
  const { group, groups, loading, setActive, reload: reloadGroups } = useActiveGroup();
  const me = useSession().session!.user.id;
  const target = useLocalSearchParams<{ group?: string; path?: string }>(); // from a tapped phone notification
  const push = usePush();
  const [bell, setBell] = useState<(Bell & { groupId: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groupId = group?.id;

  // Switch to the notification's group, then put its screen on top of this one.
  useEffect(() => {
    if (loading || !target.group) return;
    if (groups.some((g) => g.id === target.group)) {
      setActive(target.group);
      if (target.path?.startsWith('/') && target.path !== '/notifications') router.push(target.path as Href);
    }
    router.setParams({ group: undefined, path: undefined });
  }, [loading, groups, setActive, target.group, target.path]);

  const load = useCallback(async () => {
    if (!groupId) return;
    try {
      const data = await fetchBell(groupId, me);
      setBell({ ...data, groupId });
      setError(null);
      await markSeen(groupId, me, data); // what was new stays marked until this screen is opened again
    } catch (e) {
      setError((e as Error).message);
    }
  }, [groupId, me]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const onDone = useCallback(() => {
    void load();
    void reloadGroups();
  }, [load, reloadGroups]);

  if (loading) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;
  if (!group) return <View style={ui.screen}><Text style={ui.muted}>Join a group to get notifications.</Text></View>;

  const shown = bell?.groupId === groupId ? bell : null;
  const todos = shown ? shown.votes.length + shown.bets.length : 0;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <PushCard push={push} part="ask" />
      {error && (
        <View style={{ gap: 12 }}>
          <Text style={ui.error}>{error}</Text>
          <SubmitButton variant="outline" label="Try again" onPress={load} />
        </View>
      )}
      {!shown && !error && <ActivityIndicator color={colors.accent} />}
      {shown && todos > 0 && (
        <>
          <Text style={ui.heading}>Needs you</Text>
          {shown.votes.map((v) => <TodoRow key={v.id} icon={voteIcon} title={v.title} what={`Pick the core memories, ${v.left} to go`} href={`/lore/${v.id}/vote`} />)}
          {shown.bets.map((a) =>
            INLINE.includes(a.action!) ? <ActionCard key={a.id} a={a} onDone={onDone} />
            : <TodoRow key={a.id} icon={<KindIcon kind={a.type} size={36} />} title={a.title} what={a.actionLabel!} href={a.deepLink as Href} />)}
        </>
      )}
      {shown && shown.notices.length > 0 && (
        <View style={todos > 0 && { marginTop: 12 }}>
          <Text style={ui.heading}>Latest</Text>
          {shown.notices.map((n) => <NoticeRow key={n.id} n={n} fresh={isNew(n, shown.seenAt, me)} />)}
        </View>
      )}
      {shown && todos === 0 && shown.notices.length === 0 && (
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 60 }}>
          <Icon name="bell-sleep-outline" size={40} color={colors.muted} />
          <Text style={{ fontWeight: '700', fontSize: 16 }}>All quiet</Text>
          <Text style={[ui.muted, { textAlign: 'center' }]}>Tags, quotes, votes and settled bets show up here.</Text>
        </View>
      )}
      <PushCard push={push} part="setting" />
    </ScrollView>
  );
}
