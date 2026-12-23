import type { BatchAddData, Campaign, HistoryEntry, ItemHolderKind } from '../../types';
import { createDefaultScene } from '../../utils/entityUtils';
import { newId } from '../../utils/newId';
import { recordLinkResolver } from './sceneLinks';

/** Whether following `parentOf` from `start` comes back to `start`. */
function onCycle(start: string, parentOf: ReadonlyMap<string, string>): boolean {
  const seen = new Set<string>();
  let current = parentOf.get(start);
  while (current && !seen.has(current)) {
    if (current === start) return true;
    seen.add(current);
    current = parentOf.get(current);
  }
  return false;
}

type Batch = Pick<Campaign, 'npcs' | 'factions' | 'locations' | 'items' | 'adventures'>;

function rows<T extends object>(input?: readonly T[]): T[] {
  return Array.isArray(input) ? input.filter(row => row && typeof row === 'object' && !Array.isArray(row)) : [];
}

function text(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function history(input: HistoryEntry[] | undefined, campaign: Campaign | undefined): HistoryEntry[] {
  return rows(input).map(entry => {
    const targets = entry.referenceType === 'article' ? campaign?.articles
      : entry.referenceType === 'session' ? campaign?.sessionLogs : [];
    if (entry.referenceId && targets?.some(record => record?.id === entry.referenceId)) {
      return { ...entry, id: newId() };
    }
    return { id: newId(), summary: text(entry.summary), referenceType: 'manual' };
  });
}

/**
 * Run once to give a wizard draft editable IDs, then again on the GM's
 * selection to make campaign IDs. Resolve explicit references only. No
 * record in the source document, provider response or draft is modified.
 */
export function resolveBatchLinks(
  campaign: Campaign | undefined,
  data: BatchAddData,
  onUnresolved?: (message: string) => void,
): Batch {
  const draftIds = new Map<string, string | undefined>();
  function assign<T extends { id?: string }>(record: T) {
    const id = newId();
    const key = text(record.id).trim();
    if (key) draftIds.set(key, draftIds.has(key) ? undefined : id);
    return { ...record, id };
  }
  function named<T extends { id?: string; name: string }>(record: T) {
    return { ...assign(record), name: text(record.name) };
  }
  const npcs = rows(data.npcs).map(named);
  const locations = rows(data.locations).map(named);
  const factions = rows(data.factions).map(named);
  const items = rows(data.items).map(named);
  const adventures = rows(data.adventures).map(a => ({ ...assign(a), title: text(a.title) }));
  const roster = {
    plots: rows(campaign?.plots),
    articles: rows(campaign?.articles),
    secrets: rows(campaign?.secrets),
    playerCharacters: rows(campaign?.playerCharacters),
    npcs: [...rows(campaign?.npcs), ...npcs],
    locations: [...rows(campaign?.locations), ...locations],
    factions: [...rows(campaign?.factions), ...factions],
    items: [...rows(campaign?.items), ...items],
    adventures: [...rows(campaign?.adventures), ...adventures],
  };
  const { lookup, resolve, resolveMany, npc, place, mention, scene, pcs } = recordLinkResolver(roster, draftIds, onUnresolved);
  const faction = lookup(roster.factions);
  const person = lookup([...roster.npcs, ...pcs]);
  const holders = [
    { kind: 'npc', records: roster.npcs, lookup: npc },
    { kind: 'location', records: roster.locations, lookup: place },
    { kind: 'playerCharacter', records: pcs, lookup: lookup(pcs) },
  ] as const;
  const anyHolder = lookup([...roster.npcs, ...roster.locations, ...pcs]);
  const mentions = (owner: { id: string; name: string; mentionedEntityIds?: string[] }) => {
    const ids = resolveMany(owner.mentionedEntityIds, mention, `Check the mentions for ${owner.name}.`, owner.id);
    return ids.length ? ids : undefined;
  };

  // Only the forward choices are editable. Derive both mirrors from them
  // so that a later manual unlink cannot be undone by a stale inverse list.
  const linkedNpcs = npcs.map(n => ({
    ...n,
    factionId: resolve(faction, n.factionId, `Check the faction for ${n.name}.`),
    mentionedEntityIds: mentions(n),
    relationships: rows(n.relationships).flatMap(tie => {
      const targetId = resolve(person, tie.targetId, `Check the relationships for ${n.name}.`, n.id);
      return targetId ? [{
        id: newId(), targetId, relationType: text(tie.relationType), description: text(tie.description),
      }] : [];
    }),
    knowsPlayerHistory: [],
    history: history(n.history, campaign),
  }));
  const linkedFactions = factions.map(f => ({
    ...f,
    leaderId: resolve(npc, f.leaderId, `Check the leader of ${f.name}.`),
    headquartersLocationId: resolve(place, f.headquartersLocationId, `Check the headquarters of ${f.name}.`),
    memberIds: linkedNpcs.filter(n => n.factionId === f.id).map(n => n.id),
    mentionedEntityIds: mentions(f),
  }));
  const parents = new Map<string, string>();
  const linkedLocations = locations.map(l => {
    const label = `Check the parent location for ${l.name}.`;
    const parent = resolve(place, l.parentLocationId, label, l.id);
    if (parent) {
      parents.set(l.id, parent);
      if (onCycle(l.id, parents)) {
        parents.delete(l.id);
        onUnresolved?.(label);
      }
    }
    const of = resolve(npc, l.lair?.of, `Check whose lair is at ${l.name}.`);
    return {
      ...l,
      parentLocationId: parents.get(l.id),
      subLocationIds: [] as string[],
      controllingFactionId: resolve(faction, l.controllingFactionId, `Check who controls ${l.name}.`),
      lair: of || l.lair?.regionalEffects ? { ...l.lair, of } : undefined,
      mentionedEntityIds: mentions(l),
      connections: rows(l.connections).flatMap(route => {
        const targetLocationId = resolve(place, route.targetLocationId, `Check the routes from ${l.name}.`, l.id);
        return targetLocationId ? [{ id: newId(), targetLocationId, description: text(route.description) }] : [];
      }),
      pointsOfInterest: rows(l.pointsOfInterest),
      loot: rows(l.loot),
      history: history(l.history, campaign),
    };
  });
  const byId = new Map(linkedLocations.map(l => [l.id, l]));
  for (const [child, parent] of parents) byId.get(parent)?.subLocationIds.push(child);

  return {
    npcs: linkedNpcs,
    factions: linkedFactions,
    locations: linkedLocations,
    items: items.map(item => {
      const holder = holders.find(h => h.kind === item.holderKind);
      const find = item.holderKind ? holder?.lookup : anyHolder;
      const holderId = find?.(item.holderId);
      if (item.holderId && !holderId) onUnresolved?.(`Check who or what holds ${item.name}.`);
      const holderKind: ItemHolderKind | undefined = holderId
        ? holder?.kind ?? holders.find(h => h.records.some(record => record.id === holderId))?.kind : undefined;
      return { ...item, holderId, holderKind };
    }),
    adventures: adventures.map(a => ({
      ...a,
      scenes: rows(a.scenes).map(s => {
        const linked = scene(s);
        const encounter = s.encounter && {
          ...s.encounter,
          locationId: resolve(place, s.encounter.locationId, `Check the encounter location in “${s.title}”.`),
        };
        return { ...createDefaultScene(), ...linked, id: newId(), skillChecks: rows(linked.skillChecks), encounter };
      }),
    })),
  };
}
