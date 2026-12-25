import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useActiveGroup, useGroupTheme } from '../../lib/activeGroup';
import { Avatar } from '../../lib/Avatar';
import { Section, Tap } from '../../lib/Card';
import { fetchBoards, useLoad, type Board } from '../../lib/hall';
import { EntryRow, Loading, Portrait } from '../../lib/HallParts';
import type { AwardSeason, HofBoard } from '../../lib/klore';
import { awardLabel, fetchAwards } from '../../lib/leaderboard';
import { useMembers, type Member } from '../../lib/members';
import { SeasonWinners } from '../../lib/SeasonWinners';
import { useSession } from '../../lib/session';
import { SubmitButton } from '../../lib/SubmitButton';
import { supabase } from '../../lib/supabase';
import { Text } from '../../lib/Text';
import type { Award } from '../../lib/types';
import { colors, placeholder, ui } from '../../lib/ui';
import { WuCoin } from '../../lib/WuCoin';

const RECENT_MONTHS = 3;
const PHASE = { nominate: 'Nominations open', vote: 'Time to vote', revealed: 'See the winners' };

async function fetchHall(groupId: string, me: string, year: number) {
  const [boards, champions, season, picks] = await Promise.all([
    fetchBoards(groupId),
    fetchAwards(groupId),
    supabase.from('award_seasons').select('*').eq('group_id', groupId).eq('year', year).maybeSingle<AwardSeason>(),
    supabase.from('hof_picks').select('board_id').eq('user_id', me).returns<{ board_id: string }[]>(),
  ]);
  if (season.error ?? picks.error) throw season.error ?? picks.error;
  return { boards, picked: new Set(picks.data!.map((p) => p.board_id)), champions, phase: season.data?.phase };
}

export default function HallScreen() {
  const { group, loading } = useActiveGroup();
  const { members, nameOf } = useMembers();
  const me = useSession().session!.user.id;
  const groupId = group?.id;
  const year = new Date().getFullYear();
  const { data, error, reload } = useLoad(useCallback(async () => (groupId ? fetchHall(groupId, me, year) : null), [groupId, me, year]));

  if (!group && !loading) return <View style={ui.screen}><Text style={ui.muted}>Join a group to see its Hall of Fame.</Text></View>;
  if (!data) return <Loading error={error} retry={reload} />;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 40, gap: 36 }}>
      <Tap href={`/awards/${year}`} style={styles.awards}>
        <Text style={ui.link}>{year} awards</Text>
        <Text style={ui.muted}>{data.phase ? PHASE[data.phase] : 'Not started'}</Text>
      </Tap>
      {data.boards.map((b) => <BoardSection key={b.id} board={b} members={members} picked={data.picked.has(b.id)} />)}
      <View style={[styles.pad, { gap: 36 }]}>
        <Champions awards={data.champions} members={members} nameOf={nameOf} />
        <SeasonWinners />
      </View>
      <NewBoard groupId={groupId!} />
    </ScrollView>
  );
}

function BoardSection({ board, members, picked }: { board: Board; members: Member[]; picked: boolean }) {
  const [first, ...rest] = board.top;
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.pad}>
        <Section title={board.name} href={first && `/hall/${board.id}`}>{null}</Section>
      </View>
      {first ? (
        <View>
          <Tap href={`/hall/entry/${first.id}`} label={`1st, ${first.name}`}>
            <Portrait entry={first} members={members} height={230}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
                <Text style={[ui.number, { fontSize: 40, color: colors.accent }]}>1</Text>
                <Text numberOfLines={2} style={[ui.title, { fontSize: 30, flexShrink: 1 }]}>{first.name}</Text>
              </View>
              {first.why && <Text>{first.why}</Text>}
            </Portrait>
          </Tap>
          <View style={styles.pad}>
            {rest.map((e, i) => <EntryRow key={e.id} entry={e} members={members} rank={i + 2} />)}
            {!picked && <Tap href={`/hall/${board.id}`} style={{ paddingVertical: 14 }}><Text style={ui.link}>Pick your top 5</Text></Tap>}
          </View>
        </View>
      ) : (
        <View style={[styles.pad, { gap: 8 }]}>
          <Text style={ui.muted}>{board.entries.length ? 'No one has picked a top 5 yet.' : 'Empty for now.'}</Text>
          <Tap href={`/hall/${board.id}`}><Text style={ui.link}>{board.entries.length ? 'Pick your top 5' : 'Add the first one'}</Text></Tap>
        </View>
      )}
    </View>
  );
}

// Every yearly champion, and the last few monthly ones.
function Champions({ awards, members, nameOf }: { awards: Award[]; members: Member[]; nameOf: (id: string) => string }) {
  const { coinName } = useGroupTheme();
  const shown = [...awards.filter((a) => a.kind === 'year'), ...awards.filter((a) => a.kind === 'month').slice(0, RECENT_MONTHS)];
  return (
    <Section title="Wushi champions" href="/leaderboard">
      {shown.length === 0 && <Text style={ui.muted}>Win the most {coinName}s in a month to get in.</Text>}
      <View>
        {shown.map((a) => (
          <View key={`${a.kind}-${a.period_start}-${a.user_id}`} style={[ui.row, { alignItems: 'center', gap: 12 }]}>
            <Avatar url={members.find((m) => m.id === a.user_id)?.avatar_url ?? null} name={nameOf(a.user_id)} size={44} ring={a.kind === 'year' ? colors.accent : undefined} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontWeight: '700' }}>{nameOf(a.user_id)}</Text>
              <Text style={ui.muted}>{awardLabel(a)}</Text>
            </View>
            <WuCoin amount={a.net} size={18} signed />
          </View>
        ))}
      </View>
    </Section>
  );
}

function NewBoard({ groupId }: { groupId: string }) {
  const [name, setName] = useState<string | null>(null); // null: closed
  const [error, setError] = useState<string | null>(null);

  async function create() {
    const { data, error } = await supabase.from('hof_boards').insert({ group_id: groupId, name: name!.trim() }).select().single<HofBoard>();
    setError(error?.message ?? null);
    if (!data) return;
    setName(null);
    router.push(`/hall/${data.id}`);
  }

  if (name === null) return <Tap onPress={() => setName('')} style={[ui.buttonOutline, { marginHorizontal: 16 }]}><Text style={ui.buttonOutlineText}>New board</Text></Tap>;
  return (
    <View style={[styles.pad, { gap: 10 }]}>
      <Text style={ui.heading}>New board</Text>
      <TextInput autoFocus style={ui.input} placeholderTextColor={placeholder} placeholder="Worst drivers, best meals..." maxLength={30} value={name} onChangeText={setName} />
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label="Create board" onPress={create} disabled={!name.trim()} />
      <Tap onPress={() => setName(null)} style={{ alignItems: 'center', padding: 8 }}><Text style={ui.muted}>Cancel</Text></Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16 },
  awards: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 16, marginBottom: -12, paddingVertical: 16, borderBottomWidth: 1, borderColor: colors.border },
});
