// Yearly awards: loading a season and moving it along. The rules (phases, who may vote, 8 awards at most) live in 0015_klore.sql.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AwardNomination, AwardSeason, Lore, Memory, SeasonAward } from './klore';
import { supabase } from './supabase';

export const MAX_AWARDS = 8;
export const MIN_VOTERS = 3;

export type ProofMemory = Pick<Memory, 'id' | 'kind' | 'path' | 'thumb_path' | 'core' | 'created_at'>;
export type ProofLore = Pick<Lore, 'id' | 'title' | 'starts_on' | 'ends_on' | 'cover_id'> & { memories: ProofMemory[] };
export type Nominee = AwardNomination & { lore: ProofLore | null; photo: ProofMemory | null };
export type Vote = { award_id: string; nomination_id: string; user_id: string };
export type Season = AwardSeason & {
  awards: SeasonAward[];
  nominees: Nominee[];
  votes: Vote[]; // only your own until the reveal
  voters: string[]; // user ids of everyone who has voted
};
export type Win = SeasonAward & { winner: Nominee };

// The foreign key is named because lore and memories point at each other.
const PHOTO = 'id, kind, path, thumb_path, core, created_at';
const PROOF = `id, title, starts_on, ends_on, cover_id, memories!memories_lore_id_group_id_fkey(${PHOTO})`;
const NOMINEE = `*, lore(${PROOF}), photo:memories(${PHOTO})`;

export const photosOf = (lore: ProofLore) => lore.memories.filter((m) => m.kind === 'photo').sort((a, b) => a.created_at.localeCompare(b.created_at));

// The picture that stands for a piece of lore: its cover, else a core photo, else its first photo.
export function coverOf(lore: ProofLore): ProofMemory | undefined {
  const photos = photosOf(lore);
  return photos.find((m) => m.id === lore.cover_id) ?? photos.find((m) => m.core) ?? photos[0];
}
export const pictureOf = (n: Nominee): ProofMemory | undefined => n.photo ?? (n.lore ? coverOf(n.lore) : undefined);

export async function fetchSeason(groupId: string, year: number): Promise<Season | null> {
  const { data: season, error } = await supabase.from('award_seasons').select('*').eq('group_id', groupId).eq('year', year).maybeSingle<AwardSeason>();
  if (error) throw error;
  if (!season) return null;
  const awards = await supabase.from('season_awards').select('*').eq('group_id', groupId).eq('year', year).order('created_at').order('name').returns<SeasonAward[]>();
  if (awards.error) throw awards.error;
  const ids = awards.data.map((a) => a.id);
  const [nominees, votes, voters] = await Promise.all([
    supabase.from('award_nominations').select(NOMINEE).in('award_id', ids).order('created_at').returns<Nominee[]>(),
    supabase.from('award_votes').select('*').in('award_id', ids).returns<Vote[]>(),
    supabase.rpc('award_voters', { g: groupId, season_year: year }).returns<{ user_id: string }[]>(),
  ]);
  const failed = nominees.error ?? votes.error ?? voters.error;
  if (failed) throw failed;
  return { ...season, awards: awards.data, nominees: nominees.data!, votes: votes.data!, voters: (voters.data as { user_id: string }[]).map((v) => v.user_id) };
}

// Every award already won in the group, newest year first.
export async function fetchWins(groupId: string): Promise<Win[]> {
  const { data, error } = await supabase
    .from('season_awards')
    .select(`*, winner:award_nominations!season_awards_winner_id_id_fkey(${NOMINEE})`)
    .eq('group_id', groupId)
    .not('winner_id', 'is', null)
    .order('year', { ascending: false })
    .order('created_at')
    .order('name')
    .returns<Win[]>();
  if (error) throw error;
  return data;
}

// Awards someone won, with the winning nominee attached.
export const winsOf = (s: Season): Win[] =>
  s.awards.flatMap((a) => {
    const winner = s.nominees.find((n) => n.id === a.winner_id);
    return winner ? [{ ...a, winner }] : [];
  });

// Lore that touches the year, to pick proof from.
export async function fetchProof(groupId: string, year: number): Promise<ProofLore[]> {
  const { data, error } = await supabase
    .from('lore')
    .select(PROOF)
    .eq('group_id', groupId)
    .lte('starts_on', `${year}-12-31`)
    .gte('ends_on', `${year}-01-01`)
    .order('starts_on', { ascending: false })
    .returns<ProofLore[]>();
  if (error) throw error;
  return data;
}

const DUPLICATE = '23505';
const NOT_ALLOWED = '42501'; // the screen only offers allowed steps, so the season changed since it loaded
async function run(request: PromiseLike<{ error: { message: string; code: string } | null }>, duplicate?: string) {
  const { error } = await request;
  if (error?.code === DUPLICATE && duplicate) throw new Error(duplicate);
  if (error?.code === NOT_ALLOWED) throw new Error('Someone changed this season first. This is how it looks now.');
  if (error) throw new Error(error.message);
}

export const startSeason = (groupId: string, year: number) =>
  run(supabase.rpc('start_award_season', { g: groupId, season_year: year }), 'Someone just started this season.');
export const advanceSeason = (s: AwardSeason, next: 'vote' | 'revealed') =>
  run(supabase.rpc('advance_award_season', { g: s.group_id, season_year: s.year, next_phase: next }));
export const addAward = (s: AwardSeason, name: string) =>
  run(supabase.from('season_awards').insert({ group_id: s.group_id, year: s.year, name }), 'That award is already here.');
export const removeAward = (id: string) => run(supabase.from('season_awards').delete().eq('id', id));
export const nominate = (n: Pick<AwardNomination, 'award_id' | 'group_id' | 'name' | 'member_id' | 'lore_id' | 'photo_id' | 'why'>) =>
  run(supabase.from('award_nominations').insert(n), `${n.name} is already nominated.`);
export const takeBack = (id: string) => run(supabase.from('award_nominations').delete().eq('id', id));
export const vote = (v: Vote) => run(supabase.from('award_votes').upsert(v));

// The reveal plays once per person on each device. Until then the Hall of Fame doesn't spoil it.
const seenKey = (userId: string, s: Pick<AwardSeason, 'group_id' | 'year'>) => `klore.awardsSeen.${userId}.${s.group_id}.${s.year}`;
export const revealSeen = async (userId: string, s: Pick<AwardSeason, 'group_id' | 'year'>) => (await AsyncStorage.getItem(seenKey(userId, s))) !== null;
export const markRevealSeen = (userId: string, s: Pick<AwardSeason, 'group_id' | 'year'>) => AsyncStorage.setItem(seenKey(userId, s), '1');
