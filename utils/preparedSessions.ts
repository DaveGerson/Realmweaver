/** Which prepared session is next, and which one is live. */
import type { Campaign, SessionLog } from '../types/index';
import { isTypedDay, lastPlayedDay, planSlipped } from './sessionDates';

const trimmed = (value: string | undefined): string => (value ?? '').trim();

/** Where a session stands in the line below, first to last. */
const [OWN_LIVE, LIVE, DATED, UNDATED, SLIPPED] = [0, 1, 2, 3, 4];

/** Earlier dates first, compared as text; a session without one after them. */
function byDate(left: SessionLog, right: SessionLog): number {
  const [first, second] = [trimmed(left.sessionDate), trimmed(right.sessionDate)];
  if (first === second) return 0;
  if (!first || !second) return first ? -1 : 1;
  return first < second ? -1 : 1;
}

/**
 * Every session that can be run, the next one first; no completed log, nor the one kept outside a session.
 *
 * A live session leads, the campaign's own `activeSessionId` before any other. Then the plans: those with a day the GM
 * typed, earliest first; those with none, the one made last first; and last those whose day a played session has passed.
 */
export function preparedSessions(campaign: Campaign): SessionLog[] {
  const logs = campaign.sessionLogs ?? [];
  const lastDay = lastPlayedDay(logs);
  const placeOf = (session: SessionLog): number => {
    if (session.status === 'active') return session.id === campaign.activeSessionId ? OWN_LIVE : LIVE;
    if (planSlipped(session, lastDay)) return SLIPPED;
    return isTypedDay(session.sessionDate) ? DATED : UNDATED;
  };
  return logs
    .map((session, made) => ({ session, made, place: placeOf(session) }))
    .filter(({ session }) => (session.status === 'active' || session.status === 'planned'))
    .sort((a, b) => a.place - b.place || (a.place === UNDATED ? b.made - a.made : byDate(a.session, b.session)))
    .map(({ session }) => session);
}

/** The next session. Null when nothing is live or planned. */
export const nextPlannedSession = (campaign: Campaign): SessionLog | null => preparedSessions(campaign)[0] ?? null;

/** The live session: the campaign's own `activeSessionId`, else another still marked live. */
export function findLiveSession(campaign: Campaign): SessionLog | undefined {
  const next = nextPlannedSession(campaign);
  return next?.status === 'active' ? next : undefined;
}
