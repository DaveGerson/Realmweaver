/**
 * tests/build5e/srd.test.ts — the page's SRD name index.
 *
 * `data/srdNames.json` is generated from the engine's rule catalog by
 * `scripts/build_srd_name_index.py` in the AI DM app's repository. `srdRef(category, name)` answers the catalog rule id a sheet line links to, or
 * undefined: review focus 3 says matching survives curly apostrophes, case and the `[R]` ritual
 * mark, and a name two rules share gets no link rather than a wrong one.
 */
import { describe, expect, it } from 'vitest';
import srdNames from '../../data/srdNames.json';
import {
  SRD_CATALOG_HASH,
  SRD_CATEGORIES,
  normName,
  srdRef,
  srdSpellNames,
  type SrdCategory,
} from '../../utils/build5e/srd';

const FILE = srdNames as unknown as {
  catalogHash: string;
  byCategory: Record<string, Record<string, string>>;
  ambiguous: Record<string, string[]>;
};

describe('normName', () => {
  it.each([
    ['Fireball', 'fireball'],
    ['  Detect   Magic\t[R] ', 'detect magic'],
    ['Detect Magic [R]', 'detect magic'],
    ['Detect Magic [r]', 'detect magic'],
    ['Alchemist\u2019s Fire', "alchemist's fire"],
    ['Alchemist\u2018s Fire', "alchemist's fire"],
    ['\u201cQuoted\u201d Thing', '"quoted" thing'],
    ['Blindness/Deafness', 'blindness/deafness'],
    ['A\u00a0B', 'a b'],
    ['', ''],
  ])('%j -> %j', (raw, expected) => {
    expect(normName(raw)).toBe(expected);
  });

  it('is idempotent', () => {
    for (const raw of ['Hunter\u2019s  Mark [R]', "  Thieves' Tools ", 'Wall of Force']) {
      expect(normName(normName(raw))).toBe(normName(raw));
    }
  });
});

describe('the committed index and normName agree (the generator is Python, the lookup is not)', () => {
  it('names the eight categories, none empty', () => {
    expect([...SRD_CATEGORIES].sort()).toEqual(
      ['background', 'class', 'equipment', 'feat', 'magic_item', 'species', 'spell', 'subclass'],
    );
    expect(Object.keys(FILE.byCategory).sort()).toEqual([...SRD_CATEGORIES].sort());
    for (const category of SRD_CATEGORIES) {
      expect(Object.keys(FILE.byCategory[category]).length).toBeGreaterThan(10);
    }
  });

  it('keys every name, and lists every ambiguous name, as normName of itself', () => {
    for (const category of SRD_CATEGORIES) {
      for (const key of Object.keys(FILE.byCategory[category])) {
        expect(normName(key), `${category}: ${key}`).toBe(key);
      }
      for (const name of FILE.ambiguous[category]) {
        expect(normName(name), `${category} (ambiguous): ${name}`).toBe(name);
      }
    }
  });

  it('only holds rule ids of its own category', () => {
    for (const category of SRD_CATEGORIES) {
      for (const [name, ruleId] of Object.entries(FILE.byCategory[category])) {
        expect(ruleId.startsWith(`srd521.${category}.`), `${category}: ${name} -> ${ruleId}`).toBe(true);
      }
    }
  });

  it('exposes the catalog hash the file is pinned to', () => {
    expect(SRD_CATALOG_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(SRD_CATALOG_HASH).toBe(FILE.catalogHash);
  });
});

describe('srdRef: one known name per category resolves', () => {
  it.each<[SrdCategory, string, string]>([
    ['spell', 'Fireball', 'srd521.spell.p131.spell.fireball'],
    ['spell', 'Shield', 'srd521.spell.shield'],
    ['spell', 'Spider Climb', 'srd521.spell.p164.spell.spider-climb'],
    ['class', 'Wizard', 'srd521.class.p77.procedure.wizard'],
    ['class', 'Second Wind', 'srd521.class.fighter.second-wind'],
    [
      'subclass',
      'Champion',
      'srd521.subclass.p49.fighter-subclass-champion.subsection.fighter-subclass-champion',
    ],
    ['species', 'Dwarf', 'srd521.species.p84.dwarf.feature.dwarf'],
    ['background', 'Sage', 'srd521.background.p83.sage.feature.sage'],
    ['feat', 'Alert', 'srd521.feat.p87.feat-descriptions.feature.alert'],
    ['equipment', 'Longsword', 'srd521.equipment.p91.weapons.table_row.longsword-1d8-slashing-versatile-1d10'],
    ['magic_item', 'Bag of Holding', 'srd521.magic_item.p212.item.bag-of-holding'],
  ])('%s: %s', (category, name, ruleId) => {
    expect(srdRef(category, name)).toBe(ruleId);
  });

  it('resolves backpack, rope and shield (gear, which has no book code)', () => {
    expect(srdRef('equipment', 'Backpack')).toBe('srd521.equipment.p96.adventuring-gear.feature.backpack-2-gp');
    expect(srdRef('equipment', 'Rope')).toBe('srd521.equipment.p99.adventuring-gear.feature.rope-1-gp');
    expect(srdRef('equipment', 'Shield')).toBe('srd521.equipment.p92.armor.feature.shield');
  });

  it('resolves the hand and heavy crossbow, whose catalog rows lost a separator', () => {
    expect(srdRef('equipment', 'Hand Crossbow')).toMatch(/\.weapons\.table_row\.hand-crossbow-/);
    expect(srdRef('equipment', 'Heavy Crossbow')).toMatch(/\.weapons\.table_row\.heavy-crossbow-/);
  });

  it('keeps the same name apart per category', () => {
    expect(srdRef('spell', 'Shield')).not.toBe(srdRef('equipment', 'Shield'));
    expect(srdRef('class', 'Fireball')).toBeUndefined();
    expect(srdRef('spell', 'Wizard')).toBeUndefined();
  });
});

describe('srdRef: matching survives curly apostrophes, case and the [R] ritual mark (review focus 3)', () => {
  it('reads a curly apostrophe like a straight one', () => {
    const straight = srdRef('equipment', "Alchemist's Fire");
    expect(straight).toMatch(/alchemists-fire/);
    expect(srdRef('equipment', 'Alchemist\u2019s Fire')).toBe(straight);
    expect(srdRef('equipment', "Thieves' Tools")).toBe(srdRef('equipment', 'Thieves\u2019 Tools'));
    expect(srdRef('equipment', "Thieves' Tools")).toBeDefined();
  });

  it('ignores case and surrounding or repeated spaces', () => {
    const ref = srdRef('spell', 'Detect Magic');
    expect(ref).toBe('srd521.spell.p123.spell.detect-magic');
    expect(srdRef('spell', 'DETECT MAGIC')).toBe(ref);
    expect(srdRef('spell', '  detect   magic ')).toBe(ref);
  });

  it('drops the [R] ritual mark, with or without an apostrophe in the name', () => {
    expect(srdRef('spell', 'Detect Magic [R]')).toBe('srd521.spell.p123.spell.detect-magic');
    const hunters = srdRef('spell', "Hunter's Mark");
    expect(hunters).toBeDefined();
    expect(srdRef('spell', 'Hunter\u2019s Mark [R]')).toBe(hunters);
    expect(srdRef('spell', 'hunter\u2019s mark [r]')).toBe(hunters);
  });
});

describe('srdRef: the whole small rosters resolve', () => {
  it.each([
    'Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard',
  ])('class %s', (name) => {
    expect(srdRef('class', name)).toMatch(/^srd521\.class\.p\d+\.procedure\./);
  });

  it.each([
    'Path of the Berserker', 'College of Lore', 'Life Domain', 'Circle of the Land', 'Champion',
    'Warrior of the Open Hand', 'Oath of Devotion', 'Hunter', 'Thief', 'Draconic Sorcery', 'Fiend Patron', 'Evoker',
  ])('subclass %s', (name) => {
    expect(srdRef('subclass', name)).toMatch(/\.subsection\./);
  });

  it.each([
    'Dragonborn', 'Dwarf', 'Elf', 'Gnome', 'Goliath', 'Halfling', 'Human', 'Orc', 'Tiefling',
  ])('species %s', (name) => {
    expect(srdRef('species', name)).toMatch(/\.feature\./);
  });

  it.each(['Acolyte', 'Criminal', 'Sage', 'Soldier'])('background %s', (name) => {
    expect(srdRef('background', name)).toMatch(/\.feature\./);
  });
});

describe('srdRef: a name two rules share gets no link', () => {
  // The pinned ambiguous names a sheet could meet (the full list is in the file's `ambiguous`).
  it.each<[SrdCategory, string]>([
    ['class', 'Spellcasting'],
    ['class', 'Extra Attack'],
    ['class', 'Fighting Style'],
    ['class', 'Ability Score Improvement'],
    ['class', 'Epic Boon'],
    ['class', 'Unarmored Defense'],
    ['class', 'Weapon Mastery'],
    ['class', 'Expertise'],
    ['class', 'Channel Divinity'],
    ['class', 'Evasion'],
    ['subclass', 'Fireball'],
    ['subclass', 'Command'],
    ['equipment', 'Spell Scroll'],
    ['equipment', 'Ammunition'],
    ['spell', 'Multiattack'],
    ['magic_item', 'Rare'],
    ['magic_item', 'Wall of Fire'],
  ])('%s: %s', (category, name) => {
    expect(srdRef(category, name)).toBeUndefined();
  });

  it('holds for every name the file lists as ambiguous', () => {
    let listed = 0;
    for (const category of SRD_CATEGORIES) {
      for (const name of FILE.ambiguous[category]) {
        expect(srdRef(category, name), `${category}: ${name}`).toBeUndefined();
        listed += 1;
      }
    }
    expect(listed).toBeGreaterThan(50);
  });
});

describe('srdRef: a name that is not in the SRD gets no link', () => {
  it('answers undefined for an unknown name, an empty name and an unknown category', () => {
    expect(srdRef('spell', 'Zzyzx Blast')).toBeUndefined();
    expect(srdRef('spell', '')).toBeUndefined();
    expect(srdRef('spell', '   ')).toBeUndefined();
    expect(srdRef('monster' as SrdCategory, 'Goblin')).toBeUndefined();
  });

  it('is not fooled by names that are keys of Object.prototype', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      for (const category of SRD_CATEGORIES) {
        expect(srdRef(category, name), `${category}: ${name}`).toBeUndefined();
      }
    }
    expect(srdRef('constructor' as SrdCategory, 'fireball')).toBeUndefined();
    expect(srdRef('__proto__' as SrdCategory, 'fireball')).toBeUndefined();
  });

  it('answers undefined, not a throw, for a stored name that is not a string', () => {
    expect(srdRef('spell', undefined as unknown as string)).toBeUndefined();
    expect(srdRef('spell', 42 as unknown as string)).toBeUndefined();
    expect(srdRef('spell', null as unknown as string)).toBeUndefined();
  });
});

describe('srdSpellNames', () => {
  it('lists the SRD spell names and no non-spell keys', () => {
    const names = srdSpellNames();
    expect(names).toContain('Fireball');
    expect(names).not.toContain('0–20');
    expect(names.length).toBeGreaterThan(300);
  });
});
