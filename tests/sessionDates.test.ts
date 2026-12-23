/** SPEC: the day a session was played is the GM's own calendar day (utils/sessionDates.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTypedDay, lastPlayedDay, localStamp, planSlipped, sessionDateWords, sessionDay } from '../utils/sessionDates';
import { inPlay } from '../utils/sessionFacts';
import type { SessionLog } from '../types/index';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

/** A clock `hours` ahead of UTC. */
const clock = (hours: number) => vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-hours * 60);

describe('localStamp', () => {
  it.each([
    [-4, '2026-09-08T20:00:00.000-04:00'], [5.5, '2026-09-09T05:30:00.000+05:30'],
    [-3.5, '2026-09-08T20:30:00.000-03:30'], [0, '2026-09-09T00:00:00.000Z'],
  ])('keeps the moment and names the day %s hours from UTC', (hours, stamp) => {
    clock(hours);
    const at = new Date('2026-09-09T00:00:00.000Z');
    expect(localStamp(at)).toBe(stamp);
    expect(Date.parse(stamp)).toBe(at.getTime());
  });
});

describe('sessionDay', () => {
  it('is the day written, or this clock’s day for a stamp in UTC', () => {
    clock(-4);
    expect(sessionDay('2026-09-08')).toBe('2026-09-08');
    expect(sessionDay('2026-09-08T20:00:00.000-04:00')).toBe('2026-09-08');
    expect(sessionDay('2026-09-09T00:00:00.000Z')).toBe('2026-09-08');
  });

  it.each(['', 'next Tuesday', undefined, 7])('is nothing for %s', (value) => {
    expect(sessionDay(value)).toBeNull();
  });

  it('is nothing for words with no day in them, which the browser would read as one in 2001', () => {
    expect(sessionDay('Session 5')).toBeNull();
    expect(sessionDay('Oct 5, 2026')).toBe('2026-10-05');
  });

  it('is the day itself when there are spaces around it', () => {
    clock(-4);
    expect(sessionDay(' 2026-10-08 ')).toBe('2026-10-08');
    expect(isTypedDay(' 2026-10-08 ')).toBe(true);
  });

  it.each(['2026-13-40', '2026-02-30', '2026-02-30T20:00:00.000-04:00'])('is nothing for %s, which no calendar has', (value) => {
    expect(sessionDay(value)).toBeNull();
    expect(sessionDateWords(value)).toBeNull();
    expect(isTypedDay(value)).toBe(false);
  });
});

describe('a plan and the last day played', () => {
  const night = (status: SessionLog['status'], sessionDate: string) => ({ id: sessionDate, status, sessionDate }) as SessionLog;
  const passed = (plan: string, ...played: string[]) => planSlipped(night('planned', plan), lastPlayedDay(played.map(date => night('completed', date))));

  it('takes a game saved in UTC as played on this clock’s day', () => {
    clock(-4);
    expect(passed('2026-10-09', '2026-10-10T00:30:00.000Z')).toBe(false);
    expect(passed('2026-10-08', '2026-10-10T00:30:00.000Z')).toBe(true);
  });

  it('has none to pass before the first session, nor from a date nobody can read', () => {
    expect(passed('2026-10-09')).toBe(false);
    expect(passed('2026-10-09', '', 'next Tuesday')).toBe(false);
  });
});

describe('sessionDateWords', () => {
  /** A day as this clock's own calendar writes it, from its parts. */
  const words = (year: number, month: number, day: number) =>
    new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  it.each(['America/Los_Angeles', 'UTC', 'Pacific/Auckland'])('names a typed day as that day in %s', (zone) => {
    vi.stubEnv('TZ', zone);
    expect(sessionDateWords('2026-10-05')).toBe(words(2026, 10, 5));
  });

  it('names the day a game was played: the one its own clock wrote, or this clock’s for a stamp in UTC', () => {
    expect(sessionDateWords('2026-09-08T20:00:00.000-04:00')).toBe(words(2026, 9, 8));
    const evening = new Date(2026, 8, 8, 21, 30);
    expect(sessionDateWords(evening.toISOString())).toBe(words(2026, 9, 8));
  });

  it.each(['', '  ', 'next Tuesday', 'Session 5', undefined])('is nothing for %s', (value) => {
    expect(sessionDateWords(value)).toBeNull();
  });
});

it('tells the AI DM the day an evening game was played', () => {
  clock(-4);
  const log = {
    status: 'active', sessionDate: localStamp(new Date('2026-09-09T00:00:00.000Z')),
    structuredNotes: [{ id: 'e', type: 'npc-appearance', taggedEntityIds: ['pell'] }],
  } as unknown as SessionLog;
  expect(inPlay(log)).toEqual([{ kind: 'npc', id: 'pell', relation: 'appeared', label: '2026-09-08' }]);
});
