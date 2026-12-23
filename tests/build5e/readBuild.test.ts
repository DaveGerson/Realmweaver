/**
 * tests/build5e/readBuild.test.ts — the page reads a stored `mechanicalBuild` defensively
 * (step 1 spec, "The model"): the host does not check it, so anything that is not a
 * `rw.pc-build-5e/1` build with its core fields reads as null, and a build that lacks an
 * optional list reads with that list empty.
 */
import { describe, expect, it } from 'vitest';
import type { MechanicalBuild } from '../../types';
import { readBuild, unreadLines } from '../../utils/build5e/readBuild';
import { FULL_BUILD } from '../fixtures/build5e/fullBuild';

const ABILITIES = { str: 10, dex: 14, con: 12, int: 16, wis: 11, cha: 8 };

/** The smallest stored build: the format and its core fields. */
function core(): Record<string, unknown> {
  return {
    format: 'rw.pc-build-5e/1',
    classes: [{ id: 'bl-class-1', name: 'Wizard', level: 3 }],
    abilities: { ...ABILITIES },
  };
}

/** A build with every field set, as an importer would write it. */
function full(): MechanicalBuild {
  return {
    format: 'rw.pc-build-5e/1',
    imported: { manifestId: 'manifest-1', fileName: 'sheet.pdf', sha256: 'a'.repeat(64), at: '2026-10-15T10:00:00.000Z' },
    xp: '900',
    classes: [
      { id: 'bl-class-1', source: 'p1 l4', name: 'Wizard', subclass: 'Evoker', level: 3, ref: 'class:wizard', book: 'PHB-2024 172' },
      { id: 'bl-class-2', source: 'p1 l4', name: 'Sorcerer', level: 1, edited: true },
    ],
    species: { id: 'bl-species', source: 'p1 l5', name: 'Elf' },
    background: { id: 'bl-background', name: 'Sage' },
    abilities: { ...ABILITIES },
    saves: { str: false, dex: false, con: false, int: true, wis: true, cha: false },
    skills: {
      acrobatics: 'none', animal_handling: 'none', arcana: 'proficient', athletics: 'none', deception: 'none',
      history: 'expertise', insight: 'half', intimidation: 'none', investigation: 'proficient', medicine: 'none',
      nature: 'none', perception: 'none', performance: 'none', persuasion: 'none', religion: 'none',
      sleight_of_hand: 'none', stealth: 'none', survival: 'none',
    },
    hpMax: 20,
    ac: 12,
    speed: '30 ft.',
    hitDice: '3d6 + 1d6',
    senses: ['Darkvision 60 ft.'],
    defenses: ['Charmed (advantage)'],
    proficiencies: { armor: [], weapons: ['Daggers'], tools: ['Calligrapher’s Supplies'], languages: ['Common', 'Elvish'] },
    features: [{ id: 'bl-feat-1', name: 'Arcane Recovery', group: 'class', text: 'Recover slots on a short rest.' }],
    attacks: [{ id: 'bl-attack-1', name: 'Dagger', toHit: '+4', damage: '1d4+2 piercing', notes: 'Finesse, Light' }],
    casting: [
      { id: 'bl-cast-1', className: 'Wizard', ability: 'int' },
      { id: 'bl-cast-2', className: 'Sorcerer', ability: 'cha' },
    ],
    slots: [{ id: 'bl-slot-1', level: 1, max: 4, pact: false }],
    spells: [
      {
        id: 'bl-spell-1', name: 'Shield', level: 1, from: 'Wizard', state: 'prepared', saveOrAttack: '--',
        castingTime: '1R', range: 'Self', components: 'V, S', duration: '1 round', notes: '',
      },
    ],
    resources: [{ id: 'bl-res-1', name: 'Arcane Recovery', max: 1, recharge: 'long', note: '' }],
    inventory: [{ id: 'bl-inv-1', name: 'Spellbook', quantity: 1, weight: '3 lb.', equipped: false, attuned: false, storyItem: true }],
    currency: { cp: 1, sp: 2, ep: 0, gp: 30, pp: 0 },
    printed: {
      abilityMods: { int: 3 },
      saves: { int: 5 },
      skills: { arcana: 5 },
      passives: { perception: 10 },
      initiative: 2,
      proficiencyBonus: 2,
      ac: 12,
      casting: [{ className: 'Wizard', saveDc: 13, attackBonus: 5 }],
    },
    issues: [
      { id: 'bl-issue-1', kind: 'unplaced', category: 'source_missing', path: 'features', detail: 'A line', status: 'open' },
    ],
    dismissedChecks: [{ check: 'skills.arcana', printed: 5, computed: 6 }],
  };
}

describe('readBuild: what is not a build reads as null', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'rw.pc-build-5e/1'],
    ['a number', 3],
    ['an array', [core()]],
  ])('%s', (_label, raw) => {
    expect(readBuild(raw)).toBeNull();
  });

  it('a wrong or missing format', () => {
    expect(readBuild({ ...core(), format: 'rw.pc-build-5e/2' })).toBeNull();
    const { format: _format, ...noFormat } = core();
    expect(readBuild(noFormat)).toBeNull();
  });

  it.each(['classes', 'abilities'])('a missing core field: %s', (field) => {
    const raw = core();
    delete raw[field];
    expect(readBuild(raw)).toBeNull();
  });

  it('core fields of the wrong shape', () => {
    expect(readBuild({ ...core(), classes: 'Wizard 3' })).toBeNull();
    expect(readBuild({ ...core(), abilities: [10, 14, 12, 16, 11, 8] })).toBeNull();
    expect(readBuild({ ...core(), abilities: { ...ABILITIES, cha: '8' } })).toBeNull();
    const { wis: _wis, ...fiveAbilities } = ABILITIES;
    expect(readBuild({ ...core(), abilities: fiveAbilities })).toBeNull();
    expect(readBuild({ ...core(), abilities: { ...ABILITIES, str: Number.NaN } })).toBeNull();
  });
});

describe('readBuild: a build reads in full', () => {
  it('returns a complete build as it was stored', () => {
    const build = full();
    expect(readBuild(JSON.parse(JSON.stringify(build)))).toEqual(build);
  });

  it("reads a build with every field exactly", () => {
    expect(readBuild(FULL_BUILD)).toEqual(FULL_BUILD);
  });

  it('never returns the object it was given', () => {
    const raw = full();
    const read = readBuild(raw)!;
    expect(read).not.toBe(raw);
    expect(read.classes).not.toBe(raw.classes);
  });

  it('keeps two lines of one name as two lines', () => {
    const build = full();
    build.spells.push({ ...build.spells[0], id: 'bl-spell-2', from: 'Sorcerer' });
    expect(readBuild(build)!.spells.map((spell) => spell.id)).toEqual(['bl-spell-1', 'bl-spell-2']);
  });
});

describe('readBuild: missing optional parts read empty', () => {
  it('fills every list, map and number a core build lacks', () => {
    const read = readBuild(core())!;
    expect(read).toEqual({
      format: 'rw.pc-build-5e/1',
      classes: [{ id: 'bl-class-1', name: 'Wizard', level: 3 }],
      species: null,
      background: null,
      abilities: ABILITIES,
      saves: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
      skills: Object.fromEntries(Object.keys(full().skills).map((skill) => [skill, 'none'])),
      hpMax: 0,
      ac: 0,
      speed: '',
      hitDice: '',
      senses: [],
      defenses: [],
      proficiencies: { armor: [], weapons: [], tools: [], languages: [] },
      features: [],
      attacks: [],
      casting: [],
      slots: [],
      spells: [],
      resources: [],
      inventory: [],
      currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
      printed: { abilityMods: {}, saves: {}, skills: {}, passives: {}, casting: [] },
      issues: [],
      dismissedChecks: [],
    });
  });

  it('reads a list that is not a list as empty', () => {
    expect(readBuild({ ...core(), spells: 'Shield', senses: { a: 1 } })).toMatchObject({ spells: [], senses: [] });
  });
});

describe('readBuild: stray values inside a build', () => {
  it('drops a list element that is not a line, and keeps the rest', () => {
    const raw = { ...core(), spells: [null, 'Shield', { name: 'No id' }, full().spells[0]] };
    expect(readBuild(raw)!.spells).toEqual(full().spells);
  });

  it('keeps the first of two lines with one id in a list, and drops the repeat', () => {
    const [shield] = full().spells;
    const repeat = { ...shield, name: 'A repeat of the id' };
    const other = { ...shield, id: 'bl-spell-other' };
    const raw = { ...core(), spells: [shield, repeat, other], features: [{ ...shield, id: 'bl-spell-1' }] };
    const read = readBuild(raw)!;
    expect(read.spells.map((line) => [line.id, line.name])).toEqual([
      ['bl-spell-1', 'Shield'],
      ['bl-spell-other', 'Shield'],
    ]);
    expect(read.features.map((line) => line.id)).toEqual(['bl-spell-1']); // another list: its own
  });

  it('drops strings that are not strings from string lists', () => {
    expect(readBuild({ ...core(), senses: ['Darkvision 60 ft.', 7, null] })!.senses).toEqual(['Darkvision 60 ft.']);
  });

  it('reads an unknown enum as its safe default', () => {
    const raw = {
      ...core(),
      skills: { arcana: 'legendary', history: 'expertise' },
      features: [{ id: 'f', name: 'X', group: 'mystery', text: 'y' }],
      spells: [{ ...full().spells[0], state: 'maybe' }],
      resources: [{ id: 'r', name: 'R', max: 1, recharge: 'dawn', note: '' }],
      casting: [{ id: 'c', className: 'Wizard', ability: 'luck' }],
      issues: [{ id: 'i', kind: 'odd', category: 'weird', path: '', detail: 'd', status: 'done' }],
    };
    const read = readBuild(raw)!;
    expect(read.skills.arcana).toBe('none');
    expect(read.skills.history).toBe('expertise');
    expect(read.features[0].group).toBe('other');
    expect(read.spells[0].state).toBe('listed');
    expect(read.resources[0].recharge).toBe('other');
    expect(read.casting).toEqual([]);
    expect(read.issues[0]).toMatchObject({ kind: 'other', category: 'source_missing', status: 'open' });
  });

  it('keeps only well-typed optional line fields', () => {
    const raw = { ...core(), classes: [{ id: 'c', name: 'Wizard', level: 3, source: 4, ref: null, book: 'PHB-2024 172', edited: 'yes', subclass: 9 }] };
    expect(readBuild(raw)!.classes).toEqual([{ id: 'c', name: 'Wizard', level: 3, book: 'PHB-2024 172' }]);
  });

  it('drops an `imported` stamp that is not whole', () => {
    expect(readBuild({ ...core(), imported: { manifestId: 'm', fileName: 'x.pdf' } })).not.toHaveProperty('imported');
  });

  it('reads non-negative integer xp and counters defensively while staying backwards-compatible', () => {
    expect(readBuild({ ...core(), xp: 0 })!.xp).toBe(0);
    expect(readBuild({ ...core(), xp: 6500 })!.xp).toBe(6500);
    expect(readBuild({ ...core(), xp: -1 })).not.toHaveProperty('xp');
    expect(readBuild({ ...core(), xp: 1.5 })).not.toHaveProperty('xp');
    expect(readBuild(core())).not.toHaveProperty('counters');

    const withCounters = readBuild({
      ...core(),
      counters: [
        { id: 'c1', name: 'Ki', current: 3, max: 5, recharge: 'short' },
        { id: 'c2', name: 'Arrows', current: 12, max: null, recharge: 'none' },
        { id: 'c1', name: 'Dup', current: 9 },
        { id: '   ', name: 'Blank', current: 1 },
        { id: 'c3', name: 'BadNums', current: -4, max: -2, recharge: 'dawn' },
      ],
    })!;
    expect(withCounters.counters).toEqual([
      { id: 'c1', name: 'Ki', current: 3, max: 5, recharge: 'short' },
      { id: 'c2', name: 'Arrows', current: 12, recharge: 'none' },
      { id: 'c3', name: 'BadNums', current: 0 },
    ]);
  });
});

describe('unreadLines: how many lines readBuild leaves out of the copy it gives back', () => {
  it('is 0 for a clean build, and for a value that is not a build at all', () => {
    expect(unreadLines(JSON.parse(JSON.stringify(full())))).toBe(0);
    expect(unreadLines(core())).toBe(0);
    expect(unreadLines(null)).toBe(0);
    expect(unreadLines('a sheet')).toBe(0);
    expect(unreadLines({ ...core(), format: 'rw.pc-build-5e/2' })).toBe(0);
  });

  it('counts a line with no id, a repeated id and an element that is not a line', () => {
    const [feature] = full().features;
    const raw = {
      ...core(),
      features: [feature, { ...feature, name: 'A repeat of the id' }, { name: 'No id' }, 'Arcane Recovery', null],
    };
    expect(readBuild(raw)!.features).toHaveLength(1);
    expect(unreadLines(raw)).toBe(4);
  });

  it('counts a casting line whose ability readBuild does not know', () => {
    const raw = { ...core(), casting: [{ id: 'c1', className: 'Wizard', ability: 'int' }, { id: 'c2', className: 'Bard', ability: 'luck' }] };
    expect(readBuild(raw)!.casting).toHaveLength(1);
    expect(unreadLines(raw)).toBe(1);
  });

  it('adds up across every list: lines, senses and defenses, proficiencies, a species or background it cannot read', () => {
    const raw = {
      ...core(),
      classes: [{ id: 'bl-class-1', name: 'Wizard', level: 3 }, { id: 'bl-class-1', name: 'Repeat', level: 1 }],
      spells: [full().spells[0], { name: 'No id' }],
      inventory: [7],
      issues: [{ detail: 'No id' }],
      senses: ['Darkvision 60 ft.', 7],
      defenses: [null],
      proficiencies: { armor: [], weapons: ['Daggers', 4], tools: [], languages: [{}] },
      species: { name: 'No id' },
      background: 'Sage',
    };
    // classes 1, spells 1, inventory 1, issues 1, senses 1, defenses 1, weapons 1, languages 1, species 1, background 1.
    expect(unreadLines(raw)).toBe(10);
  });

  it('does not count what is simply absent: no species, a missing list, an unknown key', () => {
    const raw = { ...core(), species: null, background: undefined, extraKey: { kept: 'by nobody' }, features: undefined };
    expect(unreadLines(raw)).toBe(0);
  });

  it('is the same count the page sees once the sheet has saved its normalized copy', () => {
    const [feature] = full().features;
    const raw = { ...core(), features: [feature, { ...feature }] };
    expect(unreadLines(raw)).toBe(1);
    expect(unreadLines(readBuild(raw))).toBe(0);
  });

  it('leaves readBuild\'s own answer as it was', () => {
    const [feature] = full().features;
    const raw = { ...core(), features: [feature, { ...feature }, { name: 'No id' }], extraKey: 1 };
    const before = JSON.stringify(readBuild(raw));
    unreadLines(raw);
    expect(JSON.stringify(readBuild(raw))).toBe(before);
    expect(readBuild(raw)).not.toHaveProperty('extraKey');
  });
});
