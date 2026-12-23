import { getMatchingEngine } from './engineRegistry';
import type { EntityCandidate, EntityMatch } from './matchingEngine';

/**
 * A match is safe to auto-apply only when it clears the confidence bar AND
 * names exactly one entity. Ambiguous names (two NPCs called "Marcus") are
 * never resolved by array order — the engine already scores them below the
 * default 0.9, and the explicit check keeps that true for any custom
 * `minConfidence` or engine.
 */
function isConfidentUnambiguous(m: EntityMatch, minConfidence: number): boolean {
  return m.confidence >= minConfidence && !m.ambiguous;
}

interface LinkableScene {
  id: string;
  npcIds: string[];
  locationId?: string;
  mentionedEntityIds?: string[];
  readAloudText?: string;
  gmNotes?: string;
}

interface LinkableNpc {
  id: string;
  name: string;
  factionId?: string;
  mentionedEntityIds?: string[];
  description?: string;
  backstory?: string;
}

interface LinkableFaction {
  id: string;
  name: string;
  aliases?: string[];
}

export function autoLinkScenes(
  scenes: LinkableScene[],
  npcs: Array<{ id: string; name: string; aliases?: string[] }>,
  locations: Array<{ id: string; name: string; aliases?: string[] }>,
  minConfidence = 0.9,
): { scenesUpdated: number; npcsAdded: number; locationsSet: number } {
  const engine = getMatchingEngine();

  const npcCandidates: EntityCandidate[] = npcs.map(n => ({
    id: n.id,
    name: n.name,
    type: 'npc',
    aliases: n.aliases,
  }));

  const locationCandidates: EntityCandidate[] = locations.map(l => ({
    id: l.id,
    name: l.name,
    type: 'location',
    aliases: l.aliases,
  }));

  let scenesUpdated = 0;
  let npcsAdded = 0;
  let locationsSet = 0;

  for (const scene of scenes) {
    const text = `${scene.readAloudText ?? ''} ${scene.gmNotes ?? ''}`;
    let sceneChanged = false;

    // A template may name an absent NPC or a different place on purpose. Filtering after matching
    // keeps a shared name registered as ambiguous.
    const references = new Set(scene.mentionedEntityIds);
    const canAdd = (match: EntityMatch) =>
      !references.has(match.entityId) && isConfidentUnambiguous(match, minConfidence);

    // NPC matching — add any matched NPC not already in npcIds
    const npcMatches = engine.findMatches(text, npcCandidates).filter(canAdd);
    for (const match of npcMatches) {
      if (!scene.npcIds.includes(match.entityId)) {
        scene.npcIds.push(match.entityId);
        npcsAdded++;
        sceneChanged = true;
      }
    }

    // Location matching — only set if locationId is empty
    if (!scene.locationId) {
      const locationMatches = engine.findMatches(text, locationCandidates).filter(canAdd);

      if (locationMatches.length > 0) {
        // Pick the match with the longest entity name (most specific)
        const best = locationMatches.reduce((prev, curr) =>
          curr.entityName.length > prev.entityName.length ? curr : prev,
        );
        scene.locationId = best.entityId;
        locationsSet++;
        sceneChanged = true;
      }
    }

    if (sceneChanged) scenesUpdated++;
  }

  return { scenesUpdated, npcsAdded, locationsSet };
}

/**
 * Records the factions an NPC's prose names as mentions. A name is a reference, not a membership:
 * an NPC written as hunting the Emerald Claw is not one of them. Membership comes only from
 * `factionId` / `memberIds`.
 */
export function linkFactionMentions(
  npcs: LinkableNpc[],
  factions: LinkableFaction[],
  minConfidence = 0.9,
): { npcsUpdated: number } {
  const engine = getMatchingEngine();

  const factionCandidates: EntityCandidate[] = factions.map(f => ({
    id: f.id,
    name: f.name,
    type: 'faction',
    aliases: f.aliases,
  }));

  let npcsUpdated = 0;

  for (const npc of npcs) {
    const mentioned = npc.mentionedEntityIds ?? [];
    const named = engine
      .findMatches(`${npc.description ?? ''} ${npc.backstory ?? ''}`, factionCandidates)
      .filter(m => isConfidentUnambiguous(m, minConfidence))
      .map(m => m.entityId)
      .filter(id => id !== npc.factionId && !mentioned.includes(id));
    if (named.length === 0) continue;
    npc.mentionedEntityIds = [...mentioned, ...new Set(named)];
    npcsUpdated++;
  }

  return { npcsUpdated };
}
