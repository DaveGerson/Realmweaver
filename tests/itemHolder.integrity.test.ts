import { describe, it, expect, beforeAll } from 'vitest';
import {
  setupTestEnvironment,
  makeTestStore,
  type CreateCampaignStoreFn,
} from './helpers/testStoreFactory';
import { createDefaultPlayerCharacter } from '../utils/entityUtils';

setupTestEnvironment();

let createCampaignStore: CreateCampaignStoreFn;

beforeAll(async () => {
  const mod = await import('../services/campaignService');
  createCampaignStore = mod.createCampaignStore;
});

describe('Item.holderId / Item.holderKind integrity in campaignService', () => {
  it('clears holderId and holderKind when the held PC, NPC, or Location is deleted', () => {
    const { service } = makeTestStore(createCampaignStore);
    const npcId = service.createNpc({
      name: 'Warden',
      description: '',
      traits: '',
      motivations: '',
      secrets: '',
      backstory: '',
      stats: '',
      exampleQuote: '',
      history: [],
      knowsPlayerHistory: [],
      relationships: [],
    });
    const locId = service.createLocation({
      name: 'Vault',
      description: '',
      secrets: '',
      history: [],
      subLocationIds: [],
    });

    const itemNpcId = service.createItem({
      name: 'Lantern',
      description: '',
      rarity: 'rare',
      properties: '',
      holderId: npcId,
      holderKind: 'npc',
    });
    const itemLocId = service.createItem({
      name: 'Crown',
      description: '',
      rarity: 'legendary',
      properties: '',
      holderId: locId,
      holderKind: 'location',
    });

    service.deleteNpc(npcId);
    const afterNpc = service.getState().campaigns[0].items.find(i => i.id === itemNpcId)!;
    expect(afterNpc.holderId).toBeUndefined();
    expect(afterNpc.holderKind).toBeUndefined();

    const stillHeld = service.getState().campaigns[0].items.find(i => i.id === itemLocId)!;
    expect(stillHeld.holderId).toBe(locId);
    expect(stillHeld.holderKind).toBe('location');

    service.deleteLocation(locId);
    const afterLoc = service.getState().campaigns[0].items.find(i => i.id === itemLocId)!;
    expect(afterLoc.holderId).toBeUndefined();
    expect(afterLoc.holderKind).toBeUndefined();
  });

  it('remaps holderId and preserves hidden/attunementBy/mechanics across duplicateCampaign', () => {
    const { service } = makeTestStore(createCampaignStore);
    const sourceId = service.getState().campaigns[0].id;
    const npcId = service.createNpc({
      name: 'Holder NPC',
      description: '',
      traits: '',
      motivations: '',
      secrets: '',
      backstory: '',
      stats: '',
      exampleQuote: '',
      history: [],
      knowsPlayerHistory: [],
      relationships: [],
    });
    service.createItem({
      name: 'Staff of Ember Dawn',
      description: '',
      rarity: 'rare',
      properties: '7 charges',
      attunement: true,
      attunementBy: 'by a spellcaster',
      holderId: npcId,
      holderKind: 'npc',
      hidden: 'Curse of Ember-Rot',
      mechanics: {
        format: 'rw.item-5e/1',
        chargesMax: 7,
        recharge: 'dawn',
        rechargeAmount: '1d6+1',
        grantedSpells: ['Fireball'],
      },
    });

    const copyId = service.duplicateCampaign(sourceId)!;
    const copy = service.getState().campaigns.find(c => c.id === copyId)!;
    const copiedNpc = copy.npcs[0];
    const copiedItem = copy.items[0];
    expect(copiedItem.holderId).toBe(copiedNpc.id);
    expect(copiedItem.holderId).not.toBe(npcId);
    expect(copiedItem.holderKind).toBe('npc');
    expect(copiedItem.attunementBy).toBe('by a spellcaster');
    expect(copiedItem.hidden).toBe('Curse of Ember-Rot');
    expect(copiedItem.mechanics?.rechargeAmount).toBe('1d6+1');
  });
});

describe('who an item is attuned to', () => {
  const attuned = () => {
    const { service } = makeTestStore(createCampaignStore);
    const wren = service.createPlayerCharacter(createDefaultPlayerCharacter())!;
    const item = (name: string, attunementBy: string) =>
      service.createItem({ name, description: '', rarity: 'rare', properties: '', attunement: true, attunementBy });
    item('Black Oar', wren);
    item('Marsh Lamp', 'by a spellcaster');
    const wearers = (at = 0) => service.getState().campaigns[at].items.map(one => one.attunementBy);
    return { service, wren, wearers };
  };

  it('goes with a deleted hero, and a written rule stays', () => {
    const { service, wren, wearers } = attuned();
    expect(wearers()).toEqual([wren, 'by a spellcaster']);
    service.deletePlayerCharacter(wren);
    expect(wearers()).toEqual([undefined, 'by a spellcaster']);
    expect(service.getState().campaigns[0].items.map(one => one.attunement)).toEqual([true, true]);
  });

  it('is the copy\'s own hero in a duplicated campaign', () => {
    const { service, wren } = attuned();
    const copyId = service.duplicateCampaign(service.getState().campaigns[0].id)!;
    const copy = service.getState().campaigns.find(one => one.id === copyId)!;
    expect(copy.playerCharacters![0].id).not.toBe(wren);
    expect(copy.items.map(one => one.attunementBy)).toEqual([copy.playerCharacters![0].id, 'by a spellcaster']);
  });
});
