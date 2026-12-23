
/**
 * services/contextBuilder.ts
 *
 * Tiered, token-budget-aware campaign context builder.
 *
 * Replaces the flat, ad-hoc `buildCampaignContext` helper in entityUtils.ts with a
 * structured approach that:
 *   - Always includes the most important context (Tier 1)
 *   - Adds richer contextual data when budget permits (Tier 2)
 *   - Fills remaining budget with world-overview data (Tier 3)
 *
 * Token budget is estimated as `text.length / 4` (one token ≈ 4 chars, a reasonable
 * rough approximation for English prose).
 *
 * Variant behaviour:
 *   'generation'  — Emphasises world consistency: all entity names, setting, relationships
 *   'coach'       — Emphasises current session: active scene, combat, recent events first
 *   'chat'        — Balanced: entity names + current context in equal measure
 *
 * Reveal state (derived from the `Secret` shape, the same in every variant): one Tier-2
 * section lists the unrevealed secrets linked to what is in scope right now (active scene +
 * its NPCs/location, the Stage, the focus entity, the editor selection); another lists every
 * revealed secret campaign-wide as established party knowledge, scene-relevant ones first.
 */

import type { Campaign } from '../types/Campaign';
import type { Combatant } from '../types/Encounter';
import type { NPC } from '../types/NPC';
import type { Scene } from '../types/Scene';
import type { SessionLog } from '../types/SessionLog';
import type { Secret } from '../types/Secret';
import { hpNotOnFile } from '../utils/plannedFight';
import { normalizePlotClock } from '../utils/plotClock';
import { sceneMentionTargets } from './linking/sceneLinks';
import { readPartyKnowledge } from '@/utils/partyKnowledge';

// ---------------------------------------------------------------------------
// Reveal-state section headers
// ---------------------------------------------------------------------------

const UNREVEALED_SECRETS_HEADER =
  'Unrevealed Secrets (the party has not discovered these yet; keep them out of anything players will hear or read):';
const PARTY_KNOWLEDGE_HEADER = 'Established Party Knowledge (revealed secrets):';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type ContextVariant = 'generation' | 'coach' | 'chat';

export interface ContextOptions {
  variant: ContextVariant;
  campaign: Campaign;
  /** ID of the scene currently being played (from campaign.activeSceneId) */
  activeSceneId?: string;
  /** ID of the live session (from campaign.activeSessionId) */
  activeSessionId?: string;
  /**
   * Soft upper bound on context length expressed in estimated tokens.
   * Defaults to 4000 tokens (≈16 000 characters).
   */
  maxTokenEstimate?: number;
  /**
   * Entity ID that is the subject of the current generation request.
   * When set, Tier 2 will include full details for this entity so the AI
   * can maintain continuity with an already-existing record.
   */
  focusEntityId?: string;
  /**
   * For scene drafts: put each roster record's id in the context so the draft can name its cast and
   * place exactly, optionally with the plot or adventure the scene is drafted from. It does not
   * widen which secrets are in scope.
   */
  sceneLinks?: 'roster' | { type: 'plot' | 'adventure'; id: string };
  /**
   * Entity type corresponding to focusEntityId (e.g. 'npc', 'location').
   * Used to locate the entity in the campaign data.
   */
  focusEntityType?: string;
  /**
   * Currently selected entities in the editor UI. When provided, a
   * "CURRENT USER FOCUS" section is appended to the context so the AI
   * knows what the DM is actively looking at. Used by the DM Coach.
   */
  focusSelection?: {
    selectedNpcId?: string | null;
    selectedLocationId?: string | null;
    selectedSceneId?: string | null;
    selectedAdventureId?: string | null;
  };
}

function npcsInScene(campaign: Campaign, scene: Scene): NPC[] {
  return scene.npcIds
    .map(id => campaign.npcs.find(n => n.id === id))
    .filter((n): n is NPC => n !== undefined);
}

function authoringSource({ variant, sceneLinks }: ContextOptions) {
  return variant === 'generation' || variant === 'chat' ? sceneLinks : undefined;
}

function prepId(record: { id: string }): string {
  return ` [id=${JSON.stringify(record.id)}]`;
}

// Bare references may collide across collections. A mention never selects
// an arbitrary owner, and a missing target contributes no model-visible ID.
function prepReferences(
  campaign: Campaign, variant: ContextVariant, mentionedIds?: string[], relatedIds?: string[],
): string[] {
  const related = new Set(relatedIds);
  const targets = sceneMentionTargets(campaign, [...mentionedIds ?? [], ...related]);
  return targets.flatMap(record => {
    if (record.type === 'secret' && variant !== 'generation') return [];
    const kind = record.type === 'secret' ? 'secret' : record.type;
    const role = related.has(record.id) ? 'Related' : 'Mention only';
    return [`  ${role}: ${kind} — ${record.name}${prepId(record)}`];
  });
}

function preparedSceneLines(campaign: Campaign, variant: ContextVariant, scene?: Scene): string[] {
  if (!scene) return [];
  const links = [`  Last prepared scene: ${scene.title}`];
  const place = campaign.locations.find(l => l.id === scene.locationId);
  if (place) links.push(`  Setting: ${place.name}${prepId(place)}`);
  for (const npc of npcsInScene(campaign, scene)) links.push(`  Cast: ${npc.name}${prepId(npc)}`);
  return links.concat(prepReferences(campaign, variant, scene.mentionedEntityIds));
}

// The source can be a dormant storyline or an adventure beyond the roster
// cutoff. Keep its explicit roles separate from live attendance.
function appendSceneSource(
  campaign: Campaign, selected: ContextOptions['sceneLinks'], variant: ContextVariant,
  add: (text: string) => boolean, addList: (heading: string, lines: string[]) => boolean,
) {
  if (!selected || selected === 'roster') return;
  const source = selected.type === 'plot'
    ? campaign.plots?.find(p => p.id === selected.id)
    : campaign.adventures.find(a => a.id === selected.id);
  if (!source) return;
  const heading = 'scenes' in source
    ? `Selected adventure: ${source.title}${prepId(source)}`
    : `Selected plot: ${source.title} [${source.status}]${prepId(source)}`;
  const links = 'scenes' in source
    ? preparedSceneLines(campaign, variant, source.scenes.at(-1))
    : prepReferences(campaign, variant, source.mentionedEntityIds, source.relatedEntityIds);
  if (links.length) addList(heading, links);
  else add(heading);
}

/**
 * Build a context string for use in AI prompts, respecting a token budget.
 * The caller should pass this as the `campaignContext` argument to any
 * `geminiService.*` function.
 */
export function buildCampaignContext(options: ContextOptions): string {
  const {
    variant,
    campaign,
    activeSceneId,
    activeSessionId,
    maxTokenEstimate = 4000,
    focusEntityId,
    focusEntityType,
    focusSelection,
  } = options;

  const maxChars = maxTokenEstimate * 4; // 1 token ≈ 4 chars
  const sections: string[] = [];
  let usedChars = 0;

  // -------------------------------------------------------------------------
  // Budget-aware helpers
  // -------------------------------------------------------------------------

  /** True if there is still meaningful budget left (>= 100 chars = ~25 tokens). */
  const hasBudget = () => usedChars < maxChars - 100;

  /**
   * Add a section if it fits within the remaining budget.
   * Returns true if it was added, false if it was skipped.
   */
  const tryAdd = (text: string): boolean => {
    if (!text.trim()) return false;
    if (usedChars + text.length > maxChars) return false;
    sections.push(text);
    usedChars += text.length + 1; // +1 for the newline separator
    return true;
  };

  /**
   * Add a list section (header + one entry per line) by filling entries one
   * at a time until the remaining budget is exhausted, rather than dropping
   * the whole section when the full list doesn't fit (finding #15). Once the
   * budget runs out, appends an "…and N more" marker (if it fits) so callers
   * know the list was truncated instead of silently missing entries.
   *
   * `cap`, when provided, additionally bounds THIS call to at most `cap`
   * characters beyond the current `usedChars` — a fair per-section share of
   * the remaining budget (see `nextTier3Quota` below), so a single roster
   * filling greedily to the byte can no longer starve every Tier-3 section
   * that follows it. Falls back to the full remaining budget when omitted.
   *
   * Note: this checks against the effective limit directly on every entry
   * rather than `hasBudget()`, since `hasBudget()`'s ~100-char slack would
   * either stop short of the true limit or (worse) let one entry overshoot it.
   *
   * E3 fix: when the whole list does NOT fit whole, entries are filled only
   * up to `limit` minus the worst-case marker length, reserved up front —
   * otherwise a greedy fill can land exactly on `limit` with zero bytes left
   * for the very marker that announces the cut (observed with 40
   * fixed-length secret entries against a small budget: 8 entries filled to
   * the last byte, no "…and 32 more"). When the full list DOES fit, no
   * reservation applies and every entry is included with no marker.
   */
  const tryAddList = (header: string, entries: string[], cap?: number): boolean => {
    if (entries.length === 0) return false;

    const limit = cap !== undefined ? Math.min(maxChars, usedChars + cap) : maxChars;

    // Fast path: the whole list fits with no truncation — no marker needed.
    const wholeText = [header, ...entries].join('\n');
    if (usedChars + wholeText.length <= limit) {
      sections.push(wholeText);
      usedChars += wholeText.length + 1;
      return true;
    }

    // Truncated path: reserve room for the largest possible "…and N more"
    // marker before filling entries, so a genuine cut is always announced.
    const maxMarkerLen = `  …and ${entries.length} more`.length;
    const reservedLimit = limit - maxMarkerLen - 1; // -1 for the marker's joining newline

    const lines: string[] = [header];
    let runningLen = header.length;
    let addedCount = 0;

    for (const entry of entries) {
      const newLen = runningLen + 1 + entry.length; // +1 for the joining newline
      if (usedChars + newLen > reservedLimit) break;
      lines.push(entry);
      runningLen = newLen;
      addedCount++;
    }

    if (addedCount === 0) {
      // The section's quota was too small for even one full entry. Emit a
      // header + "…and N more" marker (if it fits) rather than dropping the
      // whole section silently — a truncated-to-zero roster still tells the
      // model the entity type exists, which a fully-absent section does not.
      const marker = `  …and ${entries.length} more`;
      const zeroLen = header.length + 1 + marker.length;
      if (usedChars + zeroLen <= limit) {
        const text = `${header}\n${marker}`;
        sections.push(text);
        usedChars += text.length + 1;
        return true;
      }
      return false;
    }

    const remaining = entries.length - addedCount;
    if (remaining > 0) {
      const marker = `  …and ${remaining} more`;
      const newLen = runningLen + 1 + marker.length;
      if (usedChars + newLen <= limit) {
        lines.push(marker);
        runningLen = newLen;
      }
    }

    const text = lines.join('\n');
    sections.push(text);
    usedChars += text.length + 1; // +1 for the newline separator between sections
    return true;
  };

  /**
   * Add a single-line "Header: value, value, …" section, truncating to as
   * many comma-joined values as fit within budget instead of dropping the
   * whole joined string when it doesn't fit whole (finding #15's sibling
   * defect on Lore Articles / Adventures / Notable Items / Player Characters
   * / the coach variant's NPC & Location name lists — these were still
   * whole-string `tryAdd` calls). Appends "…and N more" when truncated, and
   * — like `tryAddList` — still emits a marker rather than nothing at all
   * when the quota is too small for even one value.
   *
   * `cap` behaves identically to `tryAddList`'s per-section budget share.
   */
  const tryAddJoined = (header: string, values: string[], cap?: number): boolean => {
    if (values.length === 0) return false;

    const limit = cap !== undefined ? Math.min(maxChars, usedChars + cap) : maxChars;

    let text = '';
    let addedCount = 0;
    for (const v of values) {
      const candidate = addedCount === 0 ? `${header} ${v}` : `${text}, ${v}`;
      if (usedChars + candidate.length > limit) break;
      text = candidate;
      addedCount++;
    }

    if (addedCount === 0) {
      const marker = `${header} …and ${values.length} more`;
      if (usedChars + marker.length <= limit) {
        sections.push(marker);
        usedChars += marker.length + 1;
        return true;
      }
      return false;
    }

    const remaining = values.length - addedCount;
    if (remaining > 0) {
      const withMarker = `${text} …and ${remaining} more`;
      if (usedChars + withMarker.length <= limit) {
        text = withMarker;
      }
    }

    sections.push(text);
    usedChars += text.length + 1;
    return true;
  };

  /** Truncate a string to at most `limit` characters, appending '…' if cut. */
  const trunc = (s: string, limit: number): string => {
    if (!s) return '';
    return s.length <= limit ? s : s.slice(0, limit - 1) + '…';
  };

  /** Return the first N sentences of a string (splitting on '. '). */
  const firstSentences = (s: string, n: number): string => {
    if (!s) return '';
    const parts = s.split(/\. /);
    return parts.slice(0, n).join('. ').trim();
  };

  // Record ids go in the context only when the draft has to name records by them.
  const linkSource = authoringSource(options);
  const identity = (record: { id: string }) => linkSource ? prepId(record) : '';

  /**
   * Render one secret as `  - [<category>] <title>: <content>` (content
   * truncated to 160 chars; the `: <content>` half dropped when content is
   * empty). Used by both reveal-state sections. `Secret.notes` is DM
   * bookkeeping, not campaign content, so it is not read here.
   */
  const secretEntry = (s: Secret): string => {
    const content = trunc(s.content, 160);
    return content ? `  - [${s.category}] ${s.title}: ${content}` : `  - [${s.category}] ${s.title}`;
  };

  // -------------------------------------------------------------------------
  // Lookup helpers
  // -------------------------------------------------------------------------

  const findActiveSession = (): SessionLog | undefined => {
    if (!activeSessionId) return undefined;
    return campaign.sessionLogs?.find(sl => sl.id === activeSessionId);
  };

  const findActiveScene = (): Scene | undefined => {
    if (!activeSceneId) return undefined;
    for (const adv of campaign.adventures) {
      const scene = adv.scenes.find(s => s.id === activeSceneId);
      if (scene) return scene;
    }
    return undefined;
  };

  /** Find the entity referenced by focusEntityId/focusEntityType. */
  const findFocusEntity = (): string | null => {
    if (!focusEntityId || !focusEntityType) return null;

    switch (focusEntityType) {
      case 'npc': {
        const npc = campaign.npcs.find(n => n.id === focusEntityId);
        if (!npc) return null;
        const lines: string[] = [
          `Focus NPC — ${npc.name}`,
          npc.description ? `  Description: ${trunc(npc.description, 200)}` : '',
          npc.traits ? `  Traits: ${trunc(npc.traits, 150)}` : '',
          npc.motivations ? `  Motivations: ${trunc(npc.motivations, 150)}` : '',
          npc.backstory ? `  Backstory: ${trunc(npc.backstory, 200)}` : '',
          npc.factionId
            ? `  Faction: ${campaign.factions.find(f => f.id === npc.factionId)?.name ?? npc.factionId}`
            : '',
        ];
        return lines.filter(Boolean).join('\n');
      }
      case 'location': {
        const loc = campaign.locations.find(l => l.id === focusEntityId);
        if (!loc) return null;
        return [
          `Focus Location — ${loc.name}`,
          loc.description ? `  Description: ${trunc(loc.description, 300)}` : '',
          loc.secrets ? `  Secrets: ${trunc(loc.secrets, 150)}` : '',
        ].filter(Boolean).join('\n');
      }
      case 'faction': {
        const fac = campaign.factions.find(f => f.id === focusEntityId);
        if (!fac) return null;
        return [
          `Focus Faction — ${fac.name}`,
          fac.description ? `  Description: ${trunc(fac.description, 200)}` : '',
          fac.goals ? `  Goals: ${trunc(fac.goals, 150)}` : '',
        ].filter(Boolean).join('\n');
      }
      case 'item': {
        const item = campaign.items.find(i => i.id === focusEntityId);
        if (!item) return null;
        return [
          `Focus Item — ${item.name}`,
          item.description ? `  Description: ${trunc(item.description, 200)}` : '',
          item.properties ? `  Properties: ${trunc(item.properties, 150)}` : '',
        ].filter(Boolean).join('\n');
      }
      default:
        return null;
    }
  };

  // =========================================================================
  // TIER 1 — Always included (~1000 tokens)
  // Campaign identity, active session recap, active scene summary.
  // =========================================================================

  // --- Campaign identity ---
  const settingText = trunc(campaign.setting, 500);
  const identityLines: string[] = [
    `Campaign: ${campaign.title}`,
    `Setting: ${settingText}`,
  ];
  if (campaign.settingType === 'official' && campaign.officialSetting) {
    identityLines.push(`Official Setting: ${campaign.officialSetting}`);
  }
  tryAdd(identityLines.join('\n'));

  // --- Style profile (Tier 1 — always included when present) ---
  if (campaign.styleProfile && campaign.styleProfile.trim()) {
    tryAdd(`WRITING STYLE: Generate content matching this DM's voice: ${campaign.styleProfile.trim()}`);
  }

  // --- Active session recap ---
  const activeSession = findActiveSession();
  if (activeSession && hasBudget()) {
    const recapLines: string[] = [`Active Session: ${activeSession.title}`];
    if (activeSession.prepNotes) {
      recapLines.push(`  Prep Notes: ${trunc(activeSession.prepNotes, 300)}`);
    }
    if (activeSession.runningNotes) {
      recapLines.push(`  Running Notes: ${trunc(activeSession.runningNotes, 200)}`);
    }
    tryAdd(recapLines.join('\n'));
  }

  // --- Active scene summary ---
  const activeScene = findActiveScene();
  if (activeScene && hasBudget()) {
    const sceneLines: string[] = [
      `Active Scene: ${activeScene.title} (${activeScene.type})`,
    ];
    if (activeScene.readAloudText) {
      sceneLines.push(`  Read-Aloud: ${firstSentences(activeScene.readAloudText, 1)}`);
    }
    if (activeScene.gmNotes) {
      sceneLines.push(`  GM Notes: ${firstSentences(activeScene.gmNotes, 1)}`);
    }
    tryAdd(sceneLines.join('\n'));
  }

  // --- On stage now (unstructured play: the session's live Stage) ---
  // The Stage is the DM's live statement of where the party is and who is
  // with them, independent of any prepped scene — a freeform session has
  // nothing else.
  const stage = activeSession?.stage;
  const stageLocation = stage?.locationId
    ? campaign.locations.find(l => l.id === stage.locationId)
    : undefined;
  const stageNpcs: NPC[] = (stage?.npcIds ?? [])
    .map(id => campaign.npcs.find(n => n.id === id))
    .filter((n): n is NPC => n !== undefined);
  const stagePlace = stageLocation?.name ?? stage?.place?.trim();
  if (stage && (stagePlace || stageNpcs.length > 0 || stage.focus?.trim()) && hasBudget()) {
    const stageLines: string[] = ['On Stage Now:'];
    if (stagePlace) stageLines.push(`  Place: ${stagePlace}`);
    if (stageNpcs.length > 0) stageLines.push(`  Present: ${stageNpcs.map(n => n.name).join(', ')}`);
    if (stage.focus?.trim()) stageLines.push(`  Happening: ${trunc(stage.focus.trim(), 200)}`);
    if (stageLines.length > 1) tryAdd(stageLines.join('\n'));
  }

  // =========================================================================
  // TIER 2 — Contextual (~2000 tokens)
  // Scene participants, active location, plot threads, focus entity.
  // For 'coach': also include active encounter if combat is running.
  // =========================================================================

  // --- Combat encounter (coach variant, high priority) ---
  if (variant === 'coach' && campaign.activeEncounter && hasBudget()) {
    const enc = campaign.activeEncounter;
    const standing = enc.combatants.filter(c => c.hp > 0 || hpNotOnFile(c));
    const health = (c: Combatant) => (hpNotOnFile(c) ? 'HP not on file' : `HP ${c.hp}/${c.maxHp}`);
    const combatLines: string[] = [
      `Active Combat — Round ${enc.round}`,
      `  Combatants: ${standing.map(c => `${c.name} (${health(c)})`).join(', ')}`,
    ];
    tryAdd(combatLines.join('\n'));
  }

  // --- NPCs present in active scene (the scene's cast ∪ the Stage's cast) ---
  if ((activeScene || stageNpcs.length > 0) && hasBudget()) {
    const sceneNpcs: NPC[] = [];
    const seenNpcIds = new Set<string>();
    for (const npc of [...(activeScene ? npcsInScene(campaign, activeScene) : []), ...stageNpcs]) {
      if (seenNpcIds.has(npc.id)) continue;
      seenNpcIds.add(npc.id);
      sceneNpcs.push(npc);
    }
    if (sceneNpcs.length > 0) {
      const sceneNpcIds = new Set(sceneNpcs.map(n => n.id));
      const npcLines = sceneNpcs.map(n => {
        const parts: string[] = [n.name];
        if (n.traits) parts.push(trunc(n.traits, 80));
        if (n.motivations) parts.push(trunc(n.motivations, 80));
        const faction = n.factionId ? campaign.factions.find(f => f.id === n.factionId) : undefined;
        if (faction) parts.push(`[${faction.name}]`);
        return `  - ${parts.join(' | ')}`;
      });
      tryAdd(['NPCs in Scene:', ...npcLines].join('\n'));

      // Inter-NPC relationship lines (coach variant: helps AI generate aware dialogue/narration)
      if (variant === 'coach' && hasBudget()) {
        const relLines: string[] = [];
        for (const npc of sceneNpcs) {
          for (const rel of npc.relationships ?? []) {
            if (!sceneNpcIds.has(rel.targetId)) continue;
            const targetName = campaign.npcs.find(n => n.id === rel.targetId)?.name ?? rel.targetId;
            relLines.push(`  - ${npc.name} ${rel.relationType} ${targetName}`);
          }
        }
        if (relLines.length > 0) {
          tryAdd(['NPC Relationships in Scene:', ...relLines].join('\n'));
        }
      }
    }
  }

  // --- Active scene location (the Stage's place, when set, already covered it above) ---
  if (!stageLocation && activeScene?.locationId && hasBudget()) {
    const loc = campaign.locations.find(l => l.id === activeScene.locationId);
    if (loc) {
      tryAdd([
        `Scene Location: ${loc.name}`,
        `  ${trunc(firstSentences(loc.description, 2), 300)}`,
      ].join('\n'));
    }
  }

  appendSceneSource(campaign, linkSource, variant, tryAdd, tryAddList);

  // --- Active plot threads (max 5) ---
  if (campaign.plots && campaign.plots.length > 0 && hasBudget()) {
    const activePlots = campaign.plots
      .filter(p => p.status === 'active')
      .slice(0, 5);
    if (activePlots.length > 0) {
      // Pressure (unstructured play): a plot's countdown and its own move when
      // ignored are exactly what an improvising GM wants the AI to know.
      const plotLines = activePlots.map(p => {
        const clock = normalizePlotClock(p.clock);
        const clockText = clock ? ` [clock ${clock.filled}/${clock.segments}${clock.filled >= clock.segments ? ' — run out' : ''}]` : '';
        const ifIgnored = p.ifIgnored?.trim() ? ` — if ignored: ${trunc(p.ifIgnored.trim(), 80)}` : '';
        return `  - ${p.title} [${p.status}]${clockText}${p.description ? ': ' + trunc(p.description, 80) : ''}${ifIgnored}${identity(p)}`;
      });
      tryAdd(['Active Plot Threads:', ...plotLines].join('\n'));
    }
  }

  // --- Focus entity full details ---
  if (focusEntityId && focusEntityType && hasBudget()) {
    const focusText = findFocusEntity();
    if (focusText) tryAdd(focusText);
  }

  // --- Reveal state (Tier 2 — before the Tier-3 rosters) ---
  const allSecrets = campaign.secrets ?? [];

  if (allSecrets.length > 0) {
    const { learned, provenance, heldBy } = readPartyKnowledge(campaign);
    const nameOf = new Map((campaign.playerCharacters ?? []).map(pc => [pc.id, pc.characterSocial?.characterName || 'an unnamed character']));
    // The "scene relevance set": the active scene's own id, its NPCs and its
    // location, plus the current focus entity and any non-null id the editor
    // selection (DM Coach) is pointing at. Empty when none of those are set.
    const relevantIds = new Set<string>();
    if (activeScene) {
      relevantIds.add(activeScene.id);
      activeScene.npcIds.forEach(id => relevantIds.add(id));
      if (activeScene.locationId) relevantIds.add(activeScene.locationId);
    }
    // The Stage's place and cast are in scope right now too.
    stageNpcs.forEach(n => relevantIds.add(n.id));
    if (stageLocation) relevantIds.add(stageLocation.id);
    if (focusEntityId) relevantIds.add(focusEntityId);
    if (focusSelection) {
      const { selectedNpcId, selectedLocationId, selectedSceneId, selectedAdventureId } = focusSelection;
      [selectedNpcId, selectedLocationId, selectedSceneId, selectedAdventureId].forEach(id => {
        if (id) relevantIds.add(id);
      });
    }

    const isSceneRelevant = (s: Secret) => (s.linkedEntityIds ?? []).some(id => relevantIds.has(id));

    // Each reveal-state section gets a share of the context budget. A large
    // in-scope unrevealed list must leave room for party knowledge and rosters.
    if (hasBudget()) {
      const unrevealedInScope = allSecrets.filter(s => !learned.has(s.id) && isSceneRelevant(s));
      if (unrevealedInScope.length > 0) {
        tryAddList(UNREVEALED_SECRETS_HEADER, unrevealedInScope.map(s => {
          const holders = (heldBy[s.id] ?? []).map(({ characterId, where }) => `${nameOf.get(characterId)} ${where}`);
          return `${secretEntry(s)}${holders.length > 0 ? ` (learned by ${holders.join('; by ')} alone)` : ''}`;
        }), Math.floor(maxChars / 4));
      }
    }

    // Established party knowledge — every revealed secret campaign-wide,
    // scene-relevant ones first. It grows all campaign long and Realm Chat
    // rebuilds it on every message, so it gets a quarter of the budget and an
    // "…and N more" marker rather than crowding out the Tier-3 rosters.
    if (hasBudget()) {
      const revealed = allSecrets.filter(s => learned.has(s.id));
      if (revealed.length > 0) {
        const inScene = revealed.filter(isSceneRelevant);
        const elsewhere = revealed.filter(s => !isSceneRelevant(s));
        tryAddList(PARTY_KNOWLEDGE_HEADER, [...inScene, ...elsewhere].map(s => `${secretEntry(s)} (${provenance[s.id]})`), Math.floor(maxChars / 4));
      }
    }
  }

  // =========================================================================
  // TIER 3 — On demand (fills remaining budget)
  // Entity overview lists; added one collection at a time until budget runs out.
  // For 'coach' variant, skip the broad world lists — they are less useful
  // when the DM needs fast in-session assistance.
  // =========================================================================

  // Fair per-section budget share for Tier 3 (finding #15 follow-up): a
  // single roster (e.g. 200 NPCs) filling `tryAddList`/`tryAddJoined`
  // greedily to within a byte of `maxChars` used to starve every Tier-3
  // section that came after it — NPCs would be full while Locations,
  // Factions, Lore Articles, Adventures and Items vanished with no marker.
  // `nextTier3Quota` hands out `remaining budget / sections not yet
  // attempted` before each section, counting only sections that actually
  // have data to show (so campaigns with, say, no Factions don't rob a
  // slice from Items). A section that uses less than its quota leaves the
  // surplus for the next one; a section that fills its quota still leaves
  // every later roster a fair, non-zero shot at appearing (truncated, with
  // an "…and N more" marker) rather than being silently dropped whole.
  const hasNpcs = campaign.npcs.length > 0;
  const hasLocations = campaign.locations.length > 0;
  const hasFactions = campaign.factions.length > 0;
  const hasArticles = campaign.articles.length > 0;
  const hasAdventures = campaign.adventures.length > 0;
  const hasItems = campaign.items.length > 0;
  const hasPlayerCharacters = !!campaign.playerCharacters && campaign.playerCharacters.length > 0;

  let tier3SectionsLeft = variant !== 'coach'
    ? [hasNpcs, hasLocations, hasFactions, hasArticles, hasAdventures, hasItems, hasPlayerCharacters].filter(Boolean).length
    : [hasNpcs, hasLocations].filter(Boolean).length;

  const nextTier3Quota = (): number => {
    const remainingBudget = Math.max(0, maxChars - usedChars);
    const quota = tier3SectionsLeft > 0 ? Math.floor(remainingBudget / tier3SectionsLeft) : remainingBudget;
    tier3SectionsLeft = Math.max(0, tier3SectionsLeft - 1);
    return quota;
  };

  if (variant !== 'coach') {
    // NPC overview
    if (hasNpcs && hasBudget()) {
      const npcOverview = campaign.npcs.map(n => {
        const oneLiner = n.description ? trunc(firstSentences(n.description, 1), 80) : '';
        return `  - ${n.name}${oneLiner ? ': ' + oneLiner : ''}${identity(n)}`;
      });
      tryAddList('NPCs:', npcOverview, nextTier3Quota());
    }

    // Location overview
    if (hasLocations && hasBudget()) {
      const locOverview = campaign.locations.map(l => {
        const oneLiner = l.description ? trunc(firstSentences(l.description, 1), 80) : '';
        return `  - ${l.name}${oneLiner ? ': ' + oneLiner : ''}${identity(l)}`;
      });
      tryAddList('Locations:', locOverview, nextTier3Quota());
    }

    // Faction overview
    if (hasFactions && hasBudget()) {
      const facOverview = campaign.factions.map(f => {
        const goal = f.goals ? trunc(f.goals, 80) : '';
        return `  - ${f.name}${goal ? ': ' + goal : ''}${identity(f)}`;
      });
      tryAddList('Factions:', facOverview, nextTier3Quota());
    }

    // Lore article titles
    if (hasArticles && hasBudget()) {
      tryAddJoined('Lore Articles:', campaign.articles.map(a => a.title + identity(a)), nextTier3Quota());
    }

    // Adventure titles
    if (hasAdventures && hasBudget()) {
      tryAddJoined('Adventures:', campaign.adventures.map(a => a.title + identity(a)), nextTier3Quota());
    }

    // Item names
    if (hasItems && hasBudget()) {
      tryAddJoined('Notable Items:', campaign.items.map(i => i.name + identity(i)), nextTier3Quota());
    }

    // Player characters — with what each PLAYER has said they want more of
    // (Table Pulse: `playerFlags`), so generation can lean toward the table's
    // actual appetites. These are the players' own statements, so they are
    // fine in every variant that shows this roster.
    if (hasPlayerCharacters && hasBudget()) {
      const pcNames = campaign.playerCharacters!.map(pc => {
        const name = (pc.characterSocial?.characterName ?? '?') + identity(pc);
        const wants = (pc.playerFlags ?? []).map(f => f.trim()).filter(Boolean);
        return wants.length > 0 ? `${name} (player wants more of: ${trunc(wants.join('; '), 120)})` : name;
      });
      tryAddJoined('Player Characters:', pcNames, nextTier3Quota());
    }
  } else {
    // Coach variant: still include NPC names for quick reference but skip full overviews
    if (hasNpcs && hasBudget()) {
      tryAddJoined('Campaign NPCs:', campaign.npcs.map(n => n.name), nextTier3Quota());
    }
    if (hasLocations && hasBudget()) {
      tryAddJoined('Campaign Locations:', campaign.locations.map(l => l.name), nextTier3Quota());
    }
  }

  // --- Focus entity history (if entity has version history, append at the end) ---
  if (focusEntityId && focusEntityType && hasBudget()) {
    let historyEntries: Array<{ summary: string }> = [];

    if (focusEntityType === 'npc') {
      const npc = campaign.npcs.find(n => n.id === focusEntityId);
      historyEntries = npc?.history ?? [];
    } else if (focusEntityType === 'location') {
      const loc = campaign.locations.find(l => l.id === focusEntityId);
      historyEntries = loc?.history ?? [];
    }

    if (historyEntries.length > 0) {
      const histLines = historyEntries
        .slice(-5) // Most recent 5 entries
        .map(e => `  - ${trunc(e.summary, 100)}`);
      tryAdd(['Focus Entity History (recent):', ...histLines].join('\n'));
    }
  }

  // --- Current user focus (editor selection) ---
  if (focusSelection && hasBudget()) {
    const { selectedNpcId: focusNpcId, selectedLocationId: focusLocId, selectedSceneId: focusSceneId, selectedAdventureId: focusAdvId } = focusSelection;

    let selectionContext = '';

    if (focusSceneId && focusAdvId) {
      const focusAdv = campaign.adventures.find(a => a.id === focusAdvId);
      const focusScene = focusAdv?.scenes.find(s => s.id === focusSceneId);
      if (focusScene && focusAdv && focusScene.id !== activeSceneId) {
        selectionContext += `USER IS VIEWING SCENE: "${focusScene.title}" (Adventure: ${focusAdv.title})\n`;
        if (focusScene.gmNotes) selectionContext += `Notes: ${trunc(focusScene.gmNotes, 200)}\n`;
      }
    } else if (focusLocId) {
      const focusLoc = campaign.locations.find(l => l.id === focusLocId);
      if (focusLoc) {
        selectionContext += `USER IS VIEWING LOCATION: "${focusLoc.name}"\n`;
        if (focusLoc.description) selectionContext += `Desc: ${trunc(firstSentences(focusLoc.description, 1), 200)}\n`;
      }
    } else if (focusNpcId) {
      const focusNpc = campaign.npcs.find(n => n.id === focusNpcId);
      if (focusNpc) {
        selectionContext += `USER IS VIEWING NPC: "${focusNpc.name}"\n`;
        if (focusNpc.traits) selectionContext += `Traits: ${trunc(focusNpc.traits, 150)}\n`;
      }
    }

    if (selectionContext) {
      tryAdd(`--- CURRENT USER FOCUS ---\n${selectionContext}`);
    }
  }

  return sections.join('\n');
}
