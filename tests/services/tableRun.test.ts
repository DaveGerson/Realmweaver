import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultAdventure, createDefaultNpc, createDefaultPlayerCharacter, createDefaultScene } from '../../utils/entityUtils';
import { tableRunField } from '../../utils/recordEntry';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from '../helpers/testStoreFactory';

setupTestEnvironment();
let createCampaignStore: CreateCampaignStoreFn;
let migrateCampaignsData: typeof import('../../services/campaignService').migrateCampaignsData;
beforeAll(async () => {
  ({ createCampaignStore, migrateCampaignsData } = await import('../../services/campaignService'));
});

/** A campaign one group has already played: a session, a fight, a learned lead, a dead NPC and a ticking plot. */
function playedCampaign() {
  const { service, campaign } = makeTestStore(createCampaignStore, 'The Sunken Bell');
  const npcId = service.createNpc({ ...createDefaultNpc(), name: 'Bram', lifeStatus: 'dead' });
  const pcId = service.createPlayerCharacter(createDefaultPlayerCharacter());
  service.createFullAdventure({ ...createDefaultAdventure(), title: 'The Weir', scenes: [{ ...createDefaultScene(), title: 'At the weir', npcIds: [npcId] }] });
  service.createSecret({ title: 'Bram rang the bell', content: 'Every night.', category: 'secret', linkedEntityIds: [npcId, pcId] });
  service.createPlot({ title: 'Rising water', description: '', relatedEntityIds: [], clock: { segments: 6, filled: 4 }, status: 'resolved' });
  service.goLive(service.createFreeformSession('Session 1'));
  service.enterScene(campaign().adventures[0].scenes[0].id);
  service.recordPartyLearned(campaign().secrets[0].id);
  service.endSession();
  service.createFreeformSession('Session 2');
  return { service, campaign };
}

describe('starting a table from a prepared campaign', () => {
  it('keeps the preparation and leaves behind everything the first group played', () => {
    const { service, campaign } = playedCampaign();
    const before = campaign();
    const id = service.startTable(before.id, { title: 'Thursday group', scheduleLabel: 'Thursdays, 7pm' });
    const table = service.getState().campaigns.find(c => c.id === id)!;

    expect(table).toMatchObject({ title: 'Thursday group', tableRun: { mode: 'human', scheduleLabel: 'Thursdays, 7pm' } });
    expect(table.playerCharacters).toEqual([]);
    expect(table.sessionLogs.map(log => log.title)).toEqual(['Session 2']);
    expect(table.activeSessionId).toBeUndefined();
    expect(table.adventures[0].scenes[0]).toMatchObject({ title: 'At the weir', status: 'planned' });
    expect(table.npcs[0].lifeStatus).toBeUndefined();
    expect(table.plots[0]).toMatchObject({ status: 'active', clock: { segments: 6, filled: 0 } });
    // The lead still points at the copied NPC, and no longer at the other group's character.
    expect(table.secrets[0].linkedEntityIds).toEqual([table.npcs[0].id]);
    // The first group's campaign is untouched.
    expect(service.getState().campaigns.find(c => c.id === before.id)).toEqual(before);
  });

  it('starts nothing for a campaign that is not there', () => {
    const { service } = makeTestStore(createCampaignStore);
    expect(service.startTable('missing', { title: 'Nobody' })).toBe('');
    expect(service.getState().campaigns).toHaveLength(1);
  });
});

describe('a saved table record', () => {
  it('is checked where it enters, keeping what it does not know', () => {
    expect(tableRunField('human')).toBeUndefined();
    expect(tableRunField({ mode: 'human', scheduleLabel: 7, divergedFromModule: 'yes', gameId: 'g1' })).toEqual({ mode: 'human', gameId: 'g1' });
    expect(tableRunField({ mode: 'ai-dm', divergedFromModule: true, divergenceNote: 'They sided with Bram.' }))
      .toEqual({ mode: 'ai-dm', divergedFromModule: true, divergenceNote: 'They sided with Bram.' });
  });

  it('survives loading a saved campaign', () => {
    const { campaign } = makeTestStore(createCampaignStore);
    const [loaded] = migrateCampaignsData([{ ...campaign(), tableRun: { mode: 'human', scheduleLabel: 'Sundays' } }]);
    expect(loaded.tableRun).toEqual({ mode: 'human', scheduleLabel: 'Sundays' });
  });
});
