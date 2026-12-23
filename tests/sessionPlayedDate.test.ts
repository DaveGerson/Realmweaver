/**
 * SPEC: a session is dated when it is played (services/campaign/sessions.ts goLive).
 *
 * Prep dates a session when the draft is saved. Every "last session" reader sorts by that date,
 * so a session prepared long ago and run tonight must take tonight's date or its recap and loose
 * ends never show. A day the GM typed and the night of a session set aside both stand, unless
 * another session is dated after them or the day is still to come.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setupTestEnvironment, type CreateCampaignStoreFn } from './helpers/testStoreFactory';
import { localStamp, sessionDay } from '../utils/sessionDates';
import { stillOpen } from '../utils/sessionFacts';
import { getLastCompletedSession } from '../utils/storyDerivations';

setupTestEnvironment();

let createCampaignStore: CreateCampaignStoreFn;

beforeAll(async () => {
  createCampaignStore = (await import('../services/campaignService')).createCampaignStore;
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

function table() {
  const service = createCampaignStore({ persist: false });
  service.init();
  service.prepareNewCampaign();
  service.createCampaign('The Salt Debt', 'A wet city.', 'custom');
  const campaign = () => service.getState().campaigns[0];
  const log = (title: string, over: Record<string, unknown>) => service.createSessionLog({
    title, status: 'planned', sessionDate: daysAgo(21), plannedSceneIds: [], prepNotes: '', runningNotes: '', structuredNotes: [],
    relatedPlotIds: [], encounterLog: [], recap: '', notableEvents: '', looseEnds: '', ...over,
  });
  return { service, campaign, log, find: (id: string) => campaign().sessionLogs.find(s => s.id === id)! };
}

describe('the date a session was played', () => {
  it('makes a session prepared weeks ago and run tonight the last session', () => {
    const { service, campaign, log } = table();
    const old = log('The lighthouse', {});
    log('The regatta', { status: 'completed', sessionDate: daysAgo(7) });
    service.goLive(old);
    service.endSession();
    expect(getLastCompletedSession(campaign())?.id).toBe(old);
  });

  it('keeps the date of a session that goes live again', () => {
    const { service, log, find } = table();
    const played = daysAgo(14);
    const again = log('The lighthouse', { sessionDate: played, startedAt: played });
    service.goLive(again);
    expect(find(again).sessionDate).toBe(played);
    expect(find(again).startedAt).toBe(played);
  });

  it('keeps the day the GM typed', () => {
    const { service, log, find } = table();
    log('The regatta', { status: 'completed', sessionDate: daysAgo(14).slice(0, 10) });
    const typed = daysAgo(7).slice(0, 10);
    const friday = log('The lighthouse', { sessionDate: typed });
    service.goLive(friday);
    expect(find(friday).sessionDate).toBe(typed);
  });

  it.each([
    ['for a night another session has been played after', 21],
    ['for a night still to come', -3],
  ])('dates a session planned %s to tonight, so its promises are the ones that stand', (_when, days) => {
    const { service, campaign, log, find } = table();
    log('The regatta', { status: 'completed', sessionDate: daysAgo(7), recap: 'They raced.', looseEnds: 'Sal is owed a sail' });
    const slipped = log('The lighthouse', { sessionDate: daysAgo(days).slice(0, 10), recap: 'They climbed.', looseEnds: 'Bring Old Pell a net' });
    service.goLive(slipped);
    service.endSession();
    expect(sessionDay(find(slipped).sessionDate)).toBe(localStamp().slice(0, 10));
    expect(getLastCompletedSession(campaign())?.id).toBe(slipped);
    expect(stillOpen(campaign().sessionLogs).map(({ text }) => text)).toEqual(['Bring Old Pell a net']);
  });

  it.each([
    ['tomorrow’s plan, begun this evening west of Greenwich, takes', '2026-10-10', '2026-10-09'],
    ['a second game on a day already played keeps', '2026-10-09', '2026-10-09'],
  ])('%s its own day', (_when, planned, day) => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-10T03:30:00Z') }); // 20:30 on the 9th there
    const { service, log, find } = table();
    log('The matinee', { status: 'completed', sessionDate: '2026-10-09T14:00:00.000-07:00' });
    const tonight = log('The lighthouse', { sessionDate: planned });
    service.goLive(tonight);
    expect(sessionDay(find(tonight).sessionDate)).toBe(day);
  });

  it('dates a session picked up after a later one to the night it is finished', () => {
    const { service, campaign, log } = table();
    const halfway = log('The lighthouse', { sessionDate: daysAgo(14), startedAt: daysAgo(14) });
    log('The regatta', { status: 'completed', sessionDate: daysAgo(7) });
    service.goLive(halfway);
    service.endSession();
    expect(getLastCompletedSession(campaign())?.id).toBe(halfway);
  });

  it('dates a session that has no date, even one that was live before', () => {
    const { service, log, find } = table();
    const undated = log('The lighthouse', { sessionDate: '', startedAt: daysAgo(1) });
    service.goLive(undated);
    expect(Number.isNaN(Date.parse(find(undated).sessionDate))).toBe(false);
  });
});
