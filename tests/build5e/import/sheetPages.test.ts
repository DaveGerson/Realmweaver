/**
 * tests/build5e/import/sheetPages.test.ts — line accounting over the pages the sheet parsers own
 * (step 1, S6).
 *
 * Plan S6: "Line accounting: placed + story + boilerplate + unplaced equals all lines." Every
 * line of every page text ends up in exactly one of four places. The pages S6 reads are page 1
 * (the sheet) and the features pages (blocks and inventory); the spell and story pages are S7a's
 * and S7b's, and `parseSheetPages` reports them as deferred, claiming nothing on them. On the
 * synthetic manifests the lines left unplaced are exactly the ones the fixture plants.
 */
import { describe, expect, it } from 'vitest';
import { pageTexts } from '../../../utils/build5e/import/pages';
import { parseSheetPages } from '../../../utils/build5e/import/sheetPages';
import { positionedPage, SHEET_HEADER, SHEET_PAGE_1, SHEET_PAGE_2, SHEET_PAGE_3, SHEET_PAGE_EQUIPMENT } from './positionedPage';
import {
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_CASTER_MANIFEST,
  SYNTHETIC_MARTIAL_EXPECTED,
  SYNTHETIC_MARTIAL_MANIFEST,
  type SyntheticExpected,
  type SyntheticManifest,
} from '../../fixtures/build5e/syntheticManifests';

const CASES: [string, SyntheticManifest, SyntheticExpected, number[]][] = [
  ['martial', SYNTHETIC_MARTIAL_MANIFEST, SYNTHETIC_MARTIAL_EXPECTED, [4]],
  ['caster', SYNTHETIC_CASTER_MANIFEST, SYNTHETIC_CASTER_EXPECTED, [4, 5]],
];

function parse(manifest: SyntheticManifest) {
  const read = pageTexts(manifest);
  if ('error' in read) throw new Error(read.error);
  return parseSheetPages(read.pages);
}

describe.each(CASES)('%s manifest', (_name, manifest, expected, deferred) => {
  const parts = parse(manifest);

  it('defers the spell and story pages, claiming nothing on them', () => {
    expect(parts.deferred).toEqual(deferred);
    for (const page of deferred) expect(parts.ledgers.get(page)?.claims()).toEqual([]);
  });

  it('accounts for every line of the pages it reads: build + story + boilerplate + unplaced = lines', () => {
    for (const [page, ledger] of parts.ledgers) {
      if (deferred.includes(page)) continue;
      const c = ledger.counts();
      expect(c.build + c.story + c.boilerplate + c.unplaced, `page ${page}`).toBe(ledger.lineCount);
      expect(c.story, `page ${page}`).toBe(0);
    }
  });

  it('leaves unplaced exactly the lines the fixture plants', () => {
    expect(parts.unplaced).toEqual(expected.unplaced.filter((u) => !deferred.includes(u.page)));
  });

  it('keeps no line in two places: on every page the claimed and the unclaimed lines add up to its lines', () => {
    for (const [page, ledger] of parts.ledgers) {
      expect(ledger.claims().length + ledger.unclaimed().length, `page ${page}`).toBe(ledger.lineCount);
    }
    const lines = [...parts.ledgers.values()].reduce((sum, l) => sum + l.lineCount, 0);
    expect(lines).toBe(expected.totalLines);
  });

  it('gathers the lists from every page it reads', () => {
    expect(parts.inventory).toHaveLength(expected.inventory.length);
    expect(parts.features.filter((f) => f.source?.startsWith('p3 '))).toHaveLength(expected.blocks.length);
    expect(parts.resources.map((r) => r.name)).toEqual(expect.arrayContaining(expected.resources.map((r) => r.name)));
    expect(parts.currency).toEqual(expected.currency);
    expect(parts.page1.identity).toEqual(expected.identity);
  });

  it('gives every line in every list a distinct id', () => {
    const ids = [
      ...parts.page1.classes,
      ...parts.page1.attacks,
      ...parts.features,
      ...parts.resources,
      ...parts.inventory,
      ...(parts.page1.species ? [parts.page1.species] : []),
      ...(parts.page1.background ? [parts.page1.background] : []),
    ].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('determinism and purity', () => {
  const ids = (manifest: SyntheticManifest): string[] => {
    const parts = parse(manifest);
    return [
      ...parts.classes,
      ...parts.page1.attacks,
      ...parts.features,
      ...parts.resources,
      ...parts.inventory,
      ...(parts.page1.species ? [parts.page1.species] : []),
      ...(parts.page1.background ? [parts.page1.background] : []),
    ].map((line) => `${line.id}|${line.source}`);
  };

  it('mints the same ids and sources for the same manifest every time, so a re-import keeps them', () => {
    expect(ids(SYNTHETIC_CASTER_MANIFEST)).toEqual(ids(SYNTHETIC_CASTER_MANIFEST));
    expect(ids(SYNTHETIC_MARTIAL_MANIFEST).length).toBeGreaterThan(40);
  });

  it('reads pages that are frozen, changing nothing', () => {
    const read = pageTexts(SYNTHETIC_CASTER_MANIFEST);
    if ('error' in read) throw new Error(read.error);
    for (const page of read.pages) {
      Object.freeze(page.lines);
      Object.freeze(page);
    }
    expect(() => parseSheetPages(read.pages)).not.toThrow();
  });
});

describe('what the page structure lets the parsers share', () => {
  it('counts the same name printed twice as separate lines in every list (review focus 2)', () => {
    const martial = parse(SYNTHETIC_MARTIAL_MANIFEST);
    for (const dup of SYNTHETIC_MARTIAL_EXPECTED.duplicates) {
      const lines =
        dup.list === 'blocks'
          ? martial.features.filter((f) => f.name === dup.name)
          : dup.list === 'inventory'
            ? martial.inventory.filter((i) => i.name === dup.name)
            : dup.list === 'attacks'
              ? martial.page1.attacks.filter((a) => a.name === dup.name)
              : [];
      expect(lines.length, `${dup.list} ${dup.name}`).toBe(dup.count);
      expect(new Set(lines.map((l) => l.id)).size).toBe(dup.count);
    }
  });

  const mk = (page: number, lines: string[]) => ({ page, text: lines.join('\n'), lines });

  it('carries a section over a page break and takes the species hint from a species heading', () => {
    const parts = parseSheetPages([
      mk(1, [positionedPage(['A', 'Rogue 1 Pat', 'Skyborn Sage (Milestone)'])].join('\n').split('\n')),
      mk(3, ['=== SKYBORN SPECIES TRAITS ===', '* Cloud Step • PHB-2024 190', 'a', '=== FEATS ===', '* Lucky • PHB-2024 34', 'b']),
      mk(4, ['ADDITIONAL FEATURES & TRAITS', '* Keen Edge • PHB-2024 35', 'c']),
    ]);
    expect(parts.speciesHint).toBe('SKYBORN');
    expect(parts.features.map((f) => [f.name, f.group])).toEqual([
      ['Cloud Step', 'species'],
      ['Lucky', 'feat'],
      ['Keen Edge', 'feat'],
    ]);
    expect(parts.page1.species?.name).toBe('Skyborn');
    expect(parts.page1.background?.name).toBe('Sage');
    expect(parts.page1.speciesBasis).toBe('hint');
  });

  it('merges a chosen subclass the blocks name into the class line of that class', () => {
    const parts = parseSheetPages([
      mk(1, positionedPage(['A', 'Druid 5 / Sorcerer 1 Pat', 'Human Soldier (Milestone)']).split('\n')),
      mk(3, ['=== DRUID FEATURES ===', '* Druid Subclass • PHB-2024 44', '| Circle of the Land']),
    ]);
    expect(parts.subclasses).toEqual([{ className: 'Druid', name: 'Circle of the Land', source: 'p3 l3' }]);
    expect(parts.classes.map((c) => [c.name, c.level, c.subclass])).toEqual([
      ['Druid', 5, 'Circle of the Land'],
      ['Sorcerer', 1, undefined],
    ]);
    expect(parts.page1.classes[0].subclass).toBeUndefined();
  });

  it('appends the text a page starts with to the last block of the page before, uses included', () => {
    const header = ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)'];
    const parts = parseSheetPages([
      mk(1, positionedPage(header).split('\n')),
      mk(2, ['FEATURES & TRAITS', ...header, '=== FEATS ===', '* Keen Edge • PHB-2024 35', 'Ability Score Increase.', '* Titan Form • YYE 1', 'You grow.']),
      mk(3, ['ADDITIONAL FEATURES & TRAITS', 'SPECIES', ...header, 'Bonus Action a number of times.', '| Titan Form: 3 / Long Rest • 1 Bonus Action', '* Lucky • PHB-2024 34', 'Luck.']),
    ]);
    const titan = parts.features.find((f) => f.name === 'Titan Form');
    expect(titan?.text).toBe('You grow.\nBonus Action a number of times.\n| Titan Form: 3 / Long Rest • 1 Bonus Action');
    expect(parts.features.find((f) => f.name === 'Keen Edge')?.text).toBe('Ability Score Increase.');
    expect(parts.resources.map((r) => [r.name, r.max])).toEqual([['Titan Form', 3]]);
    expect(parts.unplaced).toEqual([]);
    expect(parts.ledgers.get(3)?.counts().unplaced).toBe(0);
  });

  it('continues a block and a section only from the features page right before it', () => {
    const header = ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)'];
    const parts = parseSheetPages([
      mk(1, positionedPage(header).split('\n')),
      mk(2, ['FEATURES & TRAITS', '=== FEATS ===', '* Keen Edge • PHB-2024 35', 'Ability Score Increase.']),
      mk(3, ['SPELLCASTING', 'a spell page']),
      mk(4, ['ADDITIONAL FEATURES & TRAITS', 'a stray opening line.', '* Lucky • PHB-2024 34', 'Luck.']),
    ]);
    expect(parts.deferred).toEqual([3]);
    expect(parts.features.find((f) => f.name === 'Keen Edge')?.text).toBe('Ability Score Increase.');
    expect(parts.features.find((f) => f.name === 'Lucky')?.group).toBe('other');
    expect(parts.unplaced.map((u) => [u.page, u.line])).toEqual([[4, 2]]);
  });

  it('repeats the header on a later page as boilerplate when it matches the first page\u2019s', () => {
    const header = ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)'];
    const parts = parseSheetPages([
      mk(1, positionedPage(header).split('\n')),
      mk(2, ['FEATURES & TRAITS', 'SPECIES', ...header, '=== WIZARD FEATURES ===', '* Spellcasting • PHB-2024 41', 'text']),
    ]);
    const ledger = parts.ledgers.get(2);
    expect([3, 4, 5].map((line) => ledger?.dispositionOf(line))).toEqual(['boilerplate', 'boilerplate', 'boilerplate']);
    expect(parts.unplaced).toEqual([]);
  });
});

describe('the header page 1 wraps unlike a later page', () => {
  const mk = (page: number, lines: string[]) => ({ page, text: lines.join('\n'), lines });

  it('is still recognised as repeated: it is boilerplate and no part of the previous block’s text', () => {
    const wrapped = ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage', '(Milestone)']; // page 1: the XP on its own line
    const parts = parseSheetPages([
      mk(1, positionedPage(wrapped).split('\n')),
      mk(2, ['FEATURES & TRAITS', 'SPECIES', ...wrapped, '=== FEATS ===', '* Keen Edge • PHB-2024 35', 'Ability Score Increase.']),
      mk(3, ['ADDITIONAL FEATURES & TRAITS', 'SPECIES', 'Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)', 'more of the text.', '* Lucky • PHB-2024 34', 'Luck.']),
    ]);
    expect(parts.features.find((f) => f.name === 'Keen Edge')?.text).toBe('Ability Score Increase.\nmore of the text.');
    expect([3, 4, 5].map((line) => parts.ledgers.get(3)?.dispositionOf(line))).toEqual(['boilerplate', 'boilerplate', 'boilerplate']);
    expect(parts.unplaced).toEqual([]);
  });
});

describe('a whole sheet in the layout of a real export', () => {
  // The invented first page (SHEET_VALUES), a features-and-inventory page 2 and a page 3 that carries a
  // block over the page break and goes on in the same section (all in positionedPage.ts). Nothing here
  // comes from a real character; the layout is the one the parsers document.
  const PAGE_1 = SHEET_PAGE_1;
  const PAGE_2 = SHEET_PAGE_2;
  const PAGE_3 = SHEET_PAGE_3;
  const mk = (page: number, lines: readonly string[]) => ({ page, text: lines.join('\n'), lines: [...lines] });
  const parts = parseSheetPages([mk(1, PAGE_1), mk(2, PAGE_2), mk(3, PAGE_3)]);

  it('reads page 1 as the positioned layout, with the species split by the page 2 heading', () => {
    expect(parts.page1.layout).toBe('positioned');
    expect(parts.page1.missing).toEqual([]);
    expect(parts.speciesHint).toBe('GNOME');
    expect([parts.page1.species?.name, parts.page1.background?.name, parts.page1.speciesBasis]).toEqual(['Gnome', 'Sage', 'hint']);
    expect(parts.page1.identity).toEqual({ characterName: 'Mira Voss', playerName: 'Pat Quill' });
  });

  it('merges the subclass a block names into the class line', () => {
    expect(parts.classes.map((c) => [c.name, c.level, c.subclass])).toEqual([
      ['Wizard', 3, 'Evoker'],
      ['Fighter', 1, undefined],
    ]);
  });

  it('files the blocks of every page under their sections, after the action entries of page 1', () => {
    expect(parts.features.map((f) => [f.source?.split(' ')[0], f.name, f.group])).toEqual([
      ['p1', 'Arcane Recovery', 'other'],
      ['p1', 'Quick Hands', 'other'],
      ['p2', 'Spellcasting', 'class'],
      ['p2', 'Wizard Subclass', 'class'],
      ['p2', 'Second Wind', 'class'],
      ['p2', 'Gnomish Cunning', 'species'],
      ['p2', 'Alert', 'feat'],
      ['p3', 'Tough', 'feat'],
    ]);
  });

  it('carries the end of a block over the page break and reads its uses', () => {
    expect(parts.features.find((f) => f.name === 'Alert')?.text).toBe(
      'You add your Proficiency Bonus to\nInitiative.\nThe rest of the Alert text.\n| Alert Reroll: 1 / Long Rest',
    );
    expect(parts.resources.map((r) => [r.name, r.max, r.recharge])).toEqual([
      ['Arcane Recovery', 1, 'long'],
      ['Second Wind', 2, 'short'],
      ['Alert Reroll', 1, 'long'],
    ]);
  });

  it('reads the inventory and the coins, and takes the weight totals as derived', () => {
    expect(parts.inventory.map((i) => [i.name, i.quantity, i.weight, i.attuned])).toEqual([
      ['Quarterstaff', 1, '4 lb.', false],
      ['Dagger', 2, '2 lb.', false],
      ['Backpack', 1, '5 lb.', false],
      ['Cloak of Elvenkind', 1, '1 lb.', true],
    ]);
    expect(parts.currency).toEqual({ cp: 5, ep: 0, pp: 0, gp: 140, sp: 11 });
    const totals = PAGE_2.indexOf('14 lb.') + 1;
    expect([0, 1, 2].map((k) => parts.ledgers.get(2)?.dispositionOf(totals + k))).toEqual(['boilerplate', 'boilerplate', 'boilerplate']);
  });

  it('accounts for every line of every page: nothing is unplaced, nothing is claimed twice', () => {
    expect(parts.unplaced).toEqual([]);
    for (const [page, ledger] of parts.ledgers) {
      const c = ledger.counts();
      expect(c.build + c.story + c.boilerplate + c.unplaced, `page ${page}`).toBe(ledger.lineCount);
      expect(c.unplaced, `page ${page}`).toBe(0);
    }
    expect(parts.ledgers.get(1)?.lineCount).toBe(PAGE_1.length);
  });

  it('gives every line in every list a distinct id', () => {
    const ids = [...parts.classes, ...parts.page1.attacks, ...parts.features, ...parts.resources, ...parts.inventory].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('a later page of equipment, and a second coin block (the final review)', () => {
  const mk = (page: number, lines: readonly string[]) => ({ page, text: lines.join('\n'), lines: [...lines] });
  const COIN_LABELS = ['CP', 'EP', 'PP', 'GP', 'SP'];

  describe('the page that prints ADDITIONAL EQUIPMENT and no coins', () => {
    const parts = parseSheetPages([mk(1, SHEET_PAGE_1), mk(2, SHEET_PAGE_2), mk(3, SHEET_PAGE_3), mk(4, SHEET_PAGE_EQUIPMENT)]);

    it('adds its rows to the inventory after page 2\u2019s, one item per cell', () => {
      expect(parts.inventory.map((i) => [i.name, i.quantity, i.weight])).toEqual([
        ['Quarterstaff', 1, '4 lb.'],
        ['Dagger', 2, '2 lb.'],
        ['Backpack', 1, '5 lb.'],
        ['Cloak of Elvenkind', 1, '1 lb.'],
        ['Lantern, Hooded', 1, '2 lb.'],
        ['Ink (1 ounce bottle)', 1, '--'],
        ['Parchment (one sheet)', 10, '--'],
        ['Rope, Hempen (50 feet)', 1, '10 lb.'],
        ['Handaxe', 1, '2 lb.'],
        ['Handaxe', 1, '2 lb.'],
      ]);
      expect(new Set(parts.inventory.map((i) => i.id)).size).toBe(parts.inventory.length);
    });

    it('keeps page 2\u2019s coins: a page with no coin block does not zero them', () => {
      expect(parts.currency).toEqual({ cp: 5, ep: 0, pp: 0, gp: 140, sp: 11 });
    });

    it('keeps the item rows out of the text of the feature above them', () => {
      expect(parts.features.find((f) => f.name === 'Keen Eye')?.text).toBe('You notice what others miss.');
      for (const feature of parts.features) expect(feature.text).not.toMatch(/ lb\.|--$/m);
    });

    it('does not append rows to the block of the page before when the page has no block of its own', () => {
      const rowsOnly = ['ADDITIONAL FEATURES & TRAITS', 'ADDITIONAL EQUIPMENT', 'SPECIES', ...SHEET_HEADER, 'Lantern, Hooded 1 2 lb.', 'Tinderbox 1 1 lb.'];
      const only = parseSheetPages([mk(1, SHEET_PAGE_1), mk(2, SHEET_PAGE_2), mk(3, SHEET_PAGE_3), mk(4, rowsOnly)]);
      expect(only.features.find((f) => f.name === 'Tough')?.text).toBe('Your Hit Point maximum increases.');
      expect(only.features.find((f) => f.name === 'Alert')?.text).not.toContain('lb.');
      expect(only.inventory.slice(-2).map((i) => i.name)).toEqual(['Lantern, Hooded', 'Tinderbox']);
      expect(only.unplaced).toEqual([]);
    });

    it('leaves nothing unplaced and says nothing is wrong with the coins', () => {
      expect(parts.unplaced).toEqual([]);
      expect(parts.issues.filter((issue) => issue.path === 'currency')).toEqual([]);
    });
  });

  describe('page 2 with the ATTUNED MAGIC ITEMS label among its labels, and the attuned copy as its last row', () => {
    // The real text shape: the label among the top labels; the Cloak row prints no mark and comes before the
    // Backpack; its copy ends the rows.
    const SWAP: Record<string, string> = { 'Backpack 1 5 lb.': 'Cloak of Elvenkind 1 1 lb.', 'Cloak of Elvenkind (Attuned) 1 1 lb.': 'Backpack 1 5 lb.' };
    const labelled = [...SHEET_PAGE_2.slice(0, 10), 'ATTUNED MAGIC ITEMS QTY WEIGHT', ...SHEET_PAGE_2.slice(10)].map((line) => SWAP[line] ?? line);
    const page2 = [...labelled, 'Cloak of Elvenkind 1 1 lb.'];
    const parts = parseSheetPages([mk(1, SHEET_PAGE_1), mk(2, page2), mk(3, SHEET_PAGE_3), mk(4, SHEET_PAGE_EQUIPMENT)]);

    it('marks the row attuned, adds no second Cloak and places every line', () => {
      expect(parts.inventory.filter((i) => i.name === 'Cloak of Elvenkind').map((i) => [i.source, i.attuned])).toEqual([[`p2 l${page2.length - 2}`, true]]);
      expect(parts.unplaced).toEqual([]);
    });

    it('carries the fold to the sheet as an open issue', () => {
      expect(parts.issues.filter((issue) => issue.path === 'inventory.attuned').map((issue) => issue.source)).toEqual([`p2 l${page2.length}`]);
    });

    it('leaves the later page\u2019s genuine repeat (Handaxe twice, at its end) alone', () => {
      expect(parts.inventory.filter((i) => i.name === 'Handaxe')).toHaveLength(2);
    });
  });

  describe('a second coin block', () => {
    const second = (values: readonly string[]) => [
      'ADDITIONAL EQUIPMENT',
      ...COIN_LABELS,
      'SPECIES',
      ...SHEET_HEADER,
      ...values,
      'Lantern, Hooded 1 2 lb.',
    ];

    it('does not replace the first when it disagrees: it keeps the first and raises one other issue', () => {
      const parts = parseSheetPages([mk(1, SHEET_PAGE_1), mk(2, SHEET_PAGE_2), mk(3, second(['0', '0', '0', '0', '0']))]);
      expect(parts.currency).toEqual({ cp: 5, ep: 0, pp: 0, gp: 140, sp: 11 });
      const issues = parts.issues.filter((issue) => issue.path === 'currency');
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ kind: 'other', status: 'open' });
      expect(issues[0].detail).toContain('Page 3');
      expect(issues[0].detail).toContain('page 2');
      expect(issues[0].source).toMatch(/^p3 l\d+$/);
      expect(parts.inventory.map((i) => i.name)).toContain('Lantern, Hooded');
    });

    it('raises no issue when it agrees with the first', () => {
      const parts = parseSheetPages([mk(1, SHEET_PAGE_1), mk(2, SHEET_PAGE_2), mk(3, second(['5', '0', '0', '140', '11']))]);
      expect(parts.currency).toEqual({ cp: 5, ep: 0, pp: 0, gp: 140, sp: 11 });
      expect(parts.issues.filter((issue) => issue.path === 'currency')).toEqual([]);
    });
  });
});

describe('items whose equipped state the export does not print (the final review)', () => {
  const mk = (page: number, lines: readonly string[]) => ({ page, text: lines.join('\n'), lines: [...lines] });
  const EQUIPPED = 'The export does not say which items are equipped; tick yours on the Inventory tab.';

  it('raises one other issue, however many pages of rows the layout has', () => {
    const parts = parseSheetPages([mk(1, SHEET_PAGE_1), mk(2, SHEET_PAGE_2), mk(3, SHEET_PAGE_3), mk(4, SHEET_PAGE_EQUIPMENT)]);
    const issues = parts.issues.filter((issue) => issue.path === 'inventory.equipped');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: 'other', category: 'source_missing', detail: EQUIPPED, status: 'open' });
  });

  it('raises none when the sheet has no items at all', () => {
    const parts = parseSheetPages([mk(1, SHEET_PAGE_1), mk(3, SHEET_PAGE_3)]);
    expect(parts.issues.filter((issue) => issue.path === 'inventory.equipped')).toEqual([]);
  });

  it('raises none on a layout that prints the equipped column', () => {
    expect(parse(SYNTHETIC_MARTIAL_MANIFEST).issues.filter((issue) => issue.path === 'inventory.equipped')).toEqual([]);
  });
});

describe('a limited-use feature printed twice (the final review)', () => {
  // Page 1's actions print `Arcane Recovery • 1 / Long Rest`; a features page can print the same feature as a block
  // with its own `| 1 / Long Rest` line. Step 2 tracks uses by name, so two lines of one name must not both stand.
  const mk = (page: number, lines: readonly string[]) => ({ page, text: lines.join('\n'), lines: [...lines] });
  const block = (uses: string): string[] => [
    'ADDITIONAL FEATURES & TRAITS',
    '* Arcane Recovery • PHB-2024 41',
    'You regain spell slots.',
    uses,
  ];
  const read = (uses: string) => parseSheetPages([mk(1, SHEET_PAGE_1), mk(2, SHEET_PAGE_2), mk(3, SHEET_PAGE_3), mk(4, block(uses))]);
  const arcane = (parts: ReturnType<typeof read>) => parts.resources.filter((r) => r.name === 'Arcane Recovery');

  it('keeps one line when the name, the uses and the rest agree, preferring the block’s and naming the other source', () => {
    const parts = read('| 1 / Long Rest');
    const lines = arcane(parts);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ max: 1, recharge: 'long', source: 'p4 l4' });
    expect(lines[0].note).toMatch(/also printed at p1 l\d+/i);
    expect(parts.issues.filter((issue) => issue.path.startsWith('resources.'))).toEqual([]);
  });

  it('leaves the other resources of the sheet alone', () => {
    expect(read('| 1 / Long Rest').resources.map((r) => r.name)).toEqual(['Second Wind', 'Alert Reroll', 'Arcane Recovery']);
  });

  it('keeps both lines and raises one other issue when the uses or the rest disagree', () => {
    const parts = read('| 3 / Long Rest');
    expect(arcane(parts).map((r) => r.max)).toEqual([1, 3]);
    const issues = parts.issues.filter((issue) => issue.path === 'resources.Arcane Recovery');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: 'other', category: 'source_conflict', status: 'open' });
    expect(issues[0].detail).toContain('1 / long rest');
    expect(issues[0].detail).toContain('3 / long rest');
  });

  it('names the rests as the Features tab does, never the stored word', () => {
    const issues = read('| 3 / Short Rest').issues.filter((issue) => issue.path === 'resources.Arcane Recovery');
    expect(issues).toHaveLength(1);
    expect(issues[0].detail).toContain('1 / long rest');
    expect(issues[0].detail).toContain('3 / short rest');
    expect(issues[0].detail).not.toMatch(/\/ (long|short) at /);
  });

  it('compares the name without regard to case', () => {
    const parts = parseSheetPages([
      mk(1, SHEET_PAGE_1),
      mk(2, SHEET_PAGE_2),
      mk(3, SHEET_PAGE_3),
      mk(4, ['ADDITIONAL FEATURES & TRAITS', '* Arcane Recovery • PHB-2024 41', 'text', '| ARCANE RECOVERY: 1 / Long Rest']),
    ]);
    expect(parts.resources.filter((r) => r.name.toLowerCase() === 'arcane recovery')).toHaveLength(1);
  });
});
