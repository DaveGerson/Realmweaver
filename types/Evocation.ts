import type { Adventure, EntityRelationship, Faction, Item, Location, LocationConnection, NPC, Scene } from './index';

/**
 * Older drafts and partial provider responses can omit status and npcIds.
 * Both are normalized by the store on creation.
 */
export type AdventureForBatchAdd = Omit<Adventure, 'id' | 'scenes'> & {
  scenes: (Omit<Scene, 'id' | 'status' | 'npcIds'> & Partial<Pick<Scene, 'status' | 'npcIds'>>)[];
};

type Draft<T> = Omit<T, 'id'> & { id?: string };

/**
 * Draft IDs let edits refer to other selected records, even across renames.
 * Provider responses can use names. Inverse membership and child lists are
 * derived from the NPC and location choices when the drafts are resolved.
 */
export interface BatchAddData {
  npcs: (Draft<Omit<NPC, 'knowsPlayerHistory' | 'relationships' | 'history'>> & {
    relationships?: Draft<EntityRelationship>[];
    history?: NPC['history'];
  })[];
  locations: (Draft<Omit<Location, 'subLocationIds' | 'connections' | 'history'>> & {
    connections?: Draft<LocationConnection>[];
    history?: Location['history'];
  })[];
  factions: Draft<Omit<Faction, 'memberIds'>>[];
  adventures: Draft<AdventureForBatchAdd>[];
  items: Draft<Item>[];
}
