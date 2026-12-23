import type { AbilityScores, MechanicalBuild, PlayerCharacter } from '@/types/index';
import { ABILITIES, BUILD_FORMAT, SKILL_KEYS } from './readBuild';

const abilityFields = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' } as const;
const knownNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** Begin a full editable sheet from only the facts supplied. Zero HP/AC deliberately fail play admission. */
export function manualBuild(pc: Omit<PlayerCharacter, 'id'>): MechanicalBuild {
  const stats = pc.characterStatistics;
  const social = pc.characterSocial;
  const name = stats?.classes?.charClass?.trim();
  const abilities = Object.fromEntries(ABILITIES.map(key => [key, knownNumber(stats?.attributes?.[abilityFields[key] as keyof AbilityScores])])) as MechanicalBuild['abilities'];
  const skills = Object.fromEntries(SKILL_KEYS.map(key => [key, stats?.skills?.[key] ?? 'none'])) as MechanicalBuild['skills'];
  const features = [...(stats?.actions ?? []), ...(stats?.specialActions ?? [])]
    .filter((text): text is string => typeof text === 'string' && Boolean(text.trim()))
    .map((text, index) => ({ id: `manual-feature-${index + 1}`, name: `Saved ability ${index + 1}`, text, group: 'other' as const }));
  return {
    format: BUILD_FORMAT,
    classes: name && name !== 'Unknown' ? [{ id: 'manual-class-1', name, level: knownNumber(stats.classes.level), ...(stats.classes.subclass ? { subclass: stats.classes.subclass } : {}) }] : [],
    species: social?.species?.trim() ? { id: 'manual-species', name: social.species.trim() } : null,
    background: social?.background?.trim() ? { id: 'manual-background', name: social.background.trim() } : null,
    abilities, saves: { str: false, dex: false, con: false, int: false, wis: false, cha: false }, skills,
    hpMax: 0, ac: 0, speed: '', hitDice: '', senses: [], defenses: [],
    proficiencies: { armor: [], weapons: [], tools: [], languages: [] },
    features, attacks: [], casting: [], slots: [], spells: [], resources: [], inventory: [],
    currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    printed: { abilityMods: {}, saves: {}, skills: {}, passives: {}, casting: [] },
    issues: [{ id: 'manual-review', kind: 'other', category: 'source_missing', path: '', status: 'open',
      detail: 'Complete this sheet from your character: enter maximum HP, armor class, speed and hit dice; review class levels, abilities, saves, skills, features, attacks, spells, equipment and resources. Empty lists and zero coin are unfilled values. Class rules are not generated automatically.' }],
    dismissedChecks: [],
  };
}
