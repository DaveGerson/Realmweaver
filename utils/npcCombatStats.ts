import type { NPC } from '../types/NPC';
import type { StatBlock5e } from '../types/StatBlock5e';
import { STAT_BLOCK_FORMAT, LEGACY_MAX_HP_KEYS, readStatBlock } from './statBlock5e/readStatBlock';
import { formatChallengeRating, parseChallengeRating } from './encounterDifficulty';

/**
 * Pulls HP / AC / CR out of a freeform NPC stat string ("AC 15, HP 22, CR 1/2").
 * Each field is null when not found.
 */
export const parseNpcCombatStats = (stats: string | undefined): { hp: number | null; ac: number | null; cr: string | null } => {
  if (!stats) return { hp: null, ac: null, cr: null };
  const hpMatch = stats.match(/(?:hp|hit\s*points)\s*[:=\-–—]?\s*(\d+)/i);
  const acMatch = stats.match(/(?:\bac|armou?r\s*class)\s*[:=\-–—]?\s*(\d+)/i);
  const crMatch = stats.match(/(?:\bcr|challenge(?:\s*rating)?)\s*[:=\-–—]?\s*(\d+\s*\/\s*\d+|\d+(?:\.\d+)?)/i);
  return {
    hp: hpMatch ? parseInt(hpMatch[1], 10) : null,
    ac: acMatch ? parseInt(acMatch[1], 10) : null,
    cr: crMatch && parseChallengeRating(crMatch[1]) !== null ? crMatch[1].replace(/\s+/g, '') : null,
  };
};

export interface ResolvedNpcCombatStats {
  hp: number | null;
  ac: number | null;
  cr: string | null;
  creatureType: string | null;
  isStructured: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function wholeStatInt(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function readUnwrappedNumber(raw: unknown, nestedKey: string, min: number, max: number): number | null {
  const direct = wholeStatInt(raw, min, max);
  if (direct !== null) return direct;
  return isPlainRecord(raw) ? wholeStatInt(raw[nestedKey], min, max) : null;
}

/** Older records' maximums, ignoring current damage and invalid numbers. */
function legacyMaximum(value: unknown): number | null {
  const maximum = isPlainRecord(value) ? value.average ?? value.max ?? value.value : value;
  return wholeStatInt(maximum, 1, 10_000);
}

/** A first edit moves the old maximum into unparsed. Never choose between competing notes. */
function savedMaximum(block: StatBlock5e): number | null {
  const keys: readonly string[] = LEGACY_MAX_HP_KEYS;
  const entries = block.unparsed?.filter(({ key }) => key === 'hp' || keys.includes(key));
  if (entries?.length !== 1 || entries[0].key === 'hp') return null;
  try {
    return legacyMaximum(JSON.parse(entries[0].text));
  } catch {
    return null;
  }
}

/** Match scene and campaign combat without changing the saved block or current damage. */
function combatHp(raw: unknown, block: StatBlock5e): number | null {
  const printed = block.hp?.average ?? null;
  if (!isPlainRecord(raw) || 'format' in raw) return printed ?? savedMaximum(block);
  if (wholeStatInt(printed, 1, 10_000) !== null) return printed;
  for (const key of LEGACY_MAX_HP_KEYS) {
    const hp = legacyMaximum(raw[key]);
    if (hp !== null) return hp;
  }
  return printed;
}

function readLegacyObjectStats(raw: Record<string, unknown>): {
  hp: number | null;
  ac: number | null;
  cr: string | null;
  creatureType: string | null;
} {
  const hp = readUnwrappedNumber(raw.hp, 'average', 0, 100000);
  const ac = readUnwrappedNumber(raw.ac, 'value', 0, 40);
  const rawCr = raw.cr ?? raw.challenge;
  const crText = typeof rawCr === 'number'
    ? formatChallengeRating(rawCr)
    : typeof rawCr === 'string' ? rawCr.replace(/\s+/g, '') : '';
  const cr = crText && parseChallengeRating(crText) !== null ? crText : null;
  const rawType = raw.creatureType ?? raw.type;
  const creatureType = typeof rawType === 'string' && rawType.trim() ? rawType.trim() : null;
  return { hp, ac, cr, creatureType };
}

/**
 * Resolves effective HP / AC / CR / creatureType for an NPC or Bestiary creature, preferring
 * structured `statBlock` (`rw.stat-block-5e/1` or legacy object shapes) and falling back to `stats` text.
 */
export function resolveNpcCombatStats(npc: Pick<NPC, 'statBlock' | 'stats'>): ResolvedNpcCombatStats {
  const textParsed = parseNpcCombatStats(npc.stats);
  const typed = readStatBlock(npc.statBlock);
  if (typed) {
    const cr = typed.cr && parseChallengeRating(typed.cr) !== null ? typed.cr.replace(/\s+/g, '') : textParsed.cr;
    return {
      hp: combatHp(npc.statBlock, typed) ?? textParsed.hp,
      ac: typed.ac?.value ?? textParsed.ac,
      cr,
      creatureType: typed.creatureType ?? null,
      isStructured: true,
    };
  }
  if (isPlainRecord(npc.statBlock) && Object.keys(npc.statBlock).length > 0) {
    const legacy = readLegacyObjectStats(npc.statBlock);
    return {
      hp: legacy.hp ?? textParsed.hp,
      ac: legacy.ac ?? textParsed.ac,
      cr: legacy.cr ?? textParsed.cr,
      creatureType: legacy.creatureType,
      isStructured: legacy.hp !== null || legacy.ac !== null || legacy.cr !== null || legacy.creatureType !== null,
    };
  }
  return {
    hp: textParsed.hp,
    ac: textParsed.ac,
    cr: textParsed.cr,
    creatureType: null,
    isStructured: false,
  };
}

/** Creates a valid blank editable `rw.stat-block-5e/1` record for an NPC or creature. */
export function createBlankStatBlock(name: string): StatBlock5e {
  const cleanName = Array.from(name.trim()).slice(0, 160).join('') || 'New Creature';
  return {
    format: STAT_BLOCK_FORMAT,
    name: cleanName,
    size: 'medium',
    creatureType: 'Humanoid',
    cr: '1/4',
    xp: 50,
    ac: { value: 10 },
    hp: { average: 10 },
    speed: { walk: 30 },
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    source: { kind: 'authored' },
  };
}

/**
 * A GM explicitly upgrading a nameless facet can give it the NPC name. Retain its
 * old senses and legendary actions when the legacy reader understands them. A
 * mixed record's own typed section always wins, with the old alias in unparsed.
 */
function upgradeFacet(raw: Record<string, unknown>, name: string): StatBlock5e | null {
  const candidate: Record<string, unknown> = { ...raw, name };
  if (typeof raw.senses === 'string' || 'legendaryActions' in raw) {
    const legacy = readStatBlock({ name, senses: raw.senses, legendaryActions: raw.legendaryActions });
    if (legacy?.senses && typeof raw.senses === 'string') candidate.senses = legacy.senses;
    if (legacy?.legendary && !('legendary' in raw)) {
      candidate.legendary = legacy.legendary;
      delete candidate.legendaryActions;
    }
  }
  return readStatBlock(candidate);
}

/** Pick a non-blank name from the raw legacy record or the fallback NPC name. */
function resolveLegacyName(raw: Record<string, unknown>, fallbackName: string): string {
  return typeof raw.name === 'string' && raw.name.trim() ? raw.name : fallbackName.trim();
}

/** Upgrade an unversioned or v0 legacy stat block while preserving a readable source label. */
function upgradeUnversionedBlock(raw: Record<string, unknown>, name: string): StatBlock5e | null {
  const candidate = { ...raw };
  delete candidate.format;
  const source = readStatBlock({ format: STAT_BLOCK_FORMAT, name, source: raw.source })?.source;
  if (source) delete candidate.source;
  const upgraded = readStatBlock({ ...candidate, name });
  return source && upgraded ? { ...upgraded, source } : upgraded;
}

/**
 * Prepare an explicit upgrade, without mutating the source or replacing unreadable
 * data with defaults. Unknown versions and records beyond the reader's limits stay
 * read-only. Only the separate Create action may start from a blank block.
 */
export function upgradeLegacyStatBlock(raw: unknown, fallbackName: string): StatBlock5e | null {
  if (!isPlainRecord(raw) || !Object.keys(raw).length) return null;
  if ('name' in raw && typeof raw.name !== 'string') return null;
  const name = resolveLegacyName(raw, fallbackName);
  if (raw.format === STAT_BLOCK_FORMAT) return upgradeFacet(raw, name);
  if ('format' in raw && raw.format !== 'rw.stat-block/0') return null;
  return upgradeUnversionedBlock(raw, name);
}
