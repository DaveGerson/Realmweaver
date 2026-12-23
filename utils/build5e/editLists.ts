/**
 * utils/build5e/editLists.ts — the edits the sheet's list tabs make to a build (plan S9b): add,
 * edit and remove a line of the classes, features, attacks, spells, resources and inventory, and
 * set or clear the species and the background.
 *
 * - **Edited lines.** A line the owner changes gets `edited: true` and keeps its `id` and its
 *   `source`; a line the owner adds has no `source` and is `edited` too, which is how the sheet
 *   tells it from one the importer read. An edit that changes nothing gives the same build back
 *   (the sheet's draft then commits nothing) and leaves the line unmarked.
 * - **Links.** A rename, a new book or (for a feature) a new group re-runs the SRD link by the
 *   importer's rule, which is the importer's own code (`utils/build5e/import/link`: `linkRef`
 *   and the category table `linkCategories`, one copy for both): a name that is an SRD name in
 *   the line's categories links, anything else loses the `ref` it had. Other edits keep it.
 * - **Complete lines.** A new line starts from its list's blank (`BLANK`: empty text, level 1, one
 *   item, not a story item, ...) under the fields given, so it has every field of its type
 *   whatever the caller supplied but the name.
 * - **Ids.** A new line is `<list>-added-<n>`, past the highest `n` in its list, so an id is not
 *   reused while a later added line is still there; the importer's ids come from the source line
 *   and never look like these. Two lines may share a name (a spell printed twice): the id is the
 *   line, never the name.
 * - **Never changed.** Every function answers a new build and leaves the one it was given alone
 *   (the store freezes what it keeps); a list it does not touch is the same array, and so is every
 *   line it does not touch. Pure.
 */
import type {
  AttackLine,
  ClassLevelLine,
  InventoryLine,
  MechanicalBuild,
  NamedLine,
  ResourceLine,
  SpellLine,
  TextLine,
} from '../../types/MechanicalBuild';
import { linkCategories, linkRef } from './import/link';

/** The six lists of lines, by their key in the build. */
export interface ListLines {
  classes: ClassLevelLine;
  features: TextLine;
  attacks: AttackLine;
  spells: SpellLine;
  resources: ResourceLine;
  inventory: InventoryLine;
}
export type LineList = keyof ListLines;
export type SingleList = 'species' | 'background';

/** What the owner supplies for a line: all of it but the bookkeeping (`id`, `source`, `edited`, `ref`). */
export type LineFields<L> = Omit<L, 'id' | 'source' | 'edited' | 'ref'>;

const ID_STEM: Record<LineList, string> = {
  classes: 'class',
  features: 'feature',
  attacks: 'attack',
  spells: 'spell',
  resources: 'resource',
  inventory: 'item',
};

/** What a new line of each list starts from, under the fields the owner gives. */
const BLANK: { [K in LineList]: LineFields<ListLines[K]> } = {
  classes: { name: '', level: 1 },
  features: { name: '', group: 'other', text: '' },
  attacks: { name: '', toHit: '', damage: '', notes: '' },
  spells: {
    name: '', level: 1, from: '', state: 'prepared', saveOrAttack: '', castingTime: '', range: '', components: '', duration: '', notes: '',
  },
  resources: { name: '', max: 1, recharge: 'long', note: '' },
  inventory: { name: '', quantity: 1, weight: '', equipped: false, attuned: false, storyItem: false },
};

/** The line with its link looked up again from its name and book: set when found, removed when not. */
function relink<L extends NamedLine>(list: LineList | SingleList, line: L): L {
  const { ref: _previous, ...rest } = line;
  const found = linkRef(line.book, line.name, linkCategories(list, line as { group?: string }));
  return (found === undefined ? rest : { ...rest, ref: found }) as L;
}

/** Bookkeeping the owner's fields can never set, whatever a caller passes. */
const KEPT_BY_THE_SHEET = new Set(['id', 'source', 'edited', 'ref']);
/** Text fields that are absent rather than empty. */
const ABSENT_WHEN_EMPTY = new Set(['book', 'subclass']);

/**
 * The owner's fields, cleaned: a name is trimmed (and a blank one dropped: a line always has a
 * name), an empty book or subclass becomes `undefined` (absent), and the bookkeeping is left out.
 */
function clean(fields: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (KEPT_BY_THE_SHEET.has(key)) continue;
    if (key === 'name') {
      if (typeof value === 'string' && value.trim() !== '') out.name = value.trim();
    } else if (ABSENT_WHEN_EMPTY.has(key)) {
      out[key] = typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** `line` with `patch` applied (an `undefined` value removes the field) and marked edited; the same line when nothing differs. */
function changed<L extends NamedLine>(list: LineList | SingleList, line: L, patch: object): L {
  const fields = clean(patch);
  const current = line as unknown as Record<string, unknown>;
  const differs = Object.keys(fields).filter((key) => current[key] !== fields[key]);
  if (differs.length === 0) return line;
  const next: Record<string, unknown> = { ...current, edited: true };
  for (const key of differs) {
    if (fields[key] === undefined) delete next[key];
    else next[key] = fields[key];
  }
  const written = next as unknown as L;
  return differs.some((key) => key === 'name' || key === 'book' || key === 'group') ? relink(list, written) : written;
}

/** `<stem>-added-<n>`, with `n` one past the highest already in `lines`. The sheet's other edits (`editSheet`: casting lines, slots) take their ids from here too. */
export function nextLineId(lines: readonly { id: string }[], stem: string): string {
  const prefix = `${stem}-added-`;
  let top = 0;
  for (const { id } of lines) {
    if (!id.startsWith(prefix)) continue;
    const n = Number(id.slice(prefix.length));
    if (Number.isInteger(n) && n > top) top = n;
  }
  return `${prefix}${top + 1}`;
}

/** The line the owner described, with a new id, marked edited and linked if its name is an SRD name. */
function made<L extends NamedLine>(list: LineList | SingleList, id: string, fields: object): L | null {
  const own = clean(fields);
  if (typeof own.name !== 'string') return null;
  for (const key of Object.keys(own)) if (own[key] === undefined) delete own[key];
  return relink(list, { ...own, id, edited: true } as unknown as L);
}

/** The build with a new line at the end of `list`; unchanged when the fields have no name. */
export function addLine<K extends LineList>(
  build: MechanicalBuild,
  list: K,
  fields: Pick<ListLines[K], 'name'> & Partial<LineFields<ListLines[K]>>,
): MechanicalBuild {
  const lines = build[list] as readonly NamedLine[];
  const line = made<ListLines[K]>(list, nextLineId(lines, ID_STEM[list]), { ...BLANK[list], ...fields });
  return line === null ? build : { ...build, [list]: [...lines, line] };
}

/** The build with `patch` applied to the line of `list` with that id; unchanged when there is no such line or nothing differs. */
export function editLine<K extends LineList>(
  build: MechanicalBuild,
  list: K,
  id: string,
  patch: Partial<LineFields<ListLines[K]>>,
): MechanicalBuild {
  const lines = build[list] as readonly NamedLine[];
  const at = lines.findIndex((line) => line.id === id);
  if (at < 0) return build;
  const next = changed(list, lines[at], patch);
  if (next === lines[at]) return build;
  return { ...build, [list]: lines.map((line, i) => (i === at ? next : line)) };
}

/** The build without the line of `list` with that id (and no other); unchanged when there is none. */
export function removeLine(build: MechanicalBuild, list: LineList, id: string): MechanicalBuild {
  const lines = build[list] as readonly NamedLine[];
  if (!lines.some((line) => line.id === id)) return build;
  return { ...build, [list]: lines.filter((line) => line.id !== id) };
}

/** The species or background, where the build has none; unchanged where it has one or the fields have no name. */
export function addSingle(build: MechanicalBuild, which: SingleList, fields: LineFields<NamedLine>): MechanicalBuild {
  if (build[which]) return build;
  const line = made<NamedLine>(which, `${which}-added`, fields);
  return line === null ? build : { ...build, [which]: line };
}

/** The species or background with `patch` applied; unchanged where the build has none or nothing differs. */
export function editSingle(build: MechanicalBuild, which: SingleList, patch: Partial<LineFields<NamedLine>>): MechanicalBuild {
  const current = build[which];
  if (!current) return build;
  const next = changed(which, current, patch);
  return next === current ? build : { ...build, [which]: next };
}

/** The build with no species (or no background). */
export function removeSingle(build: MechanicalBuild, which: SingleList): MechanicalBuild {
  return build[which] ? { ...build, [which]: null } : build;
}
