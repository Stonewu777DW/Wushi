import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Avatar } from '../../lib/Avatar';
import { Section, Tap } from '../../lib/Card';
import { Confirm } from '../../lib/Confirm';
import { Text } from '../../lib/Text';
import { WuCoin } from '../../lib/WuCoin';
import { useActiveGroup, useGroupTheme } from '../../lib/activeGroup';
import { revealSeen } from '../../lib/awards';
import { formatDate, type Lore, type Quote } from '../../lib/klore';
import { awardLabel, fetchAwards, fetchStandings } from '../../lib/leaderboard';
import { useMediaUrl } from '../../lib/media';
import { fetchMembers, type Member } from '../../lib/members';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, ui } from '../../lib/ui';

const FIRST_LORE = 5;
const FIRST_QUOTES = 3;

type Picture = { path: string | null; thumb_path: string | null };
type LoreRow = Pick<Lore, 'id' | 'title' | 'starts_on' | 'size'> & { cover: Picture | null; photos: Picture[] };
type Trophy = { key: string; icon: 'trophy' | 'medal'; title: string; detail: string };
type MemberPage = { member: Member; lore: LoreRow[]; quotes: Quote[]; trophies: Trophy[]; balance: number; month: number };

async function fetchLore(groupId: string, userId: string): Promise<LoreRow[]> {
  // The cover when there is one, else the first photo.
  const { data, error } = await supabase
    .from('lore')
    .select('id, title, starts_on, size, lore_people!inner(user_id), cover:memories!lore_cover_id_id_fkey(path, thumb_path), photos:memories!memories_lore_id_group_id_fkey(path, thumb_path)')
    .eq('group_id', groupId)
    .eq('lore_people.user_id', userId)
    .eq('photos.kind', 'photo')
    .order('created_at', { referencedTable: 'photos' })
    .limit(1, { referencedTable: 'photos' })
    .order('starts_on', { ascending: false })
    .returns<LoreRow[]>();
  if (error) throw error;
  return data;
}

async function fetchQuotes(groupId: string, userId: string): Promise<Quote[]> {
  const { data, error } = await supabase
    .from('quotes').select('*').eq('group_id', groupId).eq('said_by', userId).order('said_on', { ascending: false }).returns<Quote[]>();
  if (error) throw error;
  return data;
}

// Yearly awards first, then coin championships. Monthly coin wins share one row, so they never bury the rest.
// Wins of the newest season stay out until the viewer (me) has watched its reveal.
async function fetchTrophies(groupId: string, userId: string, me: string): Promise<Trophy[]> {
  const [season, latest, coins] = await Promise.all([
    supabase
      .from('season_awards')
      .select('id, name, year, winner:award_nominations!season_awards_winner_id_id_fkey!inner(member_id)')
      .eq('group_id', groupId)
      .eq('winner.member_id', userId)
      .order('year', { ascending: false })
      .returns<{ id: string; name: string; year: number }[]>(),
    supabase.from('award_seasons').select('group_id, year').eq('group_id', groupId).eq('phase', 'revealed').order('year', { ascending: false }).limit(1).maybeSingle(),
    fetchAwards(groupId),
  ]);
  if (season.error ?? latest.error) throw season.error ?? latest.error;
  const spoiler = latest.data && !(await revealSeen(me, latest.data)) ? latest.data.year : null;
  const mine = coins.filter((a) => a.user_id === userId);
  const months = mine.filter((a) => a.kind === 'month');
  return [
    ...season.data.filter((a) => a.year !== spoiler).map((a): Trophy => ({ key: a.id, icon: 'trophy', title: a.name, detail: String(a.year) })),
    ...mine.filter((a) => a.kind === 'year').map((a): Trophy => ({ key: a.period_start, icon: 'trophy', title: 'Wushi champion', detail: a.period_start.slice(0, 4) })),
    ...(months.length ? [{ key: 'months', icon: 'medal' as const, title: months.length === 1 ? 'Won a Wushi month' : `Won ${months.length} Wushi months`, detail: awardLabel(months[0]) }] : []),
  ];
}

// null when the person isn't in this group (anymore).
async function fetchMemberPage(groupId: string, userId: string, me: string): Promise<MemberPage | null> {
  const [members, lore, quotes, trophies, all, month] = await Promise.all([
    fetchMembers(groupId), fetchLore(groupId, userId), fetchQuotes(groupId, userId), fetchTrophies(groupId, userId, me),
    fetchStandings(groupId, 'all'), fetchStandings(groupId, 'month'),
  ]);
  const member = members.find((m) => m.id === userId);
  const score = (rows: typeof all) => rows.find((s) => s.user_id === userId)?.balance ?? 0;
  return member ? { member, lore, quotes, trophies, balance: score(all), month: score(month) } : null;
}

function LoreLine({ lore }: { lore: LoreRow }) {
  const picture = lore.cover ?? lore.photos[0];
  const url = useMediaUrl(picture?.thumb_path ?? picture?.path);
  return (
    <Tap href={`/lore/${lore.id}`} style={styles.line}>
      {url ? <Image source={{ uri: url }} style={styles.thumb} /> : (
        <View style={[styles.thumb, { alignItems: 'center', justifyContent: 'center' }]}><Icon name="text" size={20} color={colors.muted} /></View>
      )}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontWeight: lore.size === 'big' ? '800' : '600' }}>{lore.title}</Text>
        <Text style={ui.muted}>{formatDate(lore.starts_on, { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
      </View>
    </Tap>
  );
}

export default function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { group, loading, reload } = useActiveGroup();
  const { coinName } = useGroupTheme();
  const me = useSession().session!.user.id;
  const isMe = me === id;
  const [page, setPage] = useState<MemberPage | null>();
  const [error, setError] = useState<string | null>(null);
  const [allLore, setAllLore] = useState(false);
  const groupId = group?.id;

  useFocusEffect(
    useCallback(() => {
      if (!groupId) return;
      let live = true;
      fetchMemberPage(groupId, id, me).then(
        (p) => {
          if (!live) return;
          setPage(p);
          setError(null);
        },
        (e: Error) => live && setError(e.message),
      );
      return () => {
        live = false;
      };
    }, [groupId, id, me]),
  );

  if (error) return <View style={ui.screen}><Text style={ui.error}>{error}</Text></View>;
  if (page === null || (!group && !loading)) return <View style={ui.screen}><Text style={ui.muted}>This person isn’t in the group.</Text></View>;
  if (!page) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;

  // Owner only. Both change the group, so the app's copy of it is reloaded.
  async function manage(fn: 'set_owner' | 'remove_member', args: Record<string, string>) {
    const { error } = await supabase.rpc(fn, { g: groupId, ...args });
    if (error) return error.message;
    await reload();
    if (fn === 'remove_member') router.replace('/group');
    return null;
  }

  const { member, lore, quotes, trophies, balance, month } = page;
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 32 }}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Avatar url={member.avatar_url} name={member.name} size={112} ring={colors.accent} />
        <Text style={[ui.title, { marginTop: 8, textAlign: 'center' }]}>{member.name}</Text>
        <Text style={ui.muted}>@{member.username}{group?.owner_id === id ? ', owner of the group' : ''}</Text>
        {member.bio && <Text style={{ textAlign: 'center', marginTop: 4 }}>{member.bio}</Text>}
        {isMe && <Tap href={`/profile?group=${groupId}`} style={[ui.pill, { marginTop: 8 }]}><Text style={ui.link}>Edit profile</Text></Tap>}
      </View>

      <View style={styles.coins}>
        <View>
          <WuCoin amount={balance} size={30} />
          <Text style={[ui.muted, { marginTop: 4 }]}>{coinName} balance</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <WuCoin amount={month} size={22} signed />
          <Text style={[ui.muted, { marginTop: 4 }]}>This month</Text>
        </View>
      </View>

      {trophies.length > 0 && (
        <Section title="Trophies">
          {trophies.map((t) => (
            <View key={t.key} style={styles.line}>
              <View style={styles.trophy}><Icon name={t.icon} size={24} color={colors.accent} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700' }}>{t.title}</Text>
                <Text style={ui.muted}>{t.detail}</Text>
              </View>
            </View>
          ))}
        </Section>
      )}

      <Section title="Quotes" href={quotes.length > FIRST_QUOTES ? '/quotes' : undefined}>
        {quotes.length === 0 && <Text style={ui.muted}>Nothing quotable yet.</Text>}
        {quotes.slice(0, FIRST_QUOTES).map((q) => (
          <View key={q.id} style={styles.quote}>
            <Text style={{ fontSize: 19, lineHeight: 26, fontWeight: '600' }}>“{q.body}”</Text>
            <Text style={ui.muted}>{formatDate(q.said_on, { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
          </View>
        ))}
      </Section>

      <Section title={lore.length ? `Was there for ${lore.length}` : 'Lore'}>
        {lore.length === 0 && <Text style={ui.muted}>Not in any lore yet.</Text>}
        {(allLore ? lore : lore.slice(0, FIRST_LORE)).map((l) => <LoreLine key={l.id} lore={l} />)}
        {!allLore && lore.length > FIRST_LORE && (
          <Tap onPress={() => setAllLore(true)}><Text style={ui.link}>Show all {lore.length}</Text></Tap>
        )}
      </Section>

      {group?.owner_id === me && !isMe && (
        <View>
          <Confirm label="Make owner" question={`${member.name} becomes the owner and you stop being it. Only the owner can remove people.`} onConfirm={() => manage('set_owner', { new_owner: id })} />
          <Confirm danger label="Remove from group" question={`${member.name} loses access to everything here. The lore they added stays. Open bets, events and brackets they run are called off and stakes go back. The invite link changes too.`}
            onConfirm={() => manage('remove_member', { u: id })} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  coins: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: colors.surface },
  trophy: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentDim, alignItems: 'center', justifyContent: 'center' },
  quote: { gap: 4, borderLeftWidth: 2, borderColor: colors.accentLine, paddingLeft: 14 },
});
