/**
 * Plan S9b: the list edits the sheet makes to a build (utils/build5e/editLists). Add, edit and
 * remove a line of the classes, features, attacks, spells, resources and inventory, and the
 * species and background. An edited line gets `edited: true` and keeps its `source`; a rename
 * (or a new book) re-runs the SRD link by the same rule the importer uses; nothing given is
 * ever changed. Invented data only (tests/fixtures/build5e/sheetBuild.ts).
 */
import { describe, expect, it } from 'vitest';
import type { MechanicalBuild, SpellLine } from '../../types/MechanicalBuild';
import {
  addLine,
  addSingle,
  editLine,
  editSingle,
  removeLine,
  removeSingle,
} from '../../utils/build5e/editLists';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

/** The fixture, frozen all the way down: an edit that changed it would throw. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const inner of Object.values(value)) frozen(inner);
    Object.freeze(value);
  }
  return value;
}

const spell = (build: MechanicalBuild, id: string): SpellLine => build.spells.find((s) => s.id === id)!;

describe('addLine', () => {
  const NEW_SPELL = {
    name: 'Misty Step', level: 2, from: 'Warlock', state: 'listed' as const, saveOrAttack: '', castingTime: '1BA',
    range: 'Self', components: 'V', duration: 'Instantaneous', notes: '',
  };

  it('appends the line with an id of its own, marked as edited, with no source', () => {
    const build = frozen(sheetBuild());
    const next = addLine(build, 'spells', NEW_SPELL);
    expect(next.spells).toHaveLength(build.spells.length + 1);
    const added = next.spells.at(-1)!;
    expect(added).toMatchObject({ ...NEW_SPELL, id: 'spell-added-1', edited: true });
    expect('source' in added).toBe(false);
  });

  it('gives a line every field of its type, from the list\'s blank, when only some are given', () => {
    let build = sheetBuild();
    build = addLine(build, 'inventory', { name: 'Lantern' });
    build = addLine(build, 'spells', { name: 'Gloam', level: 0 });
    build = addLine(build, 'features', { name: 'Home Away' });
    build = addLine(build, 'classes', { name: 'Tidewalker' });
    expect(build.inventory.at(-1)).toEqual({
      id: 'item-added-1', name: 'Lantern', quantity: 1, weight: '', equipped: false, attuned: false, storyItem: false, edited: true,
    });
    expect(build.spells.at(-1)).toEqual({
      id: 'spell-added-1', name: 'Gloam', level: 0, from: '', state: 'prepared', saveOrAttack: '', castingTime: '', range: '',
      components: '', duration: '', notes: '', edited: true,
    });
    expect(build.features.at(-1)).toEqual({ id: 'feature-added-1', name: 'Home Away', group: 'other', text: '', edited: true });
    expect(build.classes.at(-1)).toEqual({ id: 'class-added-1', name: 'Tidewalker', level: 1, edited: true });
  });

  it('gives each list its own id prefix', () => {
    let build = sheetBuild();
    build = addLine(build, 'classes', { name: 'Rogue', level: 1 });
    build = addLine(build, 'features', { name: 'Home Away', group: 'other', text: '' });
    build = addLine(build, 'attacks', { name: 'Dart', toHit: '+4', damage: '1d4 piercing', notes: '' });
    build = addLine(build, 'resources', { name: 'Luck', max: 3, recharge: 'long', note: '' });
    build = addLine(build, 'inventory', { name: 'Lantern', quantity: 1, weight: '2 lb.', equipped: false, attuned: false, storyItem: false });
    expect(build.classes.at(-1)!.id).toBe('class-added-1');
    expect(build.features.at(-1)!.id).toBe('feature-added-1');
    expect(build.attacks.at(-1)!.id).toBe('attack-added-1');
    expect(build.resources.at(-1)!.id).toBe('resource-added-1');
    expect(build.inventory.at(-1)!.id).toBe('item-added-1');
  });

  it('never repeats an id: the next one is past the highest added one, even after a removal', () => {
    let build = sheetBuild();
    build = addLine(build, 'spells', NEW_SPELL);
    build = addLine(build, 'spells', { ...NEW_SPELL, name: 'Darkness' });
    build = removeLine(build, 'spells', 'spell-added-1');
    build = addLine(build, 'spells', { ...NEW_SPELL, name: 'Fear' });
    expect(build.spells.map((s) => s.id).filter((id) => id.startsWith('spell-added'))).toEqual(['spell-added-2', 'spell-added-3']);
  });

  it('keeps a spell printed twice as two lines with distinct ids', () => {
    const build = addLine(sheetBuild(), 'spells', { ...NEW_SPELL, name: 'Hex', from: 'Fiendish Gift' });
    const hexes = build.spells.filter((s) => s.name === 'Hex');
    expect(hexes).toHaveLength(3);
    expect(new Set(hexes.map((s) => s.id)).size).toBe(3);
  });

  it('links a new line whose name is an SRD name, and leaves another unlinked', () => {
    const linked = addLine(sheetBuild(), 'spells', { ...NEW_SPELL, name: 'Shield' });
    expect(linked.spells.at(-1)!.ref).toBe('srd521.spell.shield');
    const plain = addLine(sheetBuild(), 'spells', { ...NEW_SPELL, name: 'Moonlit Veil' });
    expect('ref' in plain.spells.at(-1)!).toBe(false);
  });

  it('trims the name, and adds nothing for a name with no letters in it', () => {
    const build = sheetBuild();
    expect(addLine(build, 'spells', { ...NEW_SPELL, name: '  Shield  ' }).spells.at(-1)!.name).toBe('Shield');
    expect(addLine(build, 'spells', { ...NEW_SPELL, name: '   ' })).toBe(build);
  });

  it('does not store an empty book or subclass', () => {
    const next = addLine(sheetBuild(), 'classes', { name: 'Rogue', level: 1, subclass: ' ', book: '' });
    const added = next.classes.at(-1)!;
    expect('subclass' in added).toBe(false);
    expect('book' in added).toBe(false);
  });

  it('leaves the build it was given alone, and every other line the same object', () => {
    const build = frozen(sheetBuild());
    const next = addLine(build, 'inventory', { name: 'Lantern', quantity: 1, weight: '', equipped: false, attuned: false, storyItem: false });
    expect(next).not.toBe(build);
    expect(next.spells).toBe(build.spells);
    expect(next.inventory.slice(0, -1)).toEqual(build.inventory);
    next.inventory.slice(0, -1).forEach((line, i) => expect(line).toBe(build.inventory[i]));
  });
});

describe('editLine', () => {
  it('changes the fields given, marks the line edited and keeps its source and id', () => {
    const build = frozen(sheetBuild());
    const next = editLine(build, 'spells', 'bl-spell-2', { notes: 'Used twice a day', state: 'always' });
    expect(spell(next, 'bl-spell-2')).toEqual({
      ...spell(build, 'bl-spell-2'),
      notes: 'Used twice a day',
      state: 'always',
      edited: true,
    });
    expect(spell(next, 'bl-spell-2').source).toBe('p3 l8');
  });

  it('touches only that line: the others are the same objects, in the same places', () => {
    const build = frozen(sheetBuild());
    const next = editLine(build, 'spells', 'bl-spell-2', { notes: 'x' });
    expect(next.spells.map((s) => s.id)).toEqual(build.spells.map((s) => s.id));
    next.spells.forEach((line, i) => {
      if (line.id !== 'bl-spell-2') expect(line).toBe(build.spells[i]);
    });
    expect(next.features).toBe(build.features);
  });

  it('edits one of two lines that share a name without touching the other', () => {
    const build = frozen(sheetBuild());
    const next = editLine(build, 'spells', 'bl-spell-5', { from: 'Fiendish Gift' });
    expect(spell(next, 'bl-spell-5').from).toBe('Fiendish Gift');
    expect(spell(next, 'bl-spell-4')).toBe(spell(build, 'bl-spell-4'));
    expect(next.spells.filter((s) => s.name === 'Hex')).toHaveLength(2);
  });

  it('hands back the same build when nothing it was told to change differs', () => {
    const build = frozen(sheetBuild());
    expect(editLine(build, 'spells', 'bl-spell-2', { notes: '' })).toBe(build);
    expect(editLine(build, 'spells', 'bl-spell-2', {})).toBe(build);
    expect(spell(editLine(build, 'spells', 'bl-spell-2', { notes: '' }), 'bl-spell-2').edited).toBeUndefined();
  });

  it('hands back the same build for an id the list does not have', () => {
    const build = frozen(sheetBuild());
    expect(editLine(build, 'spells', 'nope', { notes: 'x' })).toBe(build);
    expect(editLine(build, 'attacks', 'bl-spell-2', { notes: 'x' })).toBe(build);
  });

  it('commits the right shape for each list', () => {
    const build = frozen(sheetBuild());
    const klass = editLine(build, 'classes', 'bl-class-warlock', { level: 2, subclass: 'Fiend' }).classes[1];
    expect(klass).toEqual({ ...build.classes[1], level: 2, subclass: 'Fiend', edited: true });
    const feature = editLine(build, 'features', 'bl-feat-3', { text: 'New text', group: 'other' }).features[2];
    expect(feature).toEqual({ ...build.features[2], text: 'New text', group: 'other', edited: true });
    const attack = editLine(build, 'attacks', 'bl-attack-1', { toHit: '+5', damage: '1d8 bludgeoning' }).attacks[0];
    expect(attack).toEqual({ ...build.attacks[0], toHit: '+5', damage: '1d8 bludgeoning', edited: true });
    const resource = editLine(build, 'resources', 'bl-res-1', { max: 2, recharge: 'short' }).resources[0];
    expect(resource).toEqual({ ...build.resources[0], max: 2, recharge: 'short', edited: true });
    const item = editLine(build, 'inventory', 'bl-item-1', { quantity: 3, weight: '15 lb.', equipped: false }).inventory[0];
    expect(item).toEqual({ ...build.inventory[0], quantity: 3, weight: '15 lb.', equipped: false, edited: true });
  });

  it('toggles the story item mark', () => {
    const build = frozen(sheetBuild());
    const on = editLine(build, 'inventory', 'bl-item-1', { storyItem: true });
    expect(on.inventory[0]).toMatchObject({ id: 'bl-item-1', storyItem: true, edited: true, source: 'p2 l30' });
    const off = editLine(on, 'inventory', 'bl-item-1', { storyItem: false });
    expect(off.inventory[0].storyItem).toBe(false);
  });

  it('removes an optional field that is emptied rather than storing an empty string', () => {
    const build = frozen(sheetBuild());
    const next = editLine(build, 'classes', 'bl-class-wizard', { subclass: '' });
    expect('subclass' in next.classes[0]).toBe(false);
    expect(next.classes[0].edited).toBe(true);
    const noBook = editLine(build, 'spells', 'bl-spell-6', { book: ' ' });
    expect('book' in spell(noBook, 'bl-spell-6')).toBe(false);
  });

  it('trims a name', () => {
    const next = editLine(frozen(sheetBuild()), 'spells', 'bl-spell-6', { name: '  Moonlit Veil ' });
    expect(spell(next, 'bl-spell-6').name).toBe('Moonlit Veil');
  });

  describe('a rename re-runs the SRD link', () => {
    const build = frozen(sheetBuild());

    it('links a line renamed to an SRD name', () => {
      // Moonlit Ward prints no SRD book (TCoE); give it the SRD's, then the name.
      const next = editLine(build, 'spells', 'bl-spell-6', { name: 'Misty Step', book: 'PHB-2024 260' });
      expect(spell(next, 'bl-spell-6').ref).toBe('srd521.spell.p150.spell.misty-step');
    });

    it('drops the link when the new name is not in the SRD', () => {
      const next = editLine(build, 'spells', 'bl-spell-2', { name: 'Shield of Salt' });
      expect(spell(build, 'bl-spell-2').ref).toBe('srd521.spell.shield');
      expect('ref' in spell(next, 'bl-spell-2')).toBe(false);
    });

    it('links through case, extra spaces, the ritual mark and curly apostrophes', () => {
      const next = editLine(build, 'spells', 'bl-spell-3', { name: 'MAGIC  MISSILE [R]' });
      expect(spell(next, 'bl-spell-3').ref).toBe('srd521.spell.p146.spell.magic-missile');
      const curly = editLine(build, 'spells', 'bl-spell-3', { name: 'Dragon\u2019s Breath' });
      expect(spell(curly, 'bl-spell-3').ref).toBe('srd521.spell.p126.spell.dragons-breath');
    });

    it('does not link a name from a book other than PHB-2024 or DMG-2024, as the importer does not', () => {
      const next = editLine(build, 'spells', 'bl-spell-6', { name: 'Shield' });
      expect('ref' in spell(next, 'bl-spell-6')).toBe(false);
    });

    it('re-runs the link when the book changes, with the name as it is', () => {
      const typed = editLine(build, 'spells', 'bl-spell-6', { name: 'Shield' });
      const fixed = editLine(typed, 'spells', 'bl-spell-6', { book: 'PHB-2024 306' });
      expect(spell(fixed, 'bl-spell-6').ref).toBe('srd521.spell.shield');
      const wrong = editLine(fixed, 'spells', 'bl-spell-6', { book: 'TCoE 40' });
      expect('ref' in spell(wrong, 'bl-spell-6')).toBe(false);
    });

    it('keeps the link when another field changes', () => {
      const next = editLine(build, 'spells', 'bl-spell-2', { notes: 'x' });
      expect(spell(next, 'bl-spell-2').ref).toBe('srd521.spell.shield');
    });

    it('keeps the link when the name is retyped the same', () => {
      expect(editLine(build, 'spells', 'bl-spell-2', { name: 'Shield' })).toBe(build);
    });

    it('looks a class up among classes, an inventory line among equipment and magic items, a feat among feats', () => {
      expect(editLine(build, 'classes', 'bl-class-warlock', { name: 'Fighter' }).classes[1].ref).toBe('srd521.class.p47.procedure.fighter');
      expect('ref' in editLine(build, 'classes', 'bl-class-wizard', { name: 'Wizard of the Tides' }).classes[0]).toBe(false);
      expect(editLine(build, 'inventory', 'bl-item-3', { name: 'Ring of Protection', book: '' }).inventory[2].ref).toBe('srd521.magic_item.p238.item.ring-of-protection');
      expect(editLine(build, 'inventory', 'bl-item-2', { name: 'Rope' }).inventory[1].ref).toBe('srd521.equipment.p99.adventuring-gear.feature.rope-1-gp');
      expect(editLine(build, 'features', 'bl-feat-3', { name: 'Alert', book: 'PHB-2024 200' }).features[2].ref).toBe('srd521.feat.p87.feat-descriptions.feature.alert');
    });

    it('looks a feature up by its group: a feat name is a link in the feat group and not in the species group', () => {
      const asFeat = editLine(build, 'features', 'bl-feat-4', { name: 'Archery', group: 'feat' });
      expect(asFeat.features[3].ref).toBe('srd521.feat.archery');
      const asSpecies = editLine(asFeat, 'features', 'bl-feat-4', { group: 'species' });
      expect('ref' in asSpecies.features[3]).toBe(false);
    });

    it('gives a resource no link, whatever it is called', () => {
      expect('ref' in editLine(build, 'resources', 'bl-res-1', { name: 'Shield' }).resources[0]).toBe(false);
    });
  });
});

describe('removeLine', () => {
  it('removes the line with that id and no other', () => {
    const build = frozen(sheetBuild());
    const next = removeLine(build, 'spells', 'bl-spell-4');
    expect(next.spells.map((s) => s.id)).toEqual(['bl-spell-1', 'bl-spell-2', 'bl-spell-3', 'bl-spell-5', 'bl-spell-6']);
    // The other Hex stays.
    expect(next.spells.filter((s) => s.name === 'Hex').map((s) => s.id)).toEqual(['bl-spell-5']);
    expect(next.features).toBe(build.features);
  });

  it('removes from each list', () => {
    const build = frozen(sheetBuild());
    expect(removeLine(build, 'classes', 'bl-class-warlock').classes.map((c) => c.name)).toEqual(['Wizard']);
    expect(removeLine(build, 'features', 'bl-feat-1').features).toHaveLength(3);
    expect(removeLine(build, 'attacks', 'bl-attack-1').attacks).toEqual([]);
    expect(removeLine(build, 'resources', 'bl-res-1').resources).toEqual([]);
    expect(removeLine(build, 'inventory', 'bl-item-2').inventory.map((i) => i.id)).toEqual(['bl-item-1', 'bl-item-3']);
  });

  it('hands back the same build for an id the list does not have', () => {
    const build = frozen(sheetBuild());
    expect(removeLine(build, 'spells', 'nope')).toBe(build);
    expect(removeLine(build, 'spells', 'bl-feat-1')).toBe(build);
  });
});

describe('species and background', () => {
  const none = frozen(sheetBuild({ species: null, background: null }));

  it('adds a species or a background where there is none', () => {
    const withSpecies = addSingle(none, 'species', { name: 'Human', book: 'PHB-2024 195' });
    expect(withSpecies.species).toEqual({
      id: 'species-added', name: 'Human', book: 'PHB-2024 195', edited: true, ref: 'srd521.species.p86.human.feature.human',
    });
    expect(withSpecies.background).toBeNull();
    const withBackground = addSingle(none, 'background', { name: 'Sage' });
    expect(withBackground.background).toMatchObject({ id: 'background-added', name: 'Sage', edited: true, ref: 'srd521.background.p83.sage.feature.sage' });
  });

  it('adds nothing where there already is one, or for a blank name', () => {
    const build = frozen(sheetBuild());
    expect(addSingle(build, 'species', { name: 'Elf' })).toBe(build);
    expect(addSingle(none, 'species', { name: ' ' })).toBe(none);
  });

  it('edits the one there is: marked edited, source and id kept, link re-run', () => {
    const build = frozen(sheetBuild());
    const next = editSingle(build, 'species', { name: 'Elf', book: 'PHB-2024 190' });
    expect(next.species).toEqual({
      id: 'bl-species', source: 'p1 l5', name: 'Elf', book: 'PHB-2024 190', edited: true, ref: 'srd521.species.p84.elf.feature.elf',
    });
    const homebrew = editSingle(build, 'background', { name: 'Lighthouse Keeper' });
    expect(homebrew.background).toEqual({ id: 'bl-background', source: 'p1 l4', name: 'Lighthouse Keeper', book: 'PHB-2024 183', edited: true });
  });

  it('hands back the same build when there is nothing to edit or nothing changes', () => {
    const build = frozen(sheetBuild());
    expect(editSingle(none, 'species', { name: 'Elf' })).toBe(none);
    expect(editSingle(build, 'species', { name: 'Human' })).toBe(build);
  });

  it('removes it, leaving null', () => {
    const build = frozen(sheetBuild());
    expect(removeSingle(build, 'species').species).toBeNull();
    expect(removeSingle(build, 'species').background).toBe(build.background);
    expect(removeSingle(none, 'species')).toBe(none);
  });
});
