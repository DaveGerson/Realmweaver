/**
 * utils/build5e/srd.ts — the SRD name index: which SRD 5.2.1 rule a sheet line's name links to.
 *
 * `data/srdNames.json` is generated in the AI DM app's repository from its rule catalog
 * (`scripts/build_srd_name_index.py`); copy a new one over rather than editing it. For eight categories it maps a normalised
 * name to the catalog rule id that names it. A name two rules share has no entry, so a line is
 * left unlinked rather than linked to the wrong rule (the file lists them under `ambiguous`).
 *
 * `normName` must stay the same function as the script's `norm_name`: the keys in the file are its
 * output, and tests/build5e/srd.test.ts checks that every key is a fixed point of it.
 *
 * The caller decides when a link is allowed (the importer links a line only when its book is
 * PHB-2024 or DMG-2024, or it has no book code) and which category a line is looked up in; this
 * module only answers "which rule is called that". Pure.
 */
import srdNames from '../../data/srdNames.json';

export type SrdCategory =
  | 'spell'
  | 'class'
  | 'subclass'
  | 'species'
  | 'background'
  | 'feat'
  | 'equipment'
  | 'magic_item';

export const SRD_CATEGORIES: readonly SrdCategory[] = [
  'spell',
  'class',
  'subclass',
  'species',
  'background',
  'feat',
  'equipment',
  'magic_item',
];

interface SrdNameIndex {
  catalogHash: string;
  spellLevels: Record<string, number>;
  /** A normalised spell name to the catalog's own spelling of it ("hunter's mark": "Hunter’s Mark"). */
  spellNames: Record<string, string>;
  byCategory: Record<SrdCategory, Record<string, string>>;
}

const INDEX = srdNames as unknown as SrdNameIndex;

/** The `catalog_hash` of the SRD rule catalog the index was generated from. */
export const SRD_CATALOG_HASH: string = INDEX.catalogHash;

// Maps, not objects: a name such as "constructor" or "__proto__" must never reach Object.prototype.
const LOOKUP: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map(
  SRD_CATEGORIES.map((category) => [category, new Map(Object.entries(INDEX.byCategory[category]))]),
);

/**
 * The index's key for a name: lower case, curly quotes made straight, the `[R]` ritual mark
 * dropped, whitespace collapsed and trimmed. The script's `norm_name` is the same function.
 */
export function normName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\[r\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The SRD 5.2.1 rule id `name` links to in `category`, or undefined when no single rule has that name. */
export function srdRef(category: SrdCategory, name: string): string | undefined {
  if (typeof name !== 'string') return undefined;
  return LOOKUP.get(category)?.get(normName(name));
}

/** Recover a generated sheet stub only when its name and official reference agree. */
export function srdSpellLevel(name: string, ref: string): number | undefined {
  return srdRef('spell', name) === ref ? INDEX.spellLevels[normName(name)] : undefined;
}

const SRD_SPELL_NAMES: readonly string[] = Object.keys(INDEX.spellLevels).map((key) => INDEX.spellNames[key] ?? key);

/** Every SRD 5.2.1 spell name in the index, as the catalog writes it ("Hunter’s Mark"). */
export function srdSpellNames(): readonly string[] {
  return SRD_SPELL_NAMES;
}
