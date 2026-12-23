/** Which records link to a record, read from the ties the campaign stores. */
import type { Adventure, Campaign, Item, Location, PinTarget, PlacePicture } from '@/types/index';
import { picturesShowing } from './placePictures';

export interface BacklinkEntry {
  id: string;
  name: string;
  entityType: string; // 'npc' | 'location' | 'faction' | 'scene' | 'article' | 'plot' | 'adventure' | 'session-log' | 'secret'
  relationshipLabel: string; // Human-readable: "Member", "Leader", "Set in", "Features", etc.
  /** For a session: a promise or question on its list that names the record and still stands open, whole. */
  openLine?: string;
}

/** The label of an entry whose text mentions the record, rather than a link of some other kind. */
export const MENTIONED_IN = 'Mentioned in';

/** How a place's picture shows the record, by its kind. The place whose picture it is comes after. */
export const SHOWN_ON: Record<PlacePicture['kind'], string> = {
  view: 'Shown on a picture of',
  'region-map': 'Shown on a map of',
  'zone-map': 'Shown on a map of',
};

/** What a note with no title is called. */
export const UNTITLED_NOTE = 'Untitled note';

export interface GroupedBacklinks {
  [entityType: string]: BacklinkEntry[];
}

/**
 * Add a BacklinkEntry to a mutable accumulator map, creating the group array on
 * first use.  Entries are collected unsorted here; the caller sorts at the end.
 */
function addEntry(
  acc: Map<string, BacklinkEntry[]>,
  entityType: string,
  entry: BacklinkEntry,
): void {
  if (!acc.has(entityType)) {
    acc.set(entityType, []);
  }
  acc.get(entityType)!.push(entry);
}

/** Sort each group alphabetically by name, then convert Map → plain object. */
function finalise(acc: Map<string, BacklinkEntry[]>): GroupedBacklinks {
  const result: GroupedBacklinks = {};
  for (const [type, entries] of acc.entries()) {
    if (entries.length > 0) {
      result[type] = entries.slice().sort((a, b) => a.name.localeCompare(b.name));
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// @-mention backlink scanner
// ---------------------------------------------------------------------------

/**
 * Scan a list of entities for those that have @-mentioned the target entity
 * (via mentionedEntityIds), and add a "Mentioned in" backlink entry for each.
 */
function scanMentionedEntityIds(
  acc: Map<string, BacklinkEntry[]>,
  entityId: string,
  entities: Array<{ id: string; name: string; mentionedEntityIds?: string[] }>,
  sourceType: string,
): void {
  for (const entity of entities) {
    if (entity.mentionedEntityIds?.includes(entityId)) {
      addEntry(acc, sourceType, {
        id: entity.id,
        name: entity.name,
        entityType: sourceType,
        relationshipLabel: MENTIONED_IN,
      });
    }
  }
}

/**
 * Sweep every entity type that can hold `mentionedEntityIds` (npcs, locations,
 * factions, articles, plots, scenes, notes) for an @-mention of the target entity.
 * Shared by every computeBacklinksFor* function so the source list can never
 * drift out of sync between entity types again (findings #47, #48).
 *
 * Items are deliberately excluded as a mention SOURCE: Item has no
 * `mentionedEntityIds` field and no editor mounts MentionInput for items, so
 * items are a mention TARGET only.
 */
function scanAllMentionSources(
  acc: Map<string, BacklinkEntry[]>,
  entityId: string,
  campaign: Campaign,
): void {
  const allScenes = campaign.adventures.flatMap(a => a.scenes);
  scanMentionedEntityIds(acc, entityId, campaign.npcs, 'npc');
  scanMentionedEntityIds(acc, entityId, campaign.locations, 'location');
  scanMentionedEntityIds(acc, entityId, campaign.factions, 'faction');
  scanMentionedEntityIds(acc, entityId, campaign.articles.map(a => ({ id: a.id, name: a.title, mentionedEntityIds: a.mentionedEntityIds })), 'article');
  scanMentionedEntityIds(acc, entityId, campaign.plots.map(p => ({ id: p.id, name: p.title, mentionedEntityIds: p.mentionedEntityIds })), 'plot');
  scanMentionedEntityIds(acc, entityId, allScenes.map(s => ({ id: s.id, name: s.title, mentionedEntityIds: s.mentionedEntityIds })), 'scene');
  scanMentionedEntityIds(acc, entityId, (campaign.notes ?? []).map(n => ({ id: n.id, name: n.title || UNTITLED_NOTE, mentionedEntityIds: n.mentionedEntityIds })), 'note');
}

/**
 * The adventures with a scene that names this plot, in the book's order.
 */
export const adventuresNamingPlot = (campaign: Campaign, plotId: string): Adventure[] =>
  campaign.adventures.filter(adventure => adventure.scenes.some(scene => scene.mentionedEntityIds?.includes(plotId)));

/** What a person carries, or what is kept at a place: the items whose holder is this record. */
export function itemsHeldBy(campaign: Campaign, id: string): Item[] {
  return (campaign.items ?? []).filter((item) => item.holderId === id);
}

/** The places a faction holds, each by the one that says who controls it (`controlled_by`). Where it is based is another fact. */
export const placesControlledBy = (places: readonly Location[], factionId: string): Location[] =>
  places.filter(place => place.controllingFactionId === factionId);

function addHeldItemBacklinks(
  acc: Map<string, BacklinkEntry[]>,
  entityId: string,
  campaign: Campaign,
  relationshipLabel: string,
): void {
  for (const item of itemsHeldBy(campaign, entityId)) {
    addEntry(acc, 'item', {
      id: item.id,
      name: item.name,
      entityType: 'item',
      relationshipLabel,
    });
  }
}

/** The places recorded as this entity's lair. */
function addLairs(acc: Map<string, BacklinkEntry[]>, entityId: string, campaign: Campaign): void {
  for (const location of campaign.locations) {
    if (location.lair?.of !== entityId) continue;
    addEntry(acc, 'location', {
      id: location.id,
      name: location.name,
      entityType: 'location',
      relationshipLabel: 'Lairs in',
    });
  }
}

/**
 * Generic relatedEntityIds sweep for entity types that can only ever be the
 * TARGET of a relatedEntityIds reference, never a mention/relationship SOURCE
 * themselves: session logs, player characters and notes (finding #46).
 * Covers articles and plots, the two entity types whose relatedEntityIds is
 * used as a general-purpose "related to" pointer.
 *
 * Also scans NPC relationships (finding #46 follow-up): NpcEditor lets a GM
 * point an NPC relationship at a PlayerCharacter (NpcEditor.tsx builds its
 * relationship-target list from `playerCharacters`), so `npc.relationships[].
 * targetId` routinely holds a PC's id. Without this, opening that PC's editor
 * shows the affirmative-false "No other entities reference this one" even
 * though an NPC visibly has a relationship pointing at them. This is a no-op
 * for session-log/note since nothing ever targets those via relationships.
 */
function computeGenericRelatedEntitySweep(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  for (const plot of campaign.plots) {
    if (plot.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'plot', {
        id: plot.id,
        name: plot.title,
        entityType: 'plot',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  for (const npc of campaign.npcs) {
    if (npc.relationships.some(rel => rel.targetId === entityId)) {
      addEntry(acc, 'npc', {
        id: npc.id,
        name: npc.name,
        entityType: 'npc',
        relationshipLabel: 'Relationship with',
      });
    }
  }

  addHeldItemBacklinks(acc, entityId, campaign, 'Carries');

  return finalise(acc);
}

// ---------------------------------------------------------------------------
// Per-entity-type scanner functions
// ---------------------------------------------------------------------------

/** The places with a picture a pin shows the record on, each once for its maps and once for its other pictures. */
function addShownOn(acc: Map<string, BacklinkEntry[]>, target: PinTarget, campaign: Campaign): void {
  const said = new Set<string>();
  for (const { place: { id, name }, picture } of picturesShowing(campaign.locations, target)) {
    const relationshipLabel = SHOWN_ON[picture.kind];
    if (said.has(`${relationshipLabel} ${id}`)) continue;
    said.add(`${relationshipLabel} ${id}`);
    addEntry(acc, 'location', { id, name, entityType: 'location', relationshipLabel });
  }
}

/** The plots tied to a record (`involves`: a plot's `relatedEntityIds`). */
function addPlotsInvolving(acc: Map<string, BacklinkEntry[]>, entityId: string, campaign: Campaign): void {
  for (const plot of campaign.plots) {
    if (!plot.relatedEntityIds.includes(entityId)) continue;
    addEntry(acc, 'plot', { id: plot.id, name: plot.title, entityType: 'plot', relationshipLabel: 'Involved in' });
  }
}

function computeBacklinksForNpc(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // Factions where this NPC is leader or member
  for (const faction of campaign.factions) {
    if (faction.leaderId === entityId) {
      addEntry(acc, 'faction', {
        id: faction.id,
        name: faction.name,
        entityType: 'faction',
        relationshipLabel: 'Leader of',
      });
    } else if (faction.memberIds.includes(entityId)) {
      addEntry(acc, 'faction', {
        id: faction.id,
        name: faction.name,
        entityType: 'faction',
        relationshipLabel: 'Member of',
      });
    }
  }

  // Scenes where this NPC appears
  for (const adventure of campaign.adventures) {
    for (const scene of adventure.scenes) {
      if (scene.npcIds.includes(entityId)) {
        addEntry(acc, 'scene', {
          id: scene.id,
          name: scene.title,
          entityType: 'scene',
          relationshipLabel: `${adventure.title} \u2014 Appears in`,
        });
      }
    }
  }

  // NPCs that have a relationship pointing to this NPC
  for (const npc of campaign.npcs) {
    if (npc.id === entityId) continue;
    for (const rel of npc.relationships) {
      if (rel.targetId === entityId) {
        addEntry(acc, 'npc', {
          id: npc.id,
          name: npc.name,
          entityType: 'npc',
          relationshipLabel: 'Relationship with',
        });
        break; // One entry per NPC even if multiple relationship entries exist
      }
    }
  }

  // Articles referencing this NPC
  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  addPlotsInvolving(acc, entityId, campaign);

  addHeldItemBacklinks(acc, entityId, campaign, 'Carries');

  addLairs(acc, entityId, campaign);
  addShownOn(acc, { type: 'npc', id: entityId }, campaign);

  // @-mention backlinks
  scanAllMentionSources(acc, entityId, campaign);

  return finalise(acc);
}

function computeBacklinksForLocation(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // Other locations that are children of this location (this location is their parent)
  for (const location of campaign.locations) {
    if (location.id === entityId) continue;
    if (location.parentLocationId === entityId) {
      addEntry(acc, 'location', {
        id: location.id,
        name: location.name,
        entityType: 'location',
        relationshipLabel: 'Parent of',
      });
    }
  }

  // Other locations that have a connection pointing to this location
  for (const location of campaign.locations) {
    if (location.id === entityId) continue;
    const hasConnection = location.connections?.some(
      (conn) => conn.targetLocationId === entityId,
    );
    if (hasConnection) {
      addEntry(acc, 'location', {
        id: location.id,
        name: location.name,
        entityType: 'location',
        relationshipLabel: 'Connected to',
      });
    }
  }

  // Factions headquartered at this location
  for (const faction of campaign.factions) {
    if (faction.headquartersLocationId === entityId) {
      addEntry(acc, 'faction', {
        id: faction.id,
        name: faction.name,
        entityType: 'faction',
        relationshipLabel: 'Headquarters of',
      });
    }
  }

  addPlotsInvolving(acc, entityId, campaign);

  // Scenes set in this location
  for (const adventure of campaign.adventures) {
    for (const scene of adventure.scenes) {
      if (scene.locationId === entityId) {
        addEntry(acc, 'scene', {
          id: scene.id,
          name: scene.title,
          entityType: 'scene',
          relationshipLabel: `${adventure.title} \u2014 Setting for`,
        });
      }
    }
  }

  // Articles referencing this location
  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  addHeldItemBacklinks(acc, entityId, campaign, 'Contains');

  addShownOn(acc, { type: 'location', id: entityId }, campaign);

  // @-mention backlinks
  scanAllMentionSources(acc, entityId, campaign);

  return finalise(acc);
}

function computeBacklinksForFaction(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // NPCs that belong to this faction
  for (const npc of campaign.npcs) {
    if (npc.factionId === entityId) {
      addEntry(acc, 'npc', {
        id: npc.id,
        name: npc.name,
        entityType: 'npc',
        relationshipLabel: 'Member',
      });
    }
  }

  // Locations controlled by this faction
  for (const location of placesControlledBy(campaign.locations, entityId)) {
    addEntry(acc, 'location', {
      id: location.id,
      name: location.name,
      entityType: 'location',
      relationshipLabel: 'Controls',
    });
  }

  // Articles referencing this faction
  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  addPlotsInvolving(acc, entityId, campaign);

  addShownOn(acc, { type: 'faction', id: entityId }, campaign);

  // @-mention backlinks
  scanAllMentionSources(acc, entityId, campaign);

  return finalise(acc);
}

function computeBacklinksForItem(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // Articles referencing this item
  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  addPlotsInvolving(acc, entityId, campaign);

  addShownOn(acc, { type: 'item', id: entityId }, campaign);

  // @-mention backlinks
  scanAllMentionSources(acc, entityId, campaign);

  return finalise(acc);
}

function computeBacklinksForAdventure(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // Session logs played under this adventure
  for (const log of campaign.sessionLogs) {
    if (log.adventureId === entityId) {
      addEntry(acc, 'session-log', {
        id: log.id,
        name: log.title,
        entityType: 'session-log',
        relationshipLabel: 'Played in',
      });
    }
  }

  // Articles referencing this adventure
  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  // @-mention backlinks (adventures are @-mention candidates too — finding #47)
  scanAllMentionSources(acc, entityId, campaign);

  return finalise(acc);
}

function computeBacklinksForArticle(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // Other articles that are children of this article (this is their parentArticleId)
  for (const article of campaign.articles) {
    if (article.id === entityId) continue;
    if (article.parentArticleId === entityId) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Parent of',
      });
    }
  }

  // Other articles whose relatedEntityIds include this article
  for (const article of campaign.articles) {
    if (article.id === entityId) continue;
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  // @-mention backlinks
  scanAllMentionSources(acc, entityId, campaign);

  return finalise(acc);
}

function computeBacklinksForPlot(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // Session logs that tracked this plot
  for (const log of campaign.sessionLogs) {
    if (log.relatedPlotIds.includes(entityId)) {
      addEntry(acc, 'session-log', {
        id: log.id,
        name: log.title,
        entityType: 'session-log',
        relationshipLabel: 'Tracked in',
      });
    }
  }

  // Articles referencing this plot
  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  // @-mention backlinks
  scanAllMentionSources(acc, entityId, campaign);

  return finalise(acc);
}

/**
 * E1 mystery edge — the fourth stop of the N-place integrity contract
 * (`docs/architecture/semantic-model.html` §7). An "inbound clue" of a
 * secret S is any secret whose `revealsSecretId === S.id`, WHATEVER its own
 * `category` — a mis-categorised import must not make the edge invisible.
 * This is the same definition `continuityChecker`'s mystery lints and
 * `SecretsTracker`'s inbound-clue badge use. A self-reference never counts.
 *
 * Secrets are never an @-mention SOURCE (`MentionInput` has no secret
 * candidates) or TARGET via `scanAllMentionSources`, so this function does
 * not call it — only the inbound-clue sweep plus the generic
 * article/plot `relatedEntityIds` sweep.
 */
function computeBacklinksForSecret(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  for (const secret of campaign.secrets ?? []) {
    if (secret.id === entityId) continue;
    if (secret.revealsSecretId === entityId) {
      addEntry(acc, 'secret', {
        id: secret.id,
        name: secret.title,
        entityType: 'secret',
        relationshipLabel: 'Clue for',
      });
    }
  }

  for (const article of campaign.articles) {
    if (article.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'article', {
        id: article.id,
        name: article.title,
        entityType: 'article',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  for (const plot of campaign.plots) {
    if (plot.relatedEntityIds?.includes(entityId)) {
      addEntry(acc, 'plot', {
        id: plot.id,
        name: plot.title,
        entityType: 'plot',
        relationshipLabel: 'Referenced by',
      });
    }
  }

  return finalise(acc);
}

function computeBacklinksForScene(entityId: string, campaign: Campaign): GroupedBacklinks {
  const acc = new Map<string, BacklinkEntry[]>();

  // Find the parent adventure that contains this scene
  for (const adventure of campaign.adventures) {
    for (const scene of adventure.scenes) {
      if (scene.id === entityId) {
        addEntry(acc, 'adventure', {
          id: adventure.id,
          name: adventure.title,
          entityType: 'adventure',
          relationshipLabel: 'Part of',
        });
        break;
      }
    }
  }

  return finalise(acc);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Compute all entities that reference the given entity.
 * Returns backlinks grouped by entity type, with each group sorted
 * alphabetically by name.
 *
 * Pure function — no side effects; suitable for use inside useMemo.
 *
 * @param entityId   - The ID of the entity whose inbound references to find.
 * @param entityType - One of: 'npc' | 'location' | 'faction' | 'item' |
 *                    'adventure' | 'article' | 'plot' | 'scene' |
 *                    'session-log' | 'player-character' | 'note' | 'secret'
 * @param campaign   - The full campaign data object.
 */
export function computeBacklinks(
  entityId: string,
  entityType: string,
  campaign: Campaign,
): GroupedBacklinks {
  const { note: mentions = [], ...others } = REFERENCES_TO[entityType]?.(entityId, campaign) ?? {};
  const source = madeFrom(entityId, campaign);
  const notes = [...source, ...mentions.filter(({ id }) => !source.some((note) => note.id === id))];
  return notes.length ? { ...others, note: notes } : others;
}

/** The notes that keep the GM's own words this record was made from. */
function madeFrom(entityId: string, campaign: Campaign): BacklinkEntry[] {
  return (campaign.notes ?? [])
    .filter((note) => note?.madeRecordIds?.includes(entityId))
    .map((note) => ({ id: note.id, name: note.title, entityType: 'note', relationshipLabel: 'Made from this text' }));
}

const REFERENCES_TO: Record<string, (id: string, campaign: Campaign) => GroupedBacklinks> = {
  npc: computeBacklinksForNpc,
  location: computeBacklinksForLocation,
  faction: computeBacklinksForFaction,
  item: computeBacklinksForItem,
  adventure: computeBacklinksForAdventure,
  article: computeBacklinksForArticle,
  plot: computeBacklinksForPlot,
  scene: computeBacklinksForScene,
  secret: computeBacklinksForSecret,
  // Types that BacklinksPanel mounts for but can never be a mention/
  // relationship SOURCE themselves — surface generic relatedEntityIds
  // references instead of the always-false "no references" state
  // (finding #46).
  'session-log': computeGenericRelatedEntitySweep,
  'player-character': computeGenericRelatedEntitySweep,
  note: computeGenericRelatedEntitySweep,
};

/**
 * Where the other records mention this one: the articles that tick or mention it, then the
 * scenes, people, places, factions and notes whose text does. Stored ties only, each record once.
 */
export function recordMentions(campaign: Campaign, id: string, type: string): BacklinkEntry[] {
  const backlinks = computeBacklinks(id, type, campaign);
  const inText = (['scene', 'npc', 'location', 'faction', 'note'] as const).flatMap((group) =>
    (backlinks[group] ?? []).filter((entry) => entry.relationshipLabel === MENTIONED_IN),
  );
  const seen = new Set<string>();
  return [...(backlinks.article ?? []), ...inText].filter((entry) => {
    const key = `${entry.entityType}:${entry.id}`;
    return !seen.has(key) && seen.add(key);
  });
}
