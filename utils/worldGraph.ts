/**
 * utils/worldGraph.ts — the edges the relationship graph draws between a campaign's records.
 * The AI DM app derives the same edges, so a campaign moved between the two shows the same graph.
 *
 * | Edge | From (source → target) |
 * |---|---|
 * | `member_of` | an NPC's `factionId`, and each id in a faction's `memberIds` (the NPC → the faction) |
 * | `leads` | a faction's `leaderId` (the NPC → the faction), whichever faction the NPC belongs to |
 * | `hq_at` | a faction's `headquartersLocationId` |
 * | `within` | a location's `parentLocationId`, and each id in its `subLocationIds` (child → parent) |
 * | `controlled_by` | a location's `controllingFactionId` |
 * | `connected_to` | each of a location's `connections` |
 * | `contains` | an adventure's scenes |
 * | `set_in`, `features` | a scene's `locationId`; each id in its `npcIds` |
 * | `child_of` | an article's `parentArticleId`, and each id in its `subArticleIds` (child → parent) |
 * | `references` | each id in an article's `relatedEntityIds` (a record of any type) |
 * | `related` | each of an NPC's `relationships` (a record of any type), labelled with its `relationType` |
 *
 * A record is an object with a non-blank string id, the first of
 * a repeated id in its collection (a scene: in its adventure); a reference is a non-blank string.
 * A reference names a record of its field's type; `references` and `related` name any record,
 * resolved to the first type, by name, with a record of that id. An edge
 * whose end names no record, or a record the graph doesn't draw (a player character, a plot), is
 * dropped. A field and its mirror (`factionId` and `memberIds`) make one edge: one per (source,
 * type, target, label).
 *
 * The drawing's side: `edgeLabel` (the hyphenated labels the graph has always drawn) and
 * `graphLinks` (one link per pair of records, where "leads" says what "member-of" would).
 * Pure: nothing here reads state or mutates its input.
 */
import type { Campaign } from '../types/index';

/** The record types the relationship graph draws. */
export const WORLD_NODE_TYPES = ['npc', 'faction', 'location', 'adventure', 'scene', 'article', 'item'] as const;

/** The relations between them. */
export const WORLD_EDGE_TYPES = [
  'member_of',
  'leads',
  'hq_at',
  'within',
  'controlled_by',
  'connected_to',
  'contains',
  'set_in',
  'features',
  'child_of',
  'references',
  'related',
] as const;
export type WorldEdgeType = (typeof WORLD_EDGE_TYPES)[number];

/** One edge of the world's graph: record ids at both ends. */
export interface WorldEdge {
  source: string;
  target: string;
  type: WorldEdgeType;
  /** The host's label: a `related` edge's `relationType`, when that has text; null otherwise. */
  label: string | null;
}

/** The graph's label for each relation: the hyphenated words it has always drawn. */
export const WORLD_EDGE_LABELS: Readonly<Record<WorldEdgeType, string>> = {
  member_of: 'member-of',
  leads: 'leads',
  hq_at: 'hq-at',
  within: 'within',
  controlled_by: 'controlled-by',
  connected_to: 'connected-to',
  contains: 'contains',
  set_in: 'set-in',
  features: 'features',
  child_of: 'child-of',
  references: 'references',
  related: 'related-to',
};

/** One drawn link: one per pair of records, whichever way their edges point. */
export interface PairLink {
  source: string;
  target: string;
  label: string;
}

// Every record type, in the order an untyped reference resolves in: by type name.
const RECORD_TYPES = [
  'adventure',
  'article',
  'faction',
  'item',
  'location',
  'note',
  'npc',
  'pc',
  'plot',
  'scene',
  'secret',
  'session',
] as const;
type HostType = (typeof RECORD_TYPES)[number];

const COLLECTION_TYPES: ReadonlyArray<readonly [string, Exclude<HostType, 'scene'>]> = [
  ['npcs', 'npc'],
  ['locations', 'location'],
  ['factions', 'faction'],
  ['items', 'item'],
  ['articles', 'article'],
  ['adventures', 'adventure'],
  ['sessionLogs', 'session'],
  ['playerCharacters', 'pc'],
  ['plots', 'plot'],
  ['notes', 'note'],
  ['secrets', 'secret'],
];

const DRAWN: ReadonlySet<string> = new Set(WORLD_NODE_TYPES);
const ORDER = new Map<WorldEdgeType, number>(WORLD_EDGE_TYPES.map((type, index) => [type, index]));

type Rec = Record<string, unknown> & { id: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isRef = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A list's records: objects with a non-blank string id, the first of a repeated one. */
function recordsOf(value: unknown): Rec[] {
  const seen = new Set<string>();
  const found: Rec[] = [];
  for (const record of listOf(value)) {
    if (!isObject(record)) continue;
    const id = record.id;
    if (isRef(id) && !seen.has(id)) {
      seen.add(id);
      found.push(record as Rec);
    }
  }
  return found;
}

/** The world's edges between the record types the relationship graph draws. */
export function worldEdges(campaign: Campaign): WorldEdge[] {
  const world = campaign as unknown as Record<string, unknown>;
  const records = new Map<HostType, Rec[]>(COLLECTION_TYPES.map(([key, type]) => [type, recordsOf(world[key])]));
  // An adventure's scenes are records of their own.
  const scenesOf = new Map<Rec, Rec[]>(records.get('adventure')!.map((adventure) => [adventure, recordsOf(adventure.scenes)]));
  records.set('scene', [...scenesOf.values()].flat());
  const ids = new Map<HostType, Set<string>>(RECORD_TYPES.map((type) => [type, new Set(records.get(type)!.map((r) => r.id))]));

  /** The type of the record `id` names: of `type`, or (null) the first type with a record of that id. */
  const resolve = (id: string, type: HostType | null): HostType | null =>
    type !== null ? (ids.get(type)!.has(id) ? type : null) : (RECORD_TYPES.find((t) => ids.get(t)!.has(id)) ?? null);

  const found = new Map<string, WorldEdge>();
  const add = (
    type: WorldEdgeType,
    source: string,
    sourceType: HostType | null,
    target: string,
    targetType: HostType | null,
    label: string | null = null,
  ) => {
    if (sourceType === null || targetType === null || !DRAWN.has(sourceType) || !DRAWN.has(targetType)) return;
    const key = JSON.stringify([source, type, target, label ?? '']);
    if (!found.has(key)) found.set(key, { source, target, type, label });
  };
  /** A reference out of `record` (its own id, of `ownType`) to a record of `refType` (null: any). */
  const out = (type: WorldEdgeType, record: Rec, ownType: HostType, ref: unknown, refType: HostType | null, label: string | null = null) => {
    if (isRef(ref)) add(type, record.id, ownType, ref, resolve(ref, refType), label);
  };
  /** A reference that points the edge at `record`: a mirror list, or a faction's leader. */
  const into = (type: WorldEdgeType, record: Rec, ownType: HostType, ref: unknown, refType: HostType) => {
    if (isRef(ref)) add(type, ref, resolve(ref, refType), record.id, ownType);
  };

  for (const npc of records.get('npc')!) {
    out('member_of', npc, 'npc', npc.factionId, 'faction');
    for (const relationship of listOf(npc.relationships)) {
      if (!isObject(relationship)) continue;
      const kind = relationship.relationType;
      out('related', npc, 'npc', relationship.targetId, null, isRef(kind) ? kind : null);
    }
  }
  for (const location of records.get('location')!) {
    out('within', location, 'location', location.parentLocationId, 'location');
    for (const child of listOf(location.subLocationIds)) into('within', location, 'location', child, 'location');
    out('controlled_by', location, 'location', location.controllingFactionId, 'faction');
    for (const connection of listOf(location.connections)) {
      if (isObject(connection)) out('connected_to', location, 'location', connection.targetLocationId, 'location');
    }
  }
  for (const faction of records.get('faction')!) {
    // The leader leads whatever faction they belong to, or none.
    into('leads', faction, 'faction', faction.leaderId, 'npc');
    for (const member of listOf(faction.memberIds)) into('member_of', faction, 'faction', member, 'npc');
    out('hq_at', faction, 'faction', faction.headquartersLocationId, 'location');
  }
  for (const article of records.get('article')!) {
    out('child_of', article, 'article', article.parentArticleId, 'article');
    for (const child of listOf(article.subArticleIds)) into('child_of', article, 'article', child, 'article');
    for (const ref of listOf(article.relatedEntityIds)) out('references', article, 'article', ref, null);
  }
  for (const [adventure, scenes] of scenesOf) {
    for (const scene of scenes) {
      add('contains', adventure.id, 'adventure', scene.id, 'scene');
      out('set_in', scene, 'scene', scene.locationId, 'location');
      for (const npc of listOf(scene.npcIds)) out('features', scene, 'scene', npc, 'npc');
    }
  }
  return [...found.values()];
}

/** What the graph writes on an edge: a relationship's own type, else its relation's hyphenated name. */
export const edgeLabel = (edge: WorldEdge): string => edge.label ?? WORLD_EDGE_LABELS[edge.type];

/**
 * One link per pair of records, whichever way their edges point: the graph draws no arrows, so
 * two edges between the same records would be one line under two labels. A link's label lists
 * its edges' labels once each, in the vocabulary's order, with " · " between them, except that a
 * `leads` edge stands for the `member_of` edge beside it: a leader who also belongs to the
 * faction they lead says "leads".
 */
export function graphLinks(edges: readonly WorldEdge[]): PairLink[] {
  const pairs = new Map<string, WorldEdge[]>();
  for (const edge of edges) {
    const key = JSON.stringify(edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source]);
    const pair = pairs.get(key);
    if (pair) pair.push(edge);
    else pairs.set(key, [edge]);
  }
  return [...pairs.values()].map((pair) => {
    const led = new Set(pair.filter((e) => e.type === 'leads').map((e) => JSON.stringify([e.source, e.target])));
    const shown = pair
      .filter((e) => !(e.type === 'member_of' && led.has(JSON.stringify([e.source, e.target]))))
      .sort((a, b) => ORDER.get(a.type)! - ORDER.get(b.type)!);
    const labels = [...new Set(shown.map(edgeLabel))];
    return { source: pair[0].source, target: pair[0].target, label: labels.join(' · ') };
  });
}
