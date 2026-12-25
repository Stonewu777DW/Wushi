import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from '../../../../lib/Text';
import { useSession } from '../../../../lib/session';
import { supabase } from '../../../../lib/supabase';
import { memberNames } from '../../../../lib/events';
import { countdown, useNow, when } from '../../../../lib/ActivityCards';
import { AvatarStack } from '../../../../lib/Avatar';
import { Card, KindIcon, Section } from '../../../../lib/Card';
import { BracketView } from '../../../../lib/BracketView';
import { cancelBracket, enterResult, joinBracket, matchRound, participants, roundName, setPick, submitPicks, toWinners, type Winners } from '../../../../lib/brackets';
import type { Bracket, BracketPlayer, BracketWin } from '../../../../lib/types';
import { colors, kinds, ui } from '../../../../lib/ui';
import { SubmitButton } from '../../../../lib/SubmitButton';
import { useCoinName } from '../../../../lib/coinName';
import { WuCoin } from '../../../../lib/WuCoin';

type Data = {
  b: Bracket;
  players: BracketPlayer[];
  picks: (BracketWin & { user_id: string })[]; // RLS: only yours until the deadline, everyone's after
  results: BracketWin[];
  scores: Map<string, number>;
  names: Map<string, string>;
};

async function fetchBracket(bid: string, groupId: string): Promise<Data> {
  const [b, players, picks, results, scores, names] = await Promise.all([
    supabase.from('brackets').select('*').eq('id', bid).single<Bracket>(),
    supabase.from('bracket_players').select('*').eq('bracket_id', bid).returns<BracketPlayer[]>(),
    supabase.from('bracket_picks').select('user_id, match, winner').eq('bracket_id', bid).returns<Data['picks']>(),
    supabase.from('bracket_results').select('match, winner').eq('bracket_id', bid).returns<BracketWin[]>(),
    supabase.from('bracket_scores').select('user_id, score').eq('bracket_id', bid).returns<{ user_id: string; score: number }[]>(),
    memberNames(groupId),
  ]);
  const error = b.error ?? players.error ?? picks.error ?? results.error ?? scores.error;
  if (error) throw new Error(error.message);
  return {
    b: b.data!,
    players: players.data ?? [],
    picks: picks.data ?? [],
    results: results.data ?? [],
    scores: new Map((scores.data ?? []).map((s) => [s.user_id, s.score])),
    names,
  };
}

export default function BracketScreen() {
  const coin = useCoinName();
  const { id: groupId, bid } = useLocalSearchParams<{ id: string; bid: string }>();
  const me = useSession().session!.user.id;
  const now = useNow();
  const [data, setData] = useState<Data | null>(null);
  const [draft, setDraft] = useState<Winners>([]); // your picks while editing
  const [viewing, setViewing] = useState<string | null>(null); // after the deadline: null = results, else a player's picks
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [resultPick, setResultPick] = useState<number | null>(null); // host's chosen winner, entered on confirm
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await fetchBracket(bid, groupId);
      setData(d);
      setDraft(toWinners(d.b.entrants.length, d.picks.filter((p) => p.user_id === me)));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [bid, groupId, me]);
  useFocusEffect(useCallback(() => void load(), [load]));

  // Every write: run, show the error or reload.
  const run = (fn: () => Promise<void>) => async () => {
    setError(null);
    try {
      await fn();
      setConfirmCancel(false);
      setResultPick(null);
      await load();
    } catch (e) {
      setError(coin.fixError((e as Error).message));
    }
  };

  if (!data) {
    return <View style={ui.screen}>{error ? <Text style={ui.error}>{error}</Text> : <ActivityIndicator color={colors.accent} />}</View>;
  }

  const { b, players, picks, names } = data;
  const size = b.entrants.length;
  const name = (id: string) => (id === me ? 'You' : names.get(id) ?? '?');
  const locked = new Date(b.picks_deadline).getTime() <= now;
  const open = b.status === 'open';
  const isHost = b.host_id === me;
  const mine = players.find((p) => p.user_id === me);
  const pot = b.buy_in * players.length;
  const results = toWinners(size, data.results);
  const nextMatch = data.results.length + 1; // results go in order
  const picked = draft.filter((w) => w !== undefined).length;
  const picksOf = (id: string) => toWinners(size, picks.filter((p) => p.user_id === id));
  const score = (p: BracketPlayer) => p.score ?? data.scores.get(p.user_id) ?? 0;
  const board = [...players].sort((x, y) => score(y) - score(x) || name(x.user_id).localeCompare(name(y.user_id)));
  const winners = players.filter((p) => (p.payout ?? 0) > 0);

  const status =
    b.status === 'cancelled' ? 'Cancelled, buy-ins refunded'
    : b.status === 'completed' ? `Won by ${winners.map((p) => name(p.user_id)).join(', ') || 'nobody'}`
    : !locked ? `Picks lock ${countdown(b.picks_deadline, now)}`
    : `Picks locked · ${data.results.length} of ${size - 1} results in`;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 18 }}>
      <Stack.Screen options={{ title: b.title }} />

      <Card kind="bracket" style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <KindIcon kind="bracket" size={44} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 20, fontWeight: '800' }}>{b.title}</Text>
            <Text style={{ color: open ? kinds.bracket.color : colors.muted, fontWeight: '700' }}>{status}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ gap: 4 }}>
            <Text style={ui.muted}>Pot</Text>
            <WuCoin amount={pot} size={30} />
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <AvatarStack people={players.map((p) => ({ name: name(p.user_id), url: null }))} max={5} />
            <Text style={ui.muted}>{players.length} in · buy-in {b.buy_in}</Text>
          </View>
        </View>
        <Text style={ui.muted}>
          {size} entrants · hosted by {isHost ? 'you' : name(b.host_id)} · picks lock {when(b.picks_deadline)}
        </Text>
      </Card>

      {error && <Text style={ui.error}>{error}</Text>}

      {open && !locked && !mine && <SubmitButton label={`Join for ${coin.count(b.buy_in)}`} onPress={run(() => joinBracket(b.id))} />}

      {/* Before the deadline: your own bracket to fill in, or a read-only look at the first round. */}
      {!locked && b.status !== 'cancelled' && (
        <Section title={mine ? 'Your picks' : 'The bracket'}>
          <Text style={ui.muted}>
            {mine
              ? `Tap the winner of every match. ${picked} of ${size - 1} picked.${mine.picks_submitted_at ? ' Saved. Change them till picks lock.' : ''}`
              : 'Join to pick. Picks stay hidden till they lock.'}
          </Text>
          <BracketView entrants={b.entrants} slots={mine ? draft : []} onPick={mine && open ? (m, seed) => setDraft(setPick(size, draft, m, seed)) : undefined} />
          {mine && open && (
            <SubmitButton
              label={mine.picks_submitted_at ? 'Update picks' : 'Submit picks'}
              disabled={picked < size - 1}
              onPress={run(() => submitPicks(b.id, draft as number[]))}
            />
          )}
        </Section>
      )}

      {/* Host: the next result, two buttons, round by round. */}
      {locked && open && isHost && (
        <Card style={{ borderColor: colors.accent, borderTopColor: colors.accent }}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>
            Enter result · match {nextMatch} of {size - 1} · {roundName(size, matchRound(size, nextMatch).round)}
          </Text>
          <Text style={{ fontWeight: '700' }}>Who won?</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {participants(size, nextMatch, results).map((seed) => (
              <Pressable key={seed} onPress={() => setResultPick(seed!)} style={[ui.pill, { flex: 1, alignItems: 'center', paddingVertical: 12 }, resultPick === seed && ui.pillActive]}>
                <Text style={[{ fontWeight: '700' }, resultPick === seed && ui.pillActiveText]} numberOfLines={1}>{b.entrants[seed! - 1]}</Text>
              </Pressable>
            ))}
          </View>
          {resultPick !== null && (
            <SubmitButton label={`Confirm: ${b.entrants[resultPick - 1]} won`} onPress={run(() => enterResult(b.id, nextMatch, resultPick))} />
          )}
          {nextMatch === size - 1 && <Text style={ui.muted}>Final match. This pays out the pot.</Text>}
        </Card>
      )}

      {/* After the deadline: results, or anyone's picks marked right or wrong. */}
      {locked && b.status !== 'cancelled' && (
        <Section title={viewing === null ? 'Results' : `${name(viewing)}${viewing === me ? 'r' : '’s'} picks`}>
          {/* Results plus each player's picks; with no picks in, Results is the only view, so no pills. */}
          {board.some((p) => p.picks_submitted_at) && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[null, ...board.filter((p) => p.picks_submitted_at).map((p) => p.user_id)].map((id) => (
              <Pressable key={id ?? 'results'} onPress={() => setViewing(id)} style={[ui.pill, viewing === id && ui.pillActive]}>
                <Text style={viewing === id ? ui.pillActiveText : undefined}>{id === null ? 'Results' : name(id)}</Text>
              </Pressable>
            ))}
          </ScrollView>
          )}
          {viewing === null
            ? <BracketView entrants={b.entrants} slots={results} highlight={open ? nextMatch : undefined} />
            : <BracketView entrants={b.entrants} slots={picksOf(viewing)} results={results} />}
        </Section>
      )}

      <Section title={locked ? 'Scoreboard' : 'Players'}>
        {players.length === 0 && <Text style={ui.muted}>Nobody has joined yet.</Text>}
        {(locked ? board : players).map((p, i) => (
          <Pressable
            key={p.user_id}
            disabled={!locked || !p.picks_submitted_at}
            onPress={() => setViewing(p.user_id)}
            style={[ui.row, { alignItems: 'center', gap: 10 }, p.user_id === me && { backgroundColor: colors.accentDim, borderRadius: 10, paddingHorizontal: 8 }]}
          >
            {locked && <Text style={[ui.number, { width: 26, color: i === 0 ? colors.accent : colors.muted }]}>{i + 1}</Text>}
            <Text style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>{name(p.user_id)}</Text>
            {locked ? (
              <>
                <Text style={[ui.number, { fontSize: 16 }]}>{score(p)} {score(p) === 1 ? 'pt' : 'pts'}</Text>
                {(p.payout ?? 0) > 0 && <WuCoin amount={p.payout!} size={16} />}
              </>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name={p.picks_submitted_at ? 'check-circle' : 'clock-outline'} size={16} color={p.picks_submitted_at ? colors.accent : colors.muted} />
                <Text style={ui.muted}>{p.picks_submitted_at ? 'Picks in' : 'No picks yet'}</Text>
              </View>
            )}
          </Pressable>
        ))}
        {locked && <Text style={ui.muted}>Points double each round. Top score wins, ties split.</Text>}
      </Section>

      {open && !locked && isHost && (
        <SubmitButton
          variant="danger"
          label={confirmCancel ? 'Tap again to cancel and refund everyone' : 'Cancel bracket'}
          onPress={confirmCancel ? run(() => cancelBracket(b.id)) : async () => setConfirmCancel(true)}
        />
      )}
    </ScrollView>
  );
}
