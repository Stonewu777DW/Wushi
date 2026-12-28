import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Avatar } from '../../lib/Avatar';
import { Tap } from '../../lib/Card';
import { Confirm } from '../../lib/Confirm';
import { GroupIcon } from '../../lib/GroupIcon';
import { InviteBox } from '../../lib/InviteBox';
import { Text } from '../../lib/Text';
import { useActiveGroup } from '../../lib/activeGroup';
import { fetchMembers, type Member } from '../../lib/members';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import type { Group } from '../../lib/types';
import { colors, ui } from '../../lib/ui';

// Shown on the meter only, nothing enforces it yet. 1 GB is what the free Supabase plan holds.
const STORAGE_LIMIT = 1024 ** 3;

const formatBytes = (bytes: number) => (bytes >= 1024 ** 3 ? `${Number((bytes / 1024 ** 3).toFixed(1))} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);

async function fetchStorage(groupId: string): Promise<number> {
  const { data, error } = await supabase.from('group_storage').select('bytes').eq('group_id', groupId).maybeSingle<{ bytes: number }>();
  if (error) throw error;
  return data?.bytes ?? 0;
}

function Row({ icon, label, href }: { icon: keyof typeof Icon.glyphMap; label: string; href: Href }) {
  return (
    <Tap href={href} style={styles.row}>
      <Icon name={icon} size={22} color={colors.muted} />
      <Text style={{ flex: 1 }}>{label}</Text>
      <Icon name="chevron-right" size={20} color={colors.muted} />
    </Tap>
  );
}

export default function GroupScreen() {
  const { group, loading, reload } = useActiveGroup();
  const me = useSession().session!.user.id;
  const [data, setData] = useState<{ groupId: string; members: Member[]; bytes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groupId = group?.id;

  useFocusEffect(
    useCallback(() => {
      if (!groupId) return;
      let live = true; // a slow answer for the previous group must not land on this one
      Promise.all([fetchMembers(groupId), fetchStorage(groupId)]).then(
        ([members, bytes]) => {
          if (!live) return;
          setData({ groupId, members, bytes });
          setError(null);
        },
        (e: Error) => live && setError(e.message),
      );
      return () => {
        live = false;
      };
    }, [groupId]),
  );

  if (!group) {
    return (
      <View style={ui.screen}>
        {loading ? <ActivityIndicator color={colors.accent} /> : (
          <>
            <Text style={ui.title}>No group yet</Text>
            <Tap href="/groups" style={ui.button}><Text style={ui.buttonText}>Make or join a group</Text></Tap>
          </>
        )}
      </View>
    );
  }

  const shown = data?.groupId === group.id ? data : null;
  const used = shown ? Math.min(shown.bytes / STORAGE_LIMIT, 1) : 0;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 28 }}>
      <View style={styles.hero}>
        <GroupIcon group={group} size={76} />
        <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
          <Text style={ui.title}>{group.name}</Text>
          <Tap href="/look" style={styles.lookLink}>
            <Icon name="palette-outline" size={18} color={colors.accent} />
            <Text style={ui.link}>Change the look</Text>
          </Tap>
        </View>
      </View>

      {error && <Text style={ui.error}>{error}</Text>}
      {!shown && !error && <ActivityIndicator color={colors.accent} />}

      {shown && (
        <View style={{ gap: 12 }}>
          <View style={styles.faces}>
            {shown.members.map((m) => (
              <Tap key={m.id} href={`/member/${m.id}`} style={styles.face}>
                <Avatar url={m.avatar_url} name={m.name} size={84} ring={m.id === me ? colors.accent : undefined} />
                <View style={{ alignItems: 'center', maxWidth: '100%' }}>
                  <Text numberOfLines={1} style={styles.faceName}>{m.name}</Text>
                  {m.id === group.owner_id && <Text style={ui.muted}>Owner</Text>}
                </View>
              </Tap>
            ))}
          </View>
          <InviteBox key={group.id} group={group} />
        </View>
      )}

      {shown && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={{ fontWeight: '700' }}>Photos and videos</Text>
            <Text style={ui.muted}>{formatBytes(shown.bytes)} of {formatBytes(STORAGE_LIMIT)}</Text>
          </View>
          <View style={styles.track}>
            <View style={{ width: `${used * 100}%`, height: '100%', borderRadius: 4, backgroundColor: used >= 0.9 ? colors.danger : colors.accent }} />
          </View>
        </View>
      )}

      <View>
        <Row icon="account-outline" label="Your profile" href="/profile" />
        <Row icon="swap-horizontal" label="Switch or add a group" href="/groups" />
      </View>

      {shown && <Leave key={group.id} group={group} me={me} alone={shown.members.length === 1} onLeft={reload} />}
    </ScrollView>
  );
}

function Leave({ group, me, alone, onLeft }: { group: Group; me: string; alone: boolean; onLeft: () => Promise<void> }) {
  async function leave() {
    const { error } = await supabase.rpc('leave_group', { g: group.id });
    if (error) return error.message;
    await onLeft();
    router.replace('/');
    return null;
  }
  if (group.owner_id === me && !alone) {
    return <Confirm danger label="Leave group" question="You own this group. Pick a new owner first: tap a member, then Make owner." />;
  }
  return (
    <Confirm danger label="Leave group" onConfirm={leave} question={alone
      ? "You're the last one here. Once you leave, nobody can open this group again."
      : 'Your lore stays with the group. Open bets, events and brackets you run are called off and everyone gets their stake back.'} />
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 8 },
  lookLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  faces: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 20 },
  face: { width: '33.33%', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  faceName: { fontWeight: '700', fontSize: 15, maxWidth: '100%' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, borderTopWidth: 1, borderColor: colors.border },
});
