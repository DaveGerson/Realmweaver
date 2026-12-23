import { beforeAll, describe, expect, it } from 'vitest';
import { createDefaultAdventure, createDefaultLocation, createDefaultNpc, createDefaultPlayerCharacter, createDefaultScene } from '../../utils/entityUtils';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from '../helpers/testStoreFactory';

setupTestEnvironment();
let createCampaignStore: CreateCampaignStoreFn;
beforeAll(async () => {
  ({ createCampaignStore } = await import('../../services/campaignService'));
});

function twoCampaigns() {
  const { service } = makeTestStore(createCampaignStore, 'Source');
  const active = () => service.getActiveCampaign()!;
  const sourceId = active().id;
  const npcId = service.createNpc({ ...createDefaultNpc(), name: 'Bram' });
  service.createNpc({ ...createDefaultNpc(), name: 'Nobody in this module' });
  const locationId = service.createLocation({ ...createDefaultLocation(), name: 'The weir' });
  const pcId = service.createPlayerCharacter(createDefaultPlayerCharacter());
  const scene = { ...createDefaultScene(), title: 'At the weir', npcIds: [npcId], locationId, mentionedEntityIds: [pcId], status: 'completed' as const };
  service.createFullAdventure({ ...createDefaultAdventure(), title: 'The Sunken Bell', scenes: [scene] });
  service.createFullAdventure({ ...createDefaultAdventure(), title: 'Something else', scenes: [] });
  service.createSecret({ title: 'Bram rang it', content: '', category: 'clue', linkedEntityIds: [npcId] });
  const [module] = active().adventures;
  service.prepareNewCampaign();
  service.createCampaign('Destination', 'Elsewhere', 'custom');
  return { service, active, sourceId, module };
}

describe('bringing a module from another campaign', () => {
  it('brings its scenes, people, places and leads, unplayed and under new ids', () => {
    const { service, active, sourceId, module } = twoCampaigns();
    const [added] = service.copyModules(sourceId, [module.id]);
    const { adventures, npcs, locations, secrets, playerCharacters } = active();

    expect(adventures.map(a => a.title)).toEqual(['The Sunken Bell']);
    expect(added).toBe(adventures[0].id);
    expect(added).not.toBe(module.id);
    expect(npcs.map(n => n.name)).toEqual(['Bram']);
    expect(adventures[0].scenes[0]).toMatchObject({ status: 'planned', npcIds: [npcs[0].id], locationId: locations[0].id });
    expect(secrets[0].linkedEntityIds).toEqual([npcs[0].id]);
    // The other group's character stays with that group.
    expect(playerCharacters).toEqual([]);
    expect(adventures[0].scenes[0].mentionedEntityIds ?? []).toEqual([]);
  });

  it('can be brought in twice without two records sharing an id', () => {
    const { service, active, sourceId, module } = twoCampaigns();
    service.copyModules(sourceId, [module.id]);
    service.copyModules(sourceId, [module.id]);
    const ids = [...active().adventures, ...active().npcs, ...active().locations].map(record => record.id);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
  });

  it('adds nothing from a campaign that is not there', () => {
    const { service, active } = twoCampaigns();
    expect(service.copyModules('missing', ['x'])).toEqual([]);
    expect(active().adventures).toEqual([]);
  });
});
