/**
 * utils/build5e/import/sheetPages.ts — the pages the sheet parsers own, read together.
 *
 * Page 1 is the sheet (`page1.ts`); every other page that is neither the spell page nor the story
 * page is a features page, which holds blocks (`blocks.ts`) and, on a real export's page 2, the
 * inventory (`inventory.ts`). Reading them together is what lets the pieces help each other:
 *
 * - a `=== X SPECIES TRAITS ===` heading names the species, which splits page 1's
 *   `Species Background (XP)` line;
 * - a section a page ends in carries to the next page (the next page number, and a features page),
 *   which may start with blocks and no heading, and the text it starts with goes to the last block;
 * - the header page 1 prints is repeated on later pages, and is recognised there as boilerplate;
 * - the subclass a `<Class> Subclass` block names fills the matching class line.
 *
 * One ledger per page keeps the line accounting: every line of a page ends up in exactly one
 * place. Spell and story pages are left to their own parsers (`deferred`), claiming nothing; the
 * importer composes them in. Pure.
 */
import type { BuildIssue, ClassLevelLine, InventoryLine, ResourceLine, TextLine } from '../../../types/MechanicalBuild';
import { RECHARGE_LABEL } from '../labels';
import { createLedger, lineId, sourceOf, type Ledger, type Unplaced } from './accounting';
import { findSpeciesSection, parseBlocks, type Group, type SubclassHint } from './blocks';
import { parseGenericPages, type GenericPagesResult } from './genericPages';
import { parseInventory, type Currency } from './inventory';
import { claimFurniture, pageKind, type PageKind, type PageText } from './pages';
import { parsePage1, type Page1Result } from './page1';

export interface SheetParts {
  page1: Page1Result;
  /** Page 1's class lines with the subclass a `<Class> Subclass` block names merged in. */
  classes: ClassLevelLine[];
  subclasses: SubclassHint[];
  /** Page 1's action entries, then every features page's blocks, in page and line order. */
  features: TextLine[];
  resources: ResourceLine[];
  inventory: InventoryLine[];
  currency: Currency;
  issues: BuildIssue[];
  /** The species a heading names, as printed (upper case). */
  speciesHint?: string;
  classSections: string[];
  /** A ledger for every page given, keyed by page number. */
  ledgers: Map<number, Ledger>;
  kinds: Map<number, PageKind>;
  /** Pages left to the spell and story parsers. */
  deferred: number[];
  /** Lines of the pages read here that no parser placed, in page and line order. */
  unplaced: Unplaced[];
  /** Present when `page1.layout === 'generic'` (non-DDB 5.5e PDF): multi-page spells/story already read. */
  generic?: GenericPagesResult;
}

export function parseSheetPages(pages: readonly PageText[]): SheetParts {
  const ordered = [...pages].sort((a, b) => a.page - b.page);
  const ledgers = new Map<number, Ledger>();
  const kinds = new Map<number, PageKind>();
  for (const page of ordered) {
    ledgers.set(page.page, createLedger(page.page, page.lines));
    kinds.set(page.page, pageKind(page));
  }
  const featurePages = ordered.filter((page) => kinds.get(page.page) === 'features');
  let speciesHint: string | undefined;
  for (const page of featurePages) speciesHint ??= findSpeciesSection(page.lines);

  const first = ordered.find((page) => page.page === 1);
  const page1 = parsePage1(first?.text ?? '', {
    page: 1,
    ledger: ledgers.get(1) ?? createLedger(1, []),
    ...(speciesHint !== undefined ? { speciesHint } : {}),
  });
  const issues: BuildIssue[] = [];
  if (page1.layout === 'generic') {
    return genericSheetParts(ordered, page1, ledgers, kinds, issues);
  }
  return ddbSheetParts(ordered, featurePages, page1, speciesHint, ledgers, kinds, issues);
}

interface DdbScanState {
  features: TextLine[];
  allResources: ResourceLine[];
  inventory: InventoryLine[];
  subclasses: SubclassHint[];
  classSections: string[];
  currency: Currency;
  firstCoins: { page: number; currency: Currency } | null;
  equippedUnknown: boolean;
  carry: Group | null;
  previousLast: TextLine | null;
  previousPage: number | null;
}

function collectDdbPage(
  page: PageText,
  state: DdbScanState,
  page1: Page1Result,
  ledgers: Map<number, Ledger>,
  issues: BuildIssue[],
): void {
  const ledger = ledgers.get(page.page) as Ledger;
  // A page continues the section and the last block of a page only when it is the very next page;
  // after a spell or story page (or a missing one) its opening lines have nothing to follow.
  if (state.previousPage === null || page.page !== state.previousPage + 1) {
    state.carry = null;
    state.previousLast = null;
  }
  state.previousPage = page.page;
  const blocks = parseBlocks(page.text, {
    page: page.page,
    ledger,
    startGroup: state.carry,
    echo: page1.headerLines,
    ...(state.previousLast !== null ? { continuesBlock: state.previousLast.name } : {}),
  });
  state.carry = blocks.endGroup;
  if (state.previousLast !== null && blocks.continuation.length > 0) {
    state.previousLast.text = [state.previousLast.text, ...blocks.continuation].filter((text) => text !== '').join('\n');
  }
  state.features.push(...blocks.features);
  state.allResources.push(...blocks.resources);
  state.subclasses.push(...blocks.subclasses);
  state.classSections.push(...blocks.classSections);
  state.previousLast = blocks.features[blocks.features.length - 1] ?? state.previousLast;

  const items = parseInventory(page.text, { page: page.page, ledger });
  state.inventory.push(...items.items);
  issues.push(...items.issues);
  if (items.items.length > 0 && !items.hasEquippedColumn) state.equippedUnknown = true;
  if (items.coinsFound) applyDdbCoins(state, page.page, items.coinsAt as number, items.currency, issues);
  claimFurniture(ledger, page1.headerLines);
}

function applyDdbCoins(
  state: DdbScanState,
  page: number,
  coinsAt: number,
  currency: Currency,
  issues: BuildIssue[],
): void {
  if (state.firstCoins === null) {
    state.firstCoins = { page, currency };
    state.currency = currency;
  } else if (!sameCurrency(state.firstCoins.currency, currency)) {
    // The first coin block stands; a later one that disagrees is the owner's to settle, not a silent overwrite.
    issues.push(coinsDisagree(state.firstCoins, page, coinsAt, currency));
  }
}

function ddbSheetParts(
  ordered: readonly PageText[],
  featurePages: readonly PageText[],
  page1: Page1Result,
  speciesHint: string | undefined,
  ledgers: Map<number, Ledger>,
  kinds: Map<number, PageKind>,
  issues: BuildIssue[],
): SheetParts {
  const state: DdbScanState = {
    features: [...page1.features],
    allResources: [...page1.resources],
    inventory: [],
    subclasses: [],
    classSections: [],
    currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    firstCoins: null,
    equippedUnknown: false,
    carry: null,
    previousLast: null,
    previousPage: null,
  };
  for (const page of featurePages) collectDdbPage(page, state, page1, ledgers, issues);

  const resources = mergeResources(state.allResources, issues);
  if (state.equippedUnknown) {
    // Ruled out: guessing equipped from the weight totals or an (Attuned) mark; the page does not say, so it says so.
    issues.push({
      id: 'inventory-equipped-unknown',
      kind: 'other',
      category: 'source_missing',
      path: 'inventory.equipped',
      detail: 'The export does not say which items are equipped; tick yours on the Inventory tab.',
      status: 'open',
    });
  }

  const classes = page1.classes.map((line) => {
    const hint = state.subclasses.find((h) => h.className.toLowerCase() === line.name.toLowerCase());
    return hint && line.subclass === undefined ? { ...line, subclass: hint.name } : line;
  });
  const deferred = ordered.filter((page) => kinds.get(page.page) === 'spells' || kinds.get(page.page) === 'story').map((page) => page.page);
  const unplaced: Unplaced[] = ordered.flatMap((page) => (deferred.includes(page.page) ? [] : (ledgers.get(page.page) as Ledger).unclaimed()));

  return {
    page1,
    classes,
    subclasses: state.subclasses,
    features: state.features,
    resources,
    inventory: state.inventory,
    currency: state.currency,
    issues: [...page1.issues, ...issues],
    ...(speciesHint !== undefined ? { speciesHint } : {}),
    classSections: state.classSections,
    ledgers,
    kinds,
    deferred,
    unplaced,
  };
}

function genericSheetParts(
  ordered: readonly PageText[],
  page1: Page1Result,
  ledgers: Map<number, Ledger>,
  kinds: Map<number, PageKind>,
  issues: BuildIssue[],
): SheetParts {
  const generic = parseGenericPages(ordered, page1, ledgers);
  const resources = mergeResources([...page1.resources, ...generic.resources], issues);
  const unplaced: Unplaced[] = ordered.flatMap((page) => (ledgers.get(page.page) as Ledger).unclaimed());
  return {
    page1,
    classes: generic.classes,
    subclasses: [],
    features: generic.features,
    resources,
    inventory: generic.inventory,
    currency: generic.currency,
    issues: [...page1.issues, ...issues],
    classSections: [],
    ledgers,
    kinds,
    deferred: [],
    unplaced,
    generic,
  };
}

const COIN_ORDER = ['cp', 'sp', 'ep', 'gp', 'pp'] as const;

const sameCurrency = (a: Currency, b: Currency): boolean => COIN_ORDER.every((coin) => a[coin] === b[coin]);

const printedCoins = (currency: Currency): string => COIN_ORDER.map((coin) => `${currency[coin]} ${coin}`).join(', ');

function coinsDisagree(first: { page: number; currency: Currency }, page: number, line: number, later: Currency): BuildIssue {
  return {
    id: lineId('issue-coins', page, line),
    kind: 'other',
    category: 'source_conflict',
    path: 'currency',
    detail:
      `Page ${page} prints a second set of coins (${printedCoins(later)}) that differs from page ${first.page}'s (${printedCoins(first.currency)}). ` +
      `The sheet keeps page ${first.page}'s coins; check which is right.`,
    source: sourceOf(page, line),
    status: 'open',
  };
}

const nameKey = (name: string): string => name.trim().toLowerCase();

/**
 * One resource line per name. A limited-use feature printed on page 1's actions and again as a features-page
 * block gives two lines of one name, and step 2 tracks uses by name. When the lines of a name agree on the uses
 * and the rest, one stands: the block's (the later page's) when there is one, with the other sources named in its
 * note. When they disagree every line stays and an `other` issue says so; it is the owner's to settle. Ruled out:
 * keeping the larger count, which would hide the clash. The order of the lines that stay is the order printed.
 */
function mergeResources(resources: readonly ResourceLine[], issues: BuildIssue[]): ResourceLine[] {
  const byName = new Map<string, ResourceLine[]>();
  for (const line of resources) byName.set(nameKey(line.name), [...(byName.get(nameKey(line.name)) ?? []), line]);

  const dropped = new Set<ResourceLine>();
  const noted = new Map<ResourceLine, ResourceLine>();
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    const first = same[0];
    if (same.every((line) => line.max === first.max && line.recharge === first.recharge)) {
      const onPage1 = (line: ResourceLine): boolean => (line.source ?? '').startsWith('p1 ');
      const keep = same.find((line) => !onPage1(line)) ?? first;
      const others = same.filter((line) => line !== keep);
      const where = others.map((line) => line.source).filter((source): source is string => source !== undefined);
      const alsoAt = where.length > 0 ? `Also printed at ${where.join(', ')}.` : '';
      const note = keep.note || others.find((line) => line.note)?.note || '';
      noted.set(keep, { ...keep, note: [note, alsoAt].filter(Boolean).join(' ') });
      for (const line of others) dropped.add(line);
    } else {
      const printed = same.map((line) => `${line.max} / ${RECHARGE_LABEL[line.recharge]} at ${line.source ?? 'an unknown line'}`).join(' and ');
      issues.push({
        id: `resource-${nameKey(first.name).replace(/[^a-z0-9]+/g, '-')}`,
        kind: 'other',
        category: 'source_conflict',
        path: `resources.${first.name}`,
        detail: `${first.name} is printed more than once with different uses: ${printed}. The sheet keeps every line; step 2 tracks uses by name, so keep the one that is right and remove the others on the Features tab.`,
        ...(first.source !== undefined ? { source: first.source } : {}),
        status: 'open',
      });
    }
  }
  return resources.filter((line) => !dropped.has(line)).map((line) => noted.get(line) ?? line);
}
