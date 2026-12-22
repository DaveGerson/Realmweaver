/** What the party has learned: the reader, the two writers and the migration from the old flags. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Campaign, SessionLog } from '../types/index';
import { createDefaultPlayerCharacter, createDefaultSecret, createDefaultSession } from '../utils/entityUtils';
import { buildDiscoveryEntry, migrateRevealFlags, readPartyKnowledge, type LegacySecret } from '../utils/partyKnowledge';
import { getPlayedSessionsInOrder } from '../utils/storyDerivations';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from './helpers/testStoreFactory';

let createCampaignStore: CreateCampaignStoreFn;
let migrateCampaignsData: typeof import('../services/campaignService').migrateCampaignsData;

beforeAll(async () => {
  setupTestEnvironment();
  ({ createCampaignStore, migrateCampaignsData } = await import('../services/campaignService'));
});

const log = (id: string, over: Partial<SessionLog> = {}): SessionLog =>
  ({ ...createDefaultSession(), id, title: `Session ${id}`, status: 'completed', sessionDate: '2026-02-01T18:00:00.000Z', ...over });
const legacy = (id: string, over: Partial<LegacySecret> = {}): LegacySecret => ({ ...createDefaultSecret(), id, title: `Lead ${id}`, ...over });

function store() {
  const { service, campaign } = makeTestStore(createCampaignStore);
  const secretId = service.createSecret({ title: 'The seal is broken', content: '', category: 'clue' });
  const addPc = (characterName: string) => {
    const pc = createDefaultPlayerCharacter();
    return service.createPlayerCharacter({ ...pc, characterSocial: { ...pc.characterSocial, characterName } });
  };
  return { service, campaign, secretId, addPc, knowledge: () => readPartyKnowledge(campaign()) };
}

describe('recording what the party learned', () => {
  it('writes one entry in the named session, however often it is recorded', () => {
    const { service, campaign, secretId, knowledge } = store();
    const sessionId = service.createFreeformSession('The Low Road');
    expect(service.recordPartyLearned(secretId, sessionId)).toBe(true);
    expect(service.recordPartyLearned(secretId, sessionId)).toBe(true);

    expect(campaign().sessionLogs[0].structuredNotes).toEqual([
      expect.objectContaining({ type: 'discovery', content: 'Party learned: The seal is broken', partyLearnedTitle: 'The seal is broken', taggedEntityIds: [secretId] }),
    ]);
    expect(knowledge().provenance[secretId]).toBe('learned in The Low Road');
  });

  it('uses one "Outside a session" log when no session is live, and that log is not a session', () => {
    const { service, campaign, secretId, knowledge } = store();
    service.recordPartyLearned(secretId);
    service.recordPartyLearned(service.createSecret({ title: 'Another', content: '', category: 'rumor' }));

    expect(campaign().sessionLogs.map(l => l.status)).toEqual(['outside-session']);
    expect(knowledge().provenance[secretId]).toBe('recorded outside a session');
    expect(getPlayedSessionsInOrder(campaign())).toEqual([]);

    service.goLive(campaign().sessionLogs[0].id);
    expect(campaign().activeSessionId).toBeUndefined();
    service.createFreeformSession();
    expect(campaign().sessionLogs[1].title).toContain('Session 1');
  });

  it('refuses an unknown secret or character and writes nothing', () => {
    const { service, campaign, secretId } = store();
    expect(service.recordPartyLearned('ghost')).toBe(false);
    expect(service.recordPartyLearned(secretId, undefined, 'ghost')).toBe(false);
    expect(campaign().sessionLogs).toEqual([]);
  });

  it('keeps what one character learned apart from what the party knows', () => {
    const { service, secretId, addPc, knowledge } = store();
    const [kess, bram] = [addPc('Kess'), addPc('Bram')];
    service.recordPartyLearned(secretId, undefined, bram);
    service.recordPartyLearned(secretId, undefined, kess);

    expect(knowledge().learned.has(secretId)).toBe(false);
    expect(knowledge().heldBy[secretId]).toEqual([
      { characterId: kess, where: 'outside a session' },
      { characterId: bram, where: 'outside a session' },
    ]);

    service.recordPartyLearned(secretId);
    service.takeBackDiscovery(secretId, 'alone');
    expect(knowledge().learned.has(secretId)).toBe(true);
    expect(knowledge().heldBy[secretId]).toBeUndefined();
  });

  it('takes a discovery back from every log, keeping an AI-run session\'s receipt as withdrawn', () => {
    const { service, campaign, secretId, knowledge } = store();
    const sessionId = service.createFreeformSession('Session 1');
    service.recordPartyLearned(secretId, sessionId);
    service.recordPartyLearned(secretId);
    service._updateState(draft => {
      draft.campaigns[0].sessionLogs[0].structuredNotes.push({ ...buildDiscoveryEntry({ id: secretId, title: 'x' }), id: 'wb-7' });
    });
    service.takeBackDiscovery(secretId);

    expect(knowledge().learned.size).toBe(0);
    expect(campaign().sessionLogs.flatMap(l => l.structuredNotes).map(e => [e.id, e.type])).toEqual([['wb-7', 'discovery-withdrawn']]);
  });

  it('learning a clue does not mark its revelation as learned', () => {
    const { service, secretId, knowledge } = store();
    const revelation = service.createSecret({ title: 'Who broke it', content: '', category: 'revelation' });
    service.updateSecret(secretId, { revealsSecretId: revelation });
    service.recordPartyLearned(secretId);
    expect([...knowledge().learned]).toEqual([secretId]);
  });

  it('deleting a session keeps what the party learned in it', () => {
    const { service, secretId, knowledge } = store();
    const sessionId = service.createFreeformSession();
    service.recordPartyLearned(secretId, sessionId);
    service.deleteSessionLog(sessionId);
    expect(knowledge().provenance[secretId]).toBe('recorded outside a session');
  });
});

describe('saves from before discovery entries', () => {
  const oldSecrets = () => [
    legacy('a', { isRevealed: true, revealedInSessionId: '1' }),
    legacy('b', { isRevealed: true, revealedInSessionId: 'deleted-session' }),
    legacy('c', { isRevealed: true }),
    legacy('d', { isRevealed: false }),
  ];

  it('turns each reveal flag into an entry in its session, or outside a session, and drops the flags', () => {
    const { secrets, sessionLogs } = migrateRevealFlags(oldSecrets(), [log('1')]);
    const { provenance } = readPartyKnowledge({ secrets, sessionLogs, playerCharacters: [] });
    expect(provenance).toEqual({ a: 'learned in Session 1', b: 'recorded outside a session', c: 'recorded outside a session' });
    expect(sessionLogs.map(l => l.status)).toEqual(['completed', 'outside-session']);
    expect(sessionLogs[0].structuredNotes[0].timestamp).toBe('2026-02-01T18:00:00.000Z');
    expect(JSON.stringify(secrets)).not.toMatch(/isRevealed|revealedInSessionId/);
  });

  it('runs on load, and a second load changes nothing', () => {
    const once = migrateCampaignsData([{ id: 'c', title: 'Old', secrets: oldSecrets(), sessionLogs: [log('1')] }]);
    expect([...readPartyKnowledge(once[0]).learned].sort()).toEqual(['a', 'b', 'c']);
    expect(migrateCampaignsData(structuredClone(once))).toEqual(once);
  });

  it('adds nothing for a secret already recorded, or taken back', () => {
    const entry = (id: string, type: 'discovery' | 'discovery-withdrawn') => ({ ...buildDiscoveryEntry({ id, title: id }), type });
    const logs = [log('1', { structuredNotes: [entry('a', 'discovery'), entry('b', 'discovery-withdrawn')] })];
    const result = migrateRevealFlags(oldSecrets().slice(0, 2), logs);
    expect(result.sessionLogs).toEqual(logs);
  });

  it('applies to templates too', () => {
    const { service, campaign } = makeTestStore(createCampaignStore);
    service.importTemplateData({ title: 'T', secrets: [legacy('a', { isRevealed: true, revealedInSessionId: '1' })], sessionLogs: [log('1')] });
    expect(Object.values(readPartyKnowledge(campaign() as Campaign).provenance)).toEqual(['learned in Session 1']);
  });
});
