/**
 * tests/build5e/import/spells.test.ts — the spell pages (step 1, S7a).
 *
 * The synthetic caster gives the layout the spec describes: a casting header line with the class
 * names in front, `=== CANTRIPS ===` and `=== Nth LEVEL === N Slots [+ M Pact Slots]` headers, and
 * rows `O|P Name Source SAVE/ATK TIME RANGE COMP DURATION BOOK page NOTES`. A real D&D Beyond
 * export prints more: the labels over the values, the class names on the line after the ability,
 * DC and attack values, `N Pact` slot headers, circles after the slots, an `(Always Prepared)` mark
 * after the source, a list that runs over several pages (each repeating the header, and the level
 * carrying over), and columns whose text has spaces. Short invented pages in that layout cover it;
 * every spell, source and value in them is made up.
 *
 * Plan S7a "Tests": review focus 2 (the same name printed twice is two lines with distinct ids,
 * both kept), review focus 4 (two casting classes and pact slots parse into two `CastingLine`s and
 * flagged slots), and a synthetic caster's exact spell list.
 */
import { describe, expect, it } from 'vitest';
import { type Ledger } from '../../../utils/build5e/import/accounting';
import { pageTexts, splitLines, type PageText } from '../../../utils/build5e/import/pages';
import { parseSheetPages } from '../../../utils/build5e/import/sheetPages';
import { parseSpells } from '../../../utils/build5e/import/spells';
import { srdRef } from '../../../utils/build5e/srd';
import {
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_CASTER_MANIFEST,
  SYNTHETIC_MARTIAL_MANIFEST,
} from '../../fixtures/build5e/syntheticManifests';

const SPELL_PAGE = 4;

function spellPagesOf(manifest: typeof SYNTHETIC_CASTER_MANIFEST): PageText[] {
  const read = pageTexts(manifest);
  if ('error' in read) throw new Error(read.error);
  return read.pages.filter((page) => page.page === SPELL_PAGE);
}

const casterPages = spellPagesOf(SYNTHETIC_CASTER_MANIFEST);
/** What S7b hands the parser: the names of the character's classes, subclass, species and the like. The casting header gives Warlock and Wizard. */
const CASTER_SOURCES = ['Tiefling', 'Fiend Patron'];
const caster = parseSpells(casterPages, { knownSources: CASTER_SOURCES });
const expected = SYNTHETIC_CASTER_EXPECTED;

/**
 * The notes the importer keeps for an expected spell: as printed, except that a ritual whose time cell
 * has no `+` (a real export prints `1A + 10m` for some rituals and a plain `1A` for others) starts them
 * with `Ritual`, since the `[R]` mark leaves the name and the contract has no ritual field.
 */
function importedNotes(spell: { printedName: string; castingTime: string; notes: string }): string {
  if (!spell.printedName.endsWith(' [R]') || spell.castingTime.includes('+')) return spell.notes;
  return spell.notes === '' ? 'Ritual' : `Ritual, ${spell.notes}`;
}

describe('the synthetic caster: casting header', () => {
  it('reads two casting lines, in header order, with their abilities', () => {
    expect(caster.casting.map(({ className, ability }) => ({ className, ability }))).toEqual(expected.casting);
  });

  it('reads the printed save DC and attack bonus of each class', () => {
    expect(caster.printedCasting).toEqual(expected.printed.casting);
  });

  it('gives each casting line a distinct id and the source line of the header', () => {
    expect(new Set(caster.casting.map((line) => line.id)).size).toBe(2);
    const header = casterPages[0].lines.findIndex((line) => line.startsWith('Warlock / Wizard ')) + 1;
    for (const line of caster.casting) expect(line.source).toBe(`p${SPELL_PAGE} l${header}`);
  });
});

describe('the synthetic caster: slots and pact slots (review focus 4)', () => {
  it('reads the slots of each level and flags the pact slots', () => {
    expect(caster.slots.map(({ level, max, pact }) => ({ level, max, pact }))).toEqual(expected.slots);
  });

  it('keeps the slots and the pact slots of one header as two lines with distinct ids and one source', () => {
    const second = caster.slots.filter((slot) => slot.level === 2);
    expect(second.map((slot) => slot.pact)).toEqual([false, true]);
    expect(second[0].id).not.toBe(second[1].id);
    expect(second[0].source).toBe(second[1].source);
  });

  it('gives every slot line a distinct id', () => {
    expect(new Set(caster.slots.map((slot) => slot.id)).size).toBe(caster.slots.length);
  });
});

describe('the synthetic caster: the spell list', () => {
  it('reads every row with every column, in page order', () => {
    expect(
      caster.spells.map(({ name, level, from, state, saveOrAttack, castingTime, range, components, duration, book, notes }) => ({
        name,
        level,
        from,
        state,
        saveOrAttack,
        castingTime,
        range,
        components,
        duration,
        book,
        notes,
      })),
    ).toEqual(
      expected.spells.map((spell) => ({
        name: spell.name,
        level: spell.level,
        from: spell.from,
        state: spell.state,
        saveOrAttack: spell.saveOrAttack,
        castingTime: spell.castingTime,
        range: spell.range,
        components: spell.components,
        duration: spell.duration,
        book: spell.book,
        notes: importedNotes(spell),
      })),
    );
  });

  it('keeps a ritual no time cell shows in its notes, and leaves the others\' notes as printed', () => {
    const rituals = expected.spells.filter((spell) => spell.printedName.endsWith(' [R]'));
    expect(rituals.map((spell) => spell.name)).toEqual(['Comprehend Languages', 'Detect Magic', 'Find Familiar', 'Identify']);
    for (const spell of caster.spells) {
      const printed = expected.spells.find((e) => e.name === spell.name && e.from === spell.from);
      const isRitual = printed?.printedName.endsWith(' [R]') ?? false;
      expect(spell.notes.startsWith('Ritual'), spell.name).toBe(isRitual);
    }
    expect(caster.spells.find((spell) => spell.name === 'Detect Magic')?.notes).toBe('Ritual, Concentration');
    expect(caster.spells.find((spell) => spell.name === 'Identify')?.notes).toBe('Ritual');
  });

  it('maps O to listed and P to always', () => {
    const lines = casterPages[0].lines;
    for (const spell of caster.spells) {
      const row = lines[Number(/^p4 l(\d+)$/.exec(spell.source ?? '')?.[1]) - 1];
      expect(spell.state).toBe(row.startsWith('P ') ? 'always' : 'listed');
    }
  });

  it('keeps a spell printed from two sources as two lines with distinct ids and sources (review focus 2)', () => {
    for (const { name, count } of expected.duplicates.filter((d) => d.list === 'spells')) {
      const lines = caster.spells.filter((spell) => spell.name === name);
      expect(lines, name).toHaveLength(count);
      expect(new Set(lines.map((line) => line.id)).size, name).toBe(count);
      expect(new Set(lines.map((line) => line.source)).size, name).toBe(count);
      expect(new Set(lines.map((line) => line.from)).size, name).toBe(count);
    }
  });

  it('gives every spell a distinct id and a source naming its page and line', () => {
    expect(new Set(caster.spells.map((spell) => spell.id)).size).toBe(caster.spells.length);
    for (const spell of caster.spells) {
      const line = Number(/^p4 l(\d+)$/.exec(spell.source ?? '')?.[1]);
      expect(casterPages[0].lines[line - 1]).toContain(spell.name);
    }
  });

  it('drops the ritual mark from the name', () => {
    expect(caster.spells.some((spell) => spell.name.includes('[R]'))).toBe(false);
    expect(caster.spells.find((spell) => spell.name === 'Detect Magic')).toBeDefined();
  });

  it('links a spell to its SRD rule exactly when the name index has it and the book allows', () => {
    for (const spell of caster.spells) {
      expect(spell.ref, spell.name).toBe(srdRef('spell', spell.name));
    }
    for (const probe of expected.srdProbes.filter((p) => p.category === 'spell')) {
      const spell = caster.spells.find((s) => s.name === probe.name.replace(/ \[R\]$/, ''));
      expect(spell?.ref !== undefined, probe.name).toBe(probe.linked);
    }
  });
});

describe('the synthetic caster: line accounting', () => {
  it('places every line of the spell page and leaves none unplaced', () => {
    expect(caster.unplaced).toEqual([]);
    expect(caster.uncertain).toEqual([]);
    const ledger = caster.ledgers.get(SPELL_PAGE) as Ledger;
    const counts = ledger.counts();
    expect(counts.unplaced).toBe(0);
    expect(counts.story).toBe(0);
    expect(counts.build + counts.boilerplate).toBe(ledger.lineCount);
  });

  it('claims the labels and the page title as boilerplate and the rest as the build', () => {
    const ledger = caster.ledgers.get(SPELL_PAGE) as Ledger;
    const title = casterPages[0].lines.indexOf('SPELLCASTING') + 1;
    expect(ledger.dispositionOf(title)).toBe('boilerplate');
    const row = casterPages[0].lines.findIndex((line) => line.startsWith('O Eldritch Blast') || line.startsWith('P Eldritch Blast')) + 1;
    expect(ledger.dispositionOf(row)).toBe('build');
  });

  it('shares the ledger the sheet pages made: afterwards nothing on the spell page is unclaimed', () => {
    const read = pageTexts(SYNTHETIC_CASTER_MANIFEST);
    if ('error' in read) throw new Error(read.error);
    const parts = parseSheetPages(read.pages);
    expect(parts.deferred).toContain(SPELL_PAGE);
    const result = parseSpells(
      read.pages.filter((page) => page.page === SPELL_PAGE),
      { ledgers: parts.ledgers },
    );
    expect(result.spells).toHaveLength(expected.spells.length);
    expect((parts.ledgers.get(SPELL_PAGE) as Ledger).unclaimed()).toEqual([]);
  });
});

describe('a manifest without spells', () => {
  it('has no spell page, so nothing comes out', () => {
    const read = pageTexts(SYNTHETIC_MARTIAL_MANIFEST);
    if ('error' in read) throw new Error(read.error);
    const { kinds } = parseSheetPages(read.pages);
    const spellPages = read.pages.filter((page) => kinds.get(page.page) === 'spells');
    expect(read.pages.length).toBeGreaterThan(1);
    expect(spellPages).toEqual([]);
    const result = parseSpells(spellPages);
    expect(result).toMatchObject({ casting: [], printedCasting: [], slots: [], spells: [], unplaced: [], uncertain: [] });
    expect(result.ledgers.size).toBe(0);
  });

  it('finds the caster\'s one spell page by the same page kinds', () => {
    const read = pageTexts(SYNTHETIC_CASTER_MANIFEST);
    if ('error' in read) throw new Error(read.error);
    const { kinds } = parseSheetPages(read.pages);
    expect(read.pages.filter((page) => kinds.get(page.page) === 'spells').map((page) => page.page)).toEqual([SPELL_PAGE]);
  });
});

// ---------------------------------------------------------------------------------------------
// A real export's layout, in short invented pages
// ---------------------------------------------------------------------------------------------

const COPYRIGHT =
  'TM & © 2018 Wizards of the Coast LLC. ©2018 D&D Beyond | All Rights Reserved. Permission is granted to photo copy this document for personal use.';
/** The labels a real export prints over the casting values and the rows, on every spell page. */
const REAL_LABELS: readonly string[] = [
  'SPELLCASTING',
  'CLASS',
  'SPELLCASTING',
  'ABILITY',
  'SPELL SAVE DC SPELL ATTACK',
  'BONUS',
  COPYRIGHT,
  'PAGE REF',
  'SOURCE SAVE/ATK TIME RANGE COMP DURATION',
  'PREP SPELL NAME',
  'SPELLS',
  'NOTES',
];

function pageOf(number: number, lines: readonly string[]): PageText {
  const text = lines.join('\n');
  return { page: number, text, lines: splitLines(text) };
}

/** The first-level heading the short pages use; the rows under it are all the tests read from it. */
const FIRST = '=== 1st LEVEL === 5 Slots OOOOO';
/** The header of an invented single-class page: the values, then the class names on the line after. */
const ONE_CLASS_HEADER = ['CHA 14 +6', 'Sorcerer'];
/** Two pages of an invented Sorcerer / Wizard: the list runs on to the second page, which repeats the header. */
const TWO_CLASS_HEADER = ['CHA / INT 13 / 15 +5 / +7', 'Sorcerer / Wizard'];
const MULTI_PAGE_A = pageOf(5, [
  ...REAL_LABELS,
  ...TWO_CLASS_HEADER,
  '=== CANTRIPS === (At Will)',
  'O Ember Lash Sorcerer +5 1A 60 ft. V,S Instantaneous PHB-2024 372 V/S',
  'O Hollow Chime Hollow Oath -- 1A 30 ft. V 1 minute HHB 12 D: 1m, V',
  FIRST,
  'O Whisper Step Sorcerer -- 1BA 30 ft. V Concentration, up to 30 minutes ZGA 73 D: 30m, V',
  'O Thorn Net Wizard DEX 15 / +7 1A 45 ft./15 ft. Cone V,S,M Instantaneous BFQ 8 ft. Wall, V',
  'O Candle Rite [R] Wizard -- 1A + 10m Self V,S,M 9 hours PHB-2024 366 D: 9h, V/S/M',
]);
const MULTI_PAGE_B = pageOf(6, [
  ...REAL_LABELS,
  ...TWO_CLASS_HEADER,
  'O Frost Lantern (Midwinter Rules) Wizard -- 1A 30 ft. V,S 1 hour PHB-2024 374 D: 1h, V/S',
  '=== 2nd LEVEL === 4 Slots OOOO',
  'P Hearth Ward Stormwright Spells (Always Prepared) -- S 90 ft./60 ft. Sphere V,S Instantaneous PHB-2024 311 Radius 60 ft., V/S',
  'O Sable Veil Wizard CON 13 1R Self V Special 2 hours XGtE 3 V',
  '=== 5th LEVEL ===',
]);
const KNOWN = ['Hollow Oath', 'Stormwright Spells'];

describe('a real export: two classes over two pages (review focus 4)', () => {
  const result = parseSpells([MULTI_PAGE_A, MULTI_PAGE_B], { knownSources: KNOWN });

  it('reads the class names from the line after the ability, DC and attack values', () => {
    expect(result.casting.map(({ className, ability }) => ({ className, ability }))).toEqual([
      { className: 'Sorcerer', ability: 'cha' },
      { className: 'Wizard', ability: 'int' },
    ]);
    expect(result.printedCasting).toEqual([
      { className: 'Sorcerer', saveDc: 13, attackBonus: 5 },
      { className: 'Wizard', saveDc: 15, attackBonus: 7 },
    ]);
  });

  it('makes the casting lines once, from the first page, with distinct ids', () => {
    expect(result.casting).toHaveLength(2);
    expect(new Set(result.casting.map((line) => line.id)).size).toBe(2);
    expect(result.casting.every((line) => line.source === 'p5 l13')).toBe(true);
  });

  it('claims the labels and the header a later page repeats as boilerplate, and the whole of both pages is placed', () => {
    for (const number of [5, 6]) {
      const ledger = result.ledgers.get(number) as Ledger;
      expect(ledger.unclaimed(), `page ${number}`).toEqual([]);
    }
    const second = result.ledgers.get(6) as Ledger;
    for (let line = 1; line <= 14; line++) expect(second.dispositionOf(line), `p6 l${line}`).toBe('boilerplate');
    expect(result.unplaced).toEqual([]);
  });

  it('reads the slots of each level and none for a level that prints none', () => {
    expect(result.slots.map(({ level, max, pact }) => ({ level, max, pact }))).toEqual([
      { level: 1, max: 5, pact: false },
      { level: 2, max: 4, pact: false },
    ]);
  });

  it('puts a row at the top of the next page under the level the page before ended in', () => {
    expect(result.spells.map((spell) => [spell.name, spell.level])).toEqual([
      ['Ember Lash', 0],
      ['Hollow Chime', 0],
      ['Whisper Step', 1],
      ['Thorn Net', 1],
      ['Candle Rite', 1],
      ['Frost Lantern (Midwinter Rules)', 1],
      ['Hearth Ward', 2],
      ['Sable Veil', 2],
    ]);
  });

  it('reads the columns that have spaces and symbols in them', () => {
    const byName = (name: string) => result.spells.find((spell) => spell.name === name);
    expect(byName('Thorn Net')).toMatchObject({
      saveOrAttack: 'DEX 15 / +7',
      range: '45 ft./15 ft. Cone',
      components: 'V,S,M',
      duration: 'Instantaneous',
      book: 'BFQ',
      notes: '8 ft. Wall, V',
    });
    expect(byName('Candle Rite')).toMatchObject({ castingTime: '1A + 10m', range: 'Self', duration: '9 hours', book: 'PHB-2024 366', notes: 'D: 9h, V/S/M' });
    expect(byName('Whisper Step')).toMatchObject({ castingTime: '1BA', duration: 'Concentration, up to 30 minutes', book: 'ZGA 73', notes: 'D: 30m, V' });
    expect(byName('Hearth Ward')).toMatchObject({
      castingTime: 'S',
      range: '90 ft./60 ft. Sphere',
      components: 'V,S',
      book: 'PHB-2024 311',
      notes: 'Radius 60 ft., V/S',
    });
    expect(byName('Sable Veil')).toMatchObject({ saveOrAttack: 'CON 13', duration: 'Special 2 hours', book: 'XGtE 3', notes: 'V' });
  });

  it('takes the (Always Prepared) mark off the source and sets the state from the P', () => {
    const ward = result.spells.find((spell) => spell.name === 'Hearth Ward');
    expect(ward).toMatchObject({ from: 'Stormwright Spells', state: 'always' });
    expect(result.spells.filter((spell) => spell.state === 'always')).toHaveLength(1);
  });

  it('settles where a name ends from the names it is given, a source of two words included', () => {
    expect(result.spells.find((spell) => spell.name === 'Hollow Chime')?.from).toBe('Hollow Oath');
    expect(result.spells.find((spell) => spell.name === 'Frost Lantern (Midwinter Rules)')?.from).toBe('Wizard');
    expect(result.uncertain).toEqual([]);
  });

  it('drops the ritual mark, and keeps the time that says it is a ritual', () => {
    const rite = result.spells.find((spell) => spell.name === 'Candle Rite');
    expect(rite?.castingTime).toBe('1A + 10m');
    expect(rite?.notes).toBe('D: 9h, V/S/M');
  });

  it('links nothing from a book that is not the 2024 rules, even for a name the index has', () => {
    const shield = (book: string) =>
      parseSpells([pageOf(5, [...REAL_LABELS, ...ONE_CLASS_HEADER, FIRST, `O Shield Sorcerer -- 1R Self V,S 1 round ${book} V/S`])]).spells[0].ref;
    expect(shield('XGtE 9')).toBeUndefined();
    expect(shield('PHB-2024 9')).toBe(srdRef('spell', 'Shield'));
  });
});

describe('pact slots, one class', () => {
  // The first form of the header, with the class names in front of their values; the heading is what this reads.
  const page = pageOf(5, [
    ...REAL_LABELS,
    'Warlock CHA 16 +8',
    '=== CANTRIPS === (At Will)',
    'O Quill Spark Warlock +8 1A 100 ft. V,S Instantaneous PHB-2024 381 V/S',
    '=== 3rd LEVEL === 2 Pact OO',
    'O Bramble Oath Warlock WIS 16 1A 30 ft. V,S,M 1 minute PHB-2024 391 D: 1m, V/S/M',
  ]);
  const result = parseSpells([page]);

  it('reads one casting line from the single ability, DC and attack', () => {
    expect(result.casting).toEqual([expect.objectContaining({ className: 'Warlock', ability: 'cha' })]);
    expect(result.printedCasting).toEqual([{ className: 'Warlock', saveDc: 16, attackBonus: 8 }]);
  });

  it('reads `2 Pact` as two pact slots of that level', () => {
    expect(result.slots).toEqual([expect.objectContaining({ level: 3, max: 2, pact: true })]);
  });

  it('places every line', () => {
    expect(result.unplaced).toEqual([]);
    expect(result.spells.map((spell) => [spell.name, spell.from, spell.level])).toEqual([
      ['Quill Spark', 'Warlock', 0],
      ['Bramble Oath', 'Warlock', 3],
    ]);
  });
});

describe('a header that prints both slots and pact slots (review focus 4)', () => {
  it('reads each `N Slots` and `N Pact` pair as its own slot line, the pact one flagged', () => {
    const result = parseSpells([
      pageOf(5, [...REAL_LABELS, 'CHA / INT 13 / 15 +5 / +7', 'Warlock / Wizard', '=== 2nd LEVEL === 3 Slots OOO + 2 Pact OO']),
    ]);
    expect(result.casting.map((line) => line.className)).toEqual(['Warlock', 'Wizard']);
    expect(result.slots.map(({ level, max, pact }) => ({ level, max, pact }))).toEqual([
      { level: 2, max: 3, pact: false },
      { level: 2, max: 2, pact: true },
    ]);
    expect(new Set(result.slots.map((slot) => slot.id)).size).toBe(2);
    expect(result.unplaced).toEqual([]);
  });
});

describe('a spell page with only the labels', () => {
  it('has no casting, no slots and no spells, and every line is boilerplate', () => {
    const result = parseSpells([pageOf(5, REAL_LABELS)]);
    expect(result).toMatchObject({ casting: [], printedCasting: [], slots: [], spells: [], unplaced: [], uncertain: [] });
    expect((result.ledgers.get(5) as Ledger).counts()).toMatchObject({ boilerplate: REAL_LABELS.length, build: 0, unplaced: 0 });
  });
});

describe('a casting header on a real export', () => {
  const values = 'CHA 14 +6';

  it('does not take a label under the values for the class names', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, values, 'SPELLS', FIRST])]);
    expect(result.casting).toEqual([]);
    expect(result.printedCasting).toEqual([]);
    expect(result.unplaced).toEqual([{ page: 5, line: 13, text: values }]);
    expect((result.ledgers.get(5) as Ledger).dispositionOf(14)).toBe('boilerplate');
  });

  it('does not take the copyright line under the values for the class names', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, values, COPYRIGHT])]);
    expect(result.casting).toEqual([]);
    expect(result.unplaced).toEqual([{ page: 5, line: 13, text: values }]);
  });

  it('wants every class name to start with a capital letter', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, 'CHA / INT 13 / 15 +5 / +7', 'Sorcerer / wizard'])]);
    expect(result.casting).toEqual([]);
    expect(result.unplaced.map((line) => line.text)).toEqual(['CHA / INT 13 / 15 +5 / +7', 'Sorcerer / wizard']);
  });

  it('still reads a class name with a space, a hyphen or an apostrophe', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, 'CHA / INT 13 / 15 +5 / +7', "Eldritch Knight / Soul-Weaver's Heir"])]);
    expect(result.casting.map((line) => line.className)).toEqual(['Eldritch Knight', "Soul-Weaver's Heir"]);
  });
});

describe('a book with no page', () => {
  const header = [...ONE_CLASS_HEADER, FIRST];
  const read = (rest: string) => parseSpells([pageOf(5, [...REAL_LABELS, ...header, `O Ember Lash Sorcerer -- 1A 60 ft. V,S Instantaneous ${rest}`])]).spells[0];

  it('keeps notes that begin with a distance out of the page', () => {
    expect(read('BFQ 8 ft. Wall, V')).toMatchObject({ book: 'BFQ', notes: '8 ft. Wall, V' });
  });

  it('keeps notes that begin with a count of charges out of the page', () => {
    expect(read('BFQ 3 Charges (4/4), D: 8h, V/S')).toMatchObject({ book: 'BFQ', notes: '3 Charges (4/4), D: 8h, V/S' });
  });

  it.each([
    ['uses', 'ZZB 3 Uses, V/S'],
    ['rounds', 'ZZB 2 rounds, V'],
    ['minutes', 'ZZB 10 minutes, S'],
    ['targets', 'ZZB 4 Targets, V/S'],
    ['creatures', 'ZZB 2 creatures, V'],
  ])('keeps notes that begin with a count of %s out of the page, whatever comma follows the word', (_unit, rest) => {
    const notes = rest.slice('ZZB '.length);
    expect(read(rest)).toMatchObject({ book: 'ZZB', notes });
  });

  it('still takes a number for the page when notes follow it', () => {
    expect(read('PHB-2024 377 2 Charges (3/5), V/S')).toMatchObject({ book: 'PHB-2024 377', notes: '2 Charges (3/5), V/S' });
  });

  it('takes a number for the page when it is followed by a word nothing says is a unit: the known limit', () => {
    expect(read('ZZB 3 Zorbs, V')).toMatchObject({ book: 'ZZB 3', notes: 'Zorbs, V' });
  });

  it('reads a book with no notes at all', () => {
    expect(read('BFQ')).toMatchObject({ book: 'BFQ', notes: '' });
  });
});

describe('a ritual whose time cell shows nothing of it', () => {
  const header = [...ONE_CLASS_HEADER, FIRST];
  const read = (row: string) => parseSpells([pageOf(5, [...REAL_LABELS, ...header, row])]);

  it('starts the notes with Ritual when the time has no +, and drops the mark from the name', () => {
    const [spell] = read('O Wax Seal [R] Sorcerer -- 1A Self V,S 1 hour BFQ V/S').spells;
    expect(spell).toMatchObject({ name: 'Wax Seal', from: 'Sorcerer', castingTime: '1A', book: 'BFQ', notes: 'Ritual, V/S' });
  });

  it('writes just Ritual when the row has no notes', () => {
    expect(read('O Wax Seal [R] Sorcerer -- 1A Self V,S 1 hour BFQ').spells[0].notes).toBe('Ritual');
  });

  it('adds nothing when the time already shows the ritual with its + 10m', () => {
    const [spell] = read('O Wax Seal [R] Sorcerer -- 1A + 10m Self V,S 1 hour BFQ V/S').spells;
    expect(spell).toMatchObject({ name: 'Wax Seal', castingTime: '1A + 10m', notes: 'V/S' });
  });

  it('adds nothing to a row with no ritual mark, whatever its notes say', () => {
    expect(read('O Wax Seal Sorcerer -- 1A Self V,S 1 hour BFQ V/S').spells[0].notes).toBe('V/S');
    expect(read('O Wax Seal Sorcerer -- 1A Self V,S 1 hour BFQ').spells[0].notes).toBe('');
  });

  it('keeps the SRD link of a ritual, found by the name without the mark', () => {
    expect(read('O Detect Magic [R] Sorcerer -- 1A Self V,S 10 minutes PHB-2024 91 V/S').spells[0]).toMatchObject({
      name: 'Detect Magic',
      ref: srdRef('spell', 'Detect Magic'),
      notes: 'Ritual, V/S',
    });
  });
});

describe('the same row printed twice (review focus 2)', () => {
  it('keeps both, one line each, with distinct ids and sources', () => {
    const row = 'O Ember Lash Sorcerer +5 1A 60 ft. V,S Instantaneous PHB-2024 372 V/S';
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...ONE_CLASS_HEADER, FIRST, row, row])]);
    expect(result.spells).toHaveLength(2);
    expect(result.spells[0].id).not.toBe(result.spells[1].id);
    expect(result.spells[0].source).not.toBe(result.spells[1].source);
    expect(result.spells[0].name).toBe(result.spells[1].name);
  });
});

describe('what the parser will not guess', () => {
  const header = [...ONE_CLASS_HEADER, FIRST];
  const row = 'O Ember Lash Sorcerer +5 1A 60 ft. V,S Instantaneous PHB-2024 372 V/S';

  it('leaves a line that is no row unplaced, verbatim, and keeps the rows around it', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, row, 'Ask the table about the sending stone.', row])]);
    expect(result.spells).toHaveLength(2);
    expect(result.unplaced).toEqual([{ page: 5, line: 17, text: 'Ask the table about the sending stone.' }]);
  });

  it('leaves a level heading unplaced when text follows its slots that is not a slot count, a circle or a note, but still files the rows under it', () => {
    const heading = `${FIRST} shared with the familiar`;
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...ONE_CLASS_HEADER, heading, row])]);
    expect(result.unplaced).toEqual([{ page: 5, line: 15, text: heading }]);
    expect(result.spells.map((spell) => spell.level)).toEqual([1]);
  });

  it('leaves a row with a missing column unplaced', () => {
    const broken = 'O Ember Lash Sorcerer +5 1A 60 ft. V,S Instantaneous';
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, broken])]);
    expect(result.spells).toEqual([]);
    expect(result.unplaced).toEqual([{ page: 5, line: 16, text: broken }]);
  });

  it('leaves a row above any level heading unplaced: its level is not printed', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...ONE_CLASS_HEADER, row])]);
    expect(result.spells).toEqual([]);
    expect(result.unplaced).toEqual([{ page: 5, line: 15, text: row }]);
  });

  it('does not carry a level over a missing page', () => {
    const next = pageOf(7, [...REAL_LABELS, ...ONE_CLASS_HEADER, row]);
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, row]), next]);
    expect(result.spells).toHaveLength(1);
    expect(result.unplaced).toEqual([{ page: 7, line: 15, text: row }]);
  });

  it('leaves a header unplaced when it names a different number of classes than abilities', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, 'CHA / INT 13 / 15 +5 / +7', 'Sorcerer'])]);
    expect(result.casting).toEqual([]);
    expect(result.unplaced.map((line) => line.text)).toEqual(['CHA / INT 13 / 15 +5 / +7', 'Sorcerer']);
  });

  it('leaves a later page header unplaced when it differs from the first, and keeps the first', () => {
    const other = pageOf(6, [...REAL_LABELS, 'WIS 12 +4', 'Cleric', row]);
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, row]), other]);
    expect(result.casting.map((line) => line.className)).toEqual(['Sorcerer']);
    expect(result.unplaced.map((line) => line.text)).toEqual(['WIS 12 +4', 'Cleric']);
  });
});

describe('telling a name from its source', () => {
  const header = [...ONE_CLASS_HEADER, FIRST];
  const spellRow = (prefix: string) => `O ${prefix} -- 1A 30 ft. V,S 1 hour PHB-2024 248 V/S`;
  const linesOf = (result: ReturnType<typeof parseSpells>) => result.uncertain.map((row) => row.line);

  it('takes the longest known source at the end, however many words it has', () => {
    const result = parseSpells(
      [pageOf(5, [...REAL_LABELS, ...header, spellRow('Glass Tide Circle of the Quiet Spells'), spellRow('Tide Circle of the Quiet Spells')])],
      { knownSources: ['Circle of the Quiet Spells', 'Spells'] },
    );
    expect(result.spells.map((spell) => [spell.name, spell.from])).toEqual([
      ['Glass Tide', 'Circle of the Quiet Spells'],
      ['Tide', 'Circle of the Quiet Spells'],
    ]);
    expect(result.uncertain).toEqual([]);
  });

  it('matches known sources by case, spacing and curly apostrophes', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, spellRow('Glass Tide Smith’s  Rite')])], { knownSources: ["smith's rite"] });
    expect(result.spells[0]).toMatchObject({ name: 'Glass Tide', from: 'Smith’s Rite' });
    expect(result.uncertain).toEqual([]);
  });

  it('leaves a row unplaced when one word is all that stands before its columns: it has no source to tell from a name', () => {
    const text = spellRow('Sorcerer');
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, text])]);
    expect(result.spells).toEqual([]);
    expect(result.unplaced).toEqual([{ page: 5, line: 16, text }]);
  });

  it('counts the words before the columns without the (Always Prepared) mark', () => {
    const text = 'P Sorcerer (Always Prepared) -- 1A 30 ft. V,S 1 hour PHB-2024 248 V/S';
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, text])]);
    expect(result.spells).toEqual([]);
    expect(result.unplaced).toEqual([{ page: 5, line: 16, text }]);
  });

  it('takes the source rows that end alike share, but lists every one of them: nothing known explains it', () => {
    const result = parseSpells([
      pageOf(5, [
        ...REAL_LABELS,
        ...header,
        spellRow('Mist Walk Order of Embers'),
        spellRow('Cinder Gate Order of Embers'),
        spellRow('Ash Order of Embers'),
      ]),
    ]);
    expect(result.spells.map((spell) => [spell.name, spell.from])).toEqual([
      ['Mist Walk', 'Order of Embers'],
      ['Cinder Gate', 'Order of Embers'],
      ['Ash', 'Order of Embers'],
    ]);
    expect(linesOf(result)).toEqual([16, 17, 18]);
    expect(result.uncertain[0].text).toBe(spellRow('Mist Walk Order of Embers'));
    expect(result.unplaced).toEqual([]);
  });

  it('is sure of the rows a known source explains and lists only the others', () => {
    const result = parseSpells(
      [pageOf(5, [...REAL_LABELS, ...header, spellRow('Mist Walk Order of Embers'), spellRow('Ash Sorcerer'), spellRow('Cinder Gate Order of Embers')])],
      { knownSources: ['Order of Embers'] },
    );
    expect(result.spells.map((spell) => [spell.name, spell.from])).toEqual([
      ['Mist Walk', 'Order of Embers'],
      ['Ash', 'Sorcerer'],
      ['Cinder Gate', 'Order of Embers'],
    ]);
    expect(result.uncertain).toEqual([]);
    const partial = parseSpells(
      [pageOf(5, [...REAL_LABELS, ...header, spellRow('Mist Walk Order of Embers'), spellRow('Ash Sorcerer'), spellRow('Cinder Gate Ember Court')])],
      { knownSources: ['Order of Embers'] },
    );
    expect(linesOf(partial)).toEqual([18]);
  });

  it('never takes the ritual mark into a source it learns from the rows', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, spellRow('Candle Rite [R] Tome Rite'), spellRow('Wax Wick [R] Tome Rite')])]);
    expect(result.spells.map((spell) => [spell.name, spell.from])).toEqual([
      ['Candle Rite', 'Tome Rite'],
      ['Wax Wick', 'Tome Rite'],
    ]);
    expect(result.spells.some((spell) => spell.from.includes('[R]') || spell.name.includes('[R]'))).toBe(false);
    expect(linesOf(result)).toEqual([16, 17]);
  });

  it('ends the name at its ritual mark even when nothing known explains the source: the source is what follows the mark', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, spellRow('Wax Seal [R] Order of Embers')])]);
    expect(result.spells[0]).toMatchObject({ name: 'Wax Seal', from: 'Order of Embers', notes: 'Ritual, V/S' });
    expect(linesOf(result)).toEqual([16]);
  });

  it('lists the rows of two unknown sources that end in the same word: their shared last word is only a guess', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, spellRow('Mist Hop Fey Touched'), spellRow('Veil Shadow Touched')])]);
    expect(result.spells.map((spell) => [spell.name, spell.from])).toEqual([
      ['Mist Hop Fey', 'Touched'],
      ['Veil Shadow', 'Touched'],
    ]);
    expect(linesOf(result)).toEqual([16, 17]);
  });

  it('lists the rows whose names end alike when no source is known: the shared tail runs into the names', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, spellRow('Mend Wounds Healer Gift'), spellRow('Mass Mend Wounds Healer Gift')])]);
    expect(linesOf(result)).toEqual([16, 17]);
  });

  it('flags a row with no evidence, taking its last word as the source', () => {
    const result = parseSpells([pageOf(5, [...REAL_LABELS, ...header, spellRow('Mist Walk Order of Embers')])]);
    expect(result.spells[0]).toMatchObject({ name: 'Mist Walk Order of', from: 'Embers' });
    expect(result.uncertain).toEqual([{ page: 5, line: 16, text: spellRow('Mist Walk Order of Embers') }]);
    expect(result.unplaced).toEqual([]);
  });
});
