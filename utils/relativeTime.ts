const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function startOfDay(time: number): number {
  return new Date(time).setHours(0, 0, 0, 0);
}

/** How long ago, in words: "just now", "12 min ago", "yesterday", "last week", "5 months ago". */
export function relativeTime(at: number, now: number = Date.now()): string {
  const elapsed = now - at;
  if (!Number.isFinite(elapsed) || elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  // Calendar days from here on. Rounded, because a day across a clock change is 23 or 25 hours.
  const days = Math.max(1, Math.round((startOfDay(now) - startOfDay(at)) / DAY));
  if (days < 7) return RELATIVE.format(-days, 'day');
  if (days < 30) return RELATIVE.format(-Math.floor(days / 7), 'week');
  if (days < 365) return RELATIVE.format(-Math.max(1, Math.floor(days / 30.44)), 'month');
  return RELATIVE.format(-Math.floor(days / 365), 'year');
}
