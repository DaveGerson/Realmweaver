/**
 * tests/build5e/import/inventory.test.ts — items and currency (step 1, S6).
 *
 * The synthetic manifests give the layout the spec describes (`P|O Name[ (Attuned)] QTY WEIGHT`
 * under an `EQUIPPED NAME QTY WEIGHT` header, coin labels then their five values). A real export
 * prints rows with no equipped column and the coin values after the page's blocks; short invented
 * pages cover that. Review focus 2: the same name printed twice is two lines with distinct ids.
 */
import { describe, expect, it } from 'vitest';
import { createLedger } from '../../../utils/build5e/import/accounting';
import { parseInventory } from '../../../utils/build5e/import/inventory';
import { srdRef } from '../../../utils/build5e/srd';
import {
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_MARTIAL_EXPECTED,
  type SyntheticExpected,
} from '../../fixtures/build5e/syntheticManifests';

const CASES: [string, SyntheticExpected][] = [
  ['martial', SYNTHETIC_MARTIAL_EXPECTED],
  ['caster', SYNTHETIC_CASTER_EXPECTED],
];

describe.each(CASES)('%s: the inventory page', (_name, expected) => {
  const result = parseInventory(expected.pages[1]);

  it('reads every item with its name, quantity, weight, equipped and attuned, in page order', () => {
    expect(result.items.map(({ name, quantity, weight, equipped, attuned }) => ({ name, quantity, weight, equipped, attuned }))).toEqual(
      expected.inventory,
    );
  });

  it('marks no item as a story item: the page does not say', () => {
    expect(result.items.every((item) => item.storyItem === false)).toBe(true);
  });

  it('reads the five coin values by their labels', () => {
    expect(result.currency).toEqual(expected.currency);
  });

  it('gives each item a distinct id and a source that names its page and line', () => {
    const ids = result.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    const lines = expected.pages[1].split('\n');
    for (const item of result.items) {
      const match = /^p2 l(\d+)$/.exec(item.source ?? '');
      expect(match).not.toBeNull();
      expect(lines[Number(match?.[1]) - 1]).toContain(item.name);
    }
  });

  it('links an item to an SRD rule exactly when the name index has one', () => {
    for (const probe of expected.srdProbes.filter((p) => p.category === 'equipment' || p.category === 'magic_item')) {
      const item = result.items.find((i) => i.name === probe.name);
      if (!item) continue;
      expect(item.ref !== undefined, probe.name).toBe(probe.linked);
      if (probe.linked) {
        expect(item.ref).toBe(srdRef('equipment', probe.name) ?? srdRef('magic_item', probe.name));
      }
    }
  });

  it('leaves the line that is no row unplaced, and nothing else of the items region', () => {
    const wanted = expected.unplaced.filter((u) => u.page === 2);
    expect(result.unplaced).toEqual(wanted);
  });
});

describe('the same name printed twice (review focus 2)', () => {
  it('keeps both daggers, one line each, with distinct ids and sources', () => {
    const result = parseInventory(SYNTHETIC_MARTIAL_EXPECTED.pages[1]);
    const daggers = result.items.filter((item) => item.name === 'Dagger');
    expect(daggers).toHaveLength(2);
    expect(daggers[0].id).not.toBe(daggers[1].id);
    expect(daggers[0].source).not.toBe(daggers[1].source);
  });
});

describe('attunement', () => {
  it('drops the (Attuned) mark from the name and sets attuned', () => {
    const result = parseInventory(SYNTHETIC_MARTIAL_EXPECTED.pages[1]);
    const cloak = result.items.find((item) => item.name === 'Cloak of Elvenkind');
    expect(cloak).toMatchObject({ attuned: true, equipped: true, quantity: 1, weight: '1 lb.' });
  });
});

describe('line accounting on the synthetic inventory page', () => {
  it('claims every item row and the five coin values as build, and reports only the stray line as unplaced', () => {
    const lines = SYNTHETIC_MARTIAL_EXPECTED.pages[1].split('\n');
    const ledger = createLedger(2, lines);
    const result = parseInventory(SYNTHETIC_MARTIAL_EXPECTED.pages[1], { ledger });
    expect(ledger.counts().build).toBe(result.items.length + 5);
    // The coin values start on line 10; everything before it is the page's labels (the page's furniture, not this parser's).
    expect(ledger.unclaimed(10)).toEqual(result.unplaced);
    expect(ledger.unclaimed(1, 9)).toHaveLength(9);
  });
});

describe('the layout of a real export', () => {
  // Coin labels near the top in the order CP EP PP GP SP, the values after the blocks, then three
  // weight totals and the rows with no equipped column. Every value is invented.
  const PAGE = [
    'FEATURES & TRAITS',
    'CP',
    'EP',
    'PP',
    'GP',
    'SP',
    'EQUIPMENT',
    'WEIGHT CARRIED',
    'ENCUMBERED',
    'PUSH/DRAG/LIFT',
    '=== WIZARD FEATURES ===',
    '* Arcane Recovery • PHB-2024 41',
    'You regain spell slots.',
    '8',
    '0',
    '2,610',
    '73',
    '5',
    '51.5 lb.',
    '135 lb.',
    '270 lb.',
    'Quarterstaff 1 4 lb.',
    'Rope (50 feet) 2 --',
    'Caltrops 0 --',
    'Rations 6 12.5 lb.',
    'Cloak of Elvenkind (Attuned) 1 1 lb.',
    'Hello there, this is not a row.',
  ].join('\n');

  const result = parseInventory(PAGE);

  it('maps the five values to the coins by the order of the labels', () => {
    expect(result.currency).toEqual({ cp: 8, ep: 0, pp: 2610, gp: 73, sp: 5 });
  });

  it('reads rows with no equipped column as not equipped', () => {
    expect(result.items.map((i) => [i.name, i.quantity, i.weight, i.equipped, i.attuned])).toEqual([
      ['Quarterstaff', 1, '4 lb.', false, false],
      ['Rope (50 feet)', 2, '--', false, false],
      ['Caltrops', 0, '--', false, false],
      ['Rations', 6, '12.5 lb.', false, false],
      ['Cloak of Elvenkind', 1, '1 lb.', false, true],
    ]);
  });

  it('claims the three weight totals as boilerplate, since they are derived', () => {
    const ledger = createLedger(2, PAGE.split('\n'));
    parseInventory(PAGE, { ledger });
    expect([19, 20, 21].map((line) => ledger.dispositionOf(line))).toEqual(['boilerplate', 'boilerplate', 'boilerplate']);
    expect([14, 15, 16, 17, 18].map((line) => ledger.dispositionOf(line))).toEqual(['build', 'build', 'build', 'build', 'build']);
  });

  it('leaves the line that is no row unplaced', () => {
    expect(result.unplaced).toEqual([{ page: 2, line: 27, text: 'Hello there, this is not a row.' }]);
  });

  it('does not strip a leading P or O from a name when the page has no EQUIPPED header', () => {
    const page = ['CP', 'SP', 'EP', 'GP', 'PP', '0', '0', '0', '0', '0', 'O Ring of Protection 1 --', 'P Staff 1 4 lb.'].join('\n');
    expect(parseInventory(page).items.map((i) => i.name)).toEqual(['O Ring of Protection', 'P Staff']);
  });
});

describe('page 2 of a real export with the ATTUNED MAGIC ITEMS label (it prints each attuned item a second time)', () => {
  // The real text shape: the label stands among page 2's other labels, long before the coin values, and the copies of
  // the attuned items are the last rows of the page, with no mark. Every value is invented.
  const TOP = ['FEATURES & TRAITS', 'CP', 'EP', 'PP', 'GP', 'SP', 'EQUIPMENT', 'WEIGHT CARRIED', 'ENCUMBERED', 'PUSH/DRAG/LIFT', 'ATTUNED MAGIC ITEMS QTY WEIGHT'];
  const BLOCKS = ['=== FEATS ===', '* Alert \u2022 PHB-2024 33', 'You add your Proficiency Bonus to Initiative.'];
  const VALUES = ['8', '0', '2', '73', '5', '51.5 lb.', '135 lb.', '270 lb.'];
  const page = (rows: readonly string[], top: readonly string[] = TOP): string => [...top, ...BLOCKS, ...VALUES, ...rows].join('\n');
  const firstRow = TOP.length + BLOCKS.length + VALUES.length + 1;
  const rowsOf = (text: string) => parseInventory(text).items.map((i) => [i.name, i.quantity, i.attuned]);
  const folds = (text: string) => parseInventory(text).issues.filter((issue) => issue.path === 'inventory.attuned');

  it('folds a last row that repeats an earlier row into it: that row is attuned, no second item', () => {
    const text = page(['Quarterstaff 1 4 lb.', 'Cloak of Elvenkind 1 1 lb.', 'Rope (50 feet) 2 --', 'Cloak of Elvenkind 1 1 lb.']);
    expect(rowsOf(text)).toEqual([
      ['Quarterstaff', 1, false],
      ['Cloak of Elvenkind', 1, true],
      ['Rope (50 feet)', 2, false],
    ]);
    expect(parseInventory(text).items[1].source).toBe(`p2 l${firstRow + 1}`);
  });

  it('claims the copy as build and leaves nothing unplaced', () => {
    const text = page(['Cloak of Elvenkind 1 1 lb.', 'Rope (50 feet) 2 --', 'Cloak of Elvenkind 1 1 lb.']);
    const ledger = createLedger(2, text.split('\n'));
    const result = parseInventory(text, { ledger });
    expect(ledger.dispositionOf(firstRow + 2)).toBe('build');
    expect(result.unplaced).toEqual([]);
  });

  it('tells the owner about each fold with an open issue that names both lines and how to undo it', () => {
    const text = page(['Cloak of Elvenkind 1 1 lb.', 'Rope (50 feet) 2 --', 'Cloak of Elvenkind 1 1 lb.']);
    const [issue] = folds(text);
    expect(issue).toMatchObject({ kind: 'other', category: 'source_missing', status: 'open', source: `p2 l${firstRow + 2}` });
    expect(issue.detail).toContain('Cloak of Elvenkind');
    expect(issue.detail).toContain(`p2 l${firstRow}`);
    expect(issue.detail).toContain('Inventory tab');
  });

  it('folds up to three last rows, each into its own earlier row', () => {
    const text = page([
      'Ring of Protection 1 --',
      'Cloak of Elvenkind 1 1 lb.',
      'Wand of Sparks 1 1 lb.',
      'Dagger 1 1 lb.',
      'Ring of Protection 1 --',
      'Cloak of Elvenkind 1 1 lb.',
      'Wand of Sparks 1 1 lb.',
    ]);
    expect(rowsOf(text)).toEqual([
      ['Ring of Protection', 1, true],
      ['Cloak of Elvenkind', 1, true],
      ['Wand of Sparks', 1, true],
      ['Dagger', 1, false],
    ]);
    const issues = folds(text);
    expect(issues).toHaveLength(3);
    expect(new Set(issues.map((issue) => issue.id)).size).toBe(3);
  });

  it('folds no more than three rows', () => {
    const rows = ['Torch 1 1 lb.', 'Ring of Protection 1 --', 'Cloak of Elvenkind 1 1 lb.', 'Wand of Sparks 1 1 lb.', 'Dagger 1 1 lb.'];
    const text = page([...rows, 'Torch 1 1 lb.', 'Ring of Protection 1 --', 'Cloak of Elvenkind 1 1 lb.', 'Wand of Sparks 1 1 lb.']);
    expect(folds(text)).toHaveLength(3);
    expect(parseInventory(text).items.map((i) => i.name)).toEqual([...rows.map((row) => row.replace(/ 1 (1 lb\.|--)$/, '')), 'Torch']);
  });

  it('marks two rows for two copies of one name', () => {
    const text = page(['Ring of Protection 1 --', 'Ring of Protection 1 --', 'Dagger 1 1 lb.', 'Ring of Protection 1 --', 'Ring of Protection 1 --']);
    expect(rowsOf(text)).toEqual([
      ['Ring of Protection', 1, true],
      ['Ring of Protection', 1, true],
      ['Dagger', 1, false],
    ]);
  });

  it('never folds a last row into its twin just before it (a genuine repeat at the end)', () => {
    const text = page(['Quarterstaff 1 4 lb.', 'Torch 1 1 lb.', 'Torch 1 1 lb.']);
    expect(rowsOf(text)).toEqual([
      ['Quarterstaff', 1, false],
      ['Torch', 1, false],
      ['Torch', 1, false],
    ]);
    expect(folds(text)).toEqual([]);
  });

  it('never folds a repeat in the middle of the list', () => {
    const text = page(['Handaxe 1 2 lb.', 'Dagger 1 1 lb.', 'Handaxe 1 2 lb.', 'Rope (50 feet) 2 --']);
    expect(rowsOf(text).map(([name]) => name)).toEqual(['Handaxe', 'Dagger', 'Handaxe', 'Rope (50 feet)']);
    expect(folds(text)).toEqual([]);
  });

  it('folds only a repeat with the same quantity and weight', () => {
    const text = page(['Arrows 20 1 lb.', 'Shortbow 1 2 lb.', 'Arrows 10 0.5 lb.']);
    expect(rowsOf(text).map(([name]) => name)).toEqual(['Arrows', 'Shortbow', 'Arrows']);
  });

  it('folds nothing on a page that does not print the label', () => {
    const text = page(['Cloak of Elvenkind 1 1 lb.', 'Rope (50 feet) 2 --', 'Cloak of Elvenkind 1 1 lb.'], TOP.slice(0, -1));
    expect(rowsOf(text)).toHaveLength(3);
    expect(folds(text)).toEqual([]);
  });

  it('folds nothing on a continuation page, which prints the label among its furniture but no coins', () => {
    const text = ['ADDITIONAL EQUIPMENT', 'NAME QTY WEIGHT NAME QTY WEIGHT', 'ATTUNED MAGIC ITEMS QTY WEIGHT', 'Lantern, Hooded 1 2 lb.', 'Tinderbox 1 1 lb.', 'Lantern, Hooded 1 2 lb.'].join('\n');
    const result = parseInventory(text, { page: 3 });
    expect(result.items).toHaveLength(3);
    expect(result.issues).toEqual([]);
  });
});

describe('a page with no coin block', () => {
  it('has no inventory: nothing parsed, nothing claimed', () => {
    const text = ['=== FEATS ===', '* Lucky • PHB-2024 34', 'Quarterstaff 1 4 lb.'].join('\n');
    const ledger = createLedger(3, text.split('\n'));
    const result = parseInventory(text, { page: 3, ledger });
    expect(result.items).toEqual([]);
    expect(result.currency).toEqual({ cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 });
    expect(result.unplaced).toEqual([]);
    expect(ledger.claims()).toEqual([]);
  });
});

// ---- the final review: two rows on a line, a page of overflow equipment, a second coin block -----------------------

/** A real-layout inventory page (coins after the blocks, rows with no equipped column) around the given row lines. */
function pageWithRows(rows: readonly string[]): string {
  return ['CP', 'EP', 'PP', 'GP', 'SP', '8', '0', '2', '73', '5', '51.5 lb.', '135 lb.', '270 lb.', ...rows].join('\n');
}

describe('a line that holds two rows (the sheet prints two columns at one height)', () => {
  const result = parseInventory(pageWithRows(['Dagger 2 2 lb. Rope, Hempen (50 feet) 1 10 lb.', 'Torch 5 --']));

  it('reads each row as its own item, with the quantity and weight of its own columns', () => {
    expect(result.items.map((i) => [i.name, i.quantity, i.weight])).toEqual([
      ['Dagger', 2, '2 lb.'],
      ['Rope, Hempen (50 feet)', 1, '10 lb.'],
      ['Torch', 5, '--'],
    ]);
  });

  it('gives the two rows distinct ids and the same source line', () => {
    const [first, second] = result.items;
    expect(first.id).not.toBe(second.id);
    expect(first.source).toBe(second.source);
  });

  it('reads the (Attuned) mark of each row on its own', () => {
    const attuned = parseInventory(pageWithRows(['Staff 1 4 lb. Cloak of Elvenkind (Attuned) 1 1 lb.'])).items;
    expect(attuned.map((i) => [i.name, i.attuned])).toEqual([
      ['Staff', false],
      ['Cloak of Elvenkind', true],
    ]);
  });

  it('claims the line once, as build, and leaves nothing unplaced', () => {
    const lines = pageWithRows(['Dagger 2 2 lb. Rope, Hempen (50 feet) 1 10 lb.']).split('\n');
    const ledger = createLedger(2, lines);
    const read = parseInventory(lines.join('\n'), { ledger });
    expect(read.unplaced).toEqual([]);
    expect(ledger.dispositionOf(14)).toBe('build');
  });

  it('leaves a line unplaced when part of it is no row', () => {
    const read = parseInventory(pageWithRows(['Dagger 2 2 lb. and then some words']));
    expect(read.items).toEqual([]);
    expect(read.unplaced.map((u) => u.text)).toEqual(['Dagger 2 2 lb. and then some words']);
  });
});

describe('a line that holds two rows, in a layout with the equipped column', () => {
  const page = (...rows: string[]) =>
    ['CP', 'SP', 'EP', 'GP', 'PP', '1', '2', '0', '3', '4', 'EQUIPPED NAME QTY WEIGHT', ...rows].join('\n');

  it('reads the P or O mark of each row as that row\u2019s own equipped value, and keeps it out of the name', () => {
    const read = parseInventory(page('P Dagger 2 2 lb. O Shield 1 6 lb.', 'O Rope 1 10 lb. P Cloak of Elvenkind (Attuned) 1 1 lb.'));
    expect(read.items.map((i) => [i.name, i.equipped, i.attuned])).toEqual([
      ['Dagger', true, false],
      ['Shield', false, false],
      ['Rope', false, false],
      ['Cloak of Elvenkind', true, true],
    ]);
    expect(read.unplaced).toEqual([]);
  });

  it('reads a second row that carries no mark as not equipped, with its name whole', () => {
    const read = parseInventory(page('P Staff 1 4 lb. Torch 5 --'));
    expect(read.items.map((i) => [i.name, i.equipped])).toEqual([
      ['Staff', true],
      ['Torch', false],
    ]);
  });

  it('leaves a name that merely starts with P or O alone when the mark is not followed by a space', () => {
    const read = parseInventory(page('P Dagger 2 2 lb. Potion of Healing 1 0.5 lb.'));
    expect(read.items.map((i) => i.name)).toEqual(['Dagger', 'Potion of Healing']);
  });

  it('does not strip a mark from the second row on a layout without the equipped column', () => {
    const read = parseInventory(pageWithRows(['Dagger 2 2 lb. O Ring 1 --']));
    expect(read.items.map((i) => i.name)).toEqual(['Dagger', 'O Ring']);
  });
});

describe('a single row is never split, whatever digits and brackets its name holds', () => {
  const ROWS: [string, string, number, string][] = [
    ['Ink (1 ounce bottle) 1 --', 'Ink (1 ounce bottle)', 1, '--'],
    ['Parchment (one sheet) 10 --', 'Parchment (one sheet)', 10, '--'],
    ['Rope, Hempen (50 feet) 1 10 lb.', 'Rope, Hempen (50 feet)', 1, '10 lb.'],
    ['Arrows (20) 3 1 lb.', 'Arrows (20)', 3, '1 lb.'],
    ['Shield, +1 1 6 lb.', 'Shield, +1', 1, '6 lb.'],
    ['Handaxe 1 2 lb.', 'Handaxe', 1, '2 lb.'],
    ['Handaxe 1 2 lb.', 'Handaxe', 1, '2 lb.'],
    ['Rations (1 day) 6 12.5 lb.', 'Rations (1 day)', 6, '12.5 lb.'],
    ['Pouch of Gems 1 1,000 lb.', 'Pouch of Gems', 1, '1,000 lb.'],
  ];

  it('reads each of these lines as exactly one item, as before', () => {
    const result = parseInventory(pageWithRows(ROWS.map(([line]) => line)));
    expect(result.items.map((i) => [i.name, i.quantity, i.weight])).toEqual(ROWS.map(([, name, qty, weight]) => [name, qty, weight]));
    expect(result.unplaced).toEqual([]);
  });

  it('keeps a repeated name as one row each, with distinct ids', () => {
    const items = parseInventory(pageWithRows(['Handaxe 1 2 lb.', 'Handaxe 1 2 lb.'])).items;
    expect(items).toHaveLength(2);
    expect(items[0].id).not.toBe(items[1].id);
  });
});

describe('a page of overflow equipment with no coin block', () => {
  // The positioned layout prints the labels first, then the values: the blocks, then the item rows.
  const LABELS = ['ADDITIONAL FEATURES & TRAITS', 'ADDITIONAL EQUIPMENT', 'NAME QTY WEIGHT NAME QTY WEIGHT', 'ATTUNED MAGIC ITEMS QTY WEIGHT'];
  const PAGE = [
    ...LABELS,
    '* Tough • PHB-2024 34',
    'Your Hit Point maximum increases.',
    'Lantern, Hooded 1 2 lb.',
    'Tinderbox 1 1 lb. Flask of Oil 3 3 lb.',
    'Potion of Healing 2 1 lb.',
  ].join('\n');

  it('reads the row-shaped lines after the label as items, and nothing before them', () => {
    const result = parseInventory(PAGE, { page: 3 });
    expect(result.items.map((i) => [i.name, i.quantity, i.weight])).toEqual([
      ['Lantern, Hooded', 1, '2 lb.'],
      ['Tinderbox', 1, '1 lb.'],
      ['Flask of Oil', 3, '3 lb.'],
      ['Potion of Healing', 2, '1 lb.'],
    ]);
    expect(result.items[0].source).toBe('p3 l7');
  });

  it('prints no coins, so it reports none and leaves the currency at zero', () => {
    const result = parseInventory(PAGE, { page: 3 });
    expect(result.coinsFound).toBe(false);
    expect(result.currency).toEqual({ cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 });
  });

  it('claims the item rows as build and leaves the feature lines to the block parser', () => {
    const lines = PAGE.split('\n');
    const ledger = createLedger(3, lines);
    parseInventory(PAGE, { page: 3, ledger });
    expect(ledger.claims().map((c) => c.line)).toEqual([7, 8, 9]);
  });

  it('still reads nothing from rows on a page without the ADDITIONAL EQUIPMENT label', () => {
    const text = ['=== FEATS ===', '* Lucky • PHB-2024 34', 'Lantern, Hooded 1 2 lb.'].join('\n');
    expect(parseInventory(text, { page: 3 }).items).toEqual([]);
  });
});

describe('a continuation page, where the label is page furniture (a real export prints it on every one)', () => {
  const LABELS = ['ADDITIONAL FEATURES & TRAITS', 'ADDITIONAL EQUIPMENT', 'NAME QTY WEIGHT NAME QTY WEIGHT', 'ATTUNED MAGIC ITEMS QTY WEIGHT'];

  it('reads no item from a page whose feature text has no row-shaped line, and lists nothing', () => {
    const page = [...LABELS, '* Tough • PHB-2024 34', 'Your Hit Point maximum increases.', 'It grows with each level.'].join('\n');
    const ledger = createLedger(3, page.split('\n'));
    const read = parseInventory(page, { page: 3, ledger });
    expect(read.items).toEqual([]);
    expect(read.unplaced).toEqual([]);
    expect(ledger.claims()).toEqual([]);
  });

  it('starts the rows early on a row-shaped line inside a feature\u2019s text, and lists the lines after it that are no row (never silent)', () => {
    // Known limit: the label is on every continuation page, so the first row-shaped line after it starts the rows.
    // Ruled out: reading rows only after a closing marker; the real export prints none.
    const page = [...LABELS, '* Tough • PHB-2024 34', 'Lantern, Hooded 1 2 lb.', 'and some prose after it.'].join('\n');
    const read = parseInventory(page, { page: 3 });
    expect(read.items.map((i) => i.name)).toEqual(['Lantern, Hooded']);
    expect(read.unplaced.map((u) => u.text)).toEqual(['and some prose after it.']);
  });
});

describe('which layout the rows came in', () => {
  it('says the rows have an equipped column only when the EQUIPPED header is there', () => {
    expect(parseInventory(SYNTHETIC_MARTIAL_EXPECTED.pages[1]).hasEquippedColumn).toBe(true);
    expect(parseInventory(pageWithRows(['Dagger 2 2 lb.'])).hasEquippedColumn).toBe(false);
  });
});
