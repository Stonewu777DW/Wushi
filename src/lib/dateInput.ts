// Day pills plus a typed time, shared by the event and bracket create forms.
// The next 7 days as pills; the time is typed, e.g. "7pm", "7:30 pm" or "19:30".
export const nextDays = () => Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + i);
  return { date: d, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) };
});

export function parseTime(text: string): { h: number; m: number } | null {
  const t = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text.trim());
  if (!t) return null;
  let h = Number(t[1]);
  const m = Number(t[2] ?? 0);
  const ampm = t[3]?.toLowerCase();
  if (ampm) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ampm === 'pm' ? 12 : 0);
  }
  return h < 24 && m < 60 ? { h, m } : null;
}

// A typed date like "12/31" or "12/31/2027". Without a year, the next such date from today.
export function parseDate(text: string): Date | null {
  const t = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(text.trim());
  if (!t) return null;
  const month = Number(t[1]) - 1;
  const dayOfMonth = Number(t[2]);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let year = t[3] ? Number(t[3].length === 2 ? `20${t[3]}` : t[3]) : today.getFullYear();
  let d = new Date(year, month, dayOfMonth);
  if (!t[3] && d < today) d = new Date(++year, month, dayOfMonth);
  return d.getMonth() === month && d.getDate() === dayOfMonth ? d : null;
}
