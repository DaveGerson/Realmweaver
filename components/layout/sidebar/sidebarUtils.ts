
import type { Campaign } from '@/types/index';
import { ENTITY_TYPE_CONFIG } from '@/utils/entityUtils';
import type { CommandPaletteEntityType } from '@/components/common/CommandPalette';
import { Icons } from '@/components/common/Icons';
import { UNTITLED_LEAD } from '@/utils/leadTies';
import { nameOfRecord } from '@/utils/recordLabels';

// ─── Icon / colour maps derived from ENTITY_TYPE_CONFIG ─────────────────────
// Shared by PinnedEntities and RecentItems

// Build maps from ENTITY_TYPE_CONFIG for all hyphenated keys used by
// CommandPaletteEntityType. ENTITY_TYPE_CONFIG now has a 'scene' entry
// (blue), which is the single source of truth CLAUDE.md requires — do not
// re-add a hardcoded scene override here, or the sidebar's Recent/Pinned
// lists will drift out of sync with EntityQuickCard/CommandPalette/
// RelationshipGraph, which all derive scene's color from the same config.
const _baseIconEntries = Object.entries(ENTITY_TYPE_CONFIG).map(
  ([k, v]) => [k, v.icon as keyof typeof Icons]
);

export const RECENT_TYPE_ICON: Record<CommandPaletteEntityType, keyof typeof Icons> = {
  ...Object.fromEntries(_baseIconEntries),
} as Record<CommandPaletteEntityType, keyof typeof Icons>;

const _baseColorEntries = Object.entries(ENTITY_TYPE_CONFIG).map(
  ([k, v]) => [k, `text-${v.color}-400`]
);

export const RECENT_TYPE_COLOR: Record<CommandPaletteEntityType, string> = {
  ...Object.fromEntries(_baseColorEntries),
} as Record<CommandPaletteEntityType, string>;

// ─── Pinned entity name resolution ───────────────────────────────────────────
// Returns null if the entity no longer exists (e.g. was deleted).

export function resolvePinnedEntityName(campaign: Campaign, type: string, id: string): string | null {
  const name = nameOfRecord(campaign, type, id);
  return type === 'secret' && name === '' ? UNTITLED_LEAD : name;
}
