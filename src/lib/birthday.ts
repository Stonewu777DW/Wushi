// A birthday is a month and a day. The database keeps it as a date in 2000, and never knows the year.

// "7/14" to "2000-07-14". Null when there is no such day.
export function parseBirthday(text: string) {
  const [, m, d] = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})$/.exec(text.trim()) ?? [];
  if (!m) return null;
  const date = `2000-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const time = new Date(`${date}T00:00:00Z`);
  // JavaScript turns February 30 into March 1.
  return !Number.isNaN(time.getTime()) && time.toISOString().startsWith(date) ? date : null;
}
export const BAD_BIRTHDAY = 'Enter a birthday as month/day, like 7/14.';

// "2000-07-14" to "7/14".
export const showBirthday = (date: string | null) => (date ? date.split('-').slice(1).map(Number).join('/') : '');
