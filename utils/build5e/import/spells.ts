/**
 * utils/build5e/import/spells.ts — the spell pages: casting header, slots and spell rows.
 *
 * A spell page is the SPELLCASTING title and its labels, a casting header (the class names, their
 * abilities, save DCs and attack bonuses), then `=== CANTRIPS ===` and `=== Nth LEVEL ===`
 * headings with the slots a level has, each over its rows. A row is
 * `O|P Name Source SAVE/ATK TIME RANGE COMP DURATION BOOK [page] NOTES`: `O` is a spell on the
 * class list, `P` one that is always prepared. Pure.
 *
 * A ritual: its `[R]` mark leaves the name and the contract has no ritual field. A real export prints
 * some rituals' time as `1A + 10m`, which keeps the fact in `castingTime`, and others as a plain
 * `1A`, which does not (the synthetic layout prints only the plain form). When the mark was there
 * and the time has no `+`, `notes` starts with `Ritual` (`Ritual, ` before any notes the row has),
 * so the fact is never lost. Step 2 and S9b read a ritual as: `+` in `castingTime`, or `notes`
 * starting with `Ritual`, never from the name.
 */
import type { Ability, CastingLine, PrintedTotals, SlotLine, SpellLine } from '../../../types/MechanicalBuild';
import { createLedger, lineId, sourceOf, type Ledger, type Unplaced } from './accounting';
import { LINK_CATEGORIES, linkRef } from './link';
import { isFurniture, type PageText } from './pages';

export interface SpellsResult {
  /** One line per casting class, in header order. */
  casting: CastingLine[];
  /** The save DC and attack bonus the header prints for each class. */
  printedCasting: PrintedTotals['casting'];
  /** Slots, then pact slots, of each level that prints them, in page order. */
  slots: SlotLine[];
  spells: SpellLine[];
  /**
   * Rows whose name and source no known name explains, so the split is a guess: a source the rows
   * share is the better guess, but still one. The caller lists each as an issue; none is silent.
   */
  uncertain: Unplaced[];
  /** Lines of the spell pages that no rule placed. */
  unplaced: Unplaced[];
  /** A ledger for every page given, keyed by page number. */
  ledgers: Map<number, Ledger>;
}

export interface SpellsOptions {
  /** Share the pages' ledgers with the other parsers; one is made for a page that has none. */
  ledgers?: ReadonlyMap<number, Ledger>;
  /**
   * Names a spell can come from (class, subclass, species, background, feat, feature and item
   * names): they settle where a row's name ends. The casting classes are always known. A row none
   * of them explains is returned in `uncertain`.
   */
  knownSources?: readonly string[];
}

const ABILITIES = new Set(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
// The abilities, save DCs and attack bonuses of a casting header, as three groups; one pattern for both header forms.
const VALUES_PATTERN = '((?:[A-Z]{3})(?: / [A-Z]{3})*) (\\d+(?: / \\d+)*) ([+-]\\d+(?: / [+-]\\d+)*)';
const HEADER_VALUES = new RegExp(`^${VALUES_PATTERN}$`);
const HEADER_PREFIXED = new RegExp(`^(.+?) ${VALUES_PATTERN}$`);
const HEADING = /^=== (CANTRIPS|(\d+)(?:st|nd|rd|th) LEVEL) ===(.*)$/;
const SLOT_COUNT = /(\d+) (Pact(?: Slots?)?|Slots?)/g;
const SAVE_OR_ATTACK = /(?:^| )(--|[+-]\d+|[A-Z]{3} \d+(?: \/ [+-]\d+)?)(?= )/g;
const TIME = /^(S|\d+[A-Za-z]*(?: \+ \d+[A-Za-z]*)?) /;
const COMPONENTS = /^[VSM](?:[,/][VSM])*\*?$/;
// The word after a number that tells it starts the notes (`8 ft. Wall`, `3 Charges (4/4)`, `2 Uses`) and is not a page.
// A known limit: a number followed by a word not listed here is read as the page.
const NOT_A_PAGE =
  /^(?:ft|feet|foot|miles?|charges?|uses?|rounds?|turns?|targets?|creatures?|minutes?|hours?|days?|slots?|actions?|attacks?|hp)$/i;
const unitWord = (word: string): boolean => NOT_A_PAGE.test(word.replace(/[,.;:)]+$/, ''));
const RITUAL_MARK = / \[R\]$/;

const norm = (text: string): string => text.trim().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').toLowerCase();

/** A book code stands out from the words of a duration: a capital start and a digit or a second capital. */
function looksLikeBookCode(token: string): boolean {
  return /^[A-Z][A-Za-z0-9-]*$/.test(token) && (/\d/.test(token) || (token.match(/[A-Z]/g) ?? []).length >= 2);
}

interface Columns {
  state: SpellLine['state'];
  prefix: string;
  saveOrAttack: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  book: string;
  notes: string;
}

/** The columns after the name and source of a row, or null when the text does not read as a row. */
function readColumns(row: string): Columns | null {
  const mark = /^([OP]) (.+)$/.exec(row);
  if (!mark) return null;
  const body = mark[2];
  for (const anchor of body.matchAll(SAVE_OR_ATTACK)) {
    const at = (anchor.index ?? 0) + (anchor[0].startsWith(' ') ? 1 : 0);
    if (at === 0) continue;
    const prefix = body.slice(0, at).trim();
    const afterAnchor = body.slice(at + anchor[1].length + 1);
    const time = TIME.exec(afterAnchor);
    if (!time) continue;
    const tokens = afterAnchor.slice(time[0].length).split(' ');
    const comp = tokens.findIndex((token) => COMPONENTS.test(token));
    if (comp < 1) continue;
    const after = tokens.slice(comp + 1);
    const bookAt = after.findIndex(looksLikeBookCode);
    if (bookAt < 1) continue;
    let tail = after.slice(bookAt + 1);
    let book = after[bookAt];
    if (tail.length > 0 && /^\d+$/.test(tail[0]) && !unitWord(tail[1] ?? '')) {
      book = `${book} ${tail[0]}`;
      tail = tail.slice(1);
    }
    return {
      state: mark[1] === 'P' ? 'always' : 'listed',
      prefix,
      saveOrAttack: anchor[1],
      castingTime: time[1],
      range: tokens.slice(0, comp).join(' '),
      components: tokens[comp],
      duration: after.slice(0, bookAt).join(' '),
      book,
      notes: tail.join(' '),
    };
  }
  return null;
}

interface PendingRow {
  page: number;
  line: number;
  level: number;
  columns: Columns;
  words: string[];
}

/**
 * Where `words` split into a spell name and the source it comes from. Only a source the caller (or
 * the casting header) names makes a split sure. A row nothing known explains gets the best guess
 * the rows give, and is not sure.
 */
function splitNames(rows: PendingRow[], known: ReadonlySet<string>): { cut: number; sure: boolean }[] {
  const cuts: ({ cut: number; sure: boolean } | null)[] = rows.map((row) => {
    for (let take = row.words.length - 1; take >= 1; take--) {
      if (known.has(norm(row.words.slice(row.words.length - take).join(' ')))) return { cut: row.words.length - take, sure: true };
    }
    return null;
  });
  // Rows nothing known explains. A `[R]` mark ends a name, so the source is what follows it. Of the others, those that
  // end in the same word probably share a source, the longest tail they all share. A row alone keeps its last word.
  // Either way the source is a guess, since two sources can end alike and two names can too, so none of these rows is sure.
  const groups = new Map<string, number[]>();
  cuts.forEach((cut, i) => {
    if (cut !== null) return;
    const mark = rows[i].words.indexOf('[R]');
    if (mark >= 0 && mark + 1 < rows[i].words.length) {
      cuts[i] = { cut: mark + 1, sure: false };
      return;
    }
    const last = norm(rows[i].words[rows[i].words.length - 1]);
    groups.set(last, [...(groups.get(last) ?? []), i]);
  });
  for (const members of groups.values()) {
    let shared = 0;
    if (members.length > 1) {
      const limit = Math.min(...members.map((i) => rows[i].words.length - 1));
      const wordAt = (i: number, k: number): string => rows[i].words[rows[i].words.length - 1 - k];
      while (shared < limit && wordAt(members[0], shared) !== '[R]' && new Set(members.map((i) => norm(wordAt(i, shared)))).size === 1) shared++;
    }
    for (const i of members) cuts[i] = { cut: rows[i].words.length - Math.max(shared, 1), sure: false };
  }
  return cuts as { cut: number; sure: boolean }[];
}

const LABEL_LINES =
  /^(?:SPELLCASTING|CLASS|ABILITY|BONUS|SPELLS|NOTES|PAGE REF|PREP SPELL NAME|PREP NAME SOURCE .*|SOURCE SAVE\/ATK .*|CLASS SPELLCASTING ABILITY .*|SPELL SAVE DC SPELL ATTACK)$/;
/** What a level heading prints after its `=== Nth LEVEL ===` that is not a slot count, a row of slot circles, a `+` or `(At Will)`. */
function headingLeftover(tail: string): string {
  return tail
    .replace(SLOT_COUNT, ' ')
    .replace(/\(At Will\)/g, ' ')
    .split(/\s+/)
    .filter((token) => token !== '' && token !== '+' && !/^[OX●○]+$/.test(token))
    .join(' ');
}

const CLASS_NAMES = /^[A-Z][A-Za-z' -]*(?: \/ [A-Z][A-Za-z' -]*)*$/;

/** The casting header as first printed: the lines it took, to recognise the copy every later page repeats. */
interface FirstHeader {
  valuesLine: string;
  classLine: string | null;
}

/**
 * The spell pages of a manifest: the pages `parseSheetPages` marks `spells`, in any order.
 *
 * The importer (S7b) must pass `ledgers: parts.ledgers`, so the lines these pages claim are the lines
 * `parseSheetPages` left, and `knownSources`: the names of the build's classes, subclass, species,
 * background, feats, features and inventory items. Without them every row whose source is not a casting
 * class comes back in `uncertain`. It must also turn each `uncertain` row into an `other` BuildIssue
 * that carries the row's source line (`p<page> l<line>`): a guessed split that nothing lists reaches
 * the sheet unmarked.
 */
export function parseSpells(pages: readonly PageText[], options: SpellsOptions = {}): SpellsResult {
  const result: SpellsResult = {
    casting: [],
    printedCasting: [],
    slots: [],
    spells: [],
    uncertain: [],
    unplaced: [],
    ledgers: new Map(),
  };
  const rows: PendingRow[] = [];
  let first: FirstHeader | null = null;
  let level: number | null = null;
  let previousPage: number | null = null;
  for (const page of [...pages].sort((a, b) => a.page - b.page)) {
    const ledger = options.ledgers?.get(page.page) ?? createLedger(page.page, page.lines);
    result.ledgers.set(page.page, ledger);
    // A list runs on to the next page under the level the page before ended in; after a gap it has nothing to follow.
    if (previousPage === null || page.page !== previousPage + 1) level = null;
    previousPage = page.page;
    for (let line = 1; line <= page.lines.length; line++) {
      const text = page.lines[line - 1];
      if (ledger.isClaimed(line)) continue;
      if (isFurniture(text) || LABEL_LINES.test(text)) {
        ledger.claim(line, 'boilerplate');
        continue;
      }
      const heading = HEADING.exec(text);
      if (heading) {
        level = heading[1] === 'CANTRIPS' ? 0 : Number(heading[2]);
        let n = 0;
        for (const slot of heading[3].matchAll(SLOT_COUNT)) {
          n++;
          result.slots.push({
            id: lineId('slot', page.page, line, n),
            source: sourceOf(page.page, line),
            level,
            max: Number(slot[1]),
            pact: slot[2].startsWith('Pact'),
          });
        }
        // The slot counts, their circles and `(At Will)` are all a heading says; anything else is left for the sheet to list.
        if (headingLeftover(heading[3]) === '') ledger.claim(line, 'build');
        continue;
      }

      const header = readCastingHeader(page.lines, line);
      if (header) {
        if (first === null) {
          header.classes.forEach((className, k) => {
            result.casting.push({ id: lineId('casting', page.page, line, k + 1), source: sourceOf(page.page, line), className, ability: header.abilities[k] });
            result.printedCasting.push({ className, saveDc: header.saveDcs[k], attackBonus: header.attackBonuses[k] });
          });
          first = { valuesLine: text, classLine: header.classLine };
          ledger.claim(line, 'build');
          if (header.classLine !== null) ledger.claimIfFree(line + 1, 'build');
        } else if (first.valuesLine === text && first.classLine === header.classLine) {
          // Every later page repeats the header; only an exact copy is boilerplate.
          ledger.claim(line, 'boilerplate');
          if (header.classLine !== null) ledger.claimIfFree(line + 1, 'boilerplate');
        }
        continue;
      }

      const columns = level === null ? null : readColumns(text);
      const words = columns?.prefix.replace(/ \(Always Prepared\)$/, '').split(/\s+/) ?? [];
      // A name and its source are at least two words; a row with one has nothing to tell them apart by.
      if (columns && level !== null && words.length >= 2) {
        rows.push({ page: page.page, line, level, columns, words });
        ledger.claim(line, 'build');
      }
    }
  }

  const known = new Set<string>([...(options.knownSources ?? []), ...result.casting.map((line) => line.className)].map(norm));
  const cuts = splitNames(rows, known);
  rows.forEach((row, i) => {
    const { cut, sure } = cuts[i];
    const printedName = row.words.slice(0, cut).join(' ');
    const name = printedName.replace(RITUAL_MARK, '');
    // The mark leaves the name; a time cell with no `+ 10m` does not say it, so the notes do.
    const isRitual = name !== printedName && !row.columns.castingTime.includes('+');
    const notes = !isRitual ? row.columns.notes : row.columns.notes === '' ? 'Ritual' : `Ritual, ${row.columns.notes}`;
    const spell: SpellLine = {
      id: lineId('spell', row.page, row.line),
      source: sourceOf(row.page, row.line),
      name,
      level: row.level,
      from: row.words.slice(cut).join(' '),
      state: row.columns.state,
      saveOrAttack: row.columns.saveOrAttack,
      castingTime: row.columns.castingTime,
      range: row.columns.range,
      components: row.columns.components,
      duration: row.columns.duration,
      notes,
      book: row.columns.book,
    };
    const ref = linkRef(row.columns.book, name, LINK_CATEGORIES.spells);
    if (ref !== undefined) spell.ref = ref;
    result.spells.push(spell);
    if (!sure) result.uncertain.push({ page: row.page, line: row.line, text: result.ledgers.get(row.page)?.textOf(row.line) ?? '' });
  });

  for (const [, ledger] of result.ledgers) result.unplaced.push(...ledger.unclaimed());
  return result;
}

interface CastingHeader {
  classes: string[];
  abilities: Ability[];
  saveDcs: number[];
  attackBonuses: number[];
  /** The class names when they are on a line of their own after the values (a real export); null when the values line holds them. */
  classLine: string | null;
}

/**
 * The casting header that starts at 1-based `line`: either one line, `Warlock / Wizard CHA / INT
 * 14 / 13 +6 / +5` (class names first), or the values (`CHA / INT 13 / 15 +5 / +7`) with the class
 * names (`Sorcerer / Wizard`) on the line after. Null when the line is no header, when the line after
 * the values is a label, furniture or not a list of capitalised names, or when it names a
 * different number of classes than abilities.
 */
function readCastingHeader(lines: readonly string[], line: number): CastingHeader | null {
  const text = lines[line - 1];
  const shape = (classes: string[], values: readonly string[], classLine: string | null): CastingHeader | null => {
    const abilities = values[0].split(' / ');
    if (classes.length !== abilities.length || !abilities.every((a) => ABILITIES.has(a))) return null;
    return {
      classes,
      abilities: abilities.map((a) => a.toLowerCase() as Ability),
      saveDcs: values[1].split(' / ').map(Number),
      attackBonuses: values[2].split(' / ').map(Number),
      classLine,
    };
  };
  const alone = HEADER_VALUES.exec(text);
  if (alone) {
    const next = lines[line] ?? '';
    const isClassLine = CLASS_NAMES.test(next) && !LABEL_LINES.test(next) && !isFurniture(next);
    return isClassLine ? shape(next.split(' / '), alone.slice(1), next) : null;
  }
  const prefixed = HEADER_PREFIXED.exec(text);
  return prefixed ? shape(prefixed[1].split(' / '), prefixed.slice(2), null) : null;
}
