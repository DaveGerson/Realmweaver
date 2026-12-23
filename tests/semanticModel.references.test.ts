// @vitest-environment jsdom
/**
 * Every id-bearing field in the model survives, or lets go of, its target: on delete, on duplicate, on
 * JSON import and on template import. `makeMaximalCampaign` fills each of those fields.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Campaign } from '../types/index';
import { makeMaximalCampaign } from './helpers/maximalCampaign';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from './helpers/testStoreFactory';

let createCampaignStore: CreateCampaignStoreFn;

beforeAll(async () => {
  setupTestEnvironment();
  ({ createCampaignStore } = await import('../services/campaignService'));
});

const COLLECTIONS = [
  'npcs', 'locations', 'factions', 'items', 'articles', 'adventures', 'sessionLogs', 'playerCharacters', 'plots', 'notes', 'secrets',
] as const;

/** A store holding `campaign` exactly as given. */
function storeWith(campaign: Campaign) {
  const { service } = makeTestStore(createCampaignStore);
  service._updateState(draft => { draft.campaigns = [campaign]; draft.activeCampaignId = campaign.id; });
  return { service, campaign: () => service.getState().campaigns[0] };
}

/** Every place in `value` that holds a record id, as `path = id`, following map keys too. */
function links(value: unknown, isRecord: (id: string) => boolean, path = ''): string[] {
  if (typeof value === 'string') {
    const id = value.replace(/^rec:[^/]*\//, '');
    return isRecord(id) ? [`${path} = ${id}`] : [];
  }
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => [
    ...(isRecord(key) ? [`${path}{} = ${key}`] : []),
    ...links(child, isRecord, `${path}.${isRecord(key) ? '{}' : key}`),
  ]);
}

const isOriginal = (id: string) => id.startsWith('REC-');

/** Ids of every record in the campaign, scenes included. */
const recordIds = (c: Campaign) => new Set([
  ...COLLECTIONS.flatMap(key => (c[key] ?? []).map(r => r.id)),
  ...c.adventures.flatMap(a => a.scenes.map(s => s.id)),
]);

describe('deleting a record', () => {
  const DELETES = [
    ['deleteNpc', 'REC-npc-1'], ['deleteNpc', 'REC-npc-2'], ['deleteLocation', 'REC-loc-1'], ['deleteLocation', 'REC-loc-2'],
    ['deleteFaction', 'REC-fac-1'], ['deleteItem', 'REC-item-1'], ['deleteArticle', 'REC-art-1'], ['deleteArticle', 'REC-art-2'],
    ['deletePlot', 'REC-plot-1'], ['deleteSessionLog', 'REC-log-1'], ['deletePlayerCharacter', 'REC-pc-1'],
    ['deleteSecret', 'REC-sec-1'], ['deleteSecret', 'REC-sec-2'], ['deleteNote', 'REC-note-1'], ['deleteAdventure', 'REC-adv-1'],
  ] as const;

  it.each(DELETES)('%s(%s) leaves no link to it anywhere', (method, id) => {
    const { service, campaign } = storeWith(makeMaximalCampaign());
    expect(links(campaign(), x => x === id).length).toBeGreaterThan(0);
    service[method](id);
    expect(links(campaign(), x => x === id)).toEqual([]);
  });

  it('keeps what hung on the link: a lair\'s effects, a story tie, a combatant, an item', () => {
    const { service, campaign } = storeWith(makeMaximalCampaign());
    service.deleteNpc('REC-npc-1');
    expect(campaign().locations[0].lair).toEqual({ regionalEffects: 'The water runs cold.' });
    expect(campaign().playerCharacters[0].storyProfile?.ties[0]).toMatchObject({ label: 'Vashti', relationship: 'Mentor' });
    expect(campaign().sessionLogs[0].encounterLog[0].combatants[0].name).toBe('Vashti');
    expect(campaign().items[0]).toMatchObject({ name: 'The Drowned Bell', holderId: undefined, holderKind: undefined });
  });
});

describe('copying a campaign', () => {
  /** What a copy or a template leaves behind on purpose: the live session, the live fight and the pins. */
  function withoutLiveState(c: Campaign): Campaign {
    return { ...c, activeEncounter: undefined, activeSceneId: undefined, activeSessionId: undefined, pinnedEntities: undefined };
  }

  /** Same links, field for field, all pointing at records of the copy. */
  function expectSelfContained(copy: Campaign, original: Campaign) {
    expect(links(copy, isOriginal)).toEqual([]);
    const own = recordIds(copy);
    const paths = (c: Campaign, isRecord: (id: string) => boolean) => links(c, isRecord).map(l => l.split(' = ')[0]).sort();
    expect(paths(withoutLiveState(copy), id => own.has(id))).toEqual(paths(withoutLiveState(original), isOriginal));
  }

  it('duplicateCampaign points every link at the copy', () => {
    const original = makeMaximalCampaign();
    const { service } = storeWith(original);
    const id = service.duplicateCampaign(original.id);
    expectSelfContained(service.getState().campaigns.find(c => c.id === id)!, original);
  });

  it('importTemplateData points every link at the new records and keeps every field', () => {
    const template = withoutLiveState(makeMaximalCampaign());
    const { service, campaign } = makeTestStore(createCampaignStore);
    service.importTemplateData(structuredClone(template));
    expectSelfContained(campaign(), template);
    for (const key of COLLECTIONS) {
      (template[key] ?? []).forEach((record, i) => {
        const kept = Object.entries(campaign()[key]![i]).filter(([, v]) => v !== undefined).map(([k]) => k);
        expect(kept, `${key}[${i}]`).toEqual(expect.arrayContaining(Object.entries(record).filter(([, v]) => v !== undefined).map(([k]) => k)));
      });
    }
  });

  it('a JSON export comes back with nothing lost', async () => {
    const original = makeMaximalCampaign();
    const { service } = makeTestStore(createCampaignStore);
    await service.importCampaign(new File([JSON.stringify(original)], 'c.json', { type: 'application/json' }));
    const back = service.getState().campaigns.at(-1)!;
    for (const key of COLLECTIONS) expect(back[key], key).toMatchObject(JSON.parse(JSON.stringify(original[key])));
  });
});
