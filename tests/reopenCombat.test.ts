/**
 * SPEC: ending a fight writes how it stood, and can be taken back (fight/4).
 *
 * 1. Ending writes the counts line the players' recap reads, then where everyone stood; a foe whose HP nobody wrote
 *    down is never called down. The archived fight keeps every row as it was, with its record's id.
 * 2. Reopening brings the same fight back and takes both lines away.
 * 3. A fight begun meanwhile is kept in the session, not lost.
 * 4. Once that session is over, or the fight is not in its log, nothing changes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Encounter } from '../types/index';
import { createDefaultSession } from '../utils/entityUtils';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from './helpers/testStoreFactory';

setupTestEnvironment();
let createCampaignStore: CreateCampaignStoreFn;
beforeAll(async () => { ({ createCampaignStore } = await import('../services/campaignService')); });

const quay: Encounter = {
  id: 'quay', round: 3, turnIndex: 1, sceneId: 'smugglers-below', tacticsBrief: 'Hold the stair.',
  zones: [{ id: 'stair', label: 'Stair', tags: [], adjacent: [], seen: true }],
  combatants: [
    { id: 'a', name: 'Tamsin Vale', type: 'pc', initiative: 18, hp: 4, maxHp: 13, zoneId: 'stair' },
    { id: 'b', name: 'Dock Guard', type: 'monster', npcId: 'guard', initiative: 12, hp: 0, maxHp: 19 },
    { id: 'c', name: 'Vesk', type: 'npc', npcId: 'vesk', initiative: 9, hp: 31, maxHp: 65, conditions: [{ name: 'Frightened', roundsRemaining: 2 }] },
    { id: 'd', name: 'Old Pell', type: 'npc', npcId: 'pell', initiative: 2, hp: 0, maxHp: 0 },
  ],
};

function live() {
  const { service, campaign } = makeTestStore(createCampaignStore);
  const sessionId = service.createSessionLog({ ...createDefaultSession(), title: 'Session 4' })!;
  service.goLive(sessionId);
  const log = () => campaign().sessionLogs.find(session => session.id === sessionId)!;
  const lines = () => log().structuredNotes!.filter(note => note.type === 'combat').map(note => note.content);
  return { service, campaign, sessionId, log, lines };
}

describe('Ending a fight', () => {
  it('writes the counts, then where everyone whose HP was kept stood', () => {
    const { service, lines } = live();
    service.updateEncounter(quay);
    const ended = service.endCombat();
    expect(lines()).toEqual([
      'Combat ended. 4 combatants, 3 rounds.',
      'How the fight stood: Tamsin Vale 4 of 13, Dock Guard down, Vesk 31 of 65 (frightened).',
    ]);
    expect(ended).toMatchObject({ encounterId: 'quay' });
    expect(ended?.noteIds).toHaveLength(2);
  });

  it('keeps the fight in the session whole: who each one is, their HP and conditions, the scene and the zones', () => {
    const { service, log, sessionId } = live();
    service.updateEncounter(quay);
    service.endCombat();
    expect(log().encounterLog).toEqual([{ ...quay, sessionId }]);
  });

  it('keeps a numbered name apart from its HP', () => {
    const { service, lines } = live();
    service.updateEncounter({ ...quay, combatants: [{ ...quay.combatants[2], name: 'Dock Guard 2', conditions: [] }] });
    service.endCombat();
    expect(lines()[1]).toContain('Dock Guard 2: 31 of 65');
  });

  it('writes only the counts when no HP was kept', () => {
    const { service, lines } = live();
    service.updateEncounter({ ...quay, combatants: [quay.combatants[3]] });
    service.endCombat();
    expect(lines()).toEqual(['Combat ended. 1 combatant, 3 rounds.']);
  });

  it('writes nothing when nobody was in it', () => {
    const { service, lines } = live();
    service.updateEncounter({ ...quay, combatants: [] });
    expect(service.endCombat()).toBeNull();
    expect(lines()).toEqual([]);
  });
});

describe('Taking the end back', () => {
  it('brings the same fight back, round, turn, HP, conditions and zones, and removes its lines', () => {
    const { service, campaign, log, lines, sessionId } = live();
    service.updateEncounter(quay);
    expect(service.reopenCombat(service.endCombat()!)).toBe(true);
    expect(campaign().activeEncounter).toEqual({ ...quay, sessionId });
    expect(log().encounterLog).toEqual([]);
    expect(lines()).toEqual([]);
  });

  it('keeps a fight that began in between, and does not log an empty board or heroes who only stood ready', () => {
    const { service, campaign, log } = live();
    const [hero, guard] = quay.combatants;
    service.updateEncounter(quay);
    const first = service.endCombat()!;
    service.updateEncounter({ id: 'roof', round: 1, turnIndex: 0, combatants: [hero, guard] });
    expect(service.reopenCombat(first)).toBe(true);
    expect(campaign().activeEncounter?.id).toBe('quay');
    expect(log().encounterLog.map(fight => fight.id)).toEqual(['roof']);

    const again = service.endCombat()!;
    service.updateEncounter({ id: 'ready', round: 1, turnIndex: 0, combatants: [hero] });
    service.reopenCombat(again);
    expect(log().encounterLog.map(fight => fight.id)).toEqual(['roof']);
  });

  it('changes nothing once the session is over, or for a fight that is not in its log', () => {
    const { service, campaign, log } = live();
    service.updateEncounter(quay);
    const ended = service.endCombat()!;
    expect(service.reopenCombat({ ...ended, encounterId: 'other' })).toBe(false);
    service.endSession();
    const before = campaign();
    expect(service.reopenCombat(ended)).toBe(false);
    expect(campaign().activeEncounter).toBeUndefined();
    expect(log().encounterLog.map(fight => fight.id)).toEqual(['quay']);
    expect(campaign().sessionLogs).toEqual(before.sessionLogs);
  });
});
