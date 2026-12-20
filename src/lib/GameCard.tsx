import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useActiveGroup } from './activeGroup';
import { SubmitButton } from './SubmitButton';
import { supabase } from './supabase';
import { TeamBadge } from './TeamBadge';
import { nickname } from './teams';
import { Text } from './Text';
import type { Game, GameLine, GameProp, PropMarket } from './types';
import { colors, placeholder, ui } from './ui';
import { WuCoin } from './WuCoin';

export type CardGame = Pick<Game, 'id' | 'sport' | 'home_team' | 'away_team' | 'commence_time' | 'game_lines'> & { game_props: GameProp[] };

// One leg in the bet slip. leg is what place_parlay takes; a single bet maps it to place_sports_bet or place_prop_bet.
export type BetPick = {
  key: string;
  gameId: string;
  label: string;
  game: string; // "Rams @ Seahawks"
  price: number;
  leg: { game: string; market: string; outcome: string } | { prop: string };
};

export type Bettable = { games: CardGame[]; staked: Map<string, number> };

// Games in the next 7 days with their lines and props, plus what I have riding on each (open bets).
export async function fetchBettable(groupId: string, me: string, sport?: string): Promise<Bettable> {
  const now = new Date();
  const weekOut = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  let q = supabase
    .from('games')
    .select('id, sport, home_team, away_team, commence_time, game_lines(market, outcome, point, price), game_props(id, market, player, outcome, point, price)')
    .gt('commence_time', now.toISOString())
    .lt('commence_time', weekOut.toISOString())
    .order('commence_time')
    .limit(200);
  if (sport) q = q.eq('sport', sport);
  const [games, sports, props] = await Promise.all([
    q,
    supabase.from('sports_bets').select('game_id, stake').eq('group_id', groupId).eq('user_id', me).eq('status', 'open'),
    supabase.from('prop_bets').select('game_id, stake').eq('group_id', groupId).eq('user_id', me).eq('status', 'open'),
  ]);
  if (games.error) throw games.error;
  const staked = new Map<string, number>();
  for (const b of [...(sports.data ?? []), ...(props.data ?? [])]) staked.set(b.game_id as string, (staked.get(b.game_id as string) ?? 0) + (b.stake as number));
  return { games: (games.data ?? []) as CardGame[], staked };
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
// Profit on a winning bet at American odds; matches the settle functions.
const toWin = (stake: number, price: number) => Math.floor(price > 0 ? (stake * price) / 100 : (stake * 100) / -price);
const gameTime = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
// "Matthew Stafford" -> "M. Stafford"
const shortName = (name: string) => name.replace(/^(\S)\S*\s/, '$1. ');

const PROP_NAMES: Record<PropMarket, string> = {
  player_pass_yds: 'Passing yards',
  player_pass_tds: 'Passing TDs',
  player_pass_interceptions: 'Interceptions thrown',
  player_rush_yds: 'Rushing yards',
  player_reception_yds: 'Receiving yards',
  player_field_goals: 'Field goals',
  player_anytime_td: 'Anytime TD',
};
const PROP_ORDER = Object.keys(PROP_NAMES) as PropMarket[];

const COL = 64; // game line button width
const PROP_COL = 84; // prop button width

// blocked: another leg of this game is already in the slip (a parlay takes one leg per game).
function OddsButton({ top, price, selected, blocked, onPress, width }: { top: string; price?: number; selected: boolean; blocked: boolean; onPress: () => void; width: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: blocked }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => ({
        width,
        height: 46,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.edge,
        backgroundColor: selected ? colors.accent : colors.raised,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: blocked ? 0.3 : pressed ? 0.8 : 1,
      })}
    >
      <Text style={[ui.number, { fontSize: 13, color: selected ? colors.onAccent : colors.text }]}>{top}</Text>
      {price !== undefined && <Text style={{ fontSize: 11, fontWeight: '600', color: selected ? colors.onAccent : colors.muted }}>{signed(price)}</Text>}
    </Pressable>
  );
}

const Empty = ({ width }: { width: number }) => <View style={{ width }} />;

function ColumnLabels({ labels, width, first = '' }: { labels: string[]; width: number; first?: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
      <Text style={[styles.label, { flex: 1 }]}>{first}</Text>
      {labels.map((l) => <Text key={l} style={[styles.label, { width, textAlign: 'center' }]}>{l}</Text>)}
    </View>
  );
}

const styles = {
  label: { fontSize: 10, letterSpacing: 0.6, fontWeight: '700', color: colors.muted } as const,
};

// One game. Collapsed it only shows teams and moneylines, so a list scrolls without stray bets.
// Tapping it opens every line: spread, total and moneyline on each team's row, then player props by stat.
export function GameCard({ game: g, open, onToggle, staked, picked, onPick }: {
  game: CardGame;
  open: boolean;
  onToggle: () => void;
  staked?: number;
  picked: Set<string>;
  onPick: (p: BetPick) => void;
}) {
  const blocked = [...picked].some((k) => k.startsWith(`${g.id}:`));
  const title = `${nickname(g.away_team)} @ ${nickname(g.home_team)}`;
  const line = (market: GameLine['market'], outcome: GameLine['outcome']) => g.game_lines.find((l) => l.market === market && l.outcome === outcome);

  function lineButton(market: GameLine['market'], outcome: GameLine['outcome'], teamName: string) {
    const l = line(market, outcome);
    if (!l) return <Empty key={market} width={COL} />;
    const key = `${g.id}:${market}:${outcome}`;
    const top = market === 'h2h' ? signed(l.price) : market === 'spreads' ? signed(l.point!) : `${outcome === 'over' ? 'O' : 'U'} ${l.point}`;
    const label = market === 'h2h' ? `${nickname(teamName)} ML` : market === 'spreads' ? `${nickname(teamName)} ${signed(l.point!)}` : `${outcome === 'over' ? 'Over' : 'Under'} ${l.point}`;
    return (
      <OddsButton
        key={market}
        width={COL}
        top={top}
        price={market === 'h2h' ? undefined : l.price}
        blocked={blocked && !picked.has(key)}
        selected={picked.has(key)}
        onPress={() => onPick({ key, gameId: g.id, label, game: title, price: l.price, leg: { game: g.id, market, outcome } })}
      />
    );
  }

  function propButton(p: GameProp | undefined, market: PropMarket, slot: string) {
    if (!p) return <Empty key={slot} width={PROP_COL} />;
    const key = `${g.id}:prop:${p.id}`;
    const top = p.outcome === 'yes' ? 'Yes' : `${p.outcome === 'over' ? 'O' : 'U'} ${p.point}`;
    const label = p.outcome === 'yes' ? `${p.player} anytime TD` : `${p.player} ${p.outcome === 'over' ? 'Over' : 'Under'} ${p.point} ${PROP_NAMES[market].toLowerCase()}`;
    return (
      <OddsButton
        key={key}
        width={PROP_COL}
        top={top}
        price={p.price}
        blocked={blocked && !picked.has(key)}
        selected={picked.has(key)}
        onPress={() => onPick({ key, gameId: g.id, label, game: title, price: p.price, leg: { prop: p.id } })}
      />
    );
  }

  const markets = PROP_ORDER.filter((m) => g.game_props.some((p) => p.market === m));

  return (
    <View style={[ui.card, { padding: 0, gap: 0, overflow: 'hidden' }, open && { borderColor: colors.accent }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[ui.muted, { fontSize: 13, flex: 1 }]}>{gameTime(g.commence_time)}</Text>
          {markets.length > 0 && <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accent }}>Props</Text>}
          {staked !== undefined && staked > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.accentDim, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accent }}>Your bet</Text>
              <WuCoin amount={staked} size={13} />
            </View>
          )}
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
        </View>
        {open && <ColumnLabels labels={['SPREAD', 'TOTAL', 'MONEY']} width={COL} />}
        {[{ name: g.away_team, side: 'away' as const, total: 'over' as const }, { name: g.home_team, side: 'home' as const, total: 'under' as const }].map((t) => (
          <View key={t.side} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <TeamBadge name={t.name} sport={g.sport} size={28} />
              <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 15, flexShrink: 1 }}>{nickname(t.name)}</Text>
            </View>
            {open
              ? [lineButton('spreads', t.side, t.name), lineButton('totals', t.total, t.name), lineButton('h2h', t.side, t.name)]
              : line('h2h', t.side) && <Text style={[ui.number, { fontSize: 15, color: colors.muted }]}>{signed(line('h2h', t.side)!.price)}</Text>}
          </View>
        ))}
      </Pressable>

      {open && markets.length > 0 && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
          <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }}>
            <ColumnLabels first="PLAYER PROPS" labels={['OVER', 'UNDER']} width={PROP_COL} />
          </View>
          {markets.map((m) => {
            const props = g.game_props.filter((p) => p.market === m);
            const players = [...new Set(props.map((p) => p.player))];
            return (
              <View key={m} style={{ gap: 6 }}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.accent }}>{PROP_NAMES[m]}</Text>
                {players.map((player) => {
                  const of = (o: GameProp['outcome']) => props.find((p) => p.player === player && p.outcome === o);
                  return (
                    <View key={player} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text numberOfLines={1} style={{ flex: 1, fontWeight: '700', fontSize: 14 }}>{shortName(player)}</Text>
                      {m === 'player_anytime_td'
                        ? [propButton(of('yes'), m, 'yes'), <Empty key="pad" width={PROP_COL} />]
                        : [propButton(of('over'), m, 'over'), propButton(of('under'), m, 'under')]}
                    </View>
                  );
                })}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

// A list of game cards with one open at a time.
export function GameList({ games, staked, picked, onPick }: { games: CardGame[]; staked: Map<string, number>; picked: Set<string>; onPick: (p: BetPick) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View style={{ gap: 10 }}>
      {games.map((g) => (
        <GameCard key={g.id} game={g} open={open === g.id} onToggle={() => setOpen(open === g.id ? null : g.id)} staked={staked.get(g.id)} picked={picked} onPick={onPick} />
      ))}
    </View>
  );
}

const CHIPS = [10, 25, 50, 100];
const MAX_LEGS = 6;

const decimal = (price: number) => (price > 0 ? 1 + price / 100 : 1 + 100 / -price);
const american = (d: number) => (d >= 2 ? Math.round((d - 1) * 100) : Math.round(-100 / (d - 1)));

// Bottom sheet over the screen. One leg places a single bet; two or more place a parlay at the combined odds.
function BetSlip({ picks, groupId, onRemove, onClose, onPlaced }: {
  picks: BetPick[];
  groupId: string;
  onRemove: (key: string) => void;
  onClose: () => void;
  onPlaced: (msg: string) => void;
}) {
  const { balance } = useActiveGroup();
  const [stake, setStake] = useState('25');
  const [error, setError] = useState<string | null>(null);
  const amount = Number(stake);
  const valid = Number.isInteger(amount) && amount > 0 && amount <= balance;
  const parlay = picks.length > 1;
  const odds = picks.reduce((d, p) => d * decimal(p.price), 1);
  // Matches the settle functions: floor of the payout, stake included.
  const win = valid ? Math.floor(amount * odds + 1e-9) - amount : 0;
  const one = picks[0];

  async function place() {
    setError(null);
    const { error } = parlay
      ? await supabase.rpc('place_parlay', { p_group: groupId, p_legs: picks.map((p) => p.leg), p_stake: amount })
      : 'prop' in one.leg
        ? await supabase.rpc('place_prop_bet', { p_group: groupId, p_prop: one.leg.prop, p_stake: amount })
        : await supabase.rpc('place_sports_bet', { p_group: groupId, p_game: one.leg.game, p_market: one.leg.market, p_outcome: one.leg.outcome, p_stake: amount });
    if (error) return setError(error.message);
    onPlaced(parlay ? `Parlay placed: ${picks.length} legs for ${amount}` : `Bet placed: ${one.label} for ${amount}`);
  }

  const chip = (value: number, label: string) => {
    const on = amount === value;
    return (
      <Pressable key={label} onPress={() => setStake(String(value))} style={[ui.pill, { flex: 1, alignItems: 'center', paddingHorizontal: 0 }, on && ui.pillActive]}>
        <Text style={on ? ui.pillActiveText : { fontWeight: '700' }}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.accent, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, gap: 12, boxShadow: '0 -12px 40px rgba(0,0,0,0.6)' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        {parlay ? (
          <Text style={{ flex: 1, fontWeight: '800', fontSize: 16 }}>
            Parlay · {picks.length} legs <Text style={{ color: colors.accent, fontWeight: '800' }}>{signed(american(odds))}</Text>
          </Text>
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={[ui.muted, { fontSize: 12 }]}>{one.game}</Text>
            <Text style={{ fontWeight: '800', fontSize: 16 }}>
              {one.label} <Text style={{ color: colors.accent, fontWeight: '800' }}>{signed(one.price)}</Text>
            </Text>
            <Text style={[ui.muted, { fontSize: 12 }]}>Tap a line on another game to make a parlay</Text>
          </View>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Close bet slip" onPress={onClose} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={18} color={colors.text} />
        </Pressable>
      </View>
      {parlay && (
        <ScrollView style={{ maxHeight: 180 }} contentContainerStyle={{ gap: 8 }}>
          {picks.map((p) => (
            <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontWeight: '700' }}>{p.label} <Text style={{ color: colors.muted, fontWeight: '600' }}>{signed(p.price)}</Text></Text>
                <Text numberOfLines={1} style={[ui.muted, { fontSize: 12 }]}>{p.game}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${p.label}`} onPress={() => onRemove(p.key)} hitSlop={8}>
                <Ionicons name="remove-circle-outline" size={22} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {CHIPS.map((c) => chip(c, String(c)))}
        {chip(balance, 'Max')}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TextInput style={[ui.input, { flex: 1, minWidth: 0, paddingVertical: 8 }]} placeholderTextColor={placeholder} placeholder="Stake" keyboardType="number-pad" value={stake} onChangeText={setStake} />
        <Text numberOfLines={1} style={ui.muted}>To win</Text>
        <WuCoin amount={win} size={18} />
      </View>
      {error && <Text style={ui.error}>{error}</Text>}
      <SubmitButton label={parlay ? 'Place parlay' : 'Place bet'} disabled={!valid} onPress={place} />
    </View>
  );
}

// The slip's legs and a short confirmation, for any screen that lists games.
// Render overlay last inside a flex: 1 View that wraps the screen's ScrollView.
export function useBetSlip(groupId: string | undefined, onPlaced: () => void) {
  const { reload } = useActiveGroup();
  const [picks, setPicks] = useState<BetPick[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  // Tap a line to add it, tap it again to take it out.
  function toggle(p: BetPick) {
    if (picks.some((x) => x.key === p.key)) return setPicks(picks.filter((x) => x.key !== p.key));
    if (picks.length >= MAX_LEGS) return setToast(`A parlay takes up to ${MAX_LEGS} legs`);
    setToast(null);
    setPicks([...picks, p]);
  }

  const overlay = (
    <>
      {picks.length > 0 && groupId && (
        <BetSlip
          picks={picks}
          groupId={groupId}
          onRemove={(key) => setPicks(picks.filter((x) => x.key !== key))}
          onClose={() => setPicks([])}
          onPlaced={(msg) => {
            setPicks([]);
            setToast(msg);
            void reload();
            onPlaced();
          }}
        />
      )}
      {toast && (
        <View accessibilityRole="alert" style={{ position: 'absolute', left: 16, right: 16, bottom: picks.length > 0 ? 330 : 24, backgroundColor: colors.accent, borderRadius: 14, padding: 14 }}>
          <Text style={{ color: colors.onAccent, fontWeight: '800', textAlign: 'center' }}>{toast}</Text>
        </View>
      )}
    </>
  );
  // Leave room under the list so the slip never covers the last card.
  const bottomPad = picks.length === 0 ? 0 : picks.length === 1 ? 280 : 300 + Math.min(picks.length, 4) * 45;
  return { picked: new Set(picks.map((p) => p.key)), toggle, overlay, bottomPad };
}
