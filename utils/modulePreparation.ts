/** Bringing a module from one campaign into another, with everything its scenes rely on. */
import type { Campaign, HistoryEntry, SessionLog } from '../types/index';

/** What a module can bring along, in the order the review lists it. */
export const PREPARATION_LABELS = {
  adventures: 'Module', sessionLogs: 'Planned session', npcs: 'NPC', locations: 'Place', factions: 'Faction',
  items: 'Item', plots: 'Plot', articles: 'Lore article', notes: 'Note', secrets: 'Lead or secret',
} as const;
export type PreparationKey = keyof typeof PREPARATION_LABELS;
const KEYS = Object.keys(PREPARATION_LABELS) as PreparationKey[];

export type ModulePreparation = Pick<Campaign, PreparationKey>;

/** Every string inside a value, object keys included: an id is a reference wherever it stands. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, entry]) => [key, ...strings(entry)]);
  return [];
}

function remapped<T>(value: T, ids: ReadonlyMap<string, string>): T {
  if (typeof value === 'string') return (ids.get(value) ?? value) as T;
  if (Array.isArray(value)) return value.map(entry => remapped(entry, ids)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [ids.get(key) ?? key, remapped(entry, ids)])) as T;
  }
  return value;
}

const outsidePlay = (history: HistoryEntry[] | undefined) => (history ?? []).filter(entry => entry.referenceType !== 'session');

/**
 * The campaign as it was prepared: nothing a table has played, and only the sessions still to come. Countdowns
 * restart and resolved plots reopen, because the group that gets this copy has done neither.
 */
export function asPrepared(source: Campaign): ModulePreparation {
  return {
    ...source,
    adventures: source.adventures.map(adventure => ({
      ...adventure, scenes: adventure.scenes.map(scene => ({ ...scene, status: 'planned' as const })),
    })),
    npcs: source.npcs.map(({ lifeStatus: _played, ...npc }) => ({ ...npc, knowsPlayerHistory: [], history: outsidePlay(npc.history) })),
    locations: source.locations.map(place => ({ ...place, history: outsidePlay(place.history) })),
    plots: (source.plots ?? []).map(plot => ({
      ...plot,
      status: plot.status === 'resolved' ? 'active' as const : plot.status,
      ...(plot.clock && { clock: { ...plot.clock, filled: 0 } }),
    })),
    sessionLogs: (source.sessionLogs ?? []).filter(log => log.status === 'planned').map(({ stage: _stage, ...log }: SessionLog) => log),
  };
}

/**
 * The chosen modules, their planned sessions, and what those name, step by step. Leads that point at any of it
 * come too. A record the destination already has is linked there instead of copied, and other groups' player
 * characters never come along.
 */
export function modulePreparation(source: Campaign, adventureIds: readonly string[], destination: Campaign): ModulePreparation {
  const prepared = asPrepared(source);
  const chosen = new Set(adventureIds);
  const owner = new Map<string, string>();
  const named = new Map<string, Set<string>>();
  for (const key of KEYS) {
    for (const record of prepared[key] ?? []) {
      owner.set(record.id, record.id);
      if ('scenes' in record) record.scenes.forEach(scene => owner.set(scene.id, record.id));
      named.set(record.id, new Set(strings(record)));
    }
  }
  const held = new Set(KEYS.flatMap(key => (destination[key] ?? []).map(record => record.id)));
  const wanted = new Set<string>();
  const queue = [...chosen, ...(prepared.sessionLogs ?? []).filter(log => log.adventureId && chosen.has(log.adventureId)).map(log => log.id)];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    const record = owner.get(id);
    if (!record || wanted.has(record) || (held.has(record) && !chosen.has(record))) continue;
    wanted.add(record);
    queue.push(...named.get(record)!);
    for (const lead of prepared.secrets ?? []) {
      if (lead.linkedEntityIds?.some(link => owner.get(link) === record)) queue.push(lead.id);
    }
  }
  return Object.fromEntries(
    KEYS.map(key => [key, (prepared[key] ?? []).filter(record => wanted.has(record.id))]),
  ) as unknown as ModulePreparation;
}

/** The same records under new ids, so a module can be brought in twice without two records sharing one id. */
export function withFreshIds(preparation: ModulePreparation): ModulePreparation {
  const ids = new Map<string, string>();
  for (const key of KEYS) {
    for (const record of preparation[key] ?? []) {
      ids.set(record.id, crypto.randomUUID());
      if ('scenes' in record) record.scenes.forEach(scene => ids.set(scene.id, crypto.randomUUID()));
    }
  }
  return remapped(preparation, ids);
}
