/**
 * tests/build5e/import/blocks.test.ts — feature, trait and feat blocks, and resources (step 1, S6).
 *
 * The synthetic manifests' third page gives the layout the spec describes: `=== SECTION ===`
 * headings, `* Name • BOOK page` blocks and a RESOURCES list. Short invented pages cover what a
 * real D&D Beyond export adds: class-named headings, `| ...` lines under a block (a chosen option,
 * or its uses and action cost), a header whose book code wraps onto the next line, and a page that
 * continues a section with no heading. Review focus 2: the same name printed twice is two lines.
 */
import { describe, expect, it } from 'vitest';
import { createLedger } from '../../../utils/build5e/import/accounting';
import { findSpeciesSection, parseActionEntries, parseBlocks } from '../../../utils/build5e/import/blocks';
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

describe.each(CASES)('%s: the features page', (_name, expected) => {
  const result = parseBlocks(expected.pages[2], { page: 3 });

  it('reads every block with its group, name, book and text, in page order', () => {
    expect(
      result.features.map((f) => ({ group: f.group, name: f.name, book: f.book, textLines: f.text === '' ? [] : f.text.split('\n') })),
    ).toEqual(expected.blocks);
  });

  it('reads the resources with their maximum and recharge, and keeps a recharge that is not a rest as the note', () => {
    expect(result.resources.map(({ name, max, recharge }) => ({ name, max, recharge }))).toEqual(
      expected.resources.map(({ name, max, recharge }) => ({ name, max, recharge })),
    );
    for (const [i, r] of expected.resources.entries()) {
      expect(result.resources[i].note).toBe(r.recharge === 'other' ? r.printedRecharge : '');
    }
  });

  it('gives every line a distinct id and a source on page 3', () => {
    const ids = [...result.features, ...result.resources].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const line of [...result.features, ...result.resources]) expect(line.source).toMatch(/^p3 l\d+$/);
  });

  it('names the same-name pairs as separate lines (review focus 2)', () => {
    for (const dup of expected.duplicates.filter((d) => d.list === 'blocks')) {
      const lines = result.features.filter((f) => f.name === dup.name);
      expect(lines).toHaveLength(dup.count);
      expect(new Set(lines.map((l) => l.id)).size).toBe(dup.count);
    }
  });

  it('links a block to an SRD rule exactly where the name index has one and the book allows it', () => {
    const gate = new Set(expected.linkGateBlocked);
    for (const probe of expected.srdProbes.filter((p) => ['class', 'subclass', 'species', 'feat'].includes(p.category))) {
      const lines = result.features.filter((f) => f.name === probe.name);
      for (const line of lines) {
        const wanted = probe.linked && !gate.has(probe.name);
        expect(line.ref !== undefined, `${probe.name} (${line.group})`).toBe(wanted);
      }
    }
    for (const name of gate) {
      for (const line of result.features.filter((f) => f.name === name)) {
        expect(line.ref, name).toBeUndefined();
        expect(line.book).toMatch(/^PHB-2014/);
      }
    }
  });

  it('leaves exactly the stray line of the page unplaced', () => {
    expect(result.unplaced).toEqual(expected.unplaced.filter((u) => u.page === 3));
  });
});

describe('the SRD link of a block follows its group', () => {
  it('links a class feature, a subclass feature, a species trait and a feat to their own rules', () => {
    const page = [
      '=== CLASS FEATURES ===',
      '* Second Wind • PHB-2024 17',
      'text',
      '* Improved Critical • PHB-2024 18',
      'text',
      '=== SPECIES TRAITS ===',
      '* Dwarven Toughness • PHB-2024 21',
      'text',
      '=== FEATS ===',
      '* Alert • PHB-2024 33',
      'text',
    ].join('\n');
    const { features } = parseBlocks(page, { page: 3 });
    expect(features.map((f) => f.ref)).toEqual([
      srdRef('class', 'Second Wind'),
      srdRef('subclass', 'Improved Critical'),
      srdRef('species', 'Dwarven Toughness'),
      srdRef('feat', 'Alert'),
    ]);
    expect(features.every((f) => f.ref !== undefined)).toBe(true);
  });
});

describe('the layout of a real export', () => {
  // An invented page in the shape a real export has: the five coin labels among the page's furniture
  // (in an order the page chooses), a class-named heading, blocks of every header shape, a species
  // heading, feats, and the five coin values with one weight total after the blocks.
  const PAGE = [
    'CP',
    'EP',
    'PP',
    'GP',
    'SP',
    'FEATURES & TRAITS',
    'SPECIES',
    '=== MONK FEATURES ===',
    '* Harbor Stance • PHB-2024 12',
    '* Silent Tread • PHB-2024 12',
    'You can walk across any surface that',
    'would creak under a lesser step.',
    '* Deft Fingers • PHB-2024 13',
    'Tie a knot, light a lamp or pour a drink',
    'as a Bonus Action.',
    '| 1 Bonus Action',
    '* Fighter Subclass • PHB-2024 44',
    '| Champion',
    '* Barbarian Subclass • PHB-2024 40',
    '| Path of the Ember (LGC)',
    '* Echo Lore • PHB-2024 52',
    'You have learned a handful of echoes.',
    '| Pocket Echo • zz-2024',
    'You can cast Echo Step on yourself.',
    '* Lamplighter Ability Score Improvements • PHB-2024',
    '88',
    '| Pick two scores to raise •',
    '* Orchard Ability Score Improvements •',
    'ZQ 210',
    '* Minor Beacon Mark (Tales of the Road)',
    '•',
    'Beacon prose.',
    '=== SKYBORN SPECIES TRAITS ===',
    '* Cloud Step • ZZX 31',
    'As a Bonus Action, you drift upward.',
    '| 3 / Short Rest • 1 Bonus Action',
    '| Cloud Step (Fall): 1',
    'Bonus Action',
    '=== FEATS ===',
    '* Steady Hand • PHB-2024 150',
    'Steady Dice. You have 3 Steady Dice.',
    '| Steady Dice: 3 / Long Rest • Free',
    '* Ember Reserve • PHB-2024 160',
    '| Ember Points: 2 / Short Rest • Free',
    '| Pocket Tome: Rituals: 1 / Long Rest',
    '7',
    '0',
    '0',
    '230',
    '12',
    '29 lb.',
  ].join('\n');
  const LINES = PAGE.split('\n');
  const lineOf = (text: string): number => LINES.indexOf(text) + 1;
  const result = parseBlocks(PAGE, { page: 2 });
  const byName = (name: string) => result.features.filter((f) => f.name === name);

  it('groups blocks by their heading: a class heading, a species heading, feats', () => {
    expect(byName('Silent Tread')[0].group).toBe('class');
    expect(byName('Cloud Step')[0].group).toBe('species');
    expect(byName('Steady Hand')[0].group).toBe('feat');
    expect(result.classSections).toEqual(['MONK']);
    expect(result.speciesSection).toBe('SKYBORN');
    expect(result.endGroup).toBe('feat');
  });

  it('keeps an empty block as a block with no text', () => {
    expect(byName('Harbor Stance')[0].text).toBe('');
  });

  it('keeps `|` lines in the block text as printed', () => {
    expect(byName('Echo Lore')[0].text).toBe(
      'You have learned a handful of echoes.\n| Pocket Echo • zz-2024\nYou can cast Echo Step on yourself.',
    );
  });

  it('reads a book code that wraps onto the next line, with or without a page', () => {
    const wayfarer = byName('Lamplighter Ability Score Improvements')[0];
    expect(wayfarer.book).toBe('PHB-2024 88');
    expect(wayfarer.text).toBe('| Pick two scores to raise •');
    const orchard = byName('Orchard Ability Score Improvements')[0];
    expect(orchard.book).toBe('ZQ 210');
    expect(orchard.text).toBe('');
  });

  it('keeps a header with no book and a detached bullet', () => {
    const mark = byName('Minor Beacon Mark (Tales of the Road)')[0];
    expect(mark.book).toBeUndefined();
    expect(mark.text).toBe('Beacon prose.');
  });

  it('reads the uses a `|` line prints as a resource, named for the label or else the block', () => {
    expect(result.resources.map((r) => [r.name, r.max, r.recharge, r.note])).toEqual([
      ['Cloud Step', 3, 'short', '1 Bonus Action'],
      ['Steady Dice', 3, 'long', 'Free'],
      ['Ember Points', 2, 'short', 'Free'],
      ['Pocket Tome: Rituals', 1, 'long', ''],
    ]);
  });

  it('does not take a `|` line with no uses for a resource', () => {
    expect(result.resources.some((r) => r.name === 'Deft Fingers')).toBe(false);
  });

  it('reads the chosen subclass of a "<Class> Subclass" block, and the source it names', () => {
    expect(result.subclasses).toEqual([
      { className: 'Fighter', name: 'Champion', source: `p2 l${lineOf('| Champion')}` },
      { className: 'Barbarian', name: 'Path of the Ember', book: 'LGC', source: `p2 l${lineOf('| Path of the Ember (LGC)')}` },
    ]);
  });

  it('stops before the coin values, which belong to the inventory', () => {
    const ledger = createLedger(2, LINES);
    parseBlocks(PAGE, { page: 2, ledger });
    const coinStart = LINES.length - 5; // the five values, then the one weight total
    expect(ledger.isClaimed(coinStart)).toBe(false);
    expect(ledger.isClaimed(LINES.length)).toBe(false);
    expect(result.unplaced).toEqual([]);
  });

  it('claims headings as boilerplate and block lines as build, with nothing left over in the region', () => {
    const ledger = createLedger(2, LINES);
    parseBlocks(PAGE, { page: 2, ledger });
    expect(ledger.dispositionOf(lineOf('=== MONK FEATURES ==='))).toBe('boilerplate');
    expect(ledger.dispositionOf(lineOf('* Silent Tread • PHB-2024 12'))).toBe('build');
    expect(ledger.dispositionOf(lineOf('would creak under a lesser step.'))).toBe('build');
    expect(ledger.dispositionOf(lineOf('•'))).toBe('build');
  });
});

describe('a page that continues a section', () => {
  const PAGE = ['ADDITIONAL FEATURES & TRAITS', '* Keen Edge • PHB-2024 35', 'Ability Score Increase.'].join('\n');

  it('takes the group the previous page ended in', () => {
    const { features, endGroup } = parseBlocks(PAGE, { page: 4, startGroup: 'feat' });
    expect(features.map((f) => [f.name, f.group])).toEqual([['Keen Edge', 'feat']]);
    expect(endGroup).toBe('feat');
  });

  it('files a block under other when no section is known', () => {
    const { features } = parseBlocks(PAGE, { page: 4 });
    expect(features[0].group).toBe('other');
  });
});

describe('a block that runs over a page break', () => {
  const COPYRIGHT =
    'TM & © 2018 Wizards of the Coast LLC. ©2018 D&D Beyond | All Rights Reserved. Permission is granted to photo copy this document for personal use.';
  const HEADER = ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)'];
  const PAGE = [
    'ADDITIONAL FEATURES & TRAITS',
    'SPECIES',
    COPYRIGHT,
    ...HEADER,
    'the second roll, and you keep whichever',
    'one you like.',
    '| Keen Edge: Nick: Special',
    '| Keen Edge: Recovery: 1 / Long Rest • Special',
    '=== FEATS ===',
    '* Lucky • PHB-2024 34',
    'Luck Points.',
  ].join('\n');

  it('hands the lines before the first block back as a continuation of the previous page\u2019s last block', () => {
    const ledger = createLedger(3, PAGE.split('\n'));
    const result = parseBlocks(PAGE, { page: 3, ledger, continuesBlock: 'Keen Edge', echo: HEADER });
    expect(result.continuation).toEqual([
      'the second roll, and you keep whichever',
      'one you like.',
      '| Keen Edge: Nick: Special',
      '| Keen Edge: Recovery: 1 / Long Rest • Special',
    ]);
    expect([7, 8, 9, 10].map((l) => ledger.dispositionOf(l))).toEqual(['build', 'build', 'build', 'build']);
    expect([2, 3, 4, 5, 6].map((l) => ledger.isClaimed(l))).toEqual([false, false, false, false, false]);
    expect(result.features.map((f) => f.name)).toEqual(['Lucky']);
  });

  it('reads the uses a continued line prints as a resource, named for its label or else the previous block', () => {
    const result = parseBlocks(PAGE, { page: 3, continuesBlock: 'Keen Edge', echo: HEADER });
    expect(result.resources.map((r) => [r.name, r.max, r.recharge])).toEqual([['Keen Edge: Recovery', 1, 'long']]);
    const bare = parseBlocks(['x', 'more text.', '| 5 / Short Rest • 1 Reaction', '* Lucky • PHB-2024 34', 'y'].join('\n'), {
      page: 3,
      continuesBlock: 'Titan Form',
    });
    expect(bare.resources.map((r) => [r.name, r.max])).toEqual([['Titan Form', 5]]);
  });

  it('leaves those lines unplaced when no block is open to take them', () => {
    const result = parseBlocks(PAGE, { page: 3, echo: HEADER });
    expect(result.continuation).toEqual([]);
    expect(result.unplaced).toEqual([]); // outside the blocks region: the page\u2019s lead is not this parser\u2019s to report
  });
});

describe('a block that runs over a page break, with the sheet header repeated unlike page 1', () => {
  const lead = ['ADDITIONAL FEATURES & TRAITS', 'SPECIES'];
  const rest = ['one you like.', '=== FEATS ===', '* Lucky • PHB-2024 34', 'Luck Points.'];

  function run(printed: string[], echo: string[]) {
    const lines = [...lead, ...printed, ...rest];
    const ledger = createLedger(3, lines);
    const result = parseBlocks(lines.join('\n'), { page: 3, ledger, continuesBlock: 'Keen Edge', echo });
    return { ledger, result, headerAt: lead.length + 1 };
  }

  it('does not take a header page 1 wrapped (the XP on its own line) for the block’s text', () => {
    const { ledger, result, headerAt } = run(['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)'], ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage', '(Milestone)']);
    expect(result.continuation).toEqual(['one you like.']);
    expect([0, 1, 2].map((k) => ledger.isClaimed(headerAt + k))).toEqual([false, false, false]);
  });

  it('does not take a header this page wrapped for the block’s text either', () => {
    const { ledger, result, headerAt } = run(['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage', '(Milestone)'], ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)']);
    expect(result.continuation).toEqual(['one you like.']);
    expect([0, 1, 2, 3].map((k) => ledger.isClaimed(headerAt + k))).toEqual([false, false, false, false]);
  });

  it('never takes a line equal to a header line for the block’s text, even when not all of the header is there', () => {
    const { ledger, result, headerAt } = run(['Mira Voss', 'Wizard 3 Pat Quill'], ['Mira Voss', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)']);
    expect(result.continuation).toEqual(['one you like.']);
    expect([0, 1].map((k) => ledger.isClaimed(headerAt + k))).toEqual([false, false]);
  });
});

describe('a header that wraps its book code', () => {
  const run = (lines: string[]) => parseBlocks(['=== FEATS ===', ...lines].join('\n'), { page: 3 });

  it('takes a detached cell that looks like a book code, with or without a page', () => {
    const { features } = run(['* First Gift •', 'ZZX 31', 'text', '* Second Gift •', 'QQ', 'more', '* Third Gift •', 'zq-2024', 'last']);
    expect(features.map((f) => [f.name, f.book, f.text])).toEqual([
      ['First Gift', 'ZZX 31', 'text'],
      ['Second Gift', 'QQ', 'more'],
      ['Third Gift', 'zq-2024', 'last'],
    ]);
  });

  it('joins a detached code with the page number on the line after it', () => {
    const { features } = run(['* Gift •', 'PHB-2024', '88', 'text']);
    expect(features.map((f) => [f.name, f.book, f.text])).toEqual([['Gift', 'PHB-2024 88', 'text']]);
  });

  it('does not take a one-word body line for the book, so it stays in the text', () => {
    const { features, unplaced } = run(['* Gift •', 'Special', 'then more text.']);
    expect(features.map((f) => [f.name, f.book, f.text])).toEqual([['Gift', undefined, 'Special\nthen more text.']]);
    expect(unplaced).toEqual([]);
  });
});

describe('findSpeciesSection', () => {
  it('finds the species a heading prints, before the page is parsed', () => {
    expect(findSpeciesSection(['x', '=== SKYBORN SPECIES TRAITS ===', '* Cloud Step • PHB-2024 190'])).toBe('SKYBORN');
    expect(findSpeciesSection(['=== SPECIES TRAITS ==='])).toBeUndefined();
    expect(findSpeciesSection(['=== FEATS ==='])).toBeUndefined();
  });
});

describe('what is not a block', () => {
  it('leaves text before the first block of a section, and an unknown heading, unplaced', () => {
    const page = ['=== FEATS ===', 'a stray line', '=== MYSTERY ===', '* Odd • PHB-2024 1', 'body'].join('\n');
    const { features, unplaced } = parseBlocks(page, { page: 3 });
    expect(unplaced.map((u) => u.text)).toEqual(['a stray line', '=== MYSTERY ===']);
    expect(features.map((f) => [f.name, f.group])).toEqual([['Odd', 'other']]);
  });

  it('files a background section under background', () => {
    const { features } = parseBlocks(['=== BACKGROUND FEATURES ===', '* Shelter of the Faithful • PHB-2024 180', 'x'].join('\n'), { page: 3 });
    expect(features[0].group).toBe('background');
  });

  it('reads a page with no blocks as empty', () => {
    const result = parseBlocks('INVENTORY\nCOIN', { page: 2 });
    expect(result.features).toEqual([]);
    expect(result.endGroup).toBeNull();
    expect(result.unplaced).toEqual([]);
  });
});

describe('parseActionEntries (the action sections of a real sheet’s first page)', () => {
  const LINES = [
    'Standard Actions',
    'Attack, Magic, Dash, Disengage, Dodge, Help,',
    'Hide, Ready, Search, Utilize, Opportunity Attack,',
    'Grapple, Shove, Improvise, Two-Weapon Fighting,',
    'Interact with an Object, Study, Influence',
    'Surge of Light • 2 / Long Rest',
    'As a bonus action, you can burst',
    'with light for a minute.',
    'Quick Dodge',
    'You can take the Dodge action',
    'as a Bonus Action.',
    'Wild Mark • 1 / Short Rest',
    'You mark a creature until the end of',
  ];

  function run() {
    const ledger = createLedger(1, LINES);
    const result = parseActionEntries(ledger, 1, LINES.length, { sectionName: 'Bonus Actions' });
    return { ledger, result };
  }

  it('claims the standard actions list as boilerplate', () => {
    const { ledger } = run();
    expect([1, 2, 3, 4, 5].map((l) => ledger.dispositionOf(l))).toEqual(Array(5).fill('boilerplate'));
  });

  it('makes an entry per title, with its text, filed as other', () => {
    const { result } = run();
    expect(result.features.map((f) => [f.name, f.group, f.text])).toEqual([
      ['Surge of Light', 'other', 'As a bonus action, you can burst\nwith light for a minute.'],
      ['Quick Dodge', 'other', 'You can take the Dodge action\nas a Bonus Action.'],
      ['Wild Mark', 'other', 'You mark a creature until the end of'],
    ]);
  });

  it('reads a resource from a title that prints its uses', () => {
    const { result } = run();
    expect(result.resources.map((r) => [r.name, r.max, r.recharge])).toEqual([
      ['Surge of Light', 2, 'long'],
      ['Wild Mark', 1, 'short'],
    ]);
  });

  it('claims every entry line as build and leaves nothing unplaced', () => {
    const { ledger } = run();
    expect(ledger.counts()).toEqual({ build: LINES.length - 5, story: 0, boilerplate: 5, unplaced: 0 });
  });

  it('skips a line another parser has claimed (an attack row inside the section)', () => {
    const lines = ['Quick Dodge', 'You can take the Dodge action', 'Shortsword +4 1d6+2 Piercing Light', 'as a Bonus Action.'];
    const ledger = createLedger(1, lines);
    ledger.claim(3, 'build');
    const { features } = parseActionEntries(ledger, 1, 4, { sectionName: 'Actions' });
    expect(features.map((f) => f.text)).toEqual(['You can take the Dodge action\nas a Bonus Action.']);
  });

  it('keeps a first line with no title as text of an entry named for the section', () => {
    const lines = ['lowercase continuation of a cut off sentence.', 'Next Title', 'Body line.'];
    const ledger = createLedger(1, lines);
    const { features } = parseActionEntries(ledger, 1, 3, { sectionName: 'Special' });
    expect(features.map((f) => f.name)).toEqual(['Special', 'Next Title']);
  });
});
