// Helpers shared by the Quotes channel, the quote form and the event page's quote block.
import { fetchMembers, type Member } from './members';
import { formatDate, today, type Quote } from './klore';
import { supabase } from './supabase';

export type QuoteRow = Quote & { lore: { title: string } | null };

// Quotes with the people who said them, newest first. Pass loreId for one event's quotes only.
export async function fetchQuotes(groupId: string, loreId?: string): Promise<{ quotes: QuoteRow[]; members: Member[] }> {
  let query = supabase.from('quotes').select('*, lore(title)').eq('group_id', groupId);
  if (loreId) query = query.eq('lore_id', loreId);
  const [{ data, error }, members] = await Promise.all([
    query.order('said_on', { ascending: false }).order('created_at', { ascending: false }).returns<QuoteRow[]>(),
    fetchMembers(groupId),
  ]);
  if (error) throw error;
  return { quotes: data, members };
}

// Who said it, for display and for filtering. "karaoke guy" and "Karaoke Guy" are the same person.
export function speakerOf(q: Quote, members: Member[]) {
  const member = members.find((m) => m.id === q.said_by);
  return {
    key: q.said_by ?? q.said_by_name?.trim().toLowerCase() ?? '',
    name: member?.name ?? q.said_by_name ?? 'Someone',
    url: member?.avatar_url ?? null,
  };
}

// Short quotes are set loud, long ones readable. The form uses the same sizes, so you type it as it will look.
export function quoteType(body: string) {
  if (body.length <= 40) return { fontSize: 29, lineHeight: 34, fontWeight: '800', letterSpacing: -0.7 } as const;
  if (body.length <= 110) return { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 } as const;
  return { fontSize: 18, lineHeight: 25, fontWeight: '600', letterSpacing: -0.1 } as const;
}

// People paste or type the quote marks too; the app adds its own.
export const cleanQuote = (text: string) => text.trim().replace(/^["“”]([^"“”]*)["“”]$/, '$1').trim();

export const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toLocaleDateString('en-CA');
};

// "Today", "Yesterday", "Nov 8", or "Nov 8, 2024" for another year (unless a year heading already says it).
export function dayLabel(date: string, showYear = date.slice(0, 4) !== today().slice(0, 4)) {
  if (date === today()) return 'Today';
  if (date === yesterday()) return 'Yesterday';
  return formatDate(date, { month: 'short', day: 'numeric', year: showYear ? 'numeric' : undefined });
}

// A typed "8/14" or "8/14/2019" as 'YYYY-MM-DD'. Without a year, the last time that day came around. Null if invalid or in the future.
export function parsePastDate(text: string): string | null {
  const t = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(text.trim());
  if (!t) return null;
  const [month, day] = [Number(t[1]), Number(t[2])];
  const iso = (year: number) => {
    const d = new Date(year, month - 1, day);
    return d.getMonth() === month - 1 && d.getDate() === day ? d.toLocaleDateString('en-CA') : null;
  };
  if (t[3]) {
    const date = iso(Number(t[3].length === 2 ? `20${t[3]}` : t[3]));
    return date && date <= today() ? date : null;
  }
  const thisYear = Number(today().slice(0, 4));
  // Four years back always reaches a Feb 29.
  for (let year = thisYear; year >= thisYear - 4; year--) {
    const date = iso(year);
    if (date && date <= today()) return date;
  }
  return null;
}
