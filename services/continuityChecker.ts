
// services/continuityChecker.ts
// Rule-based continuity checker — pure function, no side effects, no API calls.

import type { Campaign } from '@/types/Campaign';
import { normalizePlotClock } from '@/utils/plotClock';
import { readSecrets } from '@/utils/secretAdapter';
import { plotMark } from '@/utils/sessionPlots';

export type IssueSeverity = 'error' | 'warning' | 'info';

export interface ContinuityIssue {
  id: string;
  severity: IssueSeverity;
  title: string;
  description: string;
  entityIds: string[];    // Related entity IDs for navigation / EntityLink
  entityTypes: string[];  // Corresponding entity types (parallel array to entityIds)
  ruleId: string;         // Which rule produced this issue
  suggestedFix?: string;  // Human-readable fix suggestion
}

/** The same for the same problem from one check to the next. A problem that changes is a new one. */
export const issueKey = ({ ruleId, title, entityIds, description }: ContinuityIssue): string =>
  JSON.stringify([ruleId, title, [...entityIds].sort(), description]);

// ─── Helpers ──────────────────────────────────────────────────────────────────

type MakeId = (ruleId: string) => string;

// ─── Rule 1: Broken References (error) ───────────────────────────────────────

/** The id of every record a link may name. */
function recordIds(campaign: Campaign): Set<string> {
  const named = [
    campaign.npcs, campaign.locations, campaign.factions, campaign.items, campaign.articles, campaign.adventures,
    campaign.adventures.flatMap(a => a.scenes ?? []), campaign.plots, campaign.sessionLogs, campaign.playerCharacters,
    campaign.notes, campaign.secrets,
  ];
  return new Set(named.flatMap(records => (records ?? []).map(record => record.id)));
}

/** Note.madeRecordIds → the records an import made from the kept text. */
function checkMadeRecords(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const known = recordIds(campaign);
  return (campaign.notes ?? []).flatMap(note => {
    const missing = (note.madeRecordIds ?? []).filter(id => !known.has(id)).length;
    return missing === 0 ? [] : [{
      id: makeId('broken-ref'),
      severity: 'info' as const,
      ruleId: 'broken-ref',
      title: 'Note names a missing record',
      description: `"${note.title}" lists ${missing} ${missing === 1 ? 'record' : 'records'} made from it that no longer ${missing === 1 ? 'exists' : 'exist'}.`,
      entityIds: [note.id],
      entityTypes: ['note'],
      suggestedFix: 'Open the note and clear the missing records under "Made from this text".',
    }];
  });
}

function checkBrokenReferences(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  const npcIds = new Set(campaign.npcs.map(n => n.id));
  const locationIds = new Set(campaign.locations.map(l => l.id));
  const factionIds = new Set(campaign.factions.map(f => f.id));

  // NPC.factionId → Faction
  for (const npc of campaign.npcs) {
    if (npc.factionId && !factionIds.has(npc.factionId)) {
      issues.push({
        id: makeId('broken-ref'),
        severity: 'error',
        ruleId: 'broken-ref',
        title: 'NPC references missing faction',
        description: `"${npc.name}" belongs to a faction (ID: ${npc.factionId.slice(0, 8)}…) that no longer exists.`,
        entityIds: [npc.id],
        entityTypes: ['npc'],
        suggestedFix: 'Open the NPC editor and reassign or clear the faction field.',
      });
    }
  }

  // Faction.leaderId → NPC
  for (const faction of campaign.factions) {
    if (faction.leaderId && !npcIds.has(faction.leaderId)) {
      issues.push({
        id: makeId('broken-ref'),
        severity: 'error',
        ruleId: 'broken-ref',
        title: 'Faction has a missing leader',
        description: `"${faction.name}" lists a leader (ID: ${faction.leaderId.slice(0, 8)}…) that no longer exists.`,
        entityIds: [faction.id],
        entityTypes: ['faction'],
        suggestedFix: 'Open the faction editor and clear or reassign the leader.',
      });
    }
  }

  // Faction.headquartersLocationId → Location
  for (const faction of campaign.factions) {
    if (faction.headquartersLocationId && !locationIds.has(faction.headquartersLocationId)) {
      issues.push({
        id: makeId('broken-ref'),
        severity: 'error',
        ruleId: 'broken-ref',
        title: 'Faction headquarters location is missing',
        description: `"${faction.name}" has a headquarters (ID: ${faction.headquartersLocationId.slice(0, 8)}…) that no longer exists.`,
        entityIds: [faction.id],
        entityTypes: ['faction'],
        suggestedFix: 'Open the faction editor and clear or reassign the headquarters location.',
      });
    }
  }

  // Scene.locationId → Location  /  Scene.npcIds → NPCs
  for (const adventure of campaign.adventures) {
    for (const scene of adventure.scenes) {
      if (scene.locationId && !locationIds.has(scene.locationId)) {
        issues.push({
          id: makeId('broken-ref'),
          severity: 'error',
          ruleId: 'broken-ref',
          title: 'Scene references missing location',
          description: `Scene "${scene.title}" in adventure "${adventure.title}" references a location (ID: ${scene.locationId.slice(0, 8)}…) that no longer exists.`,
          entityIds: [adventure.id],
          entityTypes: ['adventure'],
          suggestedFix: 'Open the scene editor and clear or reassign the location.',
        });
      }

      for (const npcId of scene.npcIds) {
        if (!npcIds.has(npcId)) {
          issues.push({
            id: makeId('broken-ref'),
            severity: 'error',
            ruleId: 'broken-ref',
            title: 'Scene references missing NPC',
            description: `Scene "${scene.title}" in adventure "${adventure.title}" references an NPC (ID: ${npcId.slice(0, 8)}…) that no longer exists.`,
            entityIds: [adventure.id],
            entityTypes: ['adventure'],
            suggestedFix: 'Open the scene editor and remove the deleted NPC.',
          });
        }
      }
    }
  }

  // Item.holderId → the collection `holderKind` names
  const holderIds = { npc: npcIds, location: locationIds, playerCharacter: new Set((campaign.playerCharacters ?? []).map(pc => pc.id)) };
  for (const item of campaign.items) {
    if (item.holderId && !(item.holderKind && holderIds[item.holderKind].has(item.holderId))) {
      issues.push({
        id: makeId('broken-ref'),
        severity: 'error',
        ruleId: 'broken-ref',
        title: 'Item has a missing holder',
        description: `"${item.name}" is recorded with a holder (ID: ${item.holderId.slice(0, 8)}…) that no longer exists.`,
        entityIds: [item.id],
        entityTypes: ['item'],
      });
    }
  }

  // Location.lair.of → NPC
  for (const location of campaign.locations) {
    if (location.lair?.of && !npcIds.has(location.lair.of)) {
      issues.push({
        id: makeId('broken-ref'),
        severity: 'error',
        ruleId: 'broken-ref',
        title: 'Lair belongs to a missing NPC',
        description: `"${location.name}" is recorded as the lair of an NPC (ID: ${location.lair.of.slice(0, 8)}…) that no longer exists.`,
        entityIds: [location.id],
        entityTypes: ['location'],
      });
    }
  }

  // Article.relatedEntityIds — validate against all known entities. The field's
  // documented contract is "any entity" (backlinkUtils surfaces these links on
  // adventures, plots, session logs, PCs, notes and secrets too), so every
  // entity collection must count as valid or a legitimate reference gets
  // flagged as broken.
  const allEntityIds = recordIds(campaign);
  for (const article of campaign.articles) {
    for (const refId of article.relatedEntityIds ?? []) {
      if (!allEntityIds.has(refId)) {
        issues.push({
          id: makeId('broken-ref'),
          severity: 'error',
          ruleId: 'broken-ref',
          title: 'Article has a broken entity link',
          description: `Article "${article.title}" references an entity (ID: ${refId.slice(0, 8)}…) that no longer exists.`,
          entityIds: [article.id],
          entityTypes: ['article'],
          suggestedFix: 'Open the article editor and remove the stale entity reference.',
        });
      }
    }
  }

  // Location.controllingFactionId → Faction
  for (const location of campaign.locations) {
    if (location.controllingFactionId && !factionIds.has(location.controllingFactionId)) {
      issues.push({
        id: makeId('broken-ref'),
        severity: 'error',
        ruleId: 'broken-ref',
        title: 'Location has a missing controlling faction',
        description: `"${location.name}" references a controlling faction (ID: ${location.controllingFactionId.slice(0, 8)}…) that no longer exists.`,
        entityIds: [location.id],
        entityTypes: ['location'],
        suggestedFix: 'Open the location editor and clear or reassign the controlling faction.',
      });
    }
  }

  // Secret.revealsSecretId → Secret (E1 mystery edge, the fifth stop of the
  // N-place integrity contract in semantic-model.html §7). The field targets
  // a SECRET specifically — an id that resolves against some other entity
  // collection (e.g. an NPC) is still broken — and it is validated wherever
  // it appears, whatever the holder's own category.
  const secretIds = new Set((campaign.secrets ?? []).map(s => s.id));
  for (const secret of campaign.secrets ?? []) {
    if (secret.revealsSecretId && !secretIds.has(secret.revealsSecretId)) {
      issues.push({
        id: makeId('broken-ref'),
        severity: 'error',
        ruleId: 'broken-ref',
        title: 'Secret points at a missing revelation',
        description: `"${secret.title}" points at a secret (ID: ${secret.revealsSecretId.slice(0, 8)}…) that no longer exists.`,
        entityIds: [secret.id],
        entityTypes: ['secret'],
        suggestedFix: 'Open Leads & Lore and clear or reassign "Supports revelation" on this entry.',
      });
    }
  }

  return issues;
}

// ─── Rule 2: Circular Location Hierarchy (error) ─────────────────────────────

function checkCircularLocationHierarchy(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  const parentMap = new Map<string, string>();
  const locationsById = new Map(campaign.locations.map(loc => [loc.id, loc]));

  for (const loc of campaign.locations) {
    if (loc.parentLocationId) {
      parentMap.set(loc.id, loc.parentLocationId);
    }
  }

  // Every location that walks into the same cycle would otherwise report its
  // own copy of the issue, so we key de-duplication on the cycle's actual
  // membership (a canonical, order-independent key) rather than on whichever
  // location happened to start the walk.
  const reportedCycles = new Set<string>();

  for (const loc of campaign.locations) {
    // Walk up the parent chain; if we visit the same node twice, it's a cycle.
    const path: string[] = [];
    const pathIndex = new Map<string, number>();
    let currentId: string | undefined = loc.id;
    while (currentId) {
      if (pathIndex.has(currentId)) {
        const cycleNodes = path.slice(pathIndex.get(currentId)!);
        const cycleKey = [...cycleNodes].sort().join('|');
        if (!reportedCycles.has(cycleKey)) {
          reportedCycles.add(cycleKey);
          const cycleNames = cycleNodes.map(id => locationsById.get(id)?.name ?? id);
          issues.push({
            id: makeId('circular-location'),
            severity: 'error',
            ruleId: 'circular-location',
            title: 'Circular location hierarchy detected',
            description: `"${cycleNames.join('" → "')}" form a parent-child location cycle. This can cause infinite loops in the UI.`,
            entityIds: cycleNodes,
            entityTypes: cycleNodes.map(() => 'location'),
            suggestedFix: 'Remove one of the parent assignments to break the cycle.',
          });
        }
        break;
      }
      pathIndex.set(currentId, path.length);
      path.push(currentId);
      currentId = parentMap.get(currentId);
    }
  }

  return issues;
}

// ─── Rule 3: Orphaned Entities (info) ────────────────────────────────────────

function checkOrphanedEntities(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  // --- Orphaned NPCs ---
  // Referenced by: faction memberIds, scene npcIds, NPC relationships, article relatedEntityIds
  const referencedNpcIds = new Set<string>();

  for (const faction of campaign.factions) {
    for (const id of faction.memberIds) referencedNpcIds.add(id);
    if (faction.leaderId) referencedNpcIds.add(faction.leaderId);
  }
  for (const adventure of campaign.adventures) {
    for (const scene of adventure.scenes) {
      for (const id of scene.npcIds) referencedNpcIds.add(id);
    }
  }
  for (const npc of campaign.npcs) {
    for (const rel of npc.relationships) referencedNpcIds.add(rel.targetId);
    if (npc.factionId) referencedNpcIds.add(npc.id); // has a faction → referenced
  }
  for (const article of campaign.articles) {
    for (const id of article.relatedEntityIds ?? []) referencedNpcIds.add(id);
  }

  for (const npc of campaign.npcs) {
    if (!referencedNpcIds.has(npc.id) && !npc.factionId) {
      issues.push({
        id: makeId('orphan'),
        severity: 'info',
        ruleId: 'orphan',
        title: 'Orphaned NPC',
        description: `"${npc.name}" is not referenced by any faction, scene, article, or relationship.`,
        entityIds: [npc.id],
        entityTypes: ['npc'],
        suggestedFix: 'Link this NPC to a faction, add them to a scene, or create a relationship.',
      });
    }
  }

  // --- Orphaned Locations ---
  const referencedLocationIds = new Set<string>();

  for (const location of campaign.locations) {
    if (location.parentLocationId) referencedLocationIds.add(location.id); // has parent → referenced
    for (const subId of location.subLocationIds) referencedLocationIds.add(subId);
    for (const conn of location.connections ?? []) referencedLocationIds.add(conn.targetLocationId);
  }
  for (const adventure of campaign.adventures) {
    for (const scene of adventure.scenes) {
      if (scene.locationId) referencedLocationIds.add(scene.locationId);
    }
  }
  for (const faction of campaign.factions) {
    if (faction.headquartersLocationId) referencedLocationIds.add(faction.headquartersLocationId);
  }
  for (const article of campaign.articles) {
    for (const id of article.relatedEntityIds ?? []) referencedLocationIds.add(id);
  }

  for (const location of campaign.locations) {
    if (!referencedLocationIds.has(location.id)) {
      issues.push({
        id: makeId('orphan'),
        severity: 'info',
        ruleId: 'orphan',
        title: 'Orphaned location',
        description: `"${location.name}" is not referenced by any scene, faction headquarters, connection, or parent/child hierarchy.`,
        entityIds: [location.id],
        entityTypes: ['location'],
        suggestedFix: 'Link this location to a scene, set it as a faction headquarters, or add connections to other locations.',
      });
    }
  }

  // Orphaned-item detection is intentionally omitted: nothing in types/ can
  // reference an Item other than an Article's relatedEntityIds (LootItem has
  // no item id and Scene.rewards is free text), so the rule was 100% noise
  // for any campaign without lore articles and its suggested fix ("assign it
  // as scene loot") described an action the app cannot perform. See finding
  // #97 in the wp-c-ai-services ship-readiness plan.

  return issues;
}

// ─── Rule 4: Empty Factions (warning) ────────────────────────────────────────

function checkEmptyFactions(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  for (const faction of campaign.factions) {
    const hasMembers =
      faction.memberIds.length > 0 ||
      campaign.npcs.some(n => n.factionId === faction.id);

    if (!hasMembers) {
      issues.push({
        id: makeId('empty-faction'),
        severity: 'warning',
        ruleId: 'empty-faction',
        title: 'Faction has no members',
        description: `"${faction.name}" has no NPCs assigned to it. Factions without members feel hollow to players.`,
        entityIds: [faction.id],
        entityTypes: ['faction'],
        suggestedFix: 'Create or assign at least one NPC to this faction.',
      });
    }
  }

  return issues;
}

// ─── Rule 5: Dormant Active Plots (warning) ───────────────────────────────────

function checkDormantPlots(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  const activePlots = (campaign.plots ?? []).filter(p => p.status === 'active');
  if (activePlots.length === 0) return issues;

  // Collect the 3 most recent completed session logs (by sessionDate)
  const completedLogs = (campaign.sessionLogs ?? [])
    .filter(s => s.status === 'completed')
    .sort((a, b) => new Date(b.sessionDate).getTime() - new Date(a.sessionDate).getTime())
    .slice(0, 3);

  for (const plot of activePlots) {
    if (!completedLogs.some(log => plotMark(log, plot.id) === 'advanced')) {
      issues.push({
        id: makeId('dormant-plot'),
        severity: 'warning',
        ruleId: 'dormant-plot',
        title: 'Active plot not advanced recently',
        description: `Plot "${plot.title}" is marked active but was not advanced in the last 3 completed sessions.`,
        entityIds: [plot.id],
        entityTypes: ['plot'],
        suggestedFix: 'Either advance this plot in an upcoming session, or mark it as dormant if it\'s on hold.',
      });
    }
  }

  return issues;
}

// ─── Rule 6: Scenes Without Content (info) ───────────────────────────────────

function checkScenesWithoutContent(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  for (const adventure of campaign.adventures) {
    for (const scene of adventure.scenes) {
      const isEmpty =
        (!scene.readAloudText || scene.readAloudText.trim() === '') &&
        (!scene.gmNotes || scene.gmNotes.trim() === '');

      if (isEmpty) {
        issues.push({
          id: makeId('empty-scene'),
          severity: 'info',
          ruleId: 'empty-scene',
          title: 'Scene has no content',
          description: `Scene "${scene.title}" in adventure "${adventure.title}" has no read-aloud text or GM notes.`,
          entityIds: [adventure.id],
          entityTypes: ['adventure'],
          suggestedFix: 'Add read-aloud text or GM notes to make this scene playable.',
        });
      }
    }
  }

  return issues;
}

// ─── Rule 7: Adventures Without Scenes (info) ────────────────────────────────

function checkAdventuresWithoutScenes(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  for (const adventure of campaign.adventures) {
    if (adventure.scenes.length === 0) {
      issues.push({
        id: makeId('empty-adventure'),
        severity: 'info',
        ruleId: 'empty-adventure',
        title: 'Adventure has no scenes',
        description: `"${adventure.title}" contains no scenes. It cannot be run at the table without at least one scene.`,
        entityIds: [adventure.id],
        entityTypes: ['adventure'],
        suggestedFix: 'Generate or create at least one scene for this adventure.',
      });
    }
  }

  return issues;
}

// ─── Rule 8: Duplicate Entity Names (warning) ─────────────────────────────────

function checkDuplicateNames(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  function findDuplicates<T extends { id: string; name: string }>(
    entities: T[],
    entityType: string,
    label: string
  ): ContinuityIssue[] {
    const nameMap = new Map<string, T[]>();
    for (const entity of entities) {
      const key = entity.name.toLowerCase().trim();
      if (!nameMap.has(key)) nameMap.set(key, []);
      nameMap.get(key)!.push(entity);
    }

    const dupeIssues: ContinuityIssue[] = [];
    for (const [, group] of nameMap) {
      if (group.length > 1) {
        dupeIssues.push({
          id: makeId('duplicate-name'),
          severity: 'warning',
          ruleId: 'duplicate-name',
          title: `Duplicate ${label} name`,
          description: `${group.length} ${label.toLowerCase()}s share the name "${group[0].name}". This can confuse players and cause tracking errors.`,
          entityIds: group.map(e => e.id),
          entityTypes: group.map(() => entityType),
          suggestedFix: `Rename one of the "${group[0].name}" ${label.toLowerCase()}s to make it distinct.`,
        });
      }
    }
    return dupeIssues;
  }

  issues.push(...findDuplicates(campaign.npcs, 'npc', 'NPC'));
  issues.push(...findDuplicates(campaign.locations, 'location', 'Location'));
  issues.push(...findDuplicates(campaign.factions, 'faction', 'Faction'));
  issues.push(...findDuplicates(campaign.items, 'item', 'Item'));

  return issues;
}

// ─── Rule 9: Mystery Edges (E1/E2) ────────────────────────────────────────────

/**
 * Four gentle notes over the `Secret.revealsSecretId` mystery-edge ontology and
 * its Three-Clue Rule (`cluesNeeded` per answer). All four are `info`: advice for
 * the GM, who may bring any lead into play in any way, so none counts toward the
 * header's red number and none claims a lead can never reach the party.
 *
 * Shared definitions, identical to `utils/backlinkUtils.ts`'s inbound-clue
 * sweep and `SecretsTracker`'s inbound-clue badge:
 *   - "revelation" = a secret with `category === 'revelation'`.
 *   - "inbound clue of S" = any secret whose `revealsSecretId === S.id`,
 *     whatever its own category. A self-reference never counts.
 *   - unrevealed = no `discovery` entry in a Session Log tags it (`utils/partyKnowledge.ts`).
 *   - the three-clue threshold of a revelation R is `R.cluesNeeded ?? 3`.
 *
 * Silent on a campaign with no `secrets` array, an empty one, or a secret
 * that is already revealed. `three-clue` and `revelation-without-revealed-
 * clues` additionally require actual use of the new fields (`isVital` /
 * `revealsSecretId`) to fire at all. `unreachable-revelation` and
 * `undeliverable-secret`, though, key off fields that predate this stage
 * (`category`, `linkedEntityIds`): an old save's unrevealed
 * revelation with no inbound clue, or an unrevealed secret with no
 * `linkedEntityIds`, reports one of these on first open even though the GM
 * never touched a new field. A lead kept with no link is a normal way to prep; the
 * note only says where things stand.
 */
function checkMysteryEdges(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  const secrets = campaign.secrets ?? [];
  if (secrets.length === 0) return issues;

  // Inbound-clue counts, computed once: any secret whose revealsSecretId
  // points at another secret counts toward THAT secret's inbound total,
  // never its own (a self-reference is excluded here, at the source).
  const inboundCounts = new Map<string, number>();
  for (const s of secrets) {
    if (s.revealsSecretId && s.revealsSecretId !== s.id) {
      inboundCounts.set(s.revealsSecretId, (inboundCounts.get(s.revealsSecretId) ?? 0) + 1);
    }
  }
  const inboundCountOf = (id: string): number => inboundCounts.get(id) ?? 0;
  const learned = new Set(readSecrets(campaign).learned);

  for (const secret of secrets) {
    const unrevealed = !learned.has(secret.id);
    const isRevelation = secret.category === 'revelation';
    const inbound = inboundCountOf(secret.id);

    if (isRevelation && unrevealed) {
      if (inbound === 0) {
        // unreachable-revelation (info): no clue points at this answer yet, vital
        // or not. The GM can still bring it in another way.
        issues.push({
          id: makeId('unreachable-revelation'),
          severity: 'info',
          ruleId: 'unreachable-revelation',
          title: 'An answer no clue points at yet',
          description: `"${secret.title}": No clue points at this answer yet.`,
          entityIds: [secret.id],
          entityTypes: ['secret'],
          suggestedFix: 'If you want a way in, open Leads & Lore and set "Supports revelation" to this answer on a clue.',
        });
      } else if (secret.isVital) {
        // three-clue (info) — zero inbound is deliberately excluded above
        // so this note and the unreachable one never both speak of the
        // same answer.
        const threshold = secret.cluesNeeded ?? 3;
        if (inbound < threshold) {
          issues.push({
            id: makeId('three-clue'),
            severity: 'info',
            ruleId: 'three-clue',
            title: 'A vital answer could use another clue',
            description: `"${secret.title}": You planned ${threshold} clues for this vital answer; it has ${inbound}.`,
            entityIds: [secret.id],
            entityTypes: ['secret'],
            suggestedFix: 'If you want more ways in, point another clue at it with "Supports revelation", or lower the number of clues.',
          });
        }
      }
    }

    if (isRevelation && !unrevealed && inbound > 0) {
      // revelation-without-revealed-clues (info) — the party learned it some
      // other way; worth a glance, never an error.
      const anyClueRevealed = secrets.some(
        s => s.id !== secret.id && s.revealsSecretId === secret.id && learned.has(s.id)
      );
      if (!anyClueRevealed) {
        issues.push({
          id: makeId('revelation-without-revealed-clues'),
          severity: 'info',
          ruleId: 'revelation-without-revealed-clues',
          title: 'A learned answer whose clues are not recorded',
          description: `"${secret.title}" is learned; none of its clues is recorded as learned. The party may have worked it out another way.`,
          entityIds: [secret.id],
          entityTypes: ['secret'],
          suggestedFix: 'Nothing to do; if the party did learn one of its clues, record it with "Party learned this".',
        });
      }
    }

    if (unrevealed) {
      // undeliverable-secret (info) — any category. May co-fire with
      // unreachable-revelation on the same brand-new answer: different notes
      // (no link in the world vs. no clue structure). A lead with no link drops
      // into any scene.
      const linked = secret.linkedEntityIds ?? [];
      if (linked.length === 0 && inbound === 0) {
        issues.push({
          id: makeId('undeliverable-secret'),
          severity: 'info',
          ruleId: 'undeliverable-secret',
          title: 'A lead with no links yet',
          description: `"${secret.title}": Nothing links to this lead yet; it can still come up in any scene.`,
          entityIds: [secret.id],
          entityTypes: ['secret'],
          suggestedFix: 'Link it to an NPC, location, item or plot if you want it tied to somewhere in particular.',
        });
      }
    }
  }

  return issues;
}

// ─── Rule 10: Expired Plot Clocks (info) ─────────────────────────────────────
//
// A plot's countdown clock (types/Plot.ts `PlotClock`, unstructured play) is
// the DM's own promise that the world moves when the party looks away. When
// every segment is filled and the plot is still active, the promised move is
// due — an `info` nudge, never an error: the clock is optional and a DM who
// never sets one is never told about it.

function checkExpiredClocks(campaign: Campaign, makeId: MakeId): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];

  for (const plot of campaign.plots ?? []) {
    if (plot.status !== 'active') continue;
    const clock = normalizePlotClock(plot.clock);
    if (!clock || clock.filled < clock.segments) continue;
    const move = plot.ifIgnored?.trim();
    issues.push({
      id: makeId('clock-expired'),
      severity: 'info',
      ruleId: 'clock-expired',
      title: 'A plot clock has run out',
      description: move
        ? `The clock on "${plot.title}" is full (${clock.filled}/${clock.segments}). Its move is due: ${move}`
        : `The clock on "${plot.title}" is full (${clock.filled}/${clock.segments}) and the plot is still active.`,
      entityIds: [plot.id],
      entityTypes: ['plot'],
      suggestedFix: move
        ? 'Make the move at the table, then reset the clock or resolve the plot.'
        : 'Decide what the world does now — write it as the plot\'s "if ignored" move, then reset the clock or resolve the plot.',
    });
  }

  return issues;
}

// ─── Main entry point ─────────────────────────────────────────────────────────

/**
 * Run all continuity rules against the campaign and return a flat list of issues.
 * Pure function — reads campaign data only, makes no changes.
 *
 * The ID counter is local to each call (Fix A-4) so concurrent invocations
 * cannot produce duplicate IDs.
 */
export function checkContinuity(campaign: Campaign): ContinuityIssue[] {
  let counter = 0;
  const makeId: MakeId = (ruleId: string) => `${ruleId}-${++counter}`;

  return [
    ...checkBrokenReferences(campaign, makeId),
    ...checkMadeRecords(campaign, makeId),
    ...checkCircularLocationHierarchy(campaign, makeId),
    ...checkOrphanedEntities(campaign, makeId),
    ...checkEmptyFactions(campaign, makeId),
    ...checkDormantPlots(campaign, makeId),
    ...checkScenesWithoutContent(campaign, makeId),
    ...checkAdventuresWithoutScenes(campaign, makeId),
    ...checkDuplicateNames(campaign, makeId),
    ...checkMysteryEdges(campaign, makeId),
    ...checkExpiredClocks(campaign, makeId),
  ];
}
