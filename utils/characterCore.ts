/**
 * Helpers bridging persisted `PlayerCharacter` sheets with portable `CharacterCore`
 * identities and table-scoped `CharacterFork` mechanical branches.
 */

import { safePortraitUrl } from './portraitUrl';
import type { CharacterCore, CharacterFork } from '@/types/index';
import type { PlayerCharacter } from '../types/PlayerCharacter';

export interface CreateCharacterForkOptions {
  id?: string;
  gameSystemId: string;
  campaignId?: string;
  tableId?: string;
  sheetData?: Record<string, unknown>;
  notes?: string;
  nowIso?: string;
}

function cleanOptionalText(value: string | undefined): string | undefined {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed.length > 0 ? trimmed : undefined;
}

/** A lineage groups versions. The document and PC record IDs still identify the sheet to edit. */
export function characterCoreId(pc: Pick<PlayerCharacter, 'id' | 'characterCoreId'>): string {
  const explicit = pc.characterCoreId;
  // A record ID has up to 200 characters and a legacy core adds the five-character prefix.
  if (typeof explicit === 'string' && explicit.trim() && !/\p{Cc}/u.test(explicit) && Array.from(explicit).length <= 205) {
    return explicit;
  }
  return pc.id.startsWith('core:') ? pc.id : `core:${pc.id}`;
}

function pickStoryField(storyValue: string | undefined, socialValue: string | undefined): string {
  const storyText = typeof storyValue === 'string' ? storyValue : '';
  if (storyText.trim().length > 0) return storyText;
  return typeof socialValue === 'string' ? socialValue : '';
}

/**
 * Extract a system-agnostic `CharacterCore` from an existing `PlayerCharacter`.
 * Prefers `storyProfile` narrative fields when present and falls back to `characterSocial`.
 */
export function extractCharacterCoreFromPc(
  pc: PlayerCharacter,
  nowIso: string = new Date().toISOString(),
): CharacterCore {
  const social = pc.characterSocial ?? ({} as Partial<PlayerCharacter['characterSocial']>);
  const story = pc.storyProfile;
  const playerName = cleanOptionalText(pc.playerName);
  const portraitUrl = safePortraitUrl(pc.portraitUrl);
  const stamped = cleanOptionalText(nowIso) ?? new Date().toISOString();
  return {
    id: characterCoreId(pc),
    ...(portraitUrl ? { portraitUrl } : {}),
    name: typeof social.characterName === 'string' ? social.characterName : '',
    ...(playerName ? { playerName } : {}),
    backstory: pickStoryField(story?.backstory, social.backstory),
    personality: pickStoryField(story?.personality, social.personality),
    bonds: pickStoryField(story?.bonds, social.bonds),
    flaws: pickStoryField(story?.flaws, social.flaws),
    createdAt: stamped,
    updatedAt: stamped,
  };
}

/**
 * Fork a portable `CharacterCore` into a Game-System- and Table-scoped `CharacterFork`.
 * Deep-clones `sheetData` so sibling forks and caller inputs never share mutable nested state.
 */
export function createCharacterFork(
  core: CharacterCore,
  options: CreateCharacterForkOptions,
): CharacterFork {
  const stamped = cleanOptionalText(options.nowIso) ?? new Date().toISOString();
  const gameSystemId = (options.gameSystemId ?? '').trim().toLowerCase() || 'dnd5e-2024';
  const campaignId = cleanOptionalText(options.campaignId);
  const tableId = cleanOptionalText(options.tableId);
  const notes =
    typeof options.notes === 'string' && options.notes.trim().length > 0
      ? options.notes
      : undefined;
  const suffix = tableId ?? campaignId ?? gameSystemId;
  const id = cleanOptionalText(options.id) ?? `fork:${core.id}:${suffix}`;
  const sheetData = options.sheetData ? structuredClone(options.sheetData) : {};
  return {
    id,
    coreId: core.id,
    gameSystemId,
    ...(campaignId ? { campaignId } : {}),
    ...(tableId ? { tableId } : {}),
    sheetData,
    forkedAt: stamped,
    ...(notes ? { notes } : {}),
  };
}

/**
 * Project durable narrative identity edits from a `CharacterCore` back onto a
 * `PlayerCharacter` without altering its mechanical build or stats.
 */
export function applyCoreIdentityToPc(
  pc: PlayerCharacter,
  core: CharacterCore,
): PlayerCharacter {
  const cloned = structuredClone(pc);
  const social = cloned.characterSocial ?? ({} as PlayerCharacter['characterSocial']);
  cloned.playerName = core.playerName !== undefined ? core.playerName : (cloned.playerName ?? '');
  cloned.characterSocial = {
    ...social,
    characterName: core.name,
    backstory: core.backstory,
    personality: core.personality,
    bonds: core.bonds,
    flaws: core.flaws,
  };
  if (cloned.storyProfile) {
    cloned.storyProfile = {
      ...cloned.storyProfile,
      backstory: core.backstory,
      personality: core.personality,
      bonds: core.bonds,
      flaws: core.flaws,
    };
  }
  return cloned;
}
