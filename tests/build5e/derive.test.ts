/**
 * tests/build5e/derive.test.ts — the sheet's fixed-formula derivations and live checks
 * (step 1 spec, "Listed on the sheet"; plan S5). Pure functions of a `MechanicalBuild`:
 * modifiers, proficiency bonus, saves, skills, passives, initiative and spell DC / attack,
 * compared with what the PDF printed. A mismatch is listed; a dismissal holds only while both
 * of its values are unchanged.
 */
import { describe, expect, it } from 'vitest';
import type { MechanicalBuild, SkillKey } from '../../types';
import { readBuild, SKILL_KEYS } from '../../utils/build5e/readBuild';
import { abilityMod, computed, proficiencyBonus, totalLevel } from '../../utils/build5e/derive';
import { dismissCheck, liveChecks } from '../../utils/build5e/checks';

/** A synthetic level-1 build: all scores 10, nothing proficient, nothing printed. */
function blank(): MechanicalBuild {
  const skills = {} as MechanicalBuild['skills'];
  for (const key of SKILL_KEYS) skills[key] = 'none';
  return {
    format: 'rw.pc-build-5e/1',
    classes: [{ id: 'bl-class-1', name: 'Fighter', level: 1 }],
    species: null,
    background: null,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saves: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
    skills,
    hpMax: 10,
    ac: 10,
    speed: '30 ft.',
    hitDice: '1d10',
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
  };
}

/** `blank()` with `patch` laid over it; `levels` sets one class line per entry. */
function build(patch: Partial<MechanicalBuild> = {}, levels?: number[]): MechanicalBuild {
  const base = blank();
  if (levels) base.classes = levels.map((level, i) => ({ id: `bl-class-${i + 1}`, name: `Class ${i + 1}`, level }));
  return { ...base, ...patch };
}

describe('abilityMod', () => {
  it('is floor((score - 10) / 2), so odd scores round down and low scores go negative', () => {
    expect(abilityMod(10)).toBe(0);
    expect(abilityMod(11)).toBe(0);
    expect(abilityMod(12)).toBe(1);
    expect(abilityMod(15)).toBe(2);
    expect(abilityMod(20)).toBe(5);
    expect(abilityMod(30)).toBe(10);
    expect(abilityMod(9)).toBe(-1);
    expect(abilityMod(8)).toBe(-1);
    expect(abilityMod(7)).toBe(-2);
    expect(abilityMod(1)).toBe(-5);
  });

  it('reads a score that is not a finite number as no modifier rather than NaN', () => {
    expect(abilityMod(Number.NaN)).toBe(0);
    expect(abilityMod(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('proficiencyBonus', () => {
  it('steps at levels 1, 5, 9, 13 and 17', () => {
    expect(proficiencyBonus(1)).toBe(2);
    expect(proficiencyBonus(4)).toBe(2);
    expect(proficiencyBonus(5)).toBe(3);
    expect(proficiencyBonus(8)).toBe(3);
    expect(proficiencyBonus(9)).toBe(4);
    expect(proficiencyBonus(12)).toBe(4);
    expect(proficiencyBonus(13)).toBe(5);
    expect(proficiencyBonus(16)).toBe(5);
    expect(proficiencyBonus(17)).toBe(6);
    expect(proficiencyBonus(20)).toBe(6);
  });

  it('holds at +2 below level 1 and at +6 above level 20', () => {
    expect(proficiencyBonus(0)).toBe(2);
    expect(proficiencyBonus(-3)).toBe(2);
    expect(proficiencyBonus(21)).toBe(6);
    expect(proficiencyBonus(Number.NaN)).toBe(2);
  });
});

describe('totalLevel', () => {
  it('adds every class line, so a multiclass character is levelled by its whole', () => {
    expect(totalLevel(build({}, [3, 2]))).toBe(5);
    expect(totalLevel(build({}, [4, 4, 4, 4, 4]))).toBe(20);
  });

  it('is 0 with no class and ignores a level that is not a number or is negative', () => {
    expect(totalLevel(build({ classes: [] }))).toBe(0);
    expect(totalLevel(build({}, [Number.NaN, -2, 3]))).toBe(3);
  });

  it('gives a multiclass character the bonus of its total level, not of one class', () => {
    const multi = build({}, [3, 2]);
    expect(computed(multi).proficiencyBonus).toBe(3);
    expect(computed(build({}, [3])).proficiencyBonus).toBe(2);
  });
});

describe('computed: modifiers and saves', () => {
  it('gives each ability its modifier from the final score', () => {
    const b = build({ abilities: { str: 8, dex: 14, con: 13, int: 20, wis: 10, cha: 7 } });
    expect(computed(b).abilityMods).toEqual({ str: -1, dex: 2, con: 1, int: 5, wis: 0, cha: -2 });
  });

  it('adds the proficiency bonus to a save only where the build is proficient', () => {
    const b = build({
      abilities: { str: 16, dex: 14, con: 12, int: 10, wis: 8, cha: 10 },
      saves: { str: true, dex: false, con: true, int: false, wis: false, cha: false },
    }, [5]);
    expect(computed(b).saves).toEqual({ str: 3 + 3, dex: 2, con: 1 + 3, int: 0, wis: -1, cha: 0 });
  });
});

describe('computed: skills', () => {
  const skillsAt = (key: SkillKey, level: MechanicalBuild['skills'][SkillKey]) => {
    const skills = { ...blank().skills, [key]: level };
    return skills;
  };

  // The same nine Stealth checks as the live sheet and scripted rolls in test_sheet.py.
  it.each([
    [5, 'none', undefined, 2],
    [5, 'half', undefined, 3],
    [5, 'half', 3, 3],
    [5, 'half', 6, 3],
    [5, 'proficient', undefined, 5],
    [5, 'expertise', undefined, 8],
    [9, 'half', undefined, 4],
    [9, 'half', 4, 4],
    [9, 'half', 3, 4],
  ] as const)('level %i, Stealth %s, printed %s computes +%i', (level, rank, printed, expected) => {
    const raw = build({}, [level]);
    raw.abilities.dex = 14;
    raw.skills.stealth = rank;
    if (printed !== undefined) raw.printed.skills.stealth = printed;
    const sheet = readBuild(raw)!;
    expect(computed(sheet).skills.stealth).toBe(expected);
    expect(sheet.printed.skills.stealth).toBe(printed);
    expect(liveChecks(sheet)).toMatchObject(printed !== undefined && printed !== expected
      ? [{ check: 'skill:stealth', printed, computed: expected }]
      : []);
  });

  it('counts half proficiency in passive Perception without changing other Wisdom checks', () => {
    const raw = build({ skills: skillsAt('perception', 'half') }, [8]);
    raw.abilities.wis = 16;
    const sheet = computed(readBuild(raw)!);
    expect(sheet.skills.perception).toBe(4);
    expect(sheet.passives.perception).toBe(14);
    expect(sheet.skills.insight).toBe(3);
  });

  it('rounds half proficiency down at every bonus (+2 gives 1, +3 gives 1, +4 gives 2, +5 gives 2, +6 gives 3)', () => {
    const half = (level: number) =>
      computed(build({ skills: skillsAt('arcana', 'half') }, [level])).skills.arcana;
    expect(half(1)).toBe(1);
    expect(half(5)).toBe(1);
    expect(half(9)).toBe(2);
    expect(half(13)).toBe(2);
    expect(half(17)).toBe(3);
  });

  it('uses each skill’s own ability', () => {
    const abilities = { str: 11, dex: 12, con: 13, int: 14, wis: 16, cha: 18 };
    const skills = computed(build({ abilities })).skills;
    const expected: Record<SkillKey, number> = {
      acrobatics: 1, animal_handling: 3, arcana: 2, athletics: 0, deception: 4, history: 2,
      insight: 3, intimidation: 4, investigation: 2, medicine: 3, nature: 2, perception: 3,
      performance: 4, persuasion: 4, religion: 2, sleight_of_hand: 1, stealth: 1, survival: 3,
    };
    expect(skills).toEqual(expected);
  });

  it('has an entry for every skill the build knows', () => {
    expect(Object.keys(computed(blank()).skills).sort()).toEqual([...SKILL_KEYS].sort());
  });
});

describe('computed: passives and initiative', () => {
  it('is 10 plus the skill total, with expertise counted', () => {
    const b = build({
      abilities: { ...blank().abilities, wis: 14, int: 12 },
      skills: { ...blank().skills, perception: 'expertise', insight: 'proficient', investigation: 'half' },
    }, [5]);
    expect(computed(b).passives).toEqual({ perception: 10 + 2 + 6, insight: 10 + 2 + 3, investigation: 10 + 1 + 1 });
  });

  it('is the Dexterity modifier for initiative', () => {
    expect(computed(build({ abilities: { ...blank().abilities, dex: 17 } })).initiative).toBe(3);
    expect(computed(build({ abilities: { ...blank().abilities, dex: 8 } })).initiative).toBe(-1);
  });
});

describe('computed: spellcasting', () => {
  const caster = (): MechanicalBuild =>
    build({
      abilities: { str: 8, dex: 12, con: 14, int: 18, wis: 10, cha: 16 },
      casting: [
        { id: 'bl-cast-1', className: 'Wizard', ability: 'int' },
        { id: 'bl-cast-2', className: 'Warlock', ability: 'cha' },
      ],
    }, [3, 2]);

  it('gives each casting class a save DC of 8 + bonus + modifier and an attack of bonus + modifier', () => {
    // Total level 5 (+3); Int 18 (+4) and Cha 16 (+3).
    expect(computed(caster()).casting).toEqual([
      { className: 'Wizard', saveDc: 8 + 3 + 4, attackBonus: 3 + 4 },
      { className: 'Warlock', saveDc: 8 + 3 + 3, attackBonus: 3 + 3 },
    ]);
  });

  it('is empty for a character who casts nothing', () => {
    expect(computed(blank()).casting).toEqual([]);
  });
});

describe('liveChecks', () => {
  it('lists nothing when the build printed no totals', () => {
    expect(liveChecks(blank())).toEqual([]);
  });

  it('lists nothing when every printed total agrees with the formula', () => {
    const b = build({
      abilities: { ...blank().abilities, dex: 14, wis: 12 },
      saves: { ...blank().saves, dex: true },
      skills: { ...blank().skills, stealth: 'proficient' },
      printed: {
        abilityMods: { dex: 2, wis: 1 },
        saves: { dex: 4 },
        skills: { stealth: 4 },
        passives: { perception: 11 },
        initiative: 2,
        proficiencyBonus: 2,
        casting: [],
      },
    });
    expect(liveChecks(b)).toEqual([]);
  });

  it('lists a mismatch with its key, a label, the printed value and the computed one', () => {
    const b = build({
      abilities: { ...blank().abilities, dex: 14 },
      printed: { ...blank().printed, initiative: 5 },
    });
    expect(liveChecks(b)).toEqual([
      { check: 'initiative', label: 'Initiative', printed: 5, computed: 2 },
    ]);
  });

  it('checks the proficiency bonus against the total level', () => {
    const b = build({ printed: { ...blank().printed, proficiencyBonus: 3 } }, [3, 1]);
    expect(liveChecks(b)).toEqual([
      { check: 'proficiencyBonus', label: 'Proficiency bonus', printed: 3, computed: 2 },
    ]);
  });

  it('checks ability modifiers, saves, skills and passives, each under its own key', () => {
    const b = build({
      abilities: { ...blank().abilities, str: 16, wis: 14 },
      saves: { ...blank().saves, str: true },
      skills: { ...blank().skills, athletics: 'proficient', sleight_of_hand: 'none' },
      printed: {
        abilityMods: { str: 4 },
        saves: { str: 4 },
        skills: { athletics: 4, sleight_of_hand: 9 },
        passives: { perception: 13, insight: 12, investigation: 10 },
        casting: [],
      },
    });
    expect(liveChecks(b)).toEqual([
      { check: 'abilityMod:str', label: 'Strength modifier', printed: 4, computed: 3 },
      { check: 'save:str', label: 'Strength saving throw', printed: 4, computed: 5 },
      { check: 'skill:athletics', label: 'Athletics', printed: 4, computed: 5 },
      { check: 'skill:sleight_of_hand', label: 'Sleight of Hand', printed: 9, computed: 0 },
      { check: 'passive:perception', label: 'Passive Perception', printed: 13, computed: 12 },
    ]);
  });

  it('skips a total the PDF did not print, whatever the formula gives', () => {
    // Dex 20 makes every Dex total non-zero, so a missing total read as 0 would show as a mismatch.
    const b = build({ abilities: { ...blank().abilities, dex: 20 }, saves: { ...blank().saves, dex: true } });
    expect(liveChecks(b)).toEqual([]);
  });

  it('checks the spell DC and the attack bonus of each casting class, matching its printed row by class name', () => {
    // Total level 5 (+3). Int 18 (+4): DC 15, attack +7. Cha 16 (+3): DC 14, attack +6.
    const b = build({
      abilities: { ...blank().abilities, int: 18, cha: 16 },
      casting: [
        { id: 'bl-cast-1', className: 'Wizard', ability: 'int' },
        { id: 'bl-cast-2', className: 'Warlock', ability: 'cha' },
      ],
      printed: {
        ...blank().printed,
        casting: [
          { className: 'warlock', saveDc: 13, attackBonus: 6 },
          { className: 'Wizard', saveDc: 15, attackBonus: 8 },
        ],
      },
    }, [3, 2]);
    expect(liveChecks(b)).toEqual([
      { check: 'casting:bl-cast-1:attackBonus', label: 'Wizard spell attack bonus', printed: 8, computed: 7 },
      { check: 'casting:bl-cast-2:saveDc', label: 'Warlock spell save DC', printed: 13, computed: 14 },
    ]);
  });

  it('skips a printed casting row that names no casting class of the build', () => {
    const b = build({ printed: { ...blank().printed, casting: [{ className: 'Cleric', saveDc: 14, attackBonus: 6 }] } });
    expect(liveChecks(b)).toEqual([]);
  });

  it('puts the checks in a fixed order: bonus, modifiers, saves, skills, passives, initiative, casting', () => {
    const b = build({
      casting: [{ id: 'bl-cast-1', className: 'Wizard', ability: 'int' }],
      printed: {
        abilityMods: { con: 9 },
        saves: { wis: 9 },
        skills: { arcana: 9 },
        passives: { insight: 9 },
        initiative: 9,
        proficiencyBonus: 9,
        casting: [{ className: 'Wizard', saveDc: 9, attackBonus: 9 }],
      },
    });
    expect(liveChecks(b).map((c) => c.check)).toEqual([
      'proficiencyBonus', 'abilityMod:con', 'save:wis', 'skill:arcana', 'passive:insight', 'initiative',
      'casting:bl-cast-1:saveDc', 'casting:bl-cast-1:attackBonus',
    ]);
  });
});

describe('dismissCheck', () => {
  /** Dex 14, initiative printed +5 where the formula gives +2. */
  const mismatched = (): MechanicalBuild =>
    build({
      abilities: { ...blank().abilities, dex: 14 },
      printed: { ...blank().printed, initiative: 5 },
    });

  it('hides a dismissed mismatch and stores the two values it accepted', () => {
    const b = dismissCheck(mismatched(), 'initiative');
    expect(b.dismissedChecks).toEqual([{ check: 'initiative', printed: 5, computed: 2 }]);
    expect(liveChecks(b)).toEqual([]);
  });

  it('brings the check back when the build changes the computed value', () => {
    const dismissed = dismissCheck(mismatched(), 'initiative');
    const changed: MechanicalBuild = { ...dismissed, abilities: { ...dismissed.abilities, dex: 18 } };
    expect(liveChecks(changed)).toEqual([
      { check: 'initiative', label: 'Initiative', printed: 5, computed: 4 },
    ]);
  });

  it('brings the check back when the printed value changes', () => {
    const dismissed = dismissCheck(mismatched(), 'initiative');
    const changed: MechanicalBuild = { ...dismissed, printed: { ...dismissed.printed, initiative: 6 } };
    expect(liveChecks(changed)).toEqual([
      { check: 'initiative', label: 'Initiative', printed: 6, computed: 2 },
    ]);
  });

  it('hides the check again when both values return to the dismissed pair', () => {
    const dismissed = dismissCheck(mismatched(), 'initiative');
    const away: MechanicalBuild = { ...dismissed, abilities: { ...dismissed.abilities, dex: 18 } };
    const back: MechanicalBuild = { ...away, abilities: { ...away.abilities, dex: 14 } };
    expect(liveChecks(away)).toHaveLength(1);
    expect(liveChecks(back)).toEqual([]);
  });

  it('keeps one dismissal per check: dismissing again after a change replaces the old values', () => {
    const first = dismissCheck(mismatched(), 'initiative');
    const changed: MechanicalBuild = { ...first, abilities: { ...first.abilities, dex: 18 } };
    const second = dismissCheck(changed, 'initiative');
    expect(second.dismissedChecks).toEqual([{ check: 'initiative', printed: 5, computed: 4 }]);
    expect(liveChecks(second)).toEqual([]);
  });

  it('dismisses only the named check and leaves the other dismissals alone', () => {
    const b = build({
      abilities: { ...blank().abilities, dex: 14 },
      printed: { ...blank().printed, initiative: 5, proficiencyBonus: 4 },
    });
    const once = dismissCheck(b, 'initiative');
    const twice = dismissCheck(once, 'proficiencyBonus');
    expect(twice.dismissedChecks).toEqual([
      { check: 'initiative', printed: 5, computed: 2 },
      { check: 'proficiencyBonus', printed: 4, computed: 2 },
    ]);
    expect(liveChecks(once).map((c) => c.check)).toEqual(['proficiencyBonus']);
    expect(liveChecks(twice)).toEqual([]);
  });

  it('does nothing for a check that is not a mismatch, or does not exist', () => {
    const agreed = build({ printed: { ...blank().printed, initiative: 0 } });
    expect(dismissCheck(agreed, 'initiative')).toBe(agreed);
    const b = mismatched();
    expect(dismissCheck(b, 'skill:nonsense')).toBe(b);
  });

  it('is idempotent: dismissing an already dismissed pair returns the build unchanged', () => {
    const once = dismissCheck(mismatched(), 'initiative');
    expect(dismissCheck(once, 'initiative')).toBe(once);
  });

  it('leaves the build it was given untouched', () => {
    const b = mismatched();
    const frozen = JSON.stringify(b);
    const out = dismissCheck(b, 'initiative');
    expect(out).not.toBe(b);
    expect(JSON.stringify(b)).toBe(frozen);
  });
});
