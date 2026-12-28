import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { Link, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { useActiveGroup } from '../../lib/activeGroup';
import { AwardNominateForm } from '../../lib/AwardNominateForm';
import { NomineePicture, NomineeTile } from '../../lib/AwardNominee';
import { AwardReveal } from '../../lib/AwardReveal';
import {
  addAward, advanceSeason, fetchSeason, markRevealSeen, MAX_AWARDS, MIN_VOTERS, pictureOf, removeAward, revealSeen, startSeason, takeBack, vote, winsOf,
  type Nominee, type Season,
} from '../../lib/awards';
import { AvatarStack } from '../../lib/Avatar';
import { Tap } from '../../lib/Card';
import type { SeasonAward } from '../../lib/klore';
import { useMembers, type Member, type Person } from '../../lib/members';
import { useSession } from '../../lib/session';
import { SubmitButton } from '../../lib/SubmitButton';
import { Text } from '../../lib/Text';
import { colors, placeholder, ui } from '../../lib/ui';

const PHASES = [
  { phase: 'nominate', label: 'Nominate' },
  { phase: 'vote', label: 'Vote' },
  { phase: 'revealed', label: 'Winners' },
] as const;

function Steps({ phase }: { phase: Season['phase'] }) {
  const now = PHASES.findIndex((p) => p.phase === phase);
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {PHASES.map((p, i) => (
        <View key={p.phase} style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 3, borderRadius: 2, backgroundColor: i <= now ? colors.accent : colors.border }} />
          <Text style={{ fontSize: 14, fontWeight: i === now ? '700' : '400', color: i === now ? colors.text : colors.muted }}>{p.label}</Text>
        </View>
      ))}
    </View>
  );
}

// A button that asks once more, in place, because the step can't be undone.
function ConfirmButton({ label, warning, disabled, onConfirm }: { label: string; warning: string; disabled: boolean; onConfirm: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Tap onPress={() => setAsking(true)} disabled={disabled} style={[ui.button, disabled && { opacity: 0.4 }]}>
        <Text style={ui.buttonText}>{label}</Text>
      </Tap>
    );
  }
  return (
    <View style={[ui.card, { gap: 12 }]}>
      <Text>{warning}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tap onPress={() => setAsking(false)} style={[ui.buttonOutline, { flex: 1, borderColor: colors.border }]}>
          <Text style={{ fontWeight: '700' }}>Not yet</Text>
        </Tap>
        <SubmitButton label={label} onPress={onConfirm} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const Grid = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, columnGap: 8 }}>{children}</View>;
const half = { width: '48.9%' } as const;

function ProofLink({ nominee }: { nominee: Nominee }) {
  if (!nominee.lore || nominee.lore.title === nominee.name) return null;
  return <Link href={`/lore/${nominee.lore.id}`} style={[ui.link, { fontSize: 14 }]}>{nominee.lore.title}</Link>;
}

type PhaseProps = { season: Season; members: Member[]; people: Person[]; me: string; act: (step: () => Promise<unknown>) => Promise<void>; reload: () => Promise<void> };

function Nominating({ season, members, people, me, act, reload }: PhaseProps) {
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [newAward, setNewAward] = useState('');
  const faces = new Map(people.map((m) => [m.id, m]));
  const empty = season.awards.filter((a) => !season.nominees.some((n) => n.award_id === a.id));

  // An award with nominees asks first: removing it drops them too.
  function remove(award: SeasonAward, count: number) {
    if (count && removing !== award.id) return Promise.resolve(setRemoving(award.id));
    setRemoving(null);
    return act(() => removeAward(award.id));
  }

  return (
    <>
      {season.awards.map((award) => {
        const nominees = season.nominees.filter((n) => n.award_id === award.id);
        return (
          <View key={award.id} style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[ui.heading, { flex: 1 }]}>{award.name}</Text>
              <Tap label={`Remove ${award.name}`} onPress={() => void remove(award, nominees.length)} style={{ padding: 8, margin: -8 }}>
                <Icon name="close" size={20} color={colors.muted} />
              </Tap>
            </View>
            {removing === award.id && (
              <View style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 16 }]}>
                <Text style={{ flex: 1 }}>Remove it and its nominees?</Text>
                <Tap onPress={() => setRemoving(null)}><Text style={{ fontWeight: '700' }}>Keep</Text></Tap>
                <Tap onPress={() => void remove(award, nominees.length)}><Text style={[ui.error, { fontWeight: '700' }]}>Remove</Text></Tap>
              </View>
            )}
            {nominees.length > 0 && (
              <Grid>
                {nominees.map((n) => (
                  <View key={n.id} style={half}>
                    <NomineeTile
                      nominee={n}
                      member={faces.get(n.member_id ?? '')}
                      corner={n.nominated_by === me && (
                        <Tap label={`Take back ${n.name}`} onPress={() => void act(() => takeBack(n.id))} style={{ backgroundColor: colors.bg, borderRadius: 16, padding: 6 }}>
                          <Icon name="close" size={18} color={colors.text} />
                        </Tap>
                      )}
                    >
                      <ProofLink nominee={n} />
                    </NomineeTile>
                  </View>
                ))}
              </Grid>
            )}
            {openFor === award.id ? (
              <AwardNominateForm award={award} members={members} onCancel={() => setOpenFor(null)} onDone={async () => { setOpenFor(null); await reload(); }} />
            ) : (
              <Tap label={`Nominate for ${award.name}`} onPress={() => setOpenFor(award.id)} style={[ui.buttonOutline, { padding: 11 }]}>
                <Text style={ui.buttonOutlineText}>Nominate</Text>
              </Tap>
            )}
          </View>
        );
      })}

      {season.awards.length < MAX_AWARDS ? (
        <View style={{ gap: 10 }}>
          <Text style={ui.heading}>Add your own award</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput style={[ui.input, { flex: 1, minWidth: 0 }]} placeholderTextColor={placeholder} placeholder="e.g. Worst Decision" value={newAward} onChangeText={setNewAward} maxLength={50} />
            <SubmitButton label="Add" disabled={!newAward.trim()} onPress={() => act(async () => { await addAward(season, newAward.trim()); setNewAward(''); })} />
          </View>
        </View>
      ) : (
        <Text style={ui.muted}>That's {MAX_AWARDS} awards, the most a season can have.</Text>
      )}

      <ConfirmButton
        label="Start voting"
        disabled={season.nominees.length === 0}
        warning={`Nominations close for everyone.${empty.length ? ` No nominees, so no award: ${empty.map((a) => a.name).join(', ')}.` : ''}`}
        onConfirm={() => act(() => advanceSeason(season, 'vote'))}
      />
    </>
  );
}

function Voting({ season, members, people, me, act }: PhaseProps) {
  const faces = new Map(people.map((m) => [m.id, m]));
  const awards = season.awards.filter((a) => season.nominees.some((n) => n.award_id === a.id));
  const voted = members.filter((m) => season.voters.includes(m.id));
  const waiting = members.filter((m) => !season.voters.includes(m.id)).map((m) => m.name);
  const missing = MIN_VOTERS - season.voters.length;

  return (
    <>
      <Text style={ui.muted}>Votes are secret. Change yours any time before the reveal.</Text>
      {awards.map((award) => {
        const mine = season.votes.find((v) => v.award_id === award.id)?.nomination_id;
        return (
          <View key={award.id} style={{ gap: 12 }}>
            <Text style={ui.heading}>{award.name}</Text>
            <Grid>
              {season.nominees.filter((n) => n.award_id === award.id).map((n) => {
                const self = n.member_id === me;
                const picked = n.id === mine;
                return (
                  <View key={n.id} style={half}>
                    <Tap
                      disabled={self}
                      label={`Vote for ${n.name}${picked ? ', your pick' : ''}`}
                      onPress={() => void act(() => vote({ award_id: award.id, nomination_id: n.id, user_id: me }))}
                      style={self && { opacity: 0.5 }}
                    >
                      <NomineeTile nominee={n} member={faces.get(n.member_id ?? '')} picked={picked} corner={picked && <Icon name="check-circle" size={26} color={colors.accent} style={{ backgroundColor: colors.bg, borderRadius: 13 }} />}>
                        {self && <Text style={ui.muted}>You can't vote for yourself</Text>}
                      </NomineeTile>
                    </Tap>
                    <View style={{ paddingHorizontal: 4, paddingTop: 2 }}><ProofLink nominee={n} /></View>
                  </View>
                );
              })}
            </Grid>
          </View>
        );
      })}

      <View style={[ui.row, { borderBottomWidth: 0, borderTopWidth: 1, alignItems: 'center' }]}>
        <Text>{missing > 0 ? `${missing} more ${missing === 1 ? 'person needs' : 'people need'} to vote` : `${season.voters.length} voted`}</Text>
        <AvatarStack people={voted.map((m) => ({ name: m.name, url: m.avatar_url }))} />
      </View>
      <ConfirmButton
        label="Reveal the winners"
        disabled={missing > 0}
        warning={`Voting closes for everyone.${waiting.length ? ` Still to vote: ${waiting.join(', ')}.` : ''}`}
        onConfirm={() => act(() => advanceSeason(season, 'revealed'))}
      />
    </>
  );
}

function Winners({ season, onReplay }: { season: Season; onReplay: () => void }) {
  const votesFor = (id: string) => season.votes.filter((v) => v.nomination_id === id).length;
  return (
    <>
      {winsOf(season).map(({ winner, ...award }) => {
        const others = season.nominees.filter((n) => n.award_id === award.id && n.id !== winner.id);
        const votes = votesFor(winner.id);
        const picture = winner.lore && pictureOf(winner);
        const tied = others.some((n) => votesFor(n.id) === votes);
        return (
          <View key={award.id} style={{ gap: 6 }}>
            {picture && (
              <Tap href={`/lore/${winner.lore!.id}`} label={winner.lore!.title}>
                <NomineePicture photo={picture} name={winner.name} style={{ aspectRatio: 16 / 10, borderRadius: 14 }} />
              </Tap>
            )}
            <Text style={{ color: colors.accent, fontWeight: '700', marginTop: 6 }}>{award.name}</Text>
            <Text style={ui.title}>{winner.name}</Text>
            {winner.why && <Text>{winner.why}</Text>}
            <Text style={ui.muted}>
              {votes} {votes === 1 ? 'vote' : 'votes'}{tied ? ', a tie won by the earlier nomination' : ''}
              {others.length > 0 && `. Also nominated: ${others.map((n) => n.name).join(', ')}`}
            </Text>
          </View>
        );
      })}
      <Tap onPress={onReplay} style={ui.buttonOutline}><Text style={ui.buttonOutlineText}>Watch the reveal again</Text></Tap>
    </>
  );
}

function SeasonScreen({ groupId, year }: { groupId: string; year: number }) {
  const me = useSession().session!.user.id;
  const { members, people } = useMembers();
  const [season, setSeason] = useState<Season | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealing, setRevealing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thisYear = new Date().getFullYear();

  const reload = useCallback(async () => {
    try {
      const s = await fetchSeason(groupId, year);
      setRevealing(s?.phase === 'revealed' && winsOf(s).length > 0 && !(await revealSeen(me, s)));
      setSeason(s);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
    setLoading(false);
  }, [groupId, year, me]);
  useFocusEffect(useCallback(() => void reload(), [reload]));

  // Runs a change, then shows the season as it is now. A failure usually means someone else changed it first.
  async function act(step: () => Promise<unknown>) {
    let failure: string | null = null;
    try {
      await step();
    } catch (e) {
      failure = (e as Error).message;
    }
    await reload();
    if (failure) setError(failure);
  }

  if (season && revealing) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <AwardReveal season={season} people={people} onDone={() => { void markRevealSeen(me, season); setRevealing(false); }} />
      </>
    );
  }

  const phase = { season: season!, members, people, me, act, reload };
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: `${year} awards` }} />
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 28 }} keyboardShouldPersistTaps="handled">
        {loading && <ActivityIndicator color={colors.accent} />}
        {season && <Steps phase={season.phase} />}
        {season?.phase === 'nominate' && <Nominating {...phase} />}
        {season?.phase === 'vote' && <Voting {...phase} />}
        {season?.phase === 'revealed' && <Winners season={season} onReplay={() => setRevealing(true)} />}
        {!season && !loading && !error && (
          <View style={{ gap: 12 }}>
            <Text style={ui.title}>{year > thisYear ? `${year} hasn't happened yet` : `No ${year} awards yet`}</Text>
            {year <= thisYear && (
              <>
                <Text style={{ color: colors.muted }}>Everyone nominates, everyone votes in secret, then the winners are revealed one by one.</Text>
                <SubmitButton label={`Start the ${year} awards`} onPress={() => act(() => startSeason(groupId, year))} />
              </>
            )}
          </View>
        )}
        {!loading && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Link replace href={`/awards/${year - 1}`} style={ui.link}>{year - 1} awards</Link>
            {year < thisYear && <Link replace href={`/awards/${year + 1}`} style={ui.link}>{year + 1} awards</Link>}
          </View>
        )}
      </ScrollView>
      {/* Below the scroll, so it shows wherever on the page the change was made. */}
      {error && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border }}>
          <Text style={[ui.error, { flex: 1 }]}>{error}</Text>
          <Tap onPress={() => (season ? setError(null) : void reload())}><Text style={ui.link}>{season ? 'OK' : 'Try again'}</Text></Tap>
        </View>
      )}
    </>
  );
}

export default function AwardsScreen() {
  const year = Number(useLocalSearchParams<{ year: string }>().year);
  const { group, loading, error } = useActiveGroup();
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return <View style={ui.screen}><Text style={ui.muted}>That isn't a year.</Text></View>;
  if (loading) return <View style={ui.screen}><ActivityIndicator color={colors.accent} /></View>;
  if (!group) return <View style={ui.screen}><Text style={error ? ui.error : ui.muted}>{error ?? 'Join a group first.'}</Text></View>;
  // Keyed, so another group or year starts fresh.
  return <SeasonScreen key={`${group.id}-${year}`} groupId={group.id} year={year} />;
}
