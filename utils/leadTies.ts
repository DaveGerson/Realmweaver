/**
 * The leads linked to a record, for the record's own page, and the leads a scene has through its place, its people or
 * its own tie. Open it when a person, place, faction, plot or item says nothing of a lead that names it.
 */

import type { Campaign, Scene } from '@/types/index';
import { nameOfRecord } from '@/utils/recordLabels';
import { readSecrets, type SecretView } from '@/utils/secretAdapter';
import { secretScope } from '@/utils/secretLinks';

/** What a lead with no title is called. */
export const UNTITLED_LEAD = 'an untitled lead';

/** Who knows a lead, in the words a search result and a quick card say it in. */
export function whoKnowsLead(view: SecretView, id: string): string {
  if (view.learned.includes(id)) return 'The party knows';
  const alone = view.heldBy[id]?.length ?? 0;
  if (alone === 0) return 'Not learned yet';
  return alone === 1 ? 'Known by one character' : `Known by ${alone} characters`;
}

/** A lead linked to a record, and whether the party has learned it. */
export interface LeadTie {
  id: string;
  title: string;
  learned: boolean;
}

/** The leads linked to a record, in the book's order. */
export function leadsNaming(campaign: Campaign | undefined, recordId: string, recordType: string): LeadTie[] {
  if (!campaign) return [];
  const learned = new Set(readSecrets(campaign).learned);
  const scope = secretScope(campaign);
  const keys = scope.refs(recordId, recordType);
  return (campaign.secrets ?? [])
    .filter(item => scope.selected(item.id).some(ref => keys.includes(ref)))
    .map((item) => ({ id: item.id, title: item.title || UNTITLED_LEAD, learned: learned.has(item.id) }));
}

/** The kinds of record a scene's `mentionedEntityIds` can hold besides a lead. */
const OTHER_KINDS = ['npc', 'location', 'faction', 'item', 'adventure', 'article', 'plot', 'player-character'];

/**
 * The leads the GM tied to a scene itself, by id. The tie is kept with the scene's mentions (`mentionedEntityIds`; in
 * the world graph the scene `mentions` the lead). An id another record shares names neither.
 */
export function leadsTiedTo(campaign: Campaign, scene: Pick<Scene, 'mentionedEntityIds'>): string[] {
  const held = new Set(scene.mentionedEntityIds);
  if (held.size === 0) return [];
  return readSecrets(campaign).items.map(({ id }) => id)
    .filter(id => held.has(id) && OTHER_KINDS.every(kind => nameOfRecord(campaign, kind, id) === null));
}

/** The scenes a lead is tied to, in the book's order. */
export function scenesHoldingLead(campaign: Campaign, leadId: string): Scene[] {
  return (campaign.adventures ?? []).flatMap(adventure => adventure.scenes ?? [])
    .filter(scene => scene.mentionedEntityIds?.includes(leadId) && leadsTiedTo(campaign, scene).includes(leadId));
}

/** A lead a scene has, and how. */
export interface SceneLead extends LeadTie {
  /** The scene's place and people the lead is linked to, by name. */
  through: string[];
  /** The GM tied it to the scene itself. */
  tied: boolean;
}

/** The leads a scene has, each once, in the book's order. It says nothing of whether anyone finds them there. */
export function leadsForScene(campaign: Campaign, scene: Pick<Scene, 'locationId' | 'npcIds' | 'mentionedEntityIds'>): SceneLead[] {
  const present = [
    ...(scene.locationId ? [{ id: scene.locationId, type: 'location' }] : []),
    ...(scene.npcIds ?? []).map(id => ({ id, type: 'npc' })),
  ];
  const through = new Map<string, string[]>();
  for (const { id, type } of present) {
    const name = nameOfRecord(campaign, type, id);
    if (!name) continue;
    for (const lead of leadsNaming(campaign, id, type)) through.set(lead.id, [...(through.get(lead.id) ?? []), name]);
  }
  const tied = new Set(leadsTiedTo(campaign, scene));
  const { items, learned } = readSecrets(campaign);
  return items.filter(({ id }) => through.has(id) || tied.has(id)).map(({ id, title }) => ({
    id, title: title || UNTITLED_LEAD, learned: learned.includes(id), through: through.get(id) ?? [], tied: tied.has(id),
  }));
}
