// Klore's rows, mirroring supabase/migrations/0015_klore.sql (read it for the rules behind each table).
// Dates without a time are 'YYYY-MM-DD' strings: use formatDate, never new Date(date) (it shifts by time zone).

export type Lore = {
  id: string;
  group_id: string;
  created_by: string | null;
  size: 'big' | 'small';
  title: string;
  caption: string | null;
  starts_on: string;
  ends_on: string;
  cover_id: string | null;
  revealed_at: string | null;
  created_at: string;
};

export type Memory = {
  id: string;
  lore_id: string;
  group_id: string;
  created_by: string | null;
  kind: 'photo' | 'video' | 'words';
  caption: string | null;
  path: string | null;
  thumb_path: string | null;
  width: number | null;
  height: number | null;
  bytes: number;
  core: boolean;
  created_at: string;
};

export type Story = { id: string; lore_id: string; group_id: string; memory_id: string | null; author_id: string; body: string; created_at: string };

export type Quote = {
  id: string;
  group_id: string;
  created_by: string | null;
  body: string;
  said_by: string | null;
  said_by_name: string | null;
  said_on: string;
  lore_id: string | null;
  created_at: string;
};

export type HofBoard = { id: string; group_id: string; kind: 'characters' | 'locations' | 'custom'; name: string; created_by: string | null; created_at: string };
export type HofEntry = { id: string; board_id: string; group_id: string; name: string; member_id: string | null; why: string | null; photo_id: string | null; created_by: string | null; created_at: string };
export type HofRanking = { group_id: string; board_id: string; entry_id: string; points: number; voters: number };

export type AwardSeason = { group_id: string; year: number; phase: 'nominate' | 'vote' | 'revealed' };
export type SeasonAward = { id: string; group_id: string; year: number; name: string; winner_id: string | null; created_at: string };
export type AwardNomination = { id: string; award_id: string; group_id: string; nominated_by: string | null; name: string; member_id: string | null; lore_id: string | null; photo_id: string | null; why: string | null; created_at: string };

export type Notice = { id: string; group_id: string; user_id: string | null; actor_id: string | null; kind: 'look' | 'tagged' | 'quoted' | 'reveal' | 'awards' | 'bet' | 'month' | 'todo' | 'security'; body: string; path: string; created_at: string };

const parse = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const formatDate = (date: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  parse(date).toLocaleDateString(undefined, options);

const ordinal = (n: number) => `${n}${n > 10 && n < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const formatDay = (date: string) => `${formatDate(date, { month: 'short' })} ${ordinal(Number(date.slice(8)))}`;

// "Dec 21st", "Dec 11th - 14th", "Nov 29th - Dec 2nd".
export function formatDates({ starts_on, ends_on }: Pick<Lore, 'starts_on' | 'ends_on'>) {
  if (starts_on === ends_on) return formatDay(starts_on);
  const sameMonth = starts_on.slice(0, 7) === ends_on.slice(0, 7);
  return `${formatDay(starts_on)} - ${sameMonth ? ordinal(Number(ends_on.slice(8))) : formatDay(ends_on)}`;
}

// Today in the user's own time zone, as the database stores dates.
export const today = () => new Date().toLocaleDateString('en-CA');

// A big event is up for the group vote once its last day arrives, until the reveal.
export const votingOpen = (l: Pick<Lore, 'size' | 'ends_on' | 'revealed_at'>) => l.size === 'big' && !l.revealed_at && l.ends_on <= today();
