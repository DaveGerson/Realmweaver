/**
 * tests/build5e/import/link.test.ts — when an imported line may link to an SRD rule (step 1, S6).
 *
 * Plan S6, "SRD links": `ref = srdRef(...)` only when the book is PHB-2024 or DMG-2024, or the
 * line has no book code at all (weapons and gear print none, and then only an exact name match in
 * its category links). A legacy or third-party book code blocks the link even when the name is an
 * SRD name. The category list is tried in order, so a subclass feature found under `subclass`
 * still links when `class` has no entry.
 */
import { describe, expect, it } from 'vitest';
import type { MechanicalBuild, NamedLine } from '../../../types/MechanicalBuild';
import { editLine, editSingle, type LineList, type SingleList } from '../../../utils/build5e/editLists';
import { importManifest } from '../../../utils/build5e/import';
import {
  bookAllowsLink,
  FEATURE_LINK_CATEGORIES,
  LINK_CATEGORIES,
  linkCategories,
  linkRef,
  parseBook,
  type LinkList,
} from '../../../utils/build5e/import/link';
import { SYNTHETIC_CASTER_MANIFEST, SYNTHETIC_MARTIAL_MANIFEST } from '../../fixtures/build5e/syntheticManifests';

describe('parseBook', () => {
  it.each([
    ['PHB-2024 91', { code: 'PHB-2024', page: '91' }],
    ['ZZX 5', { code: 'ZZX', page: '5' }],
    ['QQHF', { code: 'QQHF', page: undefined }],
    ['  PHB-2024   200 ', { code: 'PHB-2024', page: '200' }],
  ])('%j', (raw, expected) => {
    expect(parseBook(raw)).toEqual(expected);
  });

  it('answers null for no book', () => {
    expect(parseBook(undefined)).toBeNull();
    expect(parseBook('')).toBeNull();
    expect(parseBook('   ')).toBeNull();
  });
});

describe('bookAllowsLink', () => {
  it('allows no book, PHB-2024 and DMG-2024', () => {
    expect(bookAllowsLink(undefined)).toBe(true);
    expect(bookAllowsLink('PHB-2024 91')).toBe(true);
    expect(bookAllowsLink('DMG-2024 12')).toBe(true);
    expect(bookAllowsLink('phb-2024 91')).toBe(true);
  });

  it('allows PHB-2024 and DMG-2024 with or without a page, in any case and padded; a book of blanks is no book', () => {
    for (const book of ['PHB-2024', 'PHB-2024 306', ' DMG-2024  12 ', 'DMG-2024']) expect(bookAllowsLink(book), book).toBe(true);
    for (const book of ['', '   ']) expect(bookAllowsLink(book), JSON.stringify(book)).toBe(true);
  });

  it('blocks a legacy, expansion or option book code', () => {
    expect(bookAllowsLink('PHB-2014 115')).toBe(false);
    expect(bookAllowsLink('PHB 115')).toBe(false);
    expect(bookAllowsLink('ZZX 31')).toBe(false);
    expect(bookAllowsLink('zq-2024')).toBe(false);
    expect(bookAllowsLink('YYE')).toBe(false);
  });
});

describe('linkRef', () => {
  it('links an SRD name under an allowed book', () => {
    expect(linkRef('PHB-2024 91', 'Second Wind', ['class'])).toMatch(/^[a-z0-9_.-]+$/i);
  });

  it('finds the rule a name has in the first category that knows it, whichever order they are given', () => {
    expect(linkRef('PHB-2024 306', 'Shield', ['spell'])).toBe('srd521.spell.shield');
    expect(linkRef(undefined, 'Shield', ['equipment', 'spell'])).toBe('srd521.equipment.p92.armor.feature.shield');
    expect(linkRef(undefined, 'Shield', ['spell', 'equipment'])).toBe('srd521.spell.shield');
  });

  it('answers nothing for an unknown name, no category, or a book that refuses', () => {
    expect(linkRef(undefined, 'Moonlit Ward', ['spell'])).toBeUndefined();
    expect(linkRef(undefined, 'Shield', [])).toBeUndefined();
    expect(linkRef('TCoE 12', 'Shield', ['spell'])).toBeUndefined();
  });

  it('does not link an SRD name under a blocked book (the link gate)', () => {
    expect(linkRef('PHB-2014 115', 'Arcane Recovery', ['class'])).toBeUndefined();
    expect(linkRef('PHB-2024 115', 'Arcane Recovery', ['class'])).toBeDefined();
  });

  it('links gear that prints no book on an exact name', () => {
    expect(linkRef(undefined, 'Backpack', ['equipment'])).toBeDefined();
    expect(linkRef(undefined, 'Brass Locket', ['equipment', 'magic_item'])).toBeUndefined();
  });

  it('tries the categories in order and answers the first hit', () => {
    const asSubclass = linkRef('PHB-2024 94', 'Improved Critical', ['class', 'subclass']);
    expect(asSubclass).toBeDefined();
    expect(asSubclass).toBe(linkRef('PHB-2024 94', 'Improved Critical', ['subclass']));
    expect(linkRef(undefined, 'Cloak of Elvenkind', ['equipment', 'magic_item'])).toBeDefined();
  });

  it('survives curly apostrophes and the ritual mark', () => {
    expect(linkRef(undefined, 'Thieves’ Tools', ['equipment'])).toBeDefined();
    expect(linkRef('PHB-2024 258', 'Detect Magic [R]', ['spell'])).toBeDefined();
  });
});

describe('the category table', () => {
  it('gives each list the categories its lines are looked up in, as the importer reads them', () => {
    expect(LINK_CATEGORIES).toEqual({
      classes: ['class'],
      species: ['species'],
      background: ['background'],
      attacks: ['equipment', 'spell'],
      spells: ['spell'],
      inventory: ['equipment', 'magic_item'],
      resources: [],
    });
  });

  it('looks a feature up by its group, a class feature under class then subclass', () => {
    expect(FEATURE_LINK_CATEGORIES).toEqual({
      class: ['class', 'subclass'],
      species: ['species'],
      background: ['background'],
      feat: ['feat'],
      other: ['class', 'subclass', 'species', 'feat'],
    });
  });

  it('answers for a list and a line: a feature by its group, any other list by its own entry', () => {
    expect(linkCategories('features', { group: 'feat' })).toEqual(['feat']);
    expect(linkCategories('features', { group: 'class' })).toEqual(['class', 'subclass']);
    expect(linkCategories('classes')).toEqual(['class']);
    expect(linkCategories('inventory')).toEqual(['equipment', 'magic_item']);
    expect(linkCategories('resources')).toEqual([]);
  });

  it('links nothing for a feature of a group it does not know, nor for a feature given without one', () => {
    expect(linkCategories('features', { group: 'nonsense' as never })).toEqual([]);
    expect(linkCategories('features')).toEqual([]);
  });

  it('is not changeable by a caller', () => {
    expect(Object.isFrozen(LINK_CATEGORIES)).toBe(true);
    expect(Object.isFrozen(LINK_CATEGORIES.attacks)).toBe(true);
    expect(Object.isFrozen(FEATURE_LINK_CATEGORIES)).toBe(true);
    expect(Object.isFrozen(FEATURE_LINK_CATEGORIES.other)).toBe(true);
  });
});

/**
 * The importer links a line by this rule; the sheet's list edits link a renamed line by the same
 * one. So for every line the importer wrote, the rule applied to the line's own name and book gives
 * the `ref` the importer gave (or none), and a line edited away from its name and back gets it again.
 */
describe.each([
  ['martial', SYNTHETIC_MARTIAL_MANIFEST],
  ['caster', SYNTHETIC_CASTER_MANIFEST],
] as const)('the synthetic %s: the importer and the sheet agree on every link', (_name, manifest) => {
  const imported = importManifest(manifest);
  if ('error' in imported) throw new Error(imported.error);
  const { build } = imported;

  const lists: { list: LinkList; lines: readonly NamedLine[] }[] = [
    { list: 'classes', lines: build.classes },
    { list: 'species', lines: build.species ? [build.species] : [] },
    { list: 'background', lines: build.background ? [build.background] : [] },
    { list: 'features', lines: build.features },
    { list: 'attacks', lines: build.attacks },
    { list: 'spells', lines: build.spells },
    { list: 'resources', lines: build.resources },
    { list: 'inventory', lines: build.inventory },
  ];

  it('gives each line the ref the rule gives its own name and book', () => {
    let checked = 0;
    for (const { list, lines } of lists) {
      for (const line of lines) {
        expect(linkRef(line.book, line.name, linkCategories(list, line as { group?: string })), `${list} ${line.name}`).toBe(line.ref);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('gives a line edited away from its name and back the ref it had', () => {
    const away = (b: MechanicalBuild, list: LinkList, line: NamedLine, name: string): MechanicalBuild =>
      list === 'species' || list === 'background'
        ? editSingle(b, list as SingleList, { name })
        : editLine(b, list as LineList, line.id, { name } as never);
    const lineOf = (b: MechanicalBuild, list: LinkList, id: string): NamedLine =>
      list === 'species' || list === 'background'
        ? (b[list as SingleList] as NamedLine)
        : (b[list as LineList] as readonly NamedLine[]).find((candidate) => candidate.id === id)!;
    for (const { list, lines } of lists) {
      for (const line of lines) {
        const gone = away(build, list, line, 'Zzz Not An Srd Name');
        expect(lineOf(gone, list, line.id).ref, `${list} ${line.name}: gone`).toBeUndefined();
        const back = away(gone, list, line, line.name);
        expect(lineOf(back, list, line.id).ref, `${list} ${line.name}: back`).toBe(line.ref);
      }
    }
  });
});
