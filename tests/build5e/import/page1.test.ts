/**
 * tests/build5e/import/page1.test.ts — the sheet's first page (step 1, S6).
 *
 * Page 1 carries the header, XP, abilities and modifiers, saves, skills, passives, initiative, AC,
 * proficiency bonus, speed, HP maximum, hit dice, senses, defenses, the proficiency lists, the
 * attacks, and play-time state (current and temporary HP, death saves, heroic inspiration) that
 * the build does not hold: a default (`--`, `0`) is boilerplate, anything else becomes an `other`
 * issue. Two layouts read here: the spec's, where labels come first and the values follow in
 * their order (the synthetic manifests), and a real D&D Beyond export, where the labels are the
 * template's and the values follow in print order with a marker on a proficient skill and save
 * (`P +5 DEX`, `E +7 CHA`, `• +5`). The second is covered by short invented pages made from the
 * parser's template labels; nothing in them is a real character's.
 */
import { describe, expect, it } from 'vitest';
import type { Ability, MechanicalBuild, SkillKey } from '../../../types/MechanicalBuild';
import { liveChecks } from '../../../utils/build5e/checks';
import { createLedger } from '../../../utils/build5e/import/accounting';
import { parseAttackRow, parsePage1, POSITIONED_LABELS, SKILL_ORDER } from '../../../utils/build5e/import/page1';
import { SKILL_KEYS } from '../../../utils/build5e/readBuild';
import { srdRef } from '../../../utils/build5e/srd';
import { POSITIONED_BODY, positionedPage, SHEET_VALUES } from './positionedPage';
import {
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_MARTIAL_EXPECTED,
  type SyntheticExpected,
} from '../../fixtures/build5e/syntheticManifests';

const CASES: [string, SyntheticExpected][] = [
  ['martial', SYNTHETIC_MARTIAL_EXPECTED],
  ['caster', SYNTHETIC_CASTER_EXPECTED],
];

describe.each(CASES)('%s: page 1 of the synthetic manifest', (_name, expected) => {
  const text = expected.pages[0];
  const result = parsePage1(text);

  it('reads the layout the spec describes', () => {
    expect(result.layout).toBe('labelled');
    expect(result.missing).toEqual([]);
  });

  it('reads the identity and the XP', () => {
    expect(result.identity).toEqual(expected.identity);
    expect(result.xp).toBe(expected.xp);
  });

  it('reads the classes with their levels and subclasses, in order', () => {
    expect(result.classes.map(({ name, subclass, level }) => ({ name, subclass, level }))).toEqual(expected.classes);
  });

  it('reads the species and the background', () => {
    expect(result.species?.name).toBe(expected.species);
    expect(result.background?.name).toBe(expected.background);
  });

  it('reads the six scores, the save proficiencies and the skill proficiency levels', () => {
    expect(result.abilities).toEqual(expected.abilities);
    expect(result.saves).toEqual(expected.saveProficiencies);
    expect(result.skills).toEqual(expected.skills);
  });

  it('reads HP maximum, AC, speed, hit dice, senses and defenses', () => {
    expect(result.hpMax).toBe(expected.hpMax);
    expect(result.ac).toBe(expected.ac);
    expect(result.speed).toBe(expected.speed);
    expect(result.hitDice).toBe(expected.hitDice);
    expect(result.senses).toEqual(expected.senses);
    expect(result.defenses).toEqual(expected.defenses);
  });

  it('reads the four proficiency lists, keeping a curly apostrophe as printed', () => {
    expect(result.proficiencies).toEqual(expected.proficiencies);
  });

  it('reads the printed totals', () => {
    const { casting: _casting, ...printed } = expected.printed;
    expect(result.printed).toMatchObject(printed);
    expect(result.printed.casting).toEqual([]);
  });

  it('reads the attacks with their to-hit, damage and notes', () => {
    expect(result.attacks.map(({ name, toHit, damage, notes }) => ({ name, toHit, damage, notes }))).toEqual(expected.attacks);
  });

  it('gives every line a distinct id and a source on page 1', () => {
    const lines = [...result.classes, ...(result.species ? [result.species] : []), ...(result.background ? [result.background] : []), ...result.attacks];
    const ids = lines.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of lines) expect(l.source).toMatch(/^p1 l\d+$/);
  });

  it('links the class, species and background by name, exactly where the index has one', () => {
    for (const probe of expected.srdProbes) {
      if (probe.category === 'class') {
        const line = result.classes.find((c) => c.name === probe.name);
        if (line) expect(line.ref !== undefined, probe.name).toBe(probe.linked);
      }
      if (probe.category === 'species' && result.species?.name === probe.name) expect(result.species.ref !== undefined).toBe(probe.linked);
      if (probe.category === 'background' && result.background?.name === probe.name) expect(result.background.ref !== undefined).toBe(probe.linked);
    }
  });

  it('finds no play-time state to report: the page prints only defaults', () => {
    expect(result.issues).toEqual([]);
  });

  it('accounts for every line: labels and defaults are boilerplate, the rest is build, nothing is unplaced', () => {
    const lines = text.split('\n');
    const ledger = createLedger(1, lines);
    const again = parsePage1(text, { ledger });
    const counts = ledger.counts();
    expect(counts.unplaced).toBe(0);
    expect(again.unplaced).toEqual([]);
    expect(counts.story).toBe(0);
    expect(counts.build + counts.boilerplate).toBe(lines.length);
    expect(counts.boilerplate).toBeGreaterThan(0);
    expect(counts.build).toBeGreaterThan(40);
  });
});

/** A build holding only what page 1 reads, enough for the fixed formulas to be checked against its printed totals. */
function buildOf(result: ReturnType<typeof parsePage1>): MechanicalBuild {
  return {
    format: 'rw.pc-build-5e/1',
    classes: result.classes,
    species: result.species,
    background: result.background,
    abilities: result.abilities,
    saves: result.saves,
    skills: result.skills,
    hpMax: result.hpMax,
    ac: result.ac,
    speed: result.speed,
    hitDice: result.hitDice,
    senses: result.senses,
    defenses: result.defenses,
    proficiencies: result.proficiencies,
    features: [],
    attacks: result.attacks,
    casting: [],
    slots: [],
    spells: [],
    resources: [],
    inventory: [],
    currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    printed: result.printed,
    issues: [],
    dismissedChecks: [],
  };
}

describe.each(CASES)('%s: the parsed page agrees with the fixed formulas', (_name, expected) => {
  it('lists only the mismatch the fixture plants, if any', () => {
    const checks = liveChecks(buildOf(parsePage1(expected.pages[0])));
    expect(checks.map(({ check, printed, computed }) => ({ check, printed, computed }))).toEqual(expected.liveMismatches);
  });
});

describe('the same name printed twice (review focus 2)', () => {
  it('keeps both daggers as two attack lines with distinct ids and sources', () => {
    const { attacks } = parsePage1(SYNTHETIC_MARTIAL_EXPECTED.pages[0]);
    const daggers = attacks.filter((a) => a.name === 'Dagger');
    expect(daggers).toHaveLength(2);
    expect(daggers[0].id).not.toBe(daggers[1].id);
    expect(daggers[0].source).not.toBe(daggers[1].source);
  });
});

describe('a multiclass header', () => {
  it('keeps two class lines with distinct ids, a level and a subclass each', () => {
    const { classes } = parsePage1(SYNTHETIC_CASTER_EXPECTED.pages[0]);
    expect(classes.map((c) => [c.name, c.level, c.subclass])).toEqual([
      ['Warlock', 3, 'Fiend Patron'],
      ['Wizard', 4, 'Evoker'],
    ]);
    expect(new Set(classes.map((c) => c.id)).size).toBe(2);
    expect(classes[0].source).toBe(classes[1].source);
  });
});

describe('play-time state in the spec layout', () => {
  /** Page 1 of the martial with the nth value line equal to `from` (after the labels) changed to `to`. */
  function change(from: string, to: string, nth = 0): string {
    const lines = SYNTHETIC_MARTIAL_EXPECTED.pages[0].split('\n');
    const firstValue = lines.indexOf('CONDITIONS') + 1;
    const hits = lines.flatMap((l, i) => (i >= firstValue && l === from ? [i] : []));
    expect(hits.length).toBeGreaterThan(nth);
    lines[hits[nth]] = to;
    return lines.join('\n');
  }

  it('reports a current-HP value that is not a default as an issue of kind other, and still places the line', () => {
    const text = change('--', '12');
    const ledger = createLedger(1, text.split('\n'));
    const result = parsePage1(text, { ledger });
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ kind: 'other', status: 'open', category: 'unsupported_rule' });
    expect(result.issues[0].detail).toContain('12');
    expect(result.issues[0].source).toMatch(/^p1 l\d+$/);
    expect(result.unplaced).toEqual([]);
    expect(ledger.counts().unplaced).toBe(0);
  });

  it('reports a non-zero death save count', () => {
    const result = parsePage1(change('0', '2'));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].detail).toContain('2');
  });

  it('reports each non-default value once', () => {
    const result = parsePage1(change('0', '1', 2));
    expect(result.issues).toHaveLength(1);
  });
});

describe('parseAttackRow', () => {
  it.each([
    ['Longsword +6 1d8+3 Slashing Versatile (1d10), Sap', { name: 'Longsword', toHit: '+6', damage: '1d8+3 Slashing', notes: 'Versatile (1d10), Sap' }],
    ['Unarmed Strike +6 4 Bludgeoning', { name: 'Unarmed Strike', toHit: '+6', damage: '4 Bludgeoning', notes: '' }],
    ['Unarmed Strike +2 1 Bludgeoning', { name: 'Unarmed Strike', toHit: '+2', damage: '1 Bludgeoning', notes: '' }],
    ['Crossbow, Light +3 1d8+1 Piercing Simple, Ammunition, Loading', { name: 'Crossbow, Light', toHit: '+3', damage: '1d8+1 Piercing', notes: 'Simple, Ammunition, Loading' }],
    ['Eldritch Blast +7 1d10 Force V/S', { name: 'Eldritch Blast', toHit: '+7', damage: '1d10 Force', notes: 'V/S' }],
    ['Burning Hands DEX 13 3d6 Fire V/S', { name: 'Burning Hands', toHit: 'DEX 13', damage: '3d6 Fire', notes: 'V/S' }],
    [
      'The Tin Harpoon +10 1d10+5 Piercing +1d8 Cold, Heavy, Thrown',
      { name: 'The Tin Harpoon', toHit: '+10', damage: '1d10+5 Piercing +1d8 Cold', notes: 'Heavy, Thrown' },
    ],
    ['"Dusk Lantern" +3 1d4+1 Radiant Simple, Reach', { name: '"Dusk Lantern"', toHit: '+3', damage: '1d4+1 Radiant', notes: 'Simple, Reach' }],
    ['Ember Rod -1 1d6 Fire 6/6 Charges', { name: 'Ember Rod', toHit: '-1', damage: '1d6 Fire', notes: '6/6 Charges' }],
    ['Spark +4 2d8', { name: 'Spark', toHit: '+4', damage: '2d8', notes: '' }],
  ])('%s', (row, expected) => {
    expect(parseAttackRow(row)).toEqual(expected);
  });

  it.each([
    'As a bonus action, you can step into the nearest shadow.',
    'Strength +2 saving throw modifiers',
    '+3 16',
    'Darkvision 60 ft.',
    '',
    // Prose that has the shape of a row: a signed number, a bare number, some words.
    'Your AC increases by +1 1 time.',
    'Heal for +2 5 hit points.',
    // Dice in the damage column, but a name that ends in a function word.
    'Your damage increases by +2 1d4 Fire for a minute.',
  ])('answers null for %j', (line) => {
    expect(parseAttackRow(line)).toBeNull();
  });
});

describe('a real export: the values print in D&D Beyond’s order', () => {
  const VALUES = SHEET_VALUES;
  const text = [...POSITIONED_LABELS, ...VALUES].join('\n');
  const lines = text.split('\n');
  const ledger = createLedger(1, lines);
  const result = parsePage1(text, { ledger, speciesHint: 'Gnome' });

  it('is told apart from the spec layout and reads whole', () => {
    expect(result.layout).toBe('positioned');
    expect(result.missing).toEqual([]);
  });

  it('reads the identity, the classes and the wrapped-free XP', () => {
    expect(result.identity).toEqual({ characterName: 'Mira Voss', playerName: 'Pat Quill' });
    expect(result.classes.map((c) => [c.name, c.level, c.subclass])).toEqual([
      ['Wizard', 3, undefined],
      ['Fighter', 1, undefined],
    ]);
    expect(result.xp).toBe('Milestone');
    expect(result.headerLines).toEqual(['Mira Voss', 'Wizard 3 / Fighter 1 Pat Quill', 'Gnome Sage (Milestone)']);
  });

  it('splits the species from the background with the hint, and links them', () => {
    expect(result.species?.name).toBe('Gnome');
    expect(result.background?.name).toBe('Sage');
    expect(result.speciesBasis).toBe('hint');
    expect(result.species?.ref).toBe(srdRef('species', 'Gnome'));
    expect(result.background?.ref).toBe(srdRef('background', 'Sage'));
  });

  it('reads the scores in order and the save proficiencies from the bullets', () => {
    expect(result.abilities).toEqual({ str: 9, dex: 14, con: 13, int: 17, wis: 12, cha: 10 });
    expect(result.saves).toEqual({ str: false, dex: false, con: false, int: true, wis: true, cha: false });
    expect(result.printed.abilityMods).toEqual({ str: -1, dex: 2, con: 1, int: 3, wis: 1, cha: 0 });
    expect(result.printed.saves).toEqual({ str: -1, dex: 2, con: 1, int: 5, wis: 3, cha: 0 });
  });

  it('reads all 18 skills, with P and E for proficient and expertise, including the four with no ability printed', () => {
    const expectedLevels: Partial<Record<SkillKey, string>> = { arcana: 'proficient', history: 'expertise', perception: 'proficient', stealth: 'proficient' };
    for (const [skill, level] of Object.entries(result.skills)) expect(level, skill).toBe(expectedLevels[skill as SkillKey] ?? 'none');
    expect(result.printed.skills).toMatchObject({ acrobatics: 2, arcana: 5, history: 7, perception: 3, religion: 3, sleight_of_hand: 2, stealth: 4, survival: 1 });
  });

  it('reads the passives in Perception, Insight, Investigation order', () => {
    expect(result.printed.passives).toEqual({ perception: 13, insight: 11, investigation: 13 });
  });

  it('reads initiative and AC from one line, the proficiency bonus, speed as printed, HP maximum and hit dice', () => {
    expect(result.printed.initiative).toBe(2);
    expect(result.ac).toBe(12);
    expect(result.printed.proficiencyBonus).toBe(2);
    expect(result.speed).toBe('25 ft. (Walking)');
    expect(result.hpMax).toBe(24);
    expect(result.hitDice).toBe('3d6 + 1d10');
    expect(result.senses).toEqual(['Darkvision 60 ft.']);
  });

  it('joins a defense that wraps onto further lines', () => {
    expect(result.defenses).toEqual(['Resistances - Fire', 'Advantage on saves against spells']);
  });

  it('reads the proficiency sections, rejoining a wrapped name and keeping "Crossbow, Hand" whole', () => {
    expect(result.proficiencies).toEqual({
      armor: ['Light Armor'],
      weapons: ['Crossbow, Hand', 'Dagger', 'Quarterstaff', 'Sling'],
      tools: ["Alchemist's Supplies"],
      languages: ['Common', 'Gnomish'],
    });
  });

  it('reads the attack rows wherever they sit in the action sections', () => {
    expect(result.attacks.map((a) => [a.name, a.toHit, a.damage, a.notes])).toEqual([
      ['Quarterstaff', '+1', '1d6-1 Bludgeoning', 'Versatile (1d8), Topple'],
      ['Fire Bolt', '+5', '1d10 Fire', 'V/S'],
      ['Burning Hands', 'DEX 13', '3d6 Fire', 'V/S'],
      ['Unarmed Strike', '+3', '2 Bludgeoning', ''],
    ]);
  });

  it('reads the action sections as entries and reads the uses a title prints', () => {
    expect(result.features.map((f) => [f.name, f.group, f.text])).toEqual([
      ['Arcane Recovery', 'other', 'You regain spell slots when you\nfinish a short rest.'],
      ['Quick Hands', 'other', 'You can use Utilize as a Bonus Action.'],
    ]);
    expect(result.resources.map((r) => [r.name, r.max, r.recharge])).toEqual([['Arcane Recovery', 1, 'long']]);
  });

  it('agrees with the fixed formulas on every printed total', () => {
    expect(liveChecks(buildOf(result))).toEqual([]);
  });

  it('reports no issue: the temporary HP is a default', () => {
    expect(result.issues).toEqual([]);
  });

  it('places every line: the template labels and the standard actions are boilerplate, the rest build', () => {
    expect(result.unplaced).toEqual([]);
    const counts = ledger.counts();
    expect(counts).toEqual({ build: lines.length - POSITIONED_LABELS.length - 5 - 4 - 1 - 1, story: 0, boilerplate: POSITIONED_LABELS.length + 5 + 4 + 1 + 1, unplaced: 0 });
  });
});

describe('a real export: variations', () => {
  const base = (values: readonly string[]): string => [...POSITIONED_LABELS, ...values].join('\n');
  const BODY = POSITIONED_BODY;

  it('keeps an XP that wraps onto its own line and a background that ends in a parenthesis', () => {
    const header = ['Le Voss', 'Cleric 1 Pat', 'Skyborn Lantern Keeper (North)', '(Milestone)'];
    const text = base([...header, ...BODY]);
    const result = parsePage1(text, { speciesHint: 'Skyborn' });
    expect(result.species?.name).toBe('Skyborn');
    expect(result.background?.name).toBe('Lantern Keeper (North)');
    expect(result.xp).toBe('Milestone');
    expect(result.headerLines).toEqual(header);
    expect(result.unplaced).toEqual([]);
  });

  it('joins a character name that wraps onto two lines, and finds the class line after it', () => {
    const header = ['Aurelia Quillfeather the', 'Unbroken of Marsh End', 'Cleric 3 / Rogue 1 Pat Quill', 'Human Soldier (Milestone)'];
    const text = base([...header, ...BODY]);
    const ledger = createLedger(1, text.split('\n'));
    const result = parsePage1(text, { ledger, speciesHint: 'Human' });
    expect(result.identity).toEqual({ characterName: 'Aurelia Quillfeather the Unbroken of Marsh End', playerName: 'Pat Quill' });
    expect(result.classes.map((c) => [c.name, c.level])).toEqual([
      ['Cleric', 3],
      ['Rogue', 1],
    ]);
    expect([result.species?.name, result.background?.name, result.xp]).toEqual(['Human', 'Soldier', 'Milestone']);
    expect(result.headerLines).toEqual(header);
    expect(result.missing).toEqual([]);
    expect(result.unplaced).toEqual([]);
    expect(ledger.counts().unplaced).toBe(0);
  });

  it('joins a wrapped name when the XP also wraps onto its own line', () => {
    const header = ['Aurelia Quillfeather the', 'Unbroken of Marsh End', 'Cleric 3 Pat', 'Human Soldier', '(1,000)'];
    const result = parsePage1(base([...header, ...BODY]), { speciesHint: 'Human' });
    expect(result.identity.characterName).toBe('Aurelia Quillfeather the Unbroken of Marsh End');
    expect([result.species?.name, result.background?.name, result.xp]).toEqual(['Human', 'Soldier', '1,000']);
    expect(result.unplaced).toEqual([]);
  });

  it('keeps a one-line name that holds a number', () => {
    const result = parsePage1(base(['Agent 47', 'Rogue 2 Pat', 'Human Soldier (Milestone)', ...BODY]));
    expect(result.identity).toEqual({ characterName: 'Agent 47', playerName: 'Pat' });
    expect(result.classes.map((c) => [c.name, c.level])).toEqual([['Rogue', 2]]);
    expect(result.missing).toEqual([]);
  });

  it('prefers a class line made of SRD classes over an earlier line that only has its shape', () => {
    const result = parsePage1(base(['Night Watch', 'Watcher 3', 'Wizard 3 Pat', 'Human Soldier (Milestone)', ...BODY]));
    expect(result.identity.characterName).toBe('Night Watch Watcher 3');
    expect(result.classes.map((c) => [c.name, c.level])).toEqual([['Wizard', 3]]);
  });

  it('with no hint, takes a species the SRD names, else the first word', () => {
    const named = parsePage1(base(['A', 'Rogue 1 Pat', 'Gnome Sage (Milestone)', ...BODY]));
    expect([named.species?.name, named.background?.name, named.speciesBasis]).toEqual(['Gnome', 'Sage', 'srd']);
    const guessed = parsePage1(base(['A', 'Rogue 1 Pat', 'Skyborn Surveyor (Milestone)', ...BODY]));
    expect([guessed.species?.name, guessed.background?.name, guessed.speciesBasis]).toEqual(['Skyborn', 'Surveyor', 'first-word']);
  });

  it('takes a numeric XP as printed, without the parentheses the sheet puts round it', () => {
    const result = parsePage1(base(['A', 'Rogue 1 Pat', 'Human Soldier (1,000)', ...BODY]), { speciesHint: 'Human' });
    expect(result.xp).toBe('1,000');
    expect(result.background?.name).toBe('Soldier');
  });

  it('keeps the two numbers of an XP that prints a next level, on the header line and on a line of its own', () => {
    const inline = parsePage1(base(['A', 'Rogue 1 Pat', 'Human Soldier (2,700 / 6,500)', ...BODY]), { speciesHint: 'Human' });
    expect([inline.xp, inline.background?.name]).toEqual(['2,700 / 6,500', 'Soldier']);
    const wrapped = parsePage1(base(['A', 'Rogue 1 Pat', 'Human Soldier', '(2,700 / 6,500)', ...BODY]), { speciesHint: 'Human' });
    expect([wrapped.xp, wrapped.background?.name]).toEqual(['2,700 / 6,500', 'Soldier']);
  });

  it('reads a name given the way the sheet prints it, quotes and all', () => {
    const result = parsePage1(base(['Tamsin "Lamplight" Orr', 'Monk 2 Pat', 'Human Soldier (Milestone)', ...BODY]));
    expect(result.identity.characterName).toBe('Tamsin "Lamplight" Orr');
  });

  it('keeps an action line that has the shape of an attack row inside its entry, not among the attacks', () => {
    const prose = 'Your AC increases by +1 1 time.';
    const values = [
      ...BODY,
      '=== BONUS ACTIONS ===',
      'Guarded Stance',
      'You brace.',
      prose,
      'Then you hold the line.',
      'Dagger +4 1d4+2 Piercing Light, Thrown',
    ];
    const result = parsePage1(positionedPage(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)'], values));
    expect(result.attacks.map((a) => a.name)).toEqual(['Dagger']);
    expect(result.features.map((f) => [f.name, f.text])).toEqual([['Guarded Stance', ['You brace.', prose, 'Then you hold the line.'].join('\n')]]);
    expect(result.unplaced).toEqual([]);
  });

  it('lists several speeds separated by commas', () => {
    const body = BODY.flatMap((v) => (v === '30 ft. (Walking)' ? [v, '20 ft. (Swimming)'] : [v]));
    const result = parsePage1(positionedPage(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)'], body));
    expect(result.speed).toBe('30 ft. (Walking), 20 ft. (Swimming)');
    expect(result.unplaced).toEqual([]);
  });

  it('reports a temporary HP value that is not a default as an issue and still places the line', () => {
    const body = BODY.map((v) => (v === '8 --' ? '8 5' : v));
    const ledger = createLedger(1, base(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)', ...body]).split('\n'));
    const result = parsePage1(base(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)', ...body]), { ledger });
    expect(result.hpMax).toBe(8);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ kind: 'other', path: 'playTime.hp' });
    expect(result.unplaced).toEqual([]);
  });

  it('leaves an unrecognised trailing line unplaced', () => {
    const text = base(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)', ...BODY, 'Some loose line the sheet does not explain.']);
    const result = parsePage1(text);
    expect(result.unplaced).toEqual([{ page: 1, line: POSITIONED_LABELS.length + 3 + BODY.length + 1, text: 'Some loose line the sheet does not explain.' }]);
  });

  it('reads no hit dice or HP when a line is missing, and says so in `missing`', () => {
    const text = base(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)', ...BODY.filter((v) => v !== '1d8')]);
    const result = parsePage1(text);
    expect(result.missing).toContain('hitDice');
    expect(result.hitDice).toBe('');
  });
});

describe('a class line that prints more than the class, in the spec layout', () => {
  it('reads the classes, reports them as missing and leaves the line unplaced instead of dropping its text', () => {
    const lines = SYNTHETIC_MARTIAL_EXPECTED.pages[0].split('\n');
    const at = lines.findIndex((line) => /^Fighter 5$/.test(line));
    expect(at).toBeGreaterThan(0);
    lines[at] = 'Fighter 5 Pat Quill';
    const ledger = createLedger(1, lines);
    const result = parsePage1(lines.join('\n'), { ledger });
    expect(result.classes.map((c) => [c.name, c.level])).toEqual([['Fighter', 5]]);
    expect(result.missing).toContain('classes');
    expect(result.unplaced).toEqual([{ page: 1, line: at + 1, text: 'Fighter 5 Pat Quill' }]);
  });
});

describe('proficiency read from totals, in the spec layout', () => {
  /** The martial's page with its Acrobatics total (Dexterity +2, printed +2) replaced. */
  function withAcrobatics(total: string): string {
    const lines = SYNTHETIC_MARTIAL_EXPECTED.pages[0].split('\n');
    // After the labels: 18 header and play-time lines, 12 ability lines and 6 saves, then the skills.
    const at = lines.indexOf('CONDITIONS') + 1 + 18 + 12 + 6;
    expect(lines[at]).toBe('+2');
    lines[at] = total;
    return lines.join('\n');
  }

  it('reads half proficiency when a skill total is its modifier plus half the bonus', () => {
    // +3 over the modifier is not half of the +3 bonus; +1 is (1.5 rounded down), so +2 + 1 = +3.
    expect(parsePage1(withAcrobatics('+3')).skills.acrobatics).toBe('half');
  });

  it('reads none when a total is above its modifier by something that is not a proficiency step', () => {
    const result = parsePage1(withAcrobatics('+9'));
    expect(result.skills.acrobatics).toBe('none');
    expect(result.printed.skills.acrobatics).toBe(9);
  });
});

describe('proficiency markers, in a real export', () => {
  it('reads H as half proficiency', () => {
    const body = POSITIONED_BODY.map((v) => (v === '+0 DEX' ? 'H +1 DEX' : v));
    const result = parsePage1(positionedPage(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)'], body));
    expect(result.skills.acrobatics).toBe('half');
    expect(result.printed.skills.acrobatics).toBe(1);
  });
});

describe('a truncated page', () => {
  it('in the spec layout keeps what it read and lists what is missing', () => {
    const lines = SYNTHETIC_MARTIAL_EXPECTED.pages[0].split('\n');
    const cut = lines.slice(0, lines.indexOf('CONDITIONS') + 1 + 8).join('\n');
    const ledger = createLedger(1, cut.split('\n'));
    const result = parsePage1(cut, { ledger });
    expect(result.layout).toBe('labelled');
    expect(result.identity.characterName).toBe('Hadrek Ambermoor');
    expect(result.classes.map((c) => c.name)).toEqual(['Fighter']);
    expect(result.missing).toEqual(expect.arrayContaining(['hpMax', 'hitDice', 'abilities', 'skills']));
    expect(result.unplaced).toEqual([]);
  });

  it('in a real export with only two header lines reports the identity and classes as missing', () => {
    const result = parsePage1(positionedPage(['A', 'Rogue 1 Pat'], []));
    expect(result.missing).toEqual(expect.arrayContaining(['identity', 'classes', 'abilities']));
    expect(result.classes).toEqual([]);
    expect(result.unplaced.map((u) => u.text)).toEqual(['A', 'Rogue 1 Pat']);
  });
});

describe('a page that is neither layout', () => {
  it('places nothing, reports everything missing and leaves every line unplaced', () => {
    const result = parsePage1('hello\nworld');
    expect(result.layout).toBe('unknown');
    expect(result.unplaced).toEqual([
      { page: 1, line: 1, text: 'hello' },
      { page: 1, line: 2, text: 'world' },
    ]);
    expect(result.missing).toContain('abilities');
    expect(result.missing).toContain('identity');
    expect(result.classes).toEqual([]);
  });
});

describe('printed order', () => {
  it('lists the 18 skills in D&D Beyond\u2019s alphabetical order, each skill once', () => {
    expect(SKILL_ORDER).toHaveLength(18);
    expect([...SKILL_ORDER].sort()).toEqual([...SKILL_KEYS].sort());
    expect(SKILL_ORDER[0]).toBe('acrobatics');
    expect(SKILL_ORDER[17]).toBe('survival');
  });
});

describe('types', () => {
  it('names abilities by the contract keys', () => {
    const keys: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
    expect(Object.keys(parsePage1(SYNTHETIC_MARTIAL_EXPECTED.pages[0]).abilities)).toEqual(keys);
  });
});

// ---- the final review: wrapped senses, an odd first line, a guessed species -------------------------------------------------

const HEADER = ['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)'];

/** The positioned body with the given sense lines where the page prints them: after the passives, before initiative and AC. */
function withSenses(senses: readonly string[]): string {
  const at = POSITIONED_BODY.indexOf('+0 10');
  return positionedPage(HEADER, [...POSITIONED_BODY.slice(0, at), ...senses, ...POSITIONED_BODY.slice(at)]);
}

describe('senses in a real export', () => {
  it('keeps a sense that wraps onto the next line as one sense', () => {
    const result = parsePage1(withSenses(['Darkvision 60 ft., Blindsight', '10 ft.']));
    expect(result.senses).toEqual(['Darkvision 60 ft.', 'Blindsight 10 ft.']);
    expect(result.unplaced).toEqual([]);
  });

  it('keeps a sense that wraps inside its range as one sense', () => {
    expect(parsePage1(withSenses(['Tremorsense 30', 'ft.'])).senses).toEqual(['Tremorsense 30 ft.']);
  });

  it('keeps a name that wraps, though the second half starts with a capital', () => {
    expect(parsePage1(withSenses(["Devil's", 'Sight 120 ft.'])).senses).toEqual(["Devil's Sight 120 ft."]);
  });

  it('reads a wrap after a comma as the senses it separates', () => {
    expect(parsePage1(withSenses(['Darkvision 60 ft.,', 'Truesight 30 ft.'])).senses).toEqual(['Darkvision 60 ft.', 'Truesight 30 ft.']);
  });

  it('still reads senses printed one to a line as separate senses', () => {
    const result = parsePage1(withSenses(['Darkvision 60 ft.', 'Blindsight 10 ft.']));
    expect(result.senses).toEqual(['Darkvision 60 ft.', 'Blindsight 10 ft.']);
  });
});

describe('the first line of page 1', () => {
  const clean = positionedPage(HEADER);
  const lines = clean.split('\n');

  it('is read when a byte order mark comes before it', () => {
    const result = parsePage1(`﻿${clean}`);
    expect(result.layout).toBe('positioned');
    expect(result.missing).toEqual([]);
    expect(result.unplaced).toEqual([]);
  });

  it('is read after leading blank lines, which are boilerplate and shift no source line', () => {
    const text = ['', '  ', ...lines].join('\n');
    const ledger = createLedger(1, text.split('\n'));
    const result = parsePage1(text, { ledger });
    expect(result.layout).toBe('positioned');
    expect(result.missing).toEqual([]);
    expect(result.identity.characterName).toBe('A');
    expect(result.classes[0].source).toBe(`p1 l${2 + POSITIONED_LABELS.length + 2}`);
    expect([1, 2].map((line) => ledger.dispositionOf(line))).toEqual(['boilerplate', 'boilerplate']);
    expect(result.unplaced).toEqual([]);
  });

  it('is read when the label has trailing spaces', () => {
    const spaced = lines.map((line, i) => (i < POSITIONED_LABELS.length ? `${line}  ` : line));
    const result = parsePage1(spaced.join('\n'));
    expect(result.layout).toBe('positioned');
    expect(result.missing).toEqual([]);
    expect(result.unplaced).toEqual([]);
  });

  it('is read when the labelled layout starts with a byte order mark and a blank line', () => {
    const labelled = SYNTHETIC_MARTIAL_EXPECTED.pages[0];
    const result = parsePage1(`﻿\n${labelled}`);
    expect(result.layout).toBe('labelled');
    expect(result.identity).toEqual(SYNTHETIC_MARTIAL_EXPECTED.identity);
  });

  it('still says a page of prose is no sheet', () => {
    expect(parsePage1('﻿\n\nhello\nworld').layout).toBe('unknown');
  });
});

describe('a species that the line itself does not settle', () => {
  const speciesIssues = (header: readonly string[], hint?: string) =>
    parsePage1(positionedPage(header), hint ? { speciesHint: hint } : {}).issues.filter((issue) => issue.path === 'sheet.species');

  it('raises an other issue when the split falls back to the first word, naming the line and both halves', () => {
    const issues = speciesIssues(['A', 'Rogue 1 Pat', 'Rock Gnome Sage (Milestone)']);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: 'other', category: 'source_missing', status: 'open' });
    expect(issues[0].detail).toContain('Rock Gnome Sage');
    expect(issues[0].detail).toContain('species "Rock"');
    expect(issues[0].detail).toContain('background "Gnome Sage"');
    expect(issues[0].source).toMatch(/^p1 l\d+$/);
  });

  it('raises none when an SRD species name settles it', () => {
    expect(speciesIssues(['A', 'Rogue 1 Pat', 'Human Soldier (Milestone)'])).toEqual([]);
    expect(speciesIssues(['A', 'Rogue 1 Pat', 'Dragonborn Soldier (Milestone)'])).toEqual([]);
  });

  it('raises none when a species heading settles it', () => {
    expect(speciesIssues(['A', 'Rogue 1 Pat', 'Rock Gnome Sage (Milestone)'], 'Rock Gnome')).toEqual([]);
  });
});
