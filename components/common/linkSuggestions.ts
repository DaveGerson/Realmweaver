/**
 * What the link suggestion surfaces share: which name matches are sure enough to offer as a link, and the number a
 * repeated name carries. Open it when a name is wrongly offered, or two records with one name cannot be told apart.
 */
import { getMatchingEngine } from '@/services/linking/engineRegistry';
import { expandAmbiguousMatch } from '@/services/linking/matchingEngine';
import type { EntityCandidate, EntityMatch } from '@/services/linking/matchingEngine';

/**
 * The score (0 to 1) a match needs before it is offered as a link. An ordinary word that is also somebody's name
 * ("the villagers hope" with an NPC called Hope) scores below it.
 */
export const LINK_CONFIDENCE_THRESHOLD = 0.5;

/** One unlinked record named in the text, as `LinkSuggestionsPanel` lists it. */
export interface LinkSuggestion {
  entityId: string;
  entityType: string;
  displayName: string;
  actionLabel: string;
  /** Number of entities sharing the matched name; > 1 means ambiguous. */
  sharedNameCount: number;
}

/** What the record being edited already links to. */
export interface LinkedRecords {
  npcIds: readonly string[];
  locationId: string | null;
  factionId: string | null;
  mentionedIds: readonly string[];
}

type NamedRecord = Pick<EntityCandidate, 'id' | 'name' | 'type'>;

const nameKey = (name: string) => name.trim().toLowerCase();
const recordKey = (type: string, id: string) => `${type}:${id}`;

/**
 * Numbers the records that share a name ("Marcus #2") by their place in the whole candidate list, so adding or
 * dismissing one never renumbers the others.
 */
export function numberSharedNames(records: readonly NamedRecord[]): (match: EntityMatch) => string {
  const totals = new Map<string, number>();
  for (const { name } of records) totals.set(nameKey(name), (totals.get(nameKey(name)) ?? 0) + 1);
  const seen = new Map<string, number>();
  const labels = new Map<string, string>();
  for (const { id, name, type } of records) {
    const order = (seen.get(nameKey(name)) ?? 0) + 1;
    seen.set(nameKey(name), order);
    if (totals.get(nameKey(name))! > 1) labels.set(recordKey(type, id), `${name} #${order}`);
  }
  return match => labels.get(recordKey(match.entityType, match.entityId)) ?? match.entityName;
}

function getActionLabel(entityType: string): string {
  switch (entityType) {
    case 'npc':      return 'Add NPC';
    case 'location': return 'Set Location';
    case 'faction':  return 'Link Faction';
    default:         return 'Link';
  }
}

function linkedKeys({ npcIds, locationId, factionId }: LinkedRecords): Set<string> {
  const keys = new Set(npcIds.map(id => recordKey('npc', id)));
  if (locationId) keys.add(recordKey('location', locationId));
  if (factionId) keys.add(recordKey('faction', factionId));
  return keys;
}

/**
 * The records named in `text` that are neither linked nor dismissed. A shared name (two NPCs both called "Marcus")
 * gives one suggestion per record, so the GM picks rather than array order.
 */
export function findLinkSuggestions(
  text: string,
  candidates: EntityCandidate[],
  linked: LinkedRecords,
  dismissedIds: ReadonlySet<string>,
): LinkSuggestion[] {
  if (!text.trim() || candidates.length === 0) return [];
  const alreadyLinked = linkedKeys(linked);
  const skippedIds = new Set([...linked.mentionedIds, ...dismissedIds]);
  const labelOf = numberSharedNames(candidates);
  const suggestions: LinkSuggestion[] = [];
  for (const match of getMatchingEngine().findMatches(text, candidates).flatMap(expandAmbiguousMatch)) {
    if (match.confidence < LINK_CONFIDENCE_THRESHOLD || skippedIds.has(match.entityId)) continue;
    if (alreadyLinked.has(recordKey(match.entityType, match.entityId))) continue;
    skippedIds.add(match.entityId);
    suggestions.push({
      entityId: match.entityId,
      entityType: match.entityType,
      displayName: labelOf(match),
      actionLabel: getActionLabel(match.entityType),
      sharedNameCount: match.ambiguous ? (match.candidates?.length ?? 2) : 1,
    });
  }
  return suggestions;
}
