/**
 * utils/build5e/import/pages.ts — the page texts of a manifest, and the shape of a page.
 *
 * Step 1 spec, "What the manifests are": a manifest (`rw.private-character-acceptance/1`) is a
 * D&D Beyond PDF export as text, and the text is the importer's only input:
 *
 * - page 1: the observed field `sheet.printed_computed_and_live_state`;
 * - page 2: `inventory.page_2.printed_evidence`;
 * - page N >= 3: `evidence.page_N.complete_text`.
 *
 * The line-level observed fields and `inventory.page_N` (N >= 3) repeat those pages; they serve
 * only as a cross-check (the importer counts the ones whose text is on no page) and are not read
 * here. Line L of page P is `lines[L - 1]` of the page's `lines`, and its `source` is `p<P> l<L>`.
 *
 * Also here, because the block, inventory and story parsers share it: what kind a page is, where
 * its blocks and its coin values are, and the furniture a page repeats (D&D Beyond's labels, its
 * copyright line, and the sheet header that every later page echoes). Pure.
 */
import type { Ledger } from './accounting';

export const MANIFEST_FORMAT = 'rw.private-character-acceptance/1';

export interface PageText {
  /** The printed page number, from 1; a page the manifest lacks leaves a gap rather than a renumbering. */
  page: number;
  text: string;
  lines: string[];
}

/**
 * The lines of a page text. A line loses its trailing spaces, tabs and carriage return, and the first line
 * loses a byte order mark, so a label still reads as the label when another extractor or an editor has left
 * either behind. Leading spaces stay: they can be part of a line's text.
 */
export function splitLines(text: string): string[] {
  return text
    .replace(/^\uFEFF/, '')
    .split('\n')
    .map((line) => line.replace(/[ \t\r]+$/, ''));
}

function pageNumberOf(fieldPath: string): number | null {
  if (fieldPath === 'sheet.printed_computed_and_live_state') return 1;
  if (fieldPath === 'inventory.page_2.printed_evidence') return 2;
  const match = /^evidence\.page_(\d+)\.complete_text$/.exec(fieldPath);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 3 ? n : null;
}

/**
 * The page texts of a manifest (a parsed value, or its JSON text), in page order, or a plain
 * error when the value is not a manifest or has no page texts. Reads only; changes nothing.
 */
export function pageTexts(raw: unknown): { pages: PageText[] } | { error: string } {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { error: 'This file is not a character manifest: it is not valid JSON.' };
    }
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'This file is not a character manifest.' };
  }
  const manifest = value as Record<string, unknown>;
  if (manifest.format !== MANIFEST_FORMAT) {
    return { error: `This file is not a character manifest: its format is not ${MANIFEST_FORMAT}.` };
  }
  const fields = manifest.observed_fields;
  if (!Array.isArray(fields)) return { error: 'This manifest has no page texts to read.' };

  const byPage = new Map<number, string>();
  for (const field of fields) {
    if (field === null || typeof field !== 'object') continue;
    const { field_path: path, value: text } = field as { field_path?: unknown; value?: unknown };
    if (typeof path !== 'string' || typeof text !== 'string') continue;
    const page = pageNumberOf(path);
    if (page !== null && !byPage.has(page)) byPage.set(page, text);
  }
  const first = byPage.get(1);
  if (first === undefined || first.trim() === '') {
    return { error: 'This manifest has no page 1 text (sheet.printed_computed_and_live_state), so there is nothing to read.' };
  }
  const pages = [...byPage.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([page, text]): PageText => ({ page, text, lines: splitLines(text) }));
  return { pages };
}

export type PageKind = 'sheet' | 'features' | 'spells' | 'story';

const SPELL_HEADING = /^=== (?:CANTRIPS|\d+(?:st|nd|rd|th) LEVEL) ===/;

/**
 * What a page holds. Page 1 is the sheet. A spell page has the SPELLCASTING title or a spell
 * level heading; the story page is the one with both a `CHARACTER APPEARANCE` and a
 * `CHARACTER BACKSTORY` heading (the two share a line with other labels on a real export);
 * every other page is features and, on page 2, the inventory.
 */
export function pageKind(page: PageText): PageKind {
  if (page.page === 1) return 'sheet';
  const { lines } = page;
  if (lines[0] === 'SPELLCASTING' || lines.some((line) => SPELL_HEADING.test(line))) return 'spells';
  const appearance = lines.findIndex((line) => line.startsWith('CHARACTER APPEARANCE'));
  if (appearance >= 0 && lines.some((line, i) => i >= appearance && line.startsWith('CHARACTER BACKSTORY'))) return 'story';
  return 'features';
}

export type Coin = 'cp' | 'sp' | 'ep' | 'gp' | 'pp';

export interface CoinLayout {
  /** The coin of each of the five values, in the order the labels (and so the values) are printed. */
  order: Coin[];
  /** The 1-based lines of the five labels, in the same order. */
  labelLines: number[];
  /** The 1-based line of the first of the five values. */
  valuesFrom: number;
}

const COIN_LABEL: Record<string, Coin> = { CP: 'cp', SP: 'sp', EP: 'ep', GP: 'gp', PP: 'pp' };
const COIN_VALUE = /^\d[\d,]*$/;

/**
 * Where a page prints its coins: the five labels (`CP SP EP GP PP`, in whatever order the page
 * lists them) and, after the last of them, the first run of five whole numbers (the values, in
 * label order). Null when the page has no such block.
 */
export function findCoins(lines: readonly string[]): CoinLayout | null {
  const seen = new Map<Coin, number>();
  lines.forEach((line, i) => {
    const coin = COIN_LABEL[line];
    if (coin && !seen.has(coin)) seen.set(coin, i + 1);
  });
  if (seen.size !== 5) return null;
  const labels = [...seen.entries()].sort((a, b) => a[1] - b[1]);
  const lastLabel = labels[4][1];
  for (let i = lastLabel; i + 4 < lines.length; i++) {
    if (lines.slice(i, i + 5).every((line) => COIN_VALUE.test(line))) {
      return { order: labels.map(([coin]) => coin), labelLines: labels.map(([, line]) => line), valuesFrom: i + 1 };
    }
  }
  return null;
}

export interface ItemRow {
  name: string;
  quantity: number;
  /** As printed: `--` or `<n> lb.`. */
  weight: string;
}

// One inventory cell: `Name QTY WEIGHT`. Non-greedy and sticky, so a line the sheet prints with two
// columns at one height (`Dagger 2 2 lb. Rope, Hempen (50 feet) 1 10 lb.`) splits at the first place a name
// is followed by a quantity and a weight, and a name that holds digits or brackets (`Ink (1 ounce bottle) 1 --`)
// is not cut short: only the first quantity-and-weight that ends the cell counts.
const ITEM_CELL = /(.+?) (\d+) (--|\d[\d.,]* lb\.)(?= |$)/y;

/**
 * The item rows one line holds (a single row, or several printed side by side), or null when the line
 * is not made wholly of rows: a line with other words after its last row is no row at all, and stays
 * for the caller to report.
 */
export function splitItemRows(line: string): ItemRow[] | null {
  const rows: ItemRow[] = [];
  let at = 0;
  while (at < line.length) {
    ITEM_CELL.lastIndex = at;
    const cell = ITEM_CELL.exec(line);
    if (cell === null) return null;
    rows.push({ name: cell[1], quantity: Number(cell[2]), weight: cell[3] });
    at = ITEM_CELL.lastIndex;
    if (line[at] === ' ') at++;
  }
  return rows.length > 0 ? rows : null;
}

const ADDITIONAL_EQUIPMENT = 'ADDITIONAL EQUIPMENT';

/**
 * Where the item rows begin on a page with no coin block: the first row-shaped line after an
 * `ADDITIONAL EQUIPMENT` label. A real export prints that label (and `NAME QTY WEIGHT NAME QTY WEIGHT`) as page
 * furniture on every continuation features page, with or without rows, so the label does not say the page has
 * rows: the first row-shaped line after it, past the page's blocks, does. A row-shaped line inside a feature's
 * text would start the rows early (the lines after it that are no row are listed as unplaced, never silent).
 * Null when the page has no such label or no row after it. A row-shaped line on a page without the label and
 * without coins is not read as an item.
 */
export function additionalEquipmentFrom(lines: readonly string[]): number | null {
  const label = lines.indexOf(ADDITIONAL_EQUIPMENT);
  if (label < 0) return null;
  for (let i = label + 1; i < lines.length; i++) {
    if (!isFurniture(lines[i]) && splitItemRows(lines[i]) !== null) return i + 1;
  }
  return null;
}

/**
 * The 1-based line where the page's inventory part starts: the first coin value when the page has a
 * coin block, else the first row after an `ADDITIONAL EQUIPMENT` label; null when it has neither.
 * The block parser stops the line before it.
 */
export function inventoryStart(lines: readonly string[]): number | null {
  return findCoins(lines)?.valuesFrom ?? additionalEquipmentFrom(lines);
}

const SECTION_HEADING = /^=== .+ ===/;

function isSectionHeading(line: string): boolean {
  return SECTION_HEADING.test(line);
}

export interface LineRange {
  /** 1-based, both ends included. */
  from: number;
  to: number;
}

/**
 * The part of a features page the block parser owns: from the first section heading or star
 * block (a page that continues a section starts straight at a block) to the page end, or to the
 * line before the inventory (the coin values, or the first row after an `ADDITIONAL EQUIPMENT` label) when the page also carries it. Null when the page has
 * neither a heading nor a block.
 */
export function blocksRegion(lines: readonly string[]): LineRange | null {
  const start = lines.findIndex((line) => line.startsWith('* ') || isSectionHeading(line));
  if (start < 0) return null;
  const inventory = inventoryStart(lines);
  const to = inventory !== null ? inventory - 1 : lines.length;
  if (to < start + 1) return null;
  return { from: start + 1, to };
}

// D&D Beyond's printed labels and page titles on a features or inventory page, and the labels
// of the synthetic fixtures' inventory page. Exact lines; none of them can be a value.
const FURNITURE_LINES = new Set([
  'FEATURES & TRAITS',
  'ADDITIONAL FEATURES & TRAITS',
  'ADDITIONAL EQUIPMENT',
  'EQUIPMENT',
  'SPECIES',
  'CLASS & LEVEL PLAYER NAME',
  'CHARACTER NAME EXPERIENCE POINTS',
  'BACKGROUND',
  'CP',
  'SP',
  'EP',
  'GP',
  'PP',
  'WEIGHT CARRIED',
  'ENCUMBERED',
  'PUSH/DRAG/LIFT',
  'NAME QTY WEIGHT NAME QTY WEIGHT',
  'ATTUNED MAGIC ITEMS QTY WEIGHT',
  'INVENTORY',
  'COIN',
  'EQUIPPED NAME QTY WEIGHT',
]);
const COPYRIGHT_LINE = /^TM & © \d{4} Wizards of the Coast LLC\./;
const FURNITURE_PATTERNS = [COPYRIGHT_LINE, /^ATTUNED ITEMS \d+ \/ \d+$/, /^WEIGHT CARRIED \d[\d.,]* lb\.$/];

/** True for a line that is only a label, title or copyright notice D&D Beyond prints on every sheet. */
export function isFurniture(line: string): boolean {
  return FURNITURE_LINES.has(line) || FURNITURE_PATTERNS.some((pattern) => pattern.test(line));
}

/**
 * True for D&D Beyond's copyright notice, the one line every page prints. The story page uses this
 * and not `isFurniture`: the owner types their own notes there, and a line that happens to read
 * `EQUIPMENT` or `BACKGROUND` is theirs, not a label of another page.
 */
export function isCopyright(line: string): boolean {
  return COPYRIGHT_LINE.test(line);
}

/**
 * Claim, as boilerplate, the lines of a non-sheet page that every sheet repeats: the labels,
 * titles and copyright line, and the sheet header (`echo`: the name, class and species lines
 * from page 1) when all of it appears in a row, however the page wraps it. Takes only lines
 * nobody has claimed, so call it after the parsers.
 */
export function claimFurniture(ledger: Ledger, echo?: readonly string[]): void {
  const lines: string[] = [];
  for (let line = 1; line <= ledger.lineCount; line++) lines.push(ledger.textOf(line));
  const repeated = echoRange(lines, echo);
  if (repeated) for (let line = repeated.from; line <= repeated.to; line++) ledger.claimIfFree(line, 'boilerplate');
  lines.forEach((text, i) => {
    if (isFurniture(text)) ledger.claimIfFree(i + 1, 'boilerplate');
  });
}

/**
 * The 1-based lines where the sheet header (`echo`) is repeated: consecutive lines whose text,
 * joined with a space, is the header's. A page may wrap the header unlike page 1 (the XP on a line
 * of its own on one and not on the other), so the line breaks need not match. Null when the header
 * is not all there.
 */
export function echoRange(lines: readonly string[], echo: readonly string[] | undefined): LineRange | null {
  if (!echo || echo.length === 0) return null;
  const target = echo.join(' ');
  for (let at = 0; at < lines.length; at++) {
    let joined = '';
    for (let to = at; to < lines.length && joined.length <= target.length; to++) {
      joined = to === at ? lines[to] : `${joined} ${lines[to]}`;
      if (joined === target) return { from: at + 1, to: to + 1 };
    }
  }
  return null;
}
