/**
 * tests/build5e/outsideSrd.test.ts — the Decisions tab's "Outside the SRD" list (step 1 spec,
 * "Listed on the sheet"): every line of the build with no SRD link, grouped by the book it
 * names. A line whose `ref` is set is not listed; nothing else is left out.
 */
import { describe, expect, it } from 'vitest';
import { bookCode, lineCount, NO_BOOK, outsideSrd } from '../../utils/build5e/outsideSrd';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

describe('bookCode', () => {
  it('drops the page from a printed book reference', () => {
    expect(bookCode('PHB-2024 101')).toBe('PHB-2024');
    expect(bookCode('TCoE 12')).toBe('TCoE');
    expect(bookCode('XGE 55-56')).toBe('XGE');
  });

  it('keeps a book name that has no page, and a multi-word code', () => {
    expect(bookCode('Homebrew')).toBe('Homebrew');
    expect(bookCode('Mordenkainen Presents 12')).toBe('Mordenkainen Presents');
  });

  it('answers NO_BOOK for a missing or blank book', () => {
    expect(bookCode(undefined)).toBe(NO_BOOK);
    expect(bookCode('   ')).toBe(NO_BOOK);
  });
});

describe('outsideSrd', () => {
  it('lists each unlinked line once, grouped by book code (alphabetical), the no-book group last', () => {
    const groups = outsideSrd(sheetBuild());
    expect(groups.map((g) => g.book)).toEqual(['DMG-2024', 'PHB-2024', 'TCoE', NO_BOOK]);
    const names = (book: string) => groups.find((g) => g.book === book)?.lines.map((l) => l.name);
    expect(names('DMG-2024')).toEqual(['Ring of Tides']);
    expect(names('PHB-2024')).toEqual(['Resourceful']);
    // One feat and one spell from the same book share a group, in build order.
    expect(names('TCoE')).toEqual(['Lucky Charm', 'Moonlit Ward']);
    expect(names(NO_BOOK)).toEqual(['Warlock', 'Harbour Pass', 'Quarterstaff', 'Arcane Recovery', 'Lighthouse Key']);
  });

  it('says what kind of line each is, and keeps its source', () => {
    const lines = outsideSrd(sheetBuild()).flatMap((g) => g.lines);
    const byName = (name: string) => lines.find((l) => l.name === name);
    expect(byName('Warlock')).toMatchObject({ kind: 'Class' });
    expect(byName('Lucky Charm')).toMatchObject({ kind: 'Feat', source: 'p2 l12' });
    expect(byName('Moonlit Ward')).toMatchObject({ kind: 'Spell' });
    expect(byName('Resourceful')).toMatchObject({ kind: 'Species trait' });
    expect(byName('Harbour Pass')).toMatchObject({ kind: 'Feature' });
    expect(byName('Quarterstaff')).toMatchObject({ kind: 'Attack' });
    expect(byName('Arcane Recovery')).toMatchObject({ kind: 'Resource' });
    expect(byName('Ring of Tides')).toMatchObject({ kind: 'Item' });
  });

  it('leaves out every SRD-linked line', () => {
    const names = outsideSrd(sheetBuild()).flatMap((g) => g.lines.map((l) => l.name));
    for (const linked of ['Wizard', 'Human', 'Sage', 'Fire Bolt', 'Shield', 'Magic Missile', 'Hex', 'Backpack']) {
      expect(names).not.toContain(linked);
    }
  });

  it('keeps both lines of a name printed twice, with their own ids', () => {
    const build = sheetBuild({
      spells: [
        { id: 'bl-a', name: 'Moonlit Ward', level: 2, from: 'Wizard', state: 'listed', saveOrAttack: '', castingTime: '', range: '', components: '', duration: '', notes: '', book: 'TCoE 40' },
        { id: 'bl-b', name: 'Moonlit Ward', level: 2, from: 'Fey Touched', state: 'always', saveOrAttack: '', castingTime: '', range: '', components: '', duration: '', notes: '', book: 'TCoE 40' },
      ],
    });
    const tcoe = outsideSrd(build).find((g) => g.book === 'TCoE')!;
    expect(tcoe.lines.filter((l) => l.name === 'Moonlit Ward').map((l) => l.id)).toEqual(['bl-a', 'bl-b']);
  });

  it('treats an empty ref as no link, and gives no groups for a build with no lines', () => {
    const withEmptyRef = sheetBuild({ classes: [{ id: 'bl-c', name: 'Wizard', level: 1, ref: '' }] });
    expect(outsideSrd(withEmptyRef).flatMap((g) => g.lines.map((l) => l.id))).toContain('bl-c');
    const noLines = sheetBuild({
      classes: [], species: null, background: null, features: [], attacks: [], spells: [], resources: [], inventory: [],
    });
    expect(outsideSrd(noLines)).toEqual([]);
  });
});

describe('lineCount', () => {
  it('counts every named line of the build: classes, species, background, features, attacks, spells, resources, items', () => {
    // 2 classes + species + background + 4 features + 1 attack + 6 spells + 1 resource + 3 items.
    expect(lineCount(sheetBuild())).toBe(19);
    expect(lineCount(sheetBuild({ classes: [], species: null, background: null, features: [], attacks: [], spells: [], resources: [], inventory: [] }))).toBe(0);
  });
});
