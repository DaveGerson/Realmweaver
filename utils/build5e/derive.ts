/**
 * utils/build5e/derive.ts — what a 5.5e build computes for itself, by fixed formulas only.
 *
 * The sheet shows the numbers the PDF printed (`build.printed`) and, beside them, these: the
 * ability modifiers, the proficiency bonus, saves, skills, passives, initiative and each casting
 * class's spell save DC and attack bonus. `utils/build5e/checks` compares the two. Nothing here
 * knows an item, a feat or a feature: a bonus from one of those is a mismatch the owner settles
 * (step 1 spec, "Listed on the sheet"). Pure; the build is only read.
 */
import type { Ability, MechanicalBuild, SkillKey } from '../../types/MechanicalBuild';
import { ABILITIES, SKILL_KEYS } from './readBuild';

/** The ability each skill is rolled with. A `Record` keeps this exhaustive over `SkillKey`. */
export const SKILL_ABILITY: Record<SkillKey, Ability> = {
  acrobatics: 'dex',
  animal_handling: 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  sleight_of_hand: 'dex',
  stealth: 'dex',
  survival: 'wis',
};

/** The three skills a passive score is printed for. */
export const PASSIVE_SKILLS = ['perception', 'insight', 'investigation'] as const;

export interface Computed {
  proficiencyBonus: number;
  abilityMods: Record<Ability, number>;
  saves: Record<Ability, number>;
  skills: Record<SkillKey, number>;
  passives: Record<(typeof PASSIVE_SKILLS)[number], number>;
  initiative: number;
  /** One entry per `build.casting` line, in order. */
  casting: { className: string; saveDc: number; attackBonus: number }[];
}

/** floor((score - 10) / 2); a score that is not a finite number has no modifier. */
export function abilityMod(score: number): number {
  return Number.isFinite(score) ? Math.floor((score - 10) / 2) : 0;
}

/** +2 at levels 1-4, rising by 1 every four levels to +6 at 17-20; held at those ends beyond them. */
export function proficiencyBonus(totalLevel: number): number {
  const level = Number.isFinite(totalLevel) ? Math.min(20, Math.max(1, Math.floor(totalLevel))) : 1;
  return 2 + Math.floor((level - 1) / 4);
}

/** The sum of every class line's level (a level that is not a positive number counts as 0). */
export function totalLevel(build: MechanicalBuild): number {
  return build.classes.reduce((sum, line) => sum + (Number.isFinite(line.level) && line.level > 0 ? line.level : 0), 0);
}

const SKILL_PROFICIENCY_SHARE = { none: 0, half: 0.5, proficient: 1, expertise: 2 } as const;

export function computed(build: MechanicalBuild): Computed {
  const bonus = proficiencyBonus(totalLevel(build));
  const abilityMods = {} as Record<Ability, number>;
  const saves = {} as Record<Ability, number>;
  for (const ability of ABILITIES) {
    abilityMods[ability] = abilityMod(build.abilities[ability]);
    saves[ability] = abilityMods[ability] + (build.saves[ability] ? bonus : 0);
  }
  const skills = {} as Record<SkillKey, number>;
  for (const key of SKILL_KEYS) {
    const share = SKILL_PROFICIENCY_SHARE[build.skills[key]] ?? 0;
    skills[key] = abilityMods[SKILL_ABILITY[key]] + Math.floor(bonus * share);
  }
  return {
    proficiencyBonus: bonus,
    abilityMods,
    saves,
    skills,
    passives: {
      perception: 10 + skills.perception,
      insight: 10 + skills.insight,
      investigation: 10 + skills.investigation,
    },
    initiative: abilityMods.dex,
    casting: build.casting.map((line) => ({
      className: line.className,
      saveDc: 8 + bonus + abilityMods[line.ability],
      attackBonus: bonus + abilityMods[line.ability],
    })),
  };
}
