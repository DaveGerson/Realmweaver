/**
 * What a session's record says happened (`utils/sessionFacts.ts`), over shared cases. Tonight's list is `utils/sessionRoster.ts`'s and the next session is
 * `utils/preparedSessions.ts`'s; both are held to the same cases, and so are the loose ends list the prep screens already show
 * and what a session says of a plot (`utils/sessionPlots.ts`).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Campaign, Scene, SessionLog } from '@/types/index';
import { looseEndThreads } from '@/utils/continuityThreads';
import { nextPlannedSession, preparedSessions } from '@/utils/preparedSessions';
import { inPlay, letGoWith, stillOpen } from '@/utils/sessionFacts';
import { plotMark } from '@/utils/sessionPlots';
import { expectedTonight, sceneRoster } from '@/utils/sessionRoster';
import { getSessionAppearanceIds } from '@/utils/storyDerivations';

interface Cases {
  stillOpen: { why: string; sessions: SessionLog[]; open: [string, string, string][] }[];
  next: { why: string; activeSessionId?: string; sessions: SessionLog[]; order: string[] }[];
  tonight: { why: string; session: SessionLog; scene: Scene; cast: string[]; off: [string, string][]; also: [string, string][] }[];
  inPlay: { why: string; session: SessionLog; sights: [string, string, string, string | null][] }[];
  plots: { why: string; session: SessionLog; marks: Record<string, string | null> }[];
}

const CASES = JSON.parse(readFileSync(
  fileURLToPath(new URL('./fixtures/session-facts-cases.json', import.meta.url)), 'utf8',
)) as Cases;

const campaignOf = (fields: Partial<Campaign>) => ({ sessionLogs: [], adventures: [], ...fields }) as unknown as Campaign;

describe('still open', () => {
  it.each(CASES.stillOpen)('$why', ({ sessions, open }) => {
    expect(stillOpen(sessions).map(end => [end.text, end.since, end.listed])).toEqual(open);
  });

  it.each(CASES.stillOpen)('the prep screens list the same lines: $why', ({ sessions, open }) => {
    const shown = looseEndThreads(campaignOf({ sessionLogs: sessions }));
    expect(shown.map(thread => [thread.title, thread.entityId, thread.lastTouchedSessionId])).toEqual(open);
  });
});

describe('what tidying a finished session’s list lets go', () => {
  const night = (id: string, sessionDate: string, looseEnds: string, extra: Partial<SessionLog> = {}) =>
    ({ id, sessionDate, looseEnds, status: 'completed', ...extra }) as SessionLog;
  const first = night('s1', '2026-09-01', 'Who paid the thug?\nThe bell');
  const second = night('s2', '2026-09-08', '- the  BELL\nThe tide key');
  const third = night('s3', '2026-09-15', 'The tide key\nWho paid the thug?');
  const sessions = [first, second, third];

  it('is a line an earlier session wrote, in the words it had here', () => {
    expect(letGoWith(second, sessions, 'The tide key')).toEqual({ looseEndsLetGo: ['the  BELL'] });
    expect(letGoWith(second, sessions, '- The bell')).toEqual({ looseEndsLetGo: undefined });
  });

  it('is never a line that only a later session, or one not finished, has on its list', () => {
    expect(letGoWith(first, sessions, 'The bell')).toEqual({ looseEndsLetGo: undefined });
    const unfinished = [night('live', '2026-09-02', 'The tide key', { status: 'active' }), night('plan', '2026-09-02', 'The tide key', { status: 'planned' })];
    expect(letGoWith(second, [...unfinished, second], '')).toEqual({ looseEndsLetGo: undefined });
  });

  it('goes by the saved order for two sessions in one day', () => {
    const [morning, evening] = [night('am', '2026-09-08', 'The bell'), night('pm', '2026-09-08', 'The bell')];
    expect(letGoWith(evening, [morning, evening], '')).toEqual({ looseEndsLetGo: ['The bell'] });
    expect(letGoWith(morning, [morning, evening], '')).toEqual({ looseEndsLetGo: undefined });
  });

  it('keeps what was let go before, less a line put back', () => {
    const tidied = { ...third, looseEndsLetGo: ['The bell', 'The ring'] };
    expect(letGoWith(tidied, [first, second, tidied], 'The bell\nThe tide key')).toEqual({ looseEndsLetGo: ['The ring', 'Who paid the thug?'] });
  });

  it('is nothing for a session still being played', () => {
    expect(letGoWith({ ...third, status: 'active' }, sessions, '')).toEqual({});
  });
});

describe('the next session', () => {
  it.each(CASES.next)('$why', ({ activeSessionId, sessions, order }) => {
    const campaign = campaignOf({ activeSessionId, sessionLogs: sessions });
    expect(preparedSessions(campaign).map(session => session.id)).toEqual(order);
    expect(nextPlannedSession(campaign)?.id).toBe(order[0]);
  });
});

describe('tonight', () => {
  it.each(CASES.tonight)('$why', ({ session, scene, cast, off, also }) => {
    const shown = sceneRoster(session, scene);
    expect(shown.npcIds).toEqual(cast);
    expect(shown.locationId).toBe(off.some(([coll]) => coll === 'locations') ? undefined : scene.locationId);
    expect((scene.npcIds ?? []).filter(id => !shown.npcIds.includes(id))).toEqual(off.flatMap(([coll, id]) => (coll === 'npcs' ? [id] : [])));
    // The page looks for a scene's people through the session's planned scenes.
    const planned = { ...session, plannedSceneIds: [scene.id] };
    const campaign = campaignOf({ adventures: [{ id: 'adventure', scenes: [scene] }] as unknown as Campaign['adventures'] });
    const more = expectedTonight(campaign, planned);
    expect([...more.npcIds.map(id => ['npcs', id]), ...more.locationIds.map(id => ['locations', id])]).toEqual(also);
  });
});

describe('in play', () => {
  it.each(CASES.inPlay)('$why', ({ session, sights }) => {
    expect(inPlay(session).map(sight => [sight.kind, sight.id, sight.relation, sight.label ?? null])).toEqual(sights);
  });

  it.each(CASES.inPlay)('the last-seen line counts the same people: $why', ({ session, sights }) => {
    const people = sights.filter(([kind, , relation]) => kind === 'npc' && relation === 'appeared').map(([, id]) => id);
    const campaign = campaignOf({ npcs: sights.map(([, id]) => ({ id })) as Campaign['npcs'] });
    expect([...getSessionAppearanceIds(campaign, session)]).toEqual(people);
  });
});

describe('what a session says of a plot', () => {
  it.each(CASES.plots)('$why', ({ session, marks }) => {
    expect(Object.fromEntries(Object.keys(marks).map(id => [id, plotMark(session, id)]))).toEqual(marks);
  });
});
