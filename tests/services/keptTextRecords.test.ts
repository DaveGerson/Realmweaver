/**
 * A GM's own text, kept as a Campaign Note, knows which records were made from it: through the store, a deletion, a
 * copy, a template and a copied preparation, and from the record's own page.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { BatchAddData, Campaign, Note } from '../../types';
import { checkContinuity } from '../../services/continuityChecker';
import { computeBacklinks } from '../../utils/backlinkUtils';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from '../helpers/testStoreFactory';

setupTestEnvironment();

let createCampaignStore: CreateCampaignStoreFn;

beforeAll(async () => {
  createCampaignStore = (await import('../../services/campaignService')).createCampaignStore;
});

const TEXT = 'The Saltmere Letters\n\nIlsa Marren keeps the archive at Gull Quay.';

const batch = {
  npcs: [{ name: 'Ilsa Marren', role: 'Archivist' }],
  locations: [{ name: 'Gull Quay' }],
  factions: [],
  items: [],
  adventures: [{ title: 'The Saltmere Letters', scenes: [{ title: 'The Quay' }] }],
} as unknown as BatchAddData;

const KEPT = { title: 'saltmere (as imported 3 May 2026)', content: TEXT };

/** What the import dialog does: add the records, then keep the words they came from. */
function brought() {
  const { service, campaign } = makeTestStore(createCampaignStore);
  const made = service.batchAddToCampaign(batch);
  service.keepSourceNote(KEPT, made);
  return { service, campaign, made };
}

const kept = (campaign: Campaign): Note => campaign.notes.find((note) => note.content === TEXT)!;

const broken = (campaign: Campaign) =>
  checkContinuity(campaign).filter((issue) => issue.ruleId === 'broken-ref');

describe('a text kept with the records made from it', () => {
  it('holds the ids of every record the import added', () => {
    const { campaign } = brought();
    const { npcs, locations, adventures } = campaign();
    expect(kept(campaign())).toMatchObject({ ...KEPT, tags: ['Source'] });
    expect([...kept(campaign()).madeRecordIds!].sort()).toEqual(
      [npcs[0].id, locations[0].id, adventures[0].id].sort(),
    );
  });

  it('is kept once: the same words brought in again add their records to it', () => {
    const { service, campaign, made } = brought();
    const again = service.batchAddToCampaign({ ...batch, locations: [], adventures: [] });
    expect(service.keepSourceNote({ title: 'another name', content: TEXT }, again)).toBe(KEPT.title);
    expect(campaign().notes).toHaveLength(1);
    expect(kept(campaign()).madeRecordIds).toEqual([...made, ...again]);
  });

  it('forgets a record the GM deletes, and keeps the words', () => {
    const { service, campaign, made } = brought();
    service.deleteNpc(campaign().npcs[0].id);
    expect(kept(campaign()).madeRecordIds).toEqual(made.filter((id) => id !== made[0]));
    expect(kept(campaign()).content).toBe(TEXT);
    expect(broken(campaign())).toEqual([]);
  });

  it('names the copies when the campaign is duplicated', () => {
    const { service, campaign, made } = brought();
    service.duplicateCampaign(campaign().id);
    const copy = service.getState().campaigns.find((one) => one.id !== campaign().id && one.npcs.length > 0)
      ?? service.getState().campaigns[1];
    const ids = kept(copy).madeRecordIds!;
    expect(ids).toContain(copy.npcs[0].id);
    expect(ids).toHaveLength(made.length);
    expect(broken(copy)).toEqual([]);
  });

  it('comes through a template with its own records', () => {
    const { campaign } = brought();
    const template = { ...campaign(), locations: [] };
    const { service, campaign: other } = makeTestStore(createCampaignStore);
    service.importTemplateData(template as never);
    expect(kept(other()).madeRecordIds).toEqual([other().npcs[0].id, other().adventures[0].id]);
  });

  it('is found from the record it became', () => {
    const { campaign } = brought();
    for (const [type, id] of [['npc', campaign().npcs[0].id], ['adventure', campaign().adventures[0].id]] as const) {
      expect(computeBacklinks(id, type, campaign()).note).toEqual([
        { id: kept(campaign()).id, name: KEPT.title, entityType: 'note', relationshipLabel: 'Made from this text' },
      ]);
    }
  });

  it('is reported when a record it names is missing', () => {
    const { campaign } = brought();
    const found = broken({ ...campaign(), locations: [] });
    expect(found.map((issue) => [issue.entityTypes, issue.entityIds])).toEqual([[['note'], [kept(campaign()).id]]]);
  });

  it('reads a note from before this was kept as it was', () => {
    const { service, campaign } = makeTestStore(createCampaignStore);
    service.createNote({ title: 'Ideas', content: 'A bell.', tags: [] });
    service.createNpc({ name: 'Bram Holt' } as never);
    service.deleteNpc(campaign().npcs[0].id);
    expect('madeRecordIds' in campaign().notes[0]).toBe(false);
  });
});
