/**
 * Cross-campaign Character Core collection & Character Fork helpers.
 *
 * Keeps durable narrative identity (`CharacterCore`) portable across campaigns while
 * creating an isolated `CharacterFork` + deep-cloned `PlayerCharacter` sheet per table.
 */

import type { Campaign } from '@/types/Campaign';
import type { CharacterCore, CharacterFork } from '@/types/index';
import type { PlayerCharacter } from '@/types/PlayerCharacter';
import {
  createCharacterFork,
  extractCharacterCoreFromPc,
} from '@/utils/characterCore';
import { identityOnly } from './build5e/systemConversion';
import { isNativeSystem } from './nativeSheet';
import { safePortraitUrl } from './portraitUrl';
import { newId } from '@/utils/newId';

export interface PortableCharacterEntry {
  core: CharacterCore;
  sourceCampaignId: string;
  sourceCampaignTitle: string;
  sourcePc: PlayerCharacter;
}

export interface ForkPortableCharacterOptions {
  campaignId: string;
  gameSystemId?: string;
  tableId?: string;
  newPcId?: string;
  notes?: string;
  nowIso?: string;
}

function appendCampaignCores(
  camp: Campaign,
  entries: PortableCharacterEntry[],
): void {
  // A campaign branch preserves the original PC id, but the sheets can diverge.
  const seenPcIds = new Set<string>();
  const pcs = Array.isArray(camp.playerCharacters) ? camp.playerCharacters : [];
  const sourceCampaignTitle = (camp.title || '').trim() || 'Untitled campaign';
  for (const pc of pcs) {
    if (!pc || typeof pc.id !== 'string' || !pc.id.trim()) continue;
    const core = extractCharacterCoreFromPc(pc);
    if (!core.name.trim()) continue;
    if (seenPcIds.has(pc.id)) continue;
    seenPcIds.add(pc.id);
    entries.push({
      core,
      sourceCampaignId: camp.id,
      sourceCampaignTitle,
      sourcePc: pc,
    });
  }
}

/**
 * Collect one entry per exact record in each loaded campaign, keeping all versions of a hero
 * (excluding `excludeCampaignId` and skipping unnamed or malformed PCs).
 */
export function collectPortableCharacters(
  campaigns: readonly Campaign[] | null | undefined,
  excludeCampaignId?: string,
): PortableCharacterEntry[] {
  if (!Array.isArray(campaigns)) return [];
  const entries: PortableCharacterEntry[] = [];

  for (const camp of campaigns) {
    if (!camp || (excludeCampaignId && camp.id === excludeCampaignId)) continue;
    appendCampaignCores(camp, entries);
  }

  return entries;
}

/**
 * Fork a portable `CharacterCore` entry into a target campaign without mutating
 * the source `PlayerCharacter` sheet.
 */
export function forkPortableCharacterForCampaign(
  entry: PortableCharacterEntry,
  options: ForkPortableCharacterOptions,
): { pc: PlayerCharacter; fork: CharacterFork } {
  const system = options.gameSystemId;
  const native = Object.keys(entry.sourcePc.nativeSheets ?? {}).find(isNativeSystem);
  const fork = createCharacterFork(entry.core, {
    gameSystemId: system ?? (entry.sourcePc.mechanicalBuild ? 'dnd5e-2024' : native ?? 'dnd5e-2024'),
    campaignId: options.campaignId,
    tableId: options.tableId,
    sheetData: { sourcePcId: entry.sourcePc.id },
    notes: options.notes,
    nowIso: options.nowIso,
  });
  // Preserve visibility. The Core combines private profile text with party-visible social fields.
  const pc = structuredClone(entry.sourcePc);
  pc.id = (options.newPcId ?? '').trim() || newId();
  pc.characterCoreId = entry.core.id;
  if (!safePortraitUrl(pc.portraitUrl)) delete pc.portraitUrl;
  // An explicit destination ruleset starts fresh. Omit it to keep the original sheets.
  if (system === 'dnd5e-2024' || isNativeSystem(system)) {
    return { pc: identityOnly(pc, system), fork };
  }
  // A copied story can keep a tie's text, but the linked entity belongs to the source campaign.
  for (const tie of pc.storyProfile?.ties ?? []) delete tie.localEntityId;
  return { pc, fork };
}
