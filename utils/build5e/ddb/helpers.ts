import type { Ability } from '../../../types/index';
import { LINK_CATEGORIES, linkRef } from '../import/link';

/** Input object before field checks. */
export type RawObj = Record<string, unknown>;

/** Exclude null and arrays. */
export const isRecord = (value: unknown): value is RawObj =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A missing list contributes no rows. */
export const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Trim text without coercing arbitrary objects. */
export const asString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Keep a missing value distinct from zero. */
export const asNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** Ignore malformed list entries. */
export const records = (value: unknown) => asArray(value).filter(isRecord);
/** A missing nested object supplies no fields. */
export const object = (value: unknown): RawObj => (isRecord(value) ? value : {});

/** Validated ASCII IDs also fit in JavaScript's safe integer range. */
export function numericId(value: unknown): string | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  return /^[1-9][0-9]{0,14}$/.test(String(value)) ? String(value) : undefined;
}

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  nbsp: ' ',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

const KNOWN_HTML_TAG =
  /<\/?(?:p|br|div|span|strong|em|b|i|u|s|ul|ol|li|h[1-6]|a|blockquote|hr|table|thead|tbody|tr|td|th|pre|code|sup|sub|small)\b[^>]*>/gi;

function decodeNumericEntity(lower: string, match: string): string {
  const isHex = lower.startsWith('#x');
  const code = Number.parseInt(lower.slice(isHex ? 2 : 1), isHex ? 16 : 10);
  return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
}

function decodeSingleEntity(match: string, token: string): string {
  const lower = token.toLowerCase();
  if (lower === 'amp') return '&';
  if (Object.hasOwn(NAMED_HTML_ENTITIES, lower)) return NAMED_HTML_ENTITIES[lower];
  if (lower.startsWith('#')) return decodeNumericEntity(lower, match);
  return match;
}

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeSingleEntity);
}

/** Strip known HTML tags & entities from DDB story/trait fields without eating plain-text `<...>` comparisons. */
export function stripHtml(raw: string): string {
  const withoutTags = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>\s*<(?:p|div|li|tr|h[1-6]|blockquote)\b[^>]*>/gi, '\n\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(KNOWN_HTML_TAG, '');
  return decodeHtmlEntities(withoutTags)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const ABILITY_BY_ID: Readonly<Record<number, Ability>> = {
  1: 'str',
  2: 'dex',
  3: 'con',
  4: 'int',
  5: 'wis',
  6: 'cha',
};

/** DDB numbers its six ability scores from one. */
export function abilityFromDdbId(id: unknown): Ability | undefined {
  return typeof id === 'number' ? ABILITY_BY_ID[id] : undefined;
}

/** Known D&D Beyond core rulebook sourceIds (2024 vs 2014). */
const RULES_2024_SOURCES: Readonly<Record<number, string>> = {
  145: 'PHB-2024',
  146: 'DMG-2024',
  147: 'MM-2024',
  148: 'PHB-2024', // D&D Free Rules (2024) maps to SRD/PHB-2024 link lane
};

const RULES_2014_SOURCES: Readonly<Record<number, string>> = {
  1: 'BR-2014',
  2: 'PHB-2014',
  3: 'DMG-2014',
  5: 'MM-2014',
};

/** Copy a definition's book attribution, never the source description. */
export function attribution(def: RawObj, name: string, kind: 'spells' | 'inventory') {
  const source = records(def.sources)[0];
  const id = asNumber(source?.sourceId) ?? asNumber(def.sourceId);
  const page = asNumber(source?.pageNumber) ?? asNumber(def.sourcePageNumber);
  const code = id ? RULES_2024_SOURCES[id] ?? RULES_2014_SOURCES[id] ?? 'DDB-' + id : undefined;
  const book = def.isLegacy ? 'LEGACY-2014' : code && page ? code + ' ' + page : code;
  const ref = linkRef(book, name, LINK_CATEGORIES[kind]);
  return { ...(book ? { book } : {}), ...(ref ? { ref } : {}) };
}

/** A missing source row may be private, renamed or deleted. Keep the local row in all cases. */
export function reportMissing(
  current: Array<{ id: string; name: string }>, found: Set<string>, warnings: string[],
) {
  for (const row of current) {
    if (row.id.startsWith('ddb-') && !found.has(row.id)) {
      warnings.push('Kept ' + row.name + '. Its source ID is absent from this export.');
    }
  }
}
