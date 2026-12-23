import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultNpc } from '../../utils/entityUtils';
import { stageEventKind } from '../../utils/stageEvents';
import type { SessionLogEntry } from '../../types/index';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from '../helpers/testStoreFactory';

setupTestEnvironment();
let createCampaignStore: CreateCampaignStoreFn;
beforeAll(async () => {
  ({ createCampaignStore } = await import('../../services/campaignService'));
});

function live() {
  const { service, campaign } = makeTestStore(createCampaignStore);
  const npcId = service.createNpc({ ...createDefaultNpc(), name: 'Bram' });
  const sessionId = service.createFreeformSession('Session 1');
  service.goLive(sessionId);
  const review = (over = {}) => ({
    campaignId: campaign().id, sessionId, appearedNpcIds: [npcId],
    wrapUp: { recap: 'They found the bell.', playerRecap: 'You found the bell.', looseEnds: 'Who rang it?', plotProgressions: {} },
    ...over,
  });
  return { service, campaign, npcId, review, log: () => campaign().sessionLogs[0] };
}

describe('ending a session with the reviewed wrap-up', () => {
  it('saves the recap, who appeared and the end in one step', () => {
    const { service, campaign, npcId, review, log } = live();
    expect(service.endSession(review())).toBe(true);
    expect(log()).toMatchObject({ status: 'completed', recap: 'They found the bell.', looseEnds: 'Who rang it?' });
    expect(log().structuredNotes!.filter(n => n.type === 'npc-appearance').map(n => n.taggedEntityIds)).toEqual([[npcId]]);
    expect(campaign().activeSessionId).toBeUndefined();
  });

  it('changes nothing when the review was for another session', () => {
    const { service, review, log } = live();
    expect(service.endSession(review({ sessionId: 'another' }))).toBe(false);
    expect(log()).toMatchObject({ status: 'active', recap: '' });
  });
});

describe('taking back what the party learned', () => {
  it('says whether there was anything to take back', () => {
    const { service, campaign } = live();
    service.createSecret({ title: 'The seal is broken', content: '', category: 'clue' });
    const id = campaign().secrets[0].id;
    expect(service.takeBackDiscovery(id)).toBe(false);
    service.recordPartyLearned(id);
    expect(service.takeBackDiscovery(id)).toBe(true);
  });
});

describe('what a stage entry says happened', () => {
  const entry = (content: string, over: Partial<SessionLogEntry> = {}): SessionLogEntry =>
    ({ id: 'e', timestamp: '', type: 'scene-transition', content, taggedEntityIds: [], ...over });

  it('reads the recorded event, and the words of entries saved before it was recorded', () => {
    expect(stageEventKind(entry('Bram slips in', { stageEvent: 'enter' }))).toBe('enter');
    expect(stageEventKind(entry('Bram enters the scene'))).toBe('enter');
    expect(stageEventKind(entry('Bram leaves the scene'))).toBe('leave');
    expect(stageEventKind(entry('Moved to: The weir'))).toBe('move');
  });

  it('does not take a GM note that uses the same words for one', () => {
    expect(stageEventKind(entry('Bram enters the scene', { type: 'manual' }))).toBeUndefined();
    expect(stageEventKind(entry('Bram enters the scene', { stageEvent: 'other' }))).toBeUndefined();
  });
});
