/**
 * What a session's record says happened: what is still open, and who and where was in play.
 *
 * Who is on tonight's list is
 * `utils/sessionRoster.ts`. Nothing here judges what matters.
 */
import type { Combatant, SessionLog, SessionLogEntry } from '../types/index';
import { listOf, stageEventKind } from './stageEvents';
import { isTypedDay } from './sessionDates';

const trimmed = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

// ---------------------------------------------------------------------------
// Still open
// ---------------------------------------------------------------------------

/** One promise that still stands on the GM's list. */
export interface OpenEnd {
  /** The GM's words, without a leading bullet. */
  text: string;
  /** The first written-up session that lists it. */
  since: string;
  /** The session on whose list it stands. */
  listed: string;
}

const withoutBullet = (line: string): string => line.trim().replace(/^[-*•](\s+|$)/, '');

/** The loose ends a GM wrote, one per line, in their order and words, without a leading bullet. */
export function looseEndLines(looseEnds: unknown): string[] {
  return trimmed(looseEnds).split('\n').map(withoutBullet).filter(Boolean);
}

/** What two lines that say the same share, whatever their bullet, spacing and capitals. */
export const looseEndKey = (line: string): string => withoutBullet(line).split(/\s+/).join(' ').toLowerCase();

/** The promises a list no longer holds, for the session to say it let go; none when it holds them all. */
export function letGoOf(before: readonly string[], looseEnds: string): string[] | undefined {
  const kept = new Set(looseEndLines(looseEnds).map(looseEndKey));
  const gone = new Map(before.map(line => [looseEndKey(line), line]));
  kept.forEach(key => gone.delete(key));
  return gone.size > 0 ? [...gone.values()] : undefined;
}

const letGoKeys = (session: SessionLog): string[] => listOf(session.looseEndsLetGo).map(line => looseEndKey(trimmed(line))).filter(Boolean);

function playedAt(session: SessionLog): number {
  const time = Date.parse(trimmed(session.sessionDate));
  return Number.isNaN(time) ? 0 : time;
}

/** Completed sessions that say something of what is open, oldest first; the saved order breaks a tie. */
function writtenUp(sessions: readonly SessionLog[]): SessionLog[] {
  return sessions
    .filter(session => session.status === 'completed'
      && (trimmed(session.recap) || trimmed(session.looseEnds) || letGoKeys(session).length > 0))
    .sort((a, b) => playedAt(a) - playedAt(b));
}

/**
 * What a finished session lets go once the GM changes its list to `looseEnds`: each line taken off that a session played
 * before it wrote too. A line only this one or a later one wrote is taken off and no more.
 */
export function letGoWith(session: SessionLog, sessions: readonly SessionLog[], looseEnds: string): Pick<SessionLog, 'looseEndsLetGo'> {
  if (session.status !== 'completed') return {};
  const finished = sessions.filter(other => other.status === 'completed').sort((a, b) => playedAt(a) - playedAt(b));
  const earlier = finished.slice(0, finished.findIndex(other => other.id === session.id));
  const theirs = new Set(earlier.flatMap(other => looseEndLines(other.looseEnds)).map(looseEndKey));
  const carried = looseEndLines(session.looseEnds).filter(line => theirs.has(looseEndKey(line)));
  return { looseEndsLetGo: letGoOf([...(session.looseEndsLetGo ?? []), ...carried], looseEnds) };
}

/** The session that first wrote each line not let go since. */
function firstWritten(written: readonly SessionLog[]): Map<string, string> {
  const since = new Map<string, string>();
  for (const session of written) {
    letGoKeys(session).forEach(key => since.delete(key));
    for (const key of looseEndLines(session.looseEnds).map(looseEndKey)) if (!since.has(key)) since.set(key, session.id);
  }
  return since;
}

/**
 * The newest written-up session's list. A line only an older list holds claims nothing: the record says what became of
 * it only when the GM let it go. One written again after that is open since then.
 */
export function stillOpen(sessions: readonly SessionLog[]): OpenEnd[] {
  const written = writtenUp(sessions);
  const newest = written.at(-1);
  if (!newest) return [];
  const since = firstWritten(written);
  const found = new Map<string, OpenEnd>();
  for (const text of looseEndLines(newest.looseEnds)) {
    const key = looseEndKey(text);
    const first = since.get(key);
    if (first && !found.has(key)) found.set(key, { text, since: first, listed: newest.id });
  }
  return [...found.values()];
}

/** Each standing line in the GM's words, with the session that first wrote it. */
export function openEndLines(sessions: readonly SessionLog[]): string[] {
  const titles = new Map(sessions.map(session => [session.id, trimmed(session.title)]));
  return stillOpen(sessions).map(({ text, since }) => (titles.get(since) ? `${text} (since ${titles.get(since)})` : text));
}

// ---------------------------------------------------------------------------
// In play
// ---------------------------------------------------------------------------

/** A person or place a session's record puts in play. */
export interface Sight {
  kind: 'npc' | 'location';
  id: string;
  /** `appeared` at the table, or `fought`: on the board of a fight that ended. Neither implies the other. */
  relation: 'appeared' | 'fought';
  /** The session's date, and the tracker's numbers when a fight ended. Absent when neither is on file. */
  label?: string;
}

/**
 * The kind of record a log entry puts in play. A mention, a plan and someone leaving put nobody in play. The GM's word
 * that someone appeared does, and so does a prepared scene that went live, for its place. Both are the GM's own record:
 * whom and what players are shown is `utils/partyShown.ts`.
 */
export function entryKind(entry: SessionLogEntry): Sight['kind'] | undefined {
  if (entry?.type === 'npc-appearance') return 'npc';
  if (entry?.type === 'scene-transition' && entry.stageEvent === 'scene') return 'location';
  const event = entry ? stageEventKind(entry) : undefined;
  if (event === 'enter') return 'npc';
  return event === 'move' ? 'location' : undefined;
}

function dayOf(session: SessionLog): string | undefined {
  const date = trimmed(session.sessionDate);
  const day = date.slice(0, 10);
  return isTypedDay(day) && !Number.isNaN(Date.parse(date)) ? day : undefined;
}

/** The numbers the tracker held when the fight ended. A maximum of 0 is HP not on file. */
function howItStood({ hp, maxHp, ally, hidden }: Combatant): string[] {
  return [
    ally === true && "on the party's side",
    Number.isFinite(hp) && maxHp > 0 && `${Math.max(hp, 0)} of ${maxHp} HP when it ended`,
    hidden === true && 'still hidden when it ended',
  ].filter((words): words is string => typeof words === 'string');
}

/** The people on the boards of ended fights. A creature's row links its stat block, one of many alike: nobody. */
function fought(session: SessionLog, day: string | undefined): Sight[] {
  return listOf(session.encounterLog).flatMap(fight => listOf(fight?.combatants)).flatMap((row): Sight[] => {
    if (row?.type !== 'npc' || !trimmed(row.npcId)) return [];
    const label = [day, ...howItStood(row)].filter(Boolean).join(', ');
    return [{ kind: 'npc', id: row.npcId!, relation: 'fought', ...(label ? { label } : {}) }];
  });
}

function appearances(session: SessionLog, day: string | undefined): Sight[] {
  return listOf(session.structuredNotes).flatMap((entry): Sight[] => {
    const kind = entryKind(entry);
    if (!kind) return [];
    const ids = listOf(entry.taggedEntityIds).filter(id => typeof id === 'string' && id.trim());
    return ids.map(id => ({ kind, id, relation: 'appeared', ...(day ? { label: day } : {}) }));
  });
}

/** Entrances, confirmed appearances, places moved to, and the people of ended fights, in the record's order. */
export function inPlay(session: SessionLog): Sight[] {
  if (session.status !== 'active' && session.status !== 'completed') return [];
  const day = dayOf(session);
  return [...appearances(session, day), ...fought(session, day)];
}
