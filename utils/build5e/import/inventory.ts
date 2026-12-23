/**
 * utils/build5e/import/inventory.ts — items and currency from a sheet page's inventory block.
 *
 * Two layouts carry it. The spec's (and the synthetic manifests'): the coin labels, their five
 * values, an `EQUIPPED NAME QTY WEIGHT` header, then rows `P|O Name[ (Attuned)] QTY WEIGHT`. A
 * real D&D Beyond export prints the labels with the page's other labels, then, after the blocks,
 * the five values, three weight totals (carried, encumbered, push/drag/lift) and rows with no
 * equipped column: `Name QTY WEIGHT`. Both read here. A value is paired with its coin by the
 * order of the labels, which the page chooses.
 *
 * Nothing about a story item is printed, so `storyItem` is false; equipped is only known when the
 * row has its column, and attuned when the row says `(Attuned)` or an attuned copy folds into it (below). The weight totals are
 * derived from the rows and the strength score, so they are claimed as boilerplate, not stored.
 * A row's `ref` links to an SRD equipment or magic item on an exact name (a row prints no book).
 * A line after the coins that is no row stays unplaced, for the sheet to list. Pure.
 *
 * Two more shapes of a real export. The sheet prints its equipment in columns, so one line may hold
 * two rows (`Dagger 2 2 lb. Rope, Hempen (50 feet) 1 10 lb.`); each becomes its own item, with an id
 * `~2` apart and the same source line (with the equipped column, each row keeps its own P or O mark).
 * And a later page of a long inventory has no coin block: its rows are read from the first row-shaped line
 * after an `ADDITIONAL EQUIPMENT` label (a page without that label and without coins has no inventory). That
 * page reports `coinsFound: false`, so its zero currency is never taken for a coin block.
 *
 * The label is NOT a guard. A real export prints `ADDITIONAL EQUIPMENT` and its table headers as page furniture
 * on every continuation features page, whether or not the page holds rows, so on a real export it tells a page of
 * rows from a page of feature text only by what follows it. The rows therefore start at the first row-shaped line
 * after the label, and a row-shaped line inside a feature's text would start them early: the lines after it that
 * are no row go unplaced, so the failure is listed, never silent (the opt-in private test prints `continuationPagesWithRows`, the pages that could).
 * Ruled out: reading every row-shaped line of a page that has no label (a feature's text could look like one), and
 * a closing marker to end the feature text (the real export prints none).
 *
 * The attuned copies. A real export prints each attuned item twice: once among the rows, with no `(Attuned)` mark,
 * and again in the sheet's ATTUNED MAGIC ITEMS box. In the page text the box's label stands among page 2's other
 * labels, long before the coin values, and its copies come out as the last rows of page 2, again with no mark. So on
 * the page that prints the label and the coin block, the last rows (at most three, the attunement limit) are read as
 * copies when each repeats an earlier row (same name in any case, same quantity and weight) that is not the row just
 * before them; a repeat right after its twin is a genuine repeat, and a repeat in the middle of the list is never a
 * copy. Each copy marks its row attuned (two copies of one name mark two rows), is claimed as build and is never a
 * second item, and each fold raises an open `other` issue that names both lines and how to undo it, because the text
 * carries no mark and the fold is the importer's reading. Ruled out: summing the copy as a second item (the sheet
 * would say "×2"), dropping it silently, and reading the rows under the label (the label is nowhere near them).
 */
import type { BuildIssue, InventoryLine } from '../../../types/MechanicalBuild';
import { createLedger, lineId, sourceOf, type Claim, type Ledger, type Unplaced } from './accounting';
import { LINK_CATEGORIES, linkRef } from './link';
import { additionalEquipmentFrom, findCoins, isFurniture, splitItemRows, splitLines, type Coin } from './pages';

export type Currency = Record<Coin, number>;

export interface InventoryResult {
  items: InventoryLine[];
  currency: Currency;
  /** True when the page printed a coin block; false for a page of overflow equipment, whose zero currency means nothing. */
  coinsFound: boolean;
  /** The 1-based line of the first coin value, when `coinsFound`. */
  coinsAt?: number;
  /** True when the page prints the `EQUIPPED NAME QTY WEIGHT` header, so each row says whether it is equipped. */
  hasEquippedColumn: boolean;
  claims: Claim[];
  /** Lines from the coin values to the page end that no parser placed. */
  unplaced: Unplaced[];
  /** One open issue per attuned copy folded into its row (path `inventory.attuned`). */
  issues: BuildIssue[];
}

export interface InventoryOptions {
  page?: number;
  /** Share the page's ledger with the other parsers; one is made when absent. */
  ledger?: Ledger;
}

const WEIGHT_TOTAL = /^\d[\d.,]* lb\.$/;
const HEADER_WITH_EQUIPPED = 'EQUIPPED NAME QTY WEIGHT';
const ATTUNED_MARK = / \(Attuned\)$/;
const EQUIPPED_MARK = /^([PO]) (.+)$/;
const ATTUNED_LABEL = 'ATTUNED MAGIC ITEMS QTY WEIGHT';
const ATTUNED_COPIES = 3; // the attunement limit: the box prints at most three copies

const zeroCurrency = (): Currency => ({ cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 });

export function parseInventory(text: string, options: InventoryOptions = {}): InventoryResult {
  const lines = splitLines(text);
  const page = options.page ?? options.ledger?.page ?? 2;
  const ledger = options.ledger ?? createLedger(page, lines);
  const result: InventoryResult = {
    items: [],
    currency: zeroCurrency(),
    coinsFound: false,
    hasEquippedColumn: lines.includes(HEADER_WITH_EQUIPPED),
    claims: [],
    unplaced: [],
    issues: [],
  };

  const coins = findCoins(lines);
  let cursor: number;
  if (coins !== null) {
    coins.order.forEach((coin, k) => {
      const line = coins.valuesFrom + k;
      result.currency[coin] = Number(lines[line - 1].replace(/,/g, ''));
      ledger.claim(line, 'build');
    });
    result.coinsFound = true;
    result.coinsAt = coins.valuesFrom;

    cursor = coins.valuesFrom + 5;
    for (let totals = 0; totals < 3 && cursor <= lines.length && WEIGHT_TOTAL.test(lines[cursor - 1]); totals++) {
      ledger.claim(cursor, 'boilerplate');
      cursor++;
    }
  } else {
    const from = additionalEquipmentFrom(lines);
    if (from === null) return result;
    cursor = from;
  }

  const withEquipped = result.hasEquippedColumn;
  for (let line = cursor; line <= lines.length; line++) {
    const row = lines[line - 1];
    if (isFurniture(row)) {
      ledger.claim(line, 'boilerplate');
      continue;
    }
    const cells = splitItemRows(row);
    if (cells === null) continue;
    cells.forEach((cell, k) => {
      let name = cell.name;
      // With the equipped column, each row starts with its own P or O mark, also the second row of a line that holds two.
      let equipped = false;
      if (withEquipped) {
        const mark = EQUIPPED_MARK.exec(name);
        if (mark) {
          equipped = mark[1] === 'P';
          name = mark[2];
        }
      }
      const attuned = ATTUNED_MARK.test(name);
      if (attuned) name = name.replace(ATTUNED_MARK, '');
      const item: InventoryLine = {
        id: lineId('item', page, line, k + 1),
        source: sourceOf(page, line),
        name,
        quantity: cell.quantity,
        weight: cell.weight,
        equipped,
        attuned,
        storyItem: false,
      };
      const ref = linkRef(undefined, name, LINK_CATEGORIES.inventory);
      if (ref !== undefined) item.ref = ref;
      result.items.push(item);
    });
    ledger.claim(line, 'build');
  }
  if (coins !== null && lines.includes(ATTUNED_LABEL)) {
    const folded = foldAttunedCopies(result.items, page);
    result.items = folded.items;
    result.issues = folded.issues;
  }

  result.unplaced = ledger.unclaimed(coins?.valuesFrom ?? cursor);
  result.claims = ledger.claims();
  return result;
}

const rowKey = (item: InventoryLine): string => `${item.name.trim().replace(/\s+/g, ' ').toLowerCase()}\u0000${item.quantity}\u0000${item.weight}`;

/**
 * Which earlier row each of the last `count` rows repeats (an index per copy), or null when one has none. A copy
 * matches the first unused row of its key among the rows before the one just before the copies.
 */
function matchCopies(items: readonly InventoryLine[], count: number): number[] | null {
  const firstCopy = items.length - count;
  const candidates = firstCopy - 1; // rows [0, candidates) may be matched; row `candidates` is the one just before
  const used = new Set<number>();
  const matched: number[] = [];
  for (let c = firstCopy; c < items.length; c++) {
    const key = rowKey(items[c]);
    let found = -1;
    for (let r = 0; r < candidates; r++) {
      if (!used.has(r) && rowKey(items[r]) === key) {
        found = r;
        break;
      }
    }
    if (found < 0) return null;
    used.add(found);
    matched.push(found);
  }
  return matched;
}

/**
 * Fold the attuned copies at the end of page 2's rows into their rows (the file's header says when a row is a copy). The
 * longest run of last rows, at most three, that all match goes; a run that fails makes every longer one fail too,
 * since a longer run has more copies and fewer rows to match.
 */
function foldAttunedCopies(items: readonly InventoryLine[], page: number): { items: InventoryLine[]; issues: BuildIssue[] } {
  let best: number[] = [];
  for (let count = 1; count <= ATTUNED_COPIES; count++) {
    const matched = matchCopies(items, count);
    if (matched === null) break;
    best = matched;
  }
  if (best.length === 0) return { items: [...items], issues: [] };
  const firstCopy = items.length - best.length;
  const kept = items.slice(0, firstCopy).map((item, index) => (best.includes(index) ? { ...item, attuned: true } : item));
  const issues = best.map((index, k): BuildIssue => {
    const row = items[index];
    const copy = items[firstCopy + k];
    const where = copy.source ?? `page ${page}`;
    return {
      id: `issue-attuned-${copy.id}`,
      kind: 'other',
      category: 'source_missing',
      path: 'inventory.attuned',
      detail:
        `${row.name} at ${row.source} is marked attuned. The export prints no attunement mark here, but it repeats the row ` +
        `(${copy.quantity}, ${copy.weight}) among the last rows of page ${page}, at ${where}, where it prints the copies of ` +
        `the ATTUNED MAGIC ITEMS box, so the importer read that line as the copy and added no second ${row.name}. ` +
        `If you carry a second one, add it on the Inventory tab; if this one is not attuned, untick it there.`,
      ...(copy.source !== undefined ? { source: copy.source } : {}),
      status: 'open',
    };
  });
  return { items: kept, issues };
}
