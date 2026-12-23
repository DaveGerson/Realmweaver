/**
 * utils/build5e/import/blocks.ts — feature, trait and feat blocks, and resources.
 *
 * A features page is `=== SECTION ===` headings over `* Name • BOOK page` blocks. A block is its
 * header line and the text lines after it, up to the next block or heading; its text is kept as
 * printed, including the `| ...` lines under it (a chosen option, or the block's uses and action
 * cost). A real export adds what the spec's layout does not show:
 *
 * - headings that name the class (`=== MONK FEATURES ===`) or the species (`=== SKYBORN SPECIES
 *   TRAITS ===`), reported as `classSections` / `speciesSection` so the header's species and
 *   background line can be split;
 * - a book code that wraps: `* Name • PHB-2024` then `88`, or `* Name •` then `ZQ 210` (a cell
 *   on a line of its own is taken for the book only when it looks like a code, not a word of
 *   text), or a header with no book and a detached `•` on the next line;
 * - a `| N / Long Rest • 1 Bonus Action` line, which is the block's uses: a resource named for the
 *   block (or for the `| Label: N / Short Rest` label);
 * - a block that continues a section from the previous page, so a page may start with no heading
 *   (`startGroup`, and `endGroup` for the next page);
 * - a `* <Class> Subclass` block whose `| Name` line is the chosen subclass.
 *
 * The group is the section's: class features `class`, species traits `species`, `=== FEATS ===`
 * `feat`, a background section `background`, actions and anything unknown `other`. A block links
 * to an SRD rule (`ref`) by name in its group's categories, gated by its book (`link.ts`). An
 * unknown heading, text before a section's first block and a RESOURCES line that is no row are
 * left unplaced. `parseActionEntries` is the same idea for the action sections of a real first
 * page, where entries have a title line and no star. Pure.
 */
import type { ResourceLine, TextLine } from '../../../types/MechanicalBuild';
import { createLedger, lineId, sourceOf, type Claim, type Ledger, type Unplaced } from './accounting';
import { FEATURE_LINK_CATEGORIES, linkRef } from './link';
import { blocksRegion, echoRange, inventoryStart, isFurniture, splitLines } from './pages';

export type Group = TextLine['group'];

export interface SubclassHint {
  className: string;
  name: string;
  /** The code of the source a parenthetical on the name gives, such as `OLD` for `Gale Domain (OLD)`. */
  book?: string;
  /** The line that names the subclass. */
  source: string;
}

export interface BlocksResult {
  features: TextLine[];
  resources: ResourceLine[];
  subclasses: SubclassHint[];
  /** The class names `=== X FEATURES ===` headings print, as printed (upper case). */
  classSections: string[];
  /** The species name a `=== X SPECIES TRAITS ===` heading prints, as printed (upper case). */
  speciesSection?: string;
  /** The group in force at the end of the page, to start the next page with; null when none was ever set. */
  endGroup: Group | null;
  /**
   * The text lines this page starts with that belong to the last block of the previous page
   * (given as `continuesBlock`), in order; the caller appends them to that block's text.
   */
  continuation: string[];
  claims: Claim[];
  /** Lines of the blocks region that no rule placed. */
  unplaced: Unplaced[];
}

export interface BlocksOptions {
  page?: number;
  /** Share the page's ledger with the other parsers; one is made when absent. */
  ledger?: Ledger;
  /** The section the previous page ended in, for a page that continues it with no heading. */
  startGroup?: Group | null;
  /**
   * The name of the previous page's last block, when this page may carry on its text: the lines
   * before this page's first heading or block, other than the page's furniture and the repeated
   * sheet header, are that block's continuation (and a `| N / Long Rest` among them is its uses).
   */
  continuesBlock?: string;
  /** The sheet header page 1 prints, which every page repeats; it is not a continuation. */
  echo?: readonly string[];
}

/** The SRD rule a feature line links to: its name in its group's categories, if its book allows. */
function featureRef(group: Group, name: string, book: string | undefined): string | undefined {
  return linkRef(book, name, FEATURE_LINK_CATEGORIES[group]);
}

/** The species a `=== X SPECIES TRAITS ===` heading on the page prints, as printed (upper case), if any. */
export function findSpeciesSection(lines: readonly string[]): string | undefined {
  for (const raw of lines) {
    const heading = HEADING.exec(raw);
    if (heading) {
      const kind = classifyHeading(heading[1]);
      if (kind.species) return kind.species;
    }
  }
  return undefined;
}

const BOOK_CELL = /^[A-Za-z][A-Za-z0-9-]*(?: \d+)?$/;
// A cell on a line of its own is a book only when it looks like a code: a token with a digit
// (`PHB-2024`, `zq-2024`) or two or more capitals (`ZQ`, `XGE`), then perhaps a page. A one-word
// line of text ("Special") is not.
const DETACHED_BOOK = /^(?:[A-Za-z]+-?\d[A-Za-z0-9-]*|[A-Z]{2,}[A-Za-z0-9-]*)(?: \d+)?$/;
const HEADING = /^=== (.+) ===$/;
const ACTION_HEADINGS = new Set(['ACTIONS', 'BONUS ACTIONS', 'REACTIONS', 'SPECIAL', 'LEGENDARY ACTIONS']);

interface Heading {
  group: Group | 'resources' | null;
  className?: string;
  species?: string;
}

function classifyHeading(title: string): Heading {
  if (title === 'FEATS') return { group: 'feat' };
  if (title === 'RESOURCES') return { group: 'resources' };
  if (ACTION_HEADINGS.has(title)) return { group: 'other' };
  const background = /^(?:(.+) )?BACKGROUND(?: FEATURES| TRAITS)?$/.exec(title);
  if (background) return { group: 'background' };
  const species = /^(?:(.+) )?SPECIES TRAITS$/.exec(title);
  if (species) return species[1] ? { group: 'species', species: species[1] } : { group: 'species' };
  const features = /^(?:(.+) )?FEATURES$/.exec(title);
  if (features) return features[1] && features[1] !== 'CLASS' ? { group: 'class', className: features[1] } : { group: 'class' };
  return { group: null };
}

export interface Usage {
  max: number;
  recharge: ResourceLine['recharge'];
  /** The words after the uses and rest, such as `1 Bonus Action`; for a recharge that is no rest, that recharge. */
  note: string;
}

function usageOf(max: string, rest: string, tail: string | undefined): Usage {
  const recharge: ResourceLine['recharge'] = /short/i.test(rest) ? 'short' : /long/i.test(rest) ? 'long' : 'other';
  return { max: Number(max), recharge, note: recharge === 'other' ? [rest, tail].filter(Boolean).join(' • ') : (tail ?? '') };
}

const USAGE_LINE = /^\| (?:(.+?): )?(\d+) \/ ([A-Za-z][A-Za-z ]*?)(?: • (.+))?$/;
const USAGE_TITLE = /^(.+?) • (\d+) \/ ([A-Za-z][A-Za-z ]*?)(?: • (.+))?$/;
const RESOURCE_ROW = /^(.+?) (\d+) ([A-Za-z][A-Za-z ]*)$/;

function resourceLine(page: number, line: number, name: string, usage: Usage): ResourceLine {
  return { id: lineId('resource', page, line), source: sourceOf(page, line), name, max: usage.max, recharge: usage.recharge, note: usage.note };
}

interface OpenBlock {
  headerLine: number;
  lastLine: number;
  name: string;
  book?: string;
  group: Group;
  text: string[];
}

export function parseBlocks(text: string, options: BlocksOptions = {}): BlocksResult {
  const lines = splitLines(text);
  const page = options.page ?? options.ledger?.page ?? 3;
  const ledger = options.ledger ?? createLedger(page, lines);
  const result: BlocksResult = {
    features: [],
    resources: [],
    subclasses: [],
    classSections: [],
    endGroup: options.startGroup ?? null,
    continuation: [],
    claims: [],
    unplaced: [],
  };
  const region = blocksRegion(lines);

  if (options.continuesBlock !== undefined) {
    const leadEnd = (region?.from ?? inventoryStart(lines) ?? lines.length + 1) - 1;
    const repeated = echoRange(lines, options.echo);
    const headerLines = new Set(options.echo);
    for (let line = 1; line <= leadEnd; line++) {
      const raw = lines[line - 1];
      if (isFurniture(raw) || ledger.isClaimed(line)) continue;
      // The repeated sheet header is not the block's text, and neither is any single line of it:
      // a header this page prints unlike page 1 is left to the furniture claim, or to unplaced.
      if (repeated && line >= repeated.from && line <= repeated.to) continue;
      if (headerLines.has(raw)) continue;
      ledger.claim(line, 'build');
      result.continuation.push(raw);
      const uses = raw.startsWith('| ') ? USAGE_LINE.exec(raw) : null;
      if (uses) result.resources.push(resourceLine(page, line, uses[1] ?? options.continuesBlock, usageOf(uses[2], uses[3], uses[4])));
    }
  }
  if (region === null) {
    result.claims = ledger.claims();
    return result;
  }

  let group: Group | null = options.startGroup ?? null;
  let resourcesMode = false;
  let open: OpenBlock | null = null;

  function close(): void {
    if (open === null) return;
    const block = open;
    open = null;
    const body = block.text.join('\n');
    const feature: TextLine = {
      id: lineId('feature', page, block.headerLine),
      source: sourceOf(page, block.headerLine),
      name: block.name,
      group: block.group,
      text: body,
    };
    if (block.book !== undefined) feature.book = block.book;
    const ref = featureRef(block.group, block.name, block.book);
    if (ref !== undefined) feature.ref = ref;
    result.features.push(feature);
  }

  for (let line = region.from; line <= region.to; line++) {
    const raw = lines[line - 1];

    const heading = HEADING.exec(raw);
    if (heading) {
      close();
      const kind = classifyHeading(heading[1]);
      if (kind.group === null) {
        group = 'other';
        resourcesMode = false;
        continue; // an unknown heading is left unplaced
      }
      ledger.claim(line, 'boilerplate');
      if (kind.className) result.classSections.push(kind.className);
      if (kind.species && result.speciesSection === undefined) result.speciesSection = kind.species;
      if (kind.group === 'resources') {
        resourcesMode = true;
      } else {
        resourcesMode = false;
        group = kind.group;
      }
      continue;
    }

    if (raw.startsWith('* ')) {
      close();
      resourcesMode = false;
      const header = readHeader(lines, line, region.to);
      ledger.claimRange(line, line + header.consumed, 'build');
      open = { headerLine: line, lastLine: line + header.consumed, name: header.name, group: group ?? 'other', text: [] };
      if (header.book !== undefined) open.book = header.book;
      line += header.consumed;
      continue;
    }

    if (resourcesMode) {
      const row = RESOURCE_ROW.exec(raw);
      if (row) {
        result.resources.push(resourceLine(page, line, row[1], usageOf(row[2], row[3], undefined)));
        ledger.claim(line, 'build');
      }
      continue; // a line that is no row stays unplaced
    }

    if (open === null) continue; // text before the first block of a section stays unplaced

    ledger.claim(line, 'build');
    open.text.push(raw);
    open.lastLine = line;
    if (raw.startsWith('| ')) {
      const uses = USAGE_LINE.exec(raw);
      if (uses) result.resources.push(resourceLine(page, line, uses[1] ?? open.name, usageOf(uses[2], uses[3], uses[4])));
      const subclass = /^(.+) Subclass$/.exec(open.name);
      if (subclass && open.group === 'class' && open.text.length === 1) {
        const named = /^\| (.+?)(?: \(([^)]+)\))?$/.exec(raw);
        if (named) {
          const hint: SubclassHint = { className: subclass[1], name: named[1], source: sourceOf(page, line) };
          if (named[2]) hint.book = named[2];
          result.subclasses.push(hint);
        }
      }
    }
  }
  close();

  result.endGroup = group;
  result.unplaced = ledger.unclaimed(region.from, region.to);
  result.claims = ledger.claims();
  return result;
}

interface Header {
  name: string;
  book?: string;
  /** Extra lines after the `* ` line that belong to the header. */
  consumed: number;
}

/** Read the `* Name • BOOK page` line at 1-based `line`, and the wrapped line after it that completes it. */
function readHeader(lines: readonly string[], line: number, last: number): Header {
  const raw = lines[line - 1].slice(2);
  const nextLine = line < last ? lines[line] : undefined;
  const bullet = raw.lastIndexOf(' • ');
  if (bullet >= 0 && BOOK_CELL.test(raw.slice(bullet + 3))) {
    const name = raw.slice(0, bullet);
    const book = raw.slice(bullet + 3);
    if (!/ /.test(book) && nextLine !== undefined && /^\d+$/.test(nextLine)) return { name, book: `${book} ${nextLine}`, consumed: 1 };
    return { name, book, consumed: 0 };
  }
  if (raw.endsWith(' •')) {
    const name = raw.slice(0, -2);
    if (nextLine !== undefined && DETACHED_BOOK.test(nextLine)) {
      const pageLine = line + 1 < last ? lines[line + 1] : undefined;
      if (!/ /.test(nextLine) && pageLine !== undefined && /^\d+$/.test(pageLine)) return { name, book: `${nextLine} ${pageLine}`, consumed: 2 };
      return { name, book: nextLine, consumed: 1 };
    }
    return { name, consumed: 0 };
  }
  if (nextLine === '•') return { name: raw, consumed: 1 };
  return { name: raw, consumed: 0 };
}

// ---- the action sections of a real first page -------------------------------------------------

export interface ActionOptions {
  /** Names an entry that starts before any title, such as `Bonus Actions`. */
  sectionName: string;
}

export interface ActionEntries {
  features: TextLine[];
  resources: ResourceLine[];
}

const STANDARD_ACTIONS = new Set([
  'Attack', 'Magic', 'Dash', 'Disengage', 'Dodge', 'Help', 'Hide', 'Ready', 'Search', 'Utilize', 'Opportunity Attack',
  'Grapple', 'Shove', 'Improvise', 'Two-Weapon Fighting', 'Interact with an Object', 'Study', 'Influence',
]);

const isStandardActionsLine = (text: string): boolean =>
  text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .every((part) => STANDARD_ACTIONS.has(part));

function looksLikeTitle(text: string, previous: string | undefined, hasNext: boolean): boolean {
  if (!hasNext) return false;
  if (text.length > 60 || text.split(/\s+/).length > 7) return false;
  if (!/^[A-Z0-9"“'‘]/.test(text) || /[.,;:!?]$/.test(text)) return false;
  return previous === undefined || /[.!?]$/.test(previous);
}

/**
 * Entries of an action section on a real sheet's first page: a title line (`Name • 2 / Long Rest`
 * when it prints its uses) and the prose under it, no star. Lines already claimed (the attack
 * rows printed among them) are skipped. The standard actions list is boilerplate. A title is told
 * from prose by its shape, so a split may be wrong, but every line lands in some entry.
 */
export function parseActionEntries(ledger: Ledger, from: number, to: number, options: ActionOptions): ActionEntries {
  const page = ledger.page;
  const free: number[] = [];
  for (let line = from; line <= to; line++) if (!ledger.isClaimed(line)) free.push(line);

  const standard = free.findIndex((line) => ledger.textOf(line) === 'Standard Actions');
  if (standard >= 0) {
    ledger.claim(free[standard], 'boilerplate');
    let k = standard + 1;
    while (k < free.length && free[k] === free[k - 1] + 1 && isStandardActionsLine(ledger.textOf(free[k]))) {
      ledger.claim(free[k], 'boilerplate');
      k++;
    }
    free.splice(standard, k - standard);
  }

  const out: ActionEntries = { features: [], resources: [] };
  let entry: { titleLine: number; name: string; body: string[]; lines: number[] } | null = null;

  function finish(): void {
    if (entry === null) return;
    const feature: TextLine = {
      id: lineId('feature', page, entry.titleLine),
      source: sourceOf(page, entry.titleLine),
      name: entry.name,
      group: 'other',
      text: entry.body.join('\n'),
    };
    const ref = featureRef('other', entry.name, undefined);
    if (ref !== undefined) feature.ref = ref;
    out.features.push(feature);
    for (const line of entry.lines) ledger.claim(line, 'build');
    entry = null;
  }

  free.forEach((line, k) => {
    const text = ledger.textOf(line);
    const title = USAGE_TITLE.exec(text);
    const previous = k > 0 ? ledger.textOf(free[k - 1]) : undefined;
    if (title) {
      finish();
      entry = { titleLine: line, name: title[1], body: [], lines: [line] };
      out.resources.push(resourceLine(page, line, title[1], usageOf(title[2], title[3], title[4])));
    } else if (looksLikeTitle(text, previous, k + 1 < free.length)) {
      finish();
      entry = { titleLine: line, name: text, body: [], lines: [line] };
    } else if (entry === null) {
      entry = { titleLine: line, name: options.sectionName, body: [text], lines: [line] };
    } else {
      entry.body.push(text);
      entry.lines.push(line);
    }
  });
  finish();
  return out;
}

