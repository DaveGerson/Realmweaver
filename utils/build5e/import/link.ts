/**
 * utils/build5e/import/link.ts — when an imported sheet line may link to an SRD 5.2.1 rule.
 *
 * The importer links a line (`ref`, an engine catalog rule id) only when its book is PHB-2024 or
 * DMG-2024, or it prints no book code at all (weapons and gear do not), and then only on an exact
 * name match in the categories the caller names (`srdRef`, which already drops a name two rules
 * share). A line from a legacy or third-party book keeps its name and book and gets no link, even
 * when the name is an SRD name: it is listed as outside the SRD. Pure.
 *
 * This file is the one place the rule lives. The importer links with it as it reads a sheet, and
 * the sheet's list edits (`utils/build5e/editLists`) link a renamed line with it again, so a line
 * edited back to what the importer wrote gets the link the importer gave it. Which categories a
 * list's lines are looked up in is `LINK_CATEGORIES` (a feature by its group,
 * `FEATURE_LINK_CATEGORIES`); every caller reads that table, none keeps its own copy.
 */
import type { TextLine } from '../../../types/MechanicalBuild';
import { srdRef, type SrdCategory } from '../srd';

/** A printed book cell: `PHB-2024 91` is code `PHB-2024`, page `91`; `QQHF` has no page. */
export interface BookRef {
  code: string;
  page: string | undefined;
}

export function parseBook(raw: string | undefined): BookRef | null {
  if (typeof raw !== 'string') return null;
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  return { code: parts[0], page: parts[1] };
}

const LINKABLE_BOOKS = new Set(['phb-2024', 'dmg-2024']);

/** True for a line with no book code, or one whose code is PHB-2024 or DMG-2024. */
export function bookAllowsLink(book: string | undefined): boolean {
  const parsed = parseBook(book);
  return parsed === null || LINKABLE_BOOKS.has(parsed.code.toLowerCase());
}

/** The rule id `name` links to: the first of `categories` that has it, or undefined (also when the book blocks the link). */
export function linkRef(book: string | undefined, name: string, categories: readonly SrdCategory[]): string | undefined {
  if (!bookAllowsLink(book)) return undefined;
  for (const category of categories) {
    const ref = srdRef(category, name);
    if (ref !== undefined) return ref;
  }
  return undefined;
}

/** A feature's group, which decides where its name is looked up. */
export type FeatureGroup = TextLine['group'];

/**
 * The categories a feature of each group is looked up in, tried in order: a class feature may be
 * a subclass feature, and a line the importer could not group (`other`) is tried everywhere a
 * feature can be.
 */
export const FEATURE_LINK_CATEGORIES: Readonly<Record<FeatureGroup, readonly SrdCategory[]>> = Object.freeze({
  class: Object.freeze(['class', 'subclass'] as const),
  species: Object.freeze(['species'] as const),
  background: Object.freeze(['background'] as const),
  feat: Object.freeze(['feat'] as const),
  other: Object.freeze(['class', 'subclass', 'species', 'feat'] as const),
});

/**
 * The categories each list's lines are looked up in, tried in order: a class line in `class`, the
 * species and the background in their own, an attack in equipment (a weapon) and then spell, a
 * spell in `spell`, an inventory item in equipment and then magic items, and a resource in none.
 * A feature is looked up by its group (`FEATURE_LINK_CATEGORIES`; `linkCategories` picks).
 */
export const LINK_CATEGORIES = Object.freeze({
  classes: Object.freeze(['class'] as const),
  species: Object.freeze(['species'] as const),
  background: Object.freeze(['background'] as const),
  attacks: Object.freeze(['equipment', 'spell'] as const),
  spells: Object.freeze(['spell'] as const),
  inventory: Object.freeze(['equipment', 'magic_item'] as const),
  resources: Object.freeze([] as const),
});

/** A list of the build whose lines may link to an SRD rule: the six lists of lines, the species and the background. */
export type LinkList = keyof typeof LINK_CATEGORIES | 'features';

/**
 * The categories a line of `list` is looked up in. A feature goes by its group (`line.group`); a
 * feature of a group the table does not know, or given with none, is looked up nowhere.
 */
export function linkCategories(list: LinkList, line?: { group?: string }): readonly SrdCategory[] {
  if (list !== 'features') return LINK_CATEGORIES[list];
  const group = line?.group;
  return typeof group === 'string' && Object.hasOwn(FEATURE_LINK_CATEGORIES, group)
    ? FEATURE_LINK_CATEGORIES[group as FeatureGroup]
    : [];
}
