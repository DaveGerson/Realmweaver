/** When a session was played, in the GM's own clock, and the day a plan is for. */
import type { SessionLog } from '../types/index';

/** A moment as an ISO stamp that keeps the clock's offset from UTC, so its day reads as that day anywhere. */
export function localStamp(at: Date = new Date()): string {
  const minutes = -at.getTimezoneOffset();
  if (minutes === 0) return at.toISOString();
  const two = (value: number) => String(Math.floor(value)).padStart(2, '0');
  const offset = `${minutes < 0 ? '-' : '+'}${two(Math.abs(minutes) / 60)}:${two(Math.abs(minutes) % 60)}`;
  return new Date(at.getTime() + minutes * 60_000).toISOString().replace('Z', offset);
}

/** Whether a calendar has the day: `Date` reads "2026-02-30" as one in March. */
function isRealDay(day: string): boolean {
  const at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day);
}

/** The day a session date names ("2026-09-08"), or nothing when it cannot be read. A stamp in UTC is this clock's day. */
export function sessionDay(stored: unknown): string | null {
  const text = typeof stored === 'string' ? stored.trim() : '';
  // One number is no day of a year, though `Date` makes "Session 5" one in 2001.
  if (!/\d\D+\d/.test(text)) return null;
  const at = new Date(text);
  if (Number.isNaN(at.getTime())) return null;
  const named = /^(\d{4}-\d{2}-\d{2})($|T.*[+-]\d{2}:\d{2}$)/.exec(text)?.[1];
  if (!named) return localStamp(at).slice(0, 10);
  return isRealDay(named) ? named : null;
}

/** Whether a session date is a day the GM typed. One made with the session holds the moment it was made. */
export const isTypedDay = (stored: unknown): boolean => typeof stored === 'string' && sessionDay(stored) === stored.trim();

/** The latest day a session was played, or nothing before the first. */
export const lastPlayedDay = (sessions: readonly SessionLog[]): string | null =>
  sessions.filter(session => session?.status === 'completed').map(session => sessionDay(session.sessionDate) ?? '').sort().at(-1) || null;

/** Whether a session never started was planned for a day before `lastDay`, the last one played. That day itself has not passed. */
export const planSlipped = (plan: SessionLog, lastDay: string | null): boolean =>
  !plan.startedAt && isTypedDay(plan.sessionDate) && lastDay !== null && plan.sessionDate.trim() < lastDay;

/** A day in the GM's language. Noon, because a day alone would read as midnight in Greenwich: the day before, west of it. */
export const dayWords = (day: string, format: Intl.DateTimeFormatOptions): string =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, format);

/** A session's date as the GM reads it ("Mon, Oct 5, 2026" in English), or nothing when it cannot be read. */
export function sessionDateWords(stored: unknown): string | null {
  const day = sessionDay(stored);
  return day && dayWords(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** The day a prepared session is for, or was begun on. Nothing for a plan with no day set: its date is only when it was made. */
export const plannedDateWords = ({ status, startedAt, sessionDate }: SessionLog): string | null =>
  status === 'planned' && !startedAt && !isTypedDay(sessionDate) ? null : sessionDateWords(sessionDate);
