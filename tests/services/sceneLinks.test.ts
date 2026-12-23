import { describe, expect, it } from 'vitest';
import { createCampaignStore } from '@/services/campaignService';
import { resolveSceneLinks, reviseAdventureScenes } from '@/services/linking/sceneLinks';
import type { Secret } from '@/types';
import { createDefaultAdventure, createDefaultFaction, createDefaultLocation, createDefaultNpc, createDefaultScene } from '@/utils/entityUtils';
import { makeTestStore } from '../helpers/testStoreFactory';

const scene = { ...createDefaultScene(), title: 'The letter', gmNotes: 'Mina wrote from Quay House.' };
const adventure = { ...createDefaultAdventure(), title: 'The debt', scenes: [scene] };
const roster = {
  npcs: [
    { id: 'writer', name: 'Mina', aliases: ['The Scribe', 'Finch'] },
    { id: 'bailiff', name: 'Finch' },
    { id: 'witness', name: 'Finch' },
  ],
  locations: [{ id: 'house', name: 'Quay House', aliases: ['The Quay'] }],
  factions: [{ id: 'circle', name: 'Ink Circle' }],
};

describe('linking campaign preparation', () => {
  it('resolves only unambiguous player characters as mentions and never as NPCs or places', () => {
    const playerCharacters = [
      { id: 'pc-1', characterSocial: { characterName: 'Nadia' } },
      { id: 'pc-2', characterSocial: { characterName: 'Mina' } },
      { id: 'pc-3' },
    ];
    const linked = resolveSceneLinks({
      ...scene, mentionedEntityIds: ['Nadia', 'Mina', 'pc-3'], npcIds: ['pc-1', 'pc-2', 'Nadia'], locationId: 'pc-3',
    }, { ...roster, playerCharacters });
    expect(linked.mentionedEntityIds).toEqual(['pc-1', 'pc-3']);
    expect(linked.npcIds).toEqual([]);
    expect(linked.locationId).toBeUndefined();
    const related = resolveSceneLinks({ ...scene, mentionedEntityIds: ['pc-2'] }, { ...roster, playerCharacters });
    expect(related.mentionedEntityIds).toEqual(['pc-2']);
  });

  it('resolves secret references by ID or title without promoting them into cast', () => {
    const secrets = [
      { id: 'wax', title: 'Red seal', name: 'Old name' },
      { id: 'vow', title: 'Hidden vow' },
      { id: 'unnamed', title: '' },
    ] as Secret[];
    const linked = resolveSceneLinks({
      ...scene, npcIds: ['Hidden vow'], mentionedEntityIds: ['Old name', 'Hidden vow', 'Red seal', 'unnamed'],
    }, { ...roster, secrets });
    expect(linked.npcIds).toEqual([]);
    expect(linked.mentionedEntityIds).toEqual(['vow', 'wax', 'unnamed']);
  });

  it('resolves explicit roles, rejecting wrong types, unknowns and names with more than one owner', () => {
    const linked = resolveSceneLinks({
      ...scene, npcIds: ['house', 'Finch', 'witness', 'witness', 'unknown'],
      locationId: ' the QUAY ', mentionedEntityIds: ['the scribe', 'witness', 'house', 'Ink Circle', 'writer'],
    }, roster);
    expect(linked).toMatchObject({
      npcIds: ['witness'], locationId: 'house', mentionedEntityIds: ['writer', 'circle'], gmNotes: scene.gmNotes,
    });
    const empty = resolveSceneLinks({ ...scene, locationId: 'writer' }, roster);
    expect(empty.npcIds).toEqual([]);
    expect(empty.locationId).toBeUndefined();
    expect(empty.mentionedEntityIds).toBeUndefined();
  });

  it('rejects ambiguous bare mentions even by unique name, retaining typed links', () => {
    const shared = { ...roster, factions: [{ id: 'writer', name: 'Ink Circle' }] };
    const linked = resolveSceneLinks({ ...scene, mentionedEntityIds: ['writer', 'Mina', 'Ink Circle'] }, shared);
    expect(linked.mentionedEntityIds).toBeUndefined();
    expect(resolveSceneLinks({ ...scene, npcIds: ['Mina'] }, shared).npcIds).toEqual(['writer']);
  });

  it('remaps selected draft identities once, keeping a renamed actor and leaving excluded records out', () => {
    const { service, campaign } = makeTestStore(createCampaignStore);
    const existing = service.createNpc({ ...createDefaultNpc(), name: 'Mina' });
    const original = service.createFullAdventure({ ...adventure, scenes: [{ ...scene, npcIds: [existing] }] });
    const actor = { ...createDefaultNpc(), id: 'draft-actor', name: 'Mina' };
    const place = { ...createDefaultLocation(), id: 'draft-house', name: 'The Customs Office' };
    const guild = { ...createDefaultFaction(), id: 'draft-guild', name: 'Ink Circle' };
    service.batchAddToCampaign({
      npcs: [actor], locations: [place], factions: [guild], items: [],
      adventures: [{ ...adventure, scenes: [
        { ...scene, npcIds: ['draft-actor', 'excluded', 'Mina'], locationId: 'draft-house', mentionedEntityIds: ['draft-guild', existing] },
        { ...scene, npcIds: ['excluded'], locationId: 'The Customs Office', mentionedEntityIds: ['Ink Circle'] },
      ] }],
    });
    const { adventures, npcs, locations, factions } = campaign();
    expect(adventures[0]).toMatchObject({ id: original, scenes: [{ npcIds: [existing] }] });
    expect(npcs[1].id).not.toBe(actor.id);
    expect(adventures[1].scenes[0]).toMatchObject({
      npcIds: [npcs[1].id], locationId: locations[0].id, mentionedEntityIds: [factions[0].id, existing],
    });
    expect(adventures[1].scenes[1]).toMatchObject({
      npcIds: [], locationId: locations[0].id, mentionedEntityIds: [factions[0].id],
    });
    service.deleteNpc(npcs[1].id);
    expect(campaign().adventures[1].scenes[0].npcIds).toEqual([]);
  });
});

it('keeps live scene identities and optional prep when chat rewrites a saved adventure', () => {
  const saved = { ...scene, id: 'old', status: 'completed' as const, tags: ['evidence'], locationId: 'house' };
  const omitted = { ...scene, title: 'An unrelated detour', id: 'detour' };
  const [edited, kept, added] = reviseAdventureScenes([saved, omitted], [
    { ...scene, id: 'old', title: 'The seal', npcIds: ['witness'], mentionedEntityIds: ['Mina'] },
    { ...scene, id: 'foreign', title: 'In another world' },
    { ...scene, title: 'The fire', locationId: 'The Quay' },
  ], roster);
  expect(edited).toMatchObject({
    id: 'old', status: 'completed', title: 'The seal', locationId: 'house', tags: ['evidence'],
    npcIds: ['witness'], mentionedEntityIds: ['writer'],
  });
  expect(kept).toEqual(omitted);
  expect(added).toMatchObject({ title: 'The fire', locationId: 'house', status: 'planned' });
  expect(added.id).toBeTruthy();
});
