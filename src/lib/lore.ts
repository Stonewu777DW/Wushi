// Reads and writes for the timeline and event pages. The rules behind them are in 0015_klore.sql.
import { formatDates, today, type Lore, type Memory, type Story } from './klore';
import { deleteMedia, uploadMedia, type PickedMedia } from './media';
import { supabase } from './supabase';

export const MIN_PEOPLE = 3;
export const SMALL_LORE_FILES = 10;

const MEMORIES = 'memories!memories_lore_id_group_id_fkey';
export type Shot = Pick<Memory, 'id' | 'kind' | 'caption' | 'path' | 'thumb_path'>;
const SHOT = 'id, kind, caption, path, thumb_path';
type Count = [{ count: number }];

export type TimelineLore = Lore & {
  people: { user_id: string }[];
  fires: { user_id: string }[];
  cover: Shot | null;
  shots: Shot[]; // the first few memories, pictures before words
  total: Count;
  core: Count;
};

// Newest first. Asks for one more than limit, to know whether there is more.
export async function fetchTimeline(groupId: string, limit: number): Promise<{ lore: TimelineLore[]; more: boolean }> {
  const { data, error } = await supabase
    .from('lore')
    .select(`*, people:lore_people(user_id), fires:lore_fires(user_id), cover:memories!lore_cover_id_id_fkey(${SHOT}), shots:${MEMORIES}(${SHOT}), total:${MEMORIES}(count), core:${MEMORIES}(count)`)
    .eq('group_id', groupId)
    .eq('core.core', true)
    .order('starts_on', { ascending: false })
    .order('created_at', { ascending: false })
    .order('kind', { referencedTable: 'shots' }) // photo, video, words
    .order('created_at', { referencedTable: 'shots' })
    .limit(3, { referencedTable: 'shots' })
    .limit(limit + 1)
    .returns<TimelineLore[]>();
  if (error) throw error;
  return { lore: data.slice(0, limit), more: data.length > limit };
}

// The winning small lore of each finished month.
export async function fetchMoments(groupId: string): Promise<Set<string>> {
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const { data, error } = await supabase.from('moments_of_month').select('lore_id').eq('group_id', groupId).lt('month', thisMonth).returns<{ lore_id: string }[]>();
  if (error) throw error;
  return new Set(data.map((m) => m.lore_id));
}

export type LorePage = Lore & { people: { user_id: string }[]; fires: { user_id: string }[]; memories: Memory[]; stories: Story[] };

export async function fetchLore(id: string): Promise<LorePage | null> {
  const { data, error } = await supabase
    .from('lore')
    .select(`*, people:lore_people(user_id), fires:lore_fires(user_id), memories:${MEMORIES}(*), stories(*)`)
    .eq('id', id)
    .order('created_at', { referencedTable: 'memories' })
    .order('created_at', { referencedTable: 'stories' })
    .returns<LorePage[]>()
    .maybeSingle();
  if (error) throw error;
  return data as LorePage | null;
}

export async function fetchVoteProgress(id: string): Promise<{ user_id: string; done: boolean }[]> {
  const { data, error } = await supabase.rpc('vote_progress', { l: id });
  if (error) throw error;
  return data;
}

// Whoever won the most coins while it happened, if anyone won.
export async function fetchTopWinner(id: string): Promise<{ user_id: string; net: number } | null> {
  const { data, error } = await supabase.rpc('lore_coin_results', { l: id });
  if (error) throw error;
  const top = (data as { user_id: string; net: number }[])[0];
  return top?.net > 0 ? top : null;
}

export type SameDayLore = Pick<Lore, 'id' | 'title' | 'size' | 'starts_on' | 'ends_on'> & { people: { user_id: string }[]; files: Count };

// Lore that already covers any of these days. A new big event is only offered other big events.
export async function fetchSameDay(groupId: string, size: Lore['size'], starts: string, ends: string): Promise<SameDayLore[]> {
  let query = supabase
    .from('lore')
    .select(`id, title, size, starts_on, ends_on, people:lore_people(user_id), files:${MEMORIES}(count)`)
    .eq('group_id', groupId)
    .neq('files.kind', 'words')
    .lte('starts_on', ends)
    .gte('ends_on', starts)
    .order('created_at');
  if (size === 'big') query = query.eq('size', 'big');
  const { data, error } = await query.returns<SameDayLore[]>();
  if (error) throw error;
  return data;
}

export async function createLore(groupId: string, l: Pick<Lore, 'size' | 'title' | 'starts_on' | 'ends_on'> & { caption: string; people: string[] }): Promise<string> {
  const { data, error } = await supabase.rpc('create_lore', {
    g: groupId, lore_size: l.size, lore_title: l.title, lore_caption: l.caption, starts: l.starts_on, ends: l.ends_on, people: l.people,
  });
  if (error) throw error;
  return (data as Lore).id;
}

export async function setPeople(loreId: string, people: string[]) {
  const { error } = await supabase.rpc('set_lore_people', { l: loreId, people });
  if (error) throw error;
}

export async function updateLore(id: string, change: Partial<Pick<Lore, 'title' | 'caption' | 'starts_on' | 'ends_on' | 'cover_id'>>) {
  const { error } = await supabase.from('lore').update(change).eq('id', id);
  if (error) throw error;
}

export async function deleteLore(l: LorePage) {
  const { error } = await supabase.from('lore').delete().eq('id', l.id);
  if (error) throw error;
  await Promise.all(l.memories.filter((m) => m.path).map(deleteMedia));
}

// A memory being written: a picked file with its caption, or only words.
export type Draft = { key: string; media: PickedMedia | null; caption: string };

export async function addMemory(groupId: string, loreId: string, userId: string, draft: Draft) {
  const file = draft.media ? await uploadMedia(groupId, userId, draft.media) : null;
  const { error } = await supabase.from('memories').insert({ lore_id: loreId, group_id: groupId, caption: draft.caption.trim() || null, ...(file ?? { kind: 'words' }) });
  if (error) {
    if (file) await deleteMedia(file);
    throw error;
  }
}

export async function updateCaption(id: string, caption: string) {
  const { error } = await supabase.from('memories').update({ caption: caption.trim() || null }).eq('id', id);
  if (error) throw error;
}

export async function deleteMemory(m: Memory) {
  const { error } = await supabase.from('memories').delete().eq('id', m.id);
  if (error) throw error;
  if (m.path) await deleteMedia(m);
}

// Each person has one version per event or memory. An empty body takes it back.
export async function saveStory(l: Pick<Lore, 'id' | 'group_id'>, memoryId: string | null, mine: Story | undefined, body: string) {
  const text = body.trim();
  const stories = supabase.from('stories');
  const { error } = !mine
    ? await stories.insert({ lore_id: l.id, group_id: l.group_id, memory_id: memoryId, body: text })
    : text ? await stories.update({ body: text }).eq('id', mine.id) : await stories.delete().eq('id', mine.id);
  if (error) throw error;
}

export async function setFire(l: Pick<Lore, 'id' | 'group_id'>, userId: string, on: boolean) {
  const { error } = on
    ? await supabase.from('lore_fires').insert({ lore_id: l.id, group_id: l.group_id })
    : await supabase.from('lore_fires').delete().eq('lore_id', l.id).eq('user_id', userId);
  if (error) throw error;
}

export function messageOf(e: unknown) {
  const message = (e as { message?: string })?.message;
  if (!message) return 'Something went wrong. Try again.';
  // How Chrome, Safari and Firefox word a dropped connection.
  return /failed to fetch|load failed|networkerror/i.test(message) ? 'No connection.' : message;
}

// "Dec 11 to 14", with the year unless it is this one.
export const datesWithYear = (l: Pick<Lore, 'starts_on' | 'ends_on'>) =>
  l.ends_on.slice(0, 4) === today().slice(0, 4) ? formatDates(l) : `${formatDates(l)}, ${l.ends_on.slice(0, 4)}`;
