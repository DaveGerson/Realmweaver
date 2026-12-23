/** The rules the store and the entry checks keep for the fields the shared model added. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Campaign, Faction, Location, NPC } from '../types/index';
import { checkContinuity } from '../services/continuityChecker';
import { computeBacklinks } from '../utils/backlinkUtils';
import { createDefaultFaction, createDefaultItem, createDefaultLocation, createDefaultNpc } from '../utils/entityUtils';
import { reconcileCampaignMirrors } from '../utils/mirrorReconcile';
import { cleanRecord } from '../utils/recordEntry';
import { makeMaximalCampaign } from './helpers/maximalCampaign';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from './helpers/testStoreFactory';

let createCampaignStore: CreateCampaignStoreFn;

beforeAll(async () => {
  setupTestEnvironment();
  ({ createCampaignStore } = await import('../services/campaignService'));
});

function world() {
  const { service, campaign } = makeTestStore(createCampaignStore);
  const npc = (name: string, over: Partial<NPC> = {}) => service.createNpc({ ...createDefaultNpc(), name, ...over });
  const faction = (name: string, memberIds: string[] = []) => service.createFaction({ ...createDefaultFaction(), name, memberIds });
  const factionOf = (id: string) => campaign().npcs.find(n => n.id === id)?.factionId;
  const membersOf = (id: string) => campaign().factions.find(f => f.id === id)?.memberIds;
  return { service, campaign, npc, faction, factionOf, membersOf };
}

describe('faction membership, edited from the faction', () => {
  it('moves a listed NPC out of its old faction, and an unlisted one out of this one', () => {
    const { service, npc, faction, factionOf, membersOf } = world();
    const [a, b] = [npc('A'), npc('B')];
    const guild = faction('Guild', [a, b]);
    const watch = faction('Watch', [b, 'ghost']);
    expect([factionOf(a), factionOf(b)]).toEqual([guild, watch]);
    expect([membersOf(guild), membersOf(watch)]).toEqual([[a], [b]]);

    service.updateFaction(guild, { memberIds: [b] });
    expect([factionOf(a), factionOf(b)]).toEqual([undefined, guild]);
    expect([membersOf(guild), membersOf(watch)]).toEqual([[b], []]);
  });

  it('refuses a faction that does not exist', () => {
    const { service, npc, faction, factionOf, membersOf } = world();
    const a = npc('A');
    const guild = faction('Guild', [a]);
    service.updateNpc(a, { factionId: 'ghost' });
    expect(factionOf(a)).toBeUndefined();
    expect(membersOf(guild)).toEqual([]);
  });
});

describe('item holders', () => {
  it('clearing the holder clears its kind', () => {
    const { service, campaign, npc } = world();
    const id = service.createItem({ ...createDefaultItem(), holderId: npc('A'), holderKind: 'npc' });
    service.updateItem(id, { holderId: undefined });
    expect(campaign().items[0]).toMatchObject({ holderId: undefined, holderKind: undefined });
  });

  it('shows in backlinks with the lair, and a missing one is reported', () => {
    const c = makeMaximalCampaign();
    const back = computeBacklinks('REC-npc-1', 'npc', c);
    expect(back.item).toEqual([expect.objectContaining({ id: 'REC-item-1', relationshipLabel: 'Carries' })]);
    expect(back.location).toContainEqual(expect.objectContaining({ id: 'REC-loc-1', relationshipLabel: 'Lairs in' }));

    const broken = (campaign: Campaign) => checkContinuity(campaign).filter(i => i.ruleId === 'broken-ref').map(i => i.title);
    expect(broken(c)).toEqual([]);
    c.items[0].holderId = 'ghost';
    c.locations[0].lair = { of: 'ghost' };
    expect(broken(c)).toEqual(['Item has a missing holder', 'Lair belongs to a missing NPC']);
  });
});

describe('the Stage says what happened in data, not only in words', () => {
  it('tags the place and the NPC, with the kind of event', () => {
    const { service, campaign, npc } = world();
    const id = npc('Vashti');
    const place = service.createLocation({ ...createDefaultLocation(), name: 'The Ford' });
    service.goLive(service.createFreeformSession());
    service.setStageLocation(place);
    service.addNpcToStage(id);
    service.removeNpcFromStage(id);
    expect(campaign().sessionLogs[0].structuredNotes.filter(e => e.type === 'scene-transition').map(e => [e.stageEvent, e.taggedEntityIds])).toEqual([
      ['other', []], ['move', [place]], ['enter', [id]], ['leave', [id]],
    ]);
  });
});

describe('records entering the store', () => {
  it('keeps well-formed fields and removes malformed ones', () => {
    expect(cleanRecord('npcs', { id: 'n', name: 'N', aliases: [' The Ferrier ', '', 3, 'The Ferrier'], tags: 'ally', lifeStatus: 'asleep', kind: 'creature', statBlock: [] }))
      .toEqual({ id: 'n', name: 'N', aliases: ['The Ferrier'], kind: 'creature' });
    expect(cleanRecord('items', { id: 'i', holderKind: 'npc' })).toEqual({ id: 'i' });
    expect(cleanRecord('locations', { id: 'l', lair: { of: 4 }, zones: [{ id: 'a' }, {}, null] }))
      .toEqual({ id: 'l', zones: [{ id: 'a', label: 'a', tags: [], adjacent: [], seen: false }] });
    expect(cleanRecord('scenes', { id: 's', encounter: { groups: [] } })).toEqual({ id: 's' });
  });

  it('carries fields this app does not know', () => {
    expect(cleanRecord('npcs', { id: 'n', voice: { id: 'v' }, tags: ['x'] })).toEqual({ id: 'n', voice: { id: 'v' }, tags: ['x'] });
  });
});

describe('reconcileCampaignMirrors', () => {
  const place = (id: string, over: Partial<Location> = {}): Location => ({ ...createDefaultLocation(), id, name: id, ...over });
  const world2 = (over: Partial<Campaign>) => ({ npcs: [], factions: [], locations: [], articles: [], ...over }) as unknown as Campaign;

  it('fills a one-sided link and lets the child\'s pointer win a disagreement', () => {
    const c = world2({
      npcs: [{ ...createDefaultNpc(), id: 'a' }, { ...createDefaultNpc(), id: 'b', factionId: 'f2' }, { ...createDefaultNpc(), id: 'c', factionId: 'ghost' }],
      factions: [{ ...createDefaultFaction(), id: 'f1', memberIds: ['a', 'b', 'a', 'ghost'] } as Faction, { ...createDefaultFaction(), id: 'f2' }],
    });
    reconcileCampaignMirrors(c);
    expect(c.npcs.map(n => n.factionId)).toEqual(['f1', 'f2', undefined]);
    expect(c.factions.map(f => f.memberIds)).toEqual([['a'], ['b']]);
  });

  it('breaks a parent cycle once and leaves both ends agreeing', () => {
    const c = world2({ locations: [place('a', { parentLocationId: 'b' }), place('b', { parentLocationId: 'a' }), place('c', { subLocationIds: ['a'] })] });
    reconcileCampaignMirrors(c);
    expect(c.locations.map(l => l.parentLocationId)).toEqual(['b', undefined, undefined]);
    expect(c.locations.map(l => l.subLocationIds)).toEqual([[], ['a'], []]);
  });

  it('never adopts a child in a way that makes a cycle', () => {
    const c = world2({ locations: [place('a', { subLocationIds: ['b'] }), place('b', { subLocationIds: ['a'] })] });
    reconcileCampaignMirrors(c);
    expect(c.locations.map(l => l.parentLocationId)).toEqual([undefined, 'a']);
  });
});
