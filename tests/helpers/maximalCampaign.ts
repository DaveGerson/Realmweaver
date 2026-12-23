/**
 * A campaign that fills every id-bearing field in the model at least once. Record ids all start with
 * `REC-`, and nothing else does, so a leftover link shows up as that text in a serialised copy.
 *
 * Adding an id-bearing field to `types/`? Fill it here: `tests/semanticModel.references.test.ts` then
 * checks that deleting, duplicating and importing all handle it.
 */
import {
  createDefaultAdventure, createDefaultArticle, createDefaultFaction, createDefaultItem, createDefaultLocation, createDefaultNote,
  createDefaultNpc, createDefaultPlayerCharacter, createDefaultPlot, createDefaultScene, createDefaultSecret, createDefaultSession,
} from '../../utils/entityUtils';
import type { Campaign, Encounter, EncounterPlan } from '../../types/index';

const NOW = '2026-05-01T10:00:00.000Z';

const plan = (locationId: string): EncounterPlan => ({
  format: 'rw.encounter-plan/1',
  title: 'Ambush at the ford',
  stakes: 'The ledger',
  locationId,
  groups: [{ template: 'bandit', count: 3, side: 'foes', tacticalRole: 'mook' }],
  phases: [{ id: 'p1', title: 'The bridge burns', trigger: 'Round 2', changes: 'No retreat', status: 'waiting' }],
});

const fight = (id: string): Encounter => ({
  id,
  round: 2,
  turnIndex: 0,
  sessionId: 'REC-log-1',
  sceneId: 'REC-scene-1',
  tacticsBrief: 'They want the ledger.',
  zones: [{ id: 'ford', label: 'The ford', tags: ['water'], adjacent: [], seen: true }],
  encounterPlan: plan('REC-loc-1'),
  combatants: [{ id: `${id}-c1`, npcId: 'REC-npc-1', name: 'Vashti', type: 'npc', initiative: 12, hp: 20, maxHp: 20, notes: '', ally: true, zoneId: 'ford' }],
});

const history = (referenceId: string) => [{ id: 'h1', summary: 'Seen at the ford', referenceType: 'session' as const, referenceId }];

export function makeMaximalCampaign(): Campaign {
  const mentions = ['REC-npc-1', 'REC-loc-1', 'REC-fac-1', 'REC-item-1', 'REC-art-1', 'REC-adv-1', 'REC-scene-1', 'REC-plot-1'];
  return {
    id: 'campaign-original',
    title: 'The Ashen Compact',
    settingType: 'custom',
    setting: 'A dying empire',
    npcs: [
      {
        ...createDefaultNpc(), id: 'REC-npc-1', name: 'Vashti Orn', factionId: 'REC-fac-1',
        aliases: ['The Ferrier'], tags: ['ally'], lifeStatus: 'undead', portraitUrl: 'https://example.test/v.png', voiceNotes: 'Low and slow',
        statBlock: { format: 'rw.stat-block-5e/1', name: 'Vashti' }, mentionedEntityIds: mentions, history: history('REC-log-1'),
        relationships: [{ id: 'r1', targetId: 'REC-npc-2', relationType: 'Rival', description: '' }],
        knowsPlayerHistory: [{ playerId: 'REC-pc-1', details: 'Old friends' }],
      },
      { ...createDefaultNpc(), id: 'REC-npc-2', name: 'Bandit', kind: 'creature' },
    ],
    locations: [
      {
        ...createDefaultLocation(), id: 'REC-loc-1', name: 'The Ford', subLocationIds: ['REC-loc-2'], controllingFactionId: 'REC-fac-1',
        aliases: ['Low Crossing'], tags: ['river'], lair: { of: 'REC-npc-1', regionalEffects: 'The water runs cold.' },
        zones: [{ id: 'bank', label: 'The bank', tags: [], adjacent: [], seen: false }],
        connections: [{ id: 'c1', targetLocationId: 'REC-loc-2', description: 'A stair' }], mentionedEntityIds: mentions, history: history('REC-art-1'),
      },
      { ...createDefaultLocation(), id: 'REC-loc-2', name: 'The Undercroft', parentLocationId: 'REC-loc-1' },
    ],
    factions: [{
      ...createDefaultFaction(), id: 'REC-fac-1', name: 'The Salt Guild', leaderId: 'REC-npc-1', memberIds: ['REC-npc-1'],
      headquartersLocationId: 'REC-loc-1', aliases: ['The Guild'], tags: ['trade'], crestUrl: 'https://example.test/c.png', mentionedEntityIds: mentions,
    }],
    items: [{
      ...createDefaultItem(), id: 'REC-item-1', name: 'The Drowned Bell', aliases: ['The Bell'], attunement: true, attunementBy: 'by a cleric',
      holderId: 'REC-npc-1', holderKind: 'npc', hidden: 'It calls the dead.', mechanics: { format: 'rw.item-5e/1', chargesMax: 3 }, tags: ['relic'],
    }],
    articles: [
      { ...createDefaultArticle(), id: 'REC-art-1', title: 'The Flood', aliases: ['The Drowning'], subArticleIds: ['REC-art-2'], relatedEntityIds: mentions, mentionedEntityIds: mentions },
      { ...createDefaultArticle(), id: 'REC-art-2', title: 'After the Flood', parentArticleId: 'REC-art-1' },
    ],
    adventures: [{
      ...createDefaultAdventure(), id: 'REC-adv-1', title: 'Low Water',
      scenes: [{
        ...createDefaultScene(), id: 'REC-scene-1', title: 'The Crossing', locationId: 'REC-loc-1', npcIds: ['REC-npc-1'],
        mentionedEntityIds: mentions, encounter: plan('REC-loc-1'), tags: ['set piece'],
      }],
    }],
    sessionLogs: [{
      ...createDefaultSession(), id: 'REC-log-1', title: 'Session 1', status: 'completed', sessionDate: NOW, adventureId: 'REC-adv-1',
      plannedSceneIds: ['REC-scene-1'], plannedNpcIds: ['REC-npc-1'], plannedLocationIds: ['REC-loc-1'], relatedPlotIds: ['REC-plot-1'],
      plotProgressions: { 'REC-plot-1': 'advanced' }, stage: { locationId: 'REC-loc-1', npcIds: ['REC-npc-1'], focus: 'Crossing' },
      encounterLog: [fight('fight-1')], episodeNumber: 1, episodeTitle: 'Low Water', checkpointId: 'cp-1', storyBreakAt: NOW,
      playerRecap: 'You crossed.', startedAt: NOW,
      structuredNotes: [
        { id: 'n1', timestamp: NOW, content: 'Vashti Orn enters the scene', taggedEntityIds: ['REC-npc-1'], type: 'scene-transition', stageEvent: 'enter' },
        { id: 'n2', timestamp: NOW, content: 'Party learned: The Seal', taggedEntityIds: ['REC-sec-1'], type: 'discovery', partyLearnedTitle: 'The Seal' },
        { id: 'n3', timestamp: NOW, content: 'Kess learned: The Clue', taggedEntityIds: ['REC-sec-2', 'REC-pc-1'], type: 'discovery-alone' },
      ],
    }],
    playerCharacters: [{
      ...createDefaultPlayerCharacter(), id: 'REC-pc-1', characterCoreId: 'core-kess', portraitUrl: 'https://example.test/k.png',
      characterSocial: { ...createDefaultPlayerCharacter().characterSocial, characterName: 'Kess' },
      storyProfile: {
        version: 1, background: 'Sailor', origin: 'The coast', ideals: '', bonds: '', flaws: '', sharedWithDm: true,
        ties: [{ id: 't1', label: 'Vashti', relationship: 'Mentor', note: '', sharedWithDm: true, localEntityId: 'REC-npc-1' }],
      },
    }],
    plots: [{ ...createDefaultPlot(), id: 'REC-plot-1', title: 'The Rising Water', relatedEntityIds: mentions, mentionedEntityIds: mentions }],
    notes: [{ ...createDefaultNote(), id: 'REC-note-1', title: 'Ideas' }],
    secrets: [
      {
        ...createDefaultSecret(), id: 'REC-sec-1', title: 'The Seal', category: 'revelation',
        linkedEntityIds: ['REC-npc-1', 'REC-loc-1'], linkedEntityRefs: ['rec:npcs/REC-npc-1'],
      },
      { ...createDefaultSecret(), id: 'REC-sec-2', title: 'The Clue', category: 'clue', revealsSecretId: 'REC-sec-1' },
    ],
    activeEncounter: fight('fight-live'),
    activeSceneId: 'REC-scene-1',
    activeSessionId: 'REC-log-1',
    pinnedEntities: [{ type: 'npc', id: 'REC-npc-1' }],
  };
}
