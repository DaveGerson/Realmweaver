import type { Ability, MechanicalBuild } from '@/types/index';
import { abilityMod, computed, PASSIVE_SKILLS } from '../derive';
import { ABILITY_NAME } from '../labels';
import { ABILITIES, SKILL_KEYS } from '../readBuild';
import { abilityFromDdbId, asArray, asNumber, asString, object, records, type RawObj } from './helpers';

type Grant = { starting: boolean; level: number; active: boolean };

/** DDB includes future class features, including their modifiers, in a character export. */
export function hasLevel(def: RawObj, level: number): boolean {
  return (asNumber(def.requiredLevel) ?? 0) <= level;
}

function classModifiers(data: RawObj) {
  const source = new Map<unknown, Grant>();
  records(data.classes).forEach((cls, i) => {
    const starting = cls.isStartingClass === true || (cls.isStartingClass == null && i === 0);
    const level = asNumber(cls.level);
    for (const row of records(cls.classFeatures)) {
      const def = object(row.definition);
      if (def.id != null) source.set(def.id, { starting, level, active: hasLevel(def, level) });
    }
  });
  return records(object(data.modifiers).class).flatMap(mod => {
    const grant = source.get(mod.componentId);
    if (!grant) return [mod];
    if (!grant.active || (!grant.starting && mod.availableToMulticlass === false)) return [];
    return [{ ...mod, classLevel: grant.level }];
  });
}

/** Effects from a backpack or an unattuned item do not change a character's base numbers. */
export function itemModifiers(item: RawObj, data: RawObj) {
  if (!item.equipped) return [];
  const def = object(item.definition);
  const fromItem = records(def.grantedModifiers);
  const fromList = records(object(data.modifiers).item).filter(mod =>
    mod.componentId != null && (mod.componentId === def.id || mod.componentId === item.id),
  );
  return (fromItem.length ? fromItem : fromList).filter(mod => !mod.requiresAttunement || item.isAttuned);
}

// 2024 background increases replace legacy species increases, even when the export
// still lists both. Keep every other species benefit, including languages and senses.
function speciesModifiers(data: RawObj, mods: RawObj) {
  const background = object(object(data.background).definition);
  const granted = new Set(records(background.grantedFeats).flatMap(f => asArray(f.featIds)));
  const scoreBonus = (m: RawObj) => m.type === 'bonus' && asString(m.subType).endsWith('-score');
  const hasOriginBonus = records(mods.background).some(scoreBonus) ||
    records(mods.feat).some(m => granted.has(m.componentId) && scoreBonus(m));
  return records(mods.race).filter(m => !hasOriginBonus || !scoreBonus(m));
}

/** Exclude temporary condition bonuses. Chosen modifiers often have isGranted=false. */
export function activeModifiers(data: RawObj): RawObj[] {
  const mods = object(data.modifiers);
  return [
    ...classModifiers(data), ...speciesModifiers(data, mods), ...records(mods.background), ...records(mods.feat),
    ...records(data.inventory).flatMap(item => itemModifiers(item, data)),
  ];
}

/** A value is either fixed or the modifier for the source's chosen ability. */
export function modValue(mod: RawObj, scores: MechanicalBuild['abilities']) {
  const ability = abilityFromDdbId(mod.statId);
  return ability ? abilityMod(scores[ability]) : asNumber(mod.value) ?? asNumber(mod.fixedValue) ?? 0;
}

/** Only unconditional additions can be applied to every roll of this kind. */
export function bonusFor(build: MechanicalBuild, mods: RawObj[], ...keys: string[]): number {
  return mods.filter(m => m.type === 'bonus' && !m.restriction && keys.includes(asString(m.subType)))
    .reduce((sum, mod) => sum + modValue(mod, build.abilities), 0);
}

const scoreKey = (key: Ability) => ABILITY_NAME[key].toLowerCase();
function score(data: RawObj, field: string, id: number) {
  return asNumber(records(data[field]).find(stat => stat.id === id)?.value);
}

function addScore(base: number, key: Ability, mods: RawObj[]) {
  // A set modifier is a floor, including the standard item note about an already higher score.
  const matching = mods.filter(m => m.subType === scoreKey(key) + '-score' && (m.type === 'set' || !m.restriction));
  const bonus = matching.filter(m => m.type === 'bonus').reduce((n, m) => n + (asNumber(m.value) ?? 0), 0);
  return matching.filter(m => m.type === 'set').reduce((n, m) => Math.max(n, asNumber(m.value) ?? 0), base + bonus);
}

/** An explicit replacement score wins over increases and minimums. */
export function ddbAbilities(data: RawObj, mods: RawObj[]) {
  return Object.fromEntries(ABILITIES.map((key, i) => {
    const base = score(data, 'stats', i + 1);
    const extra = score(data, 'bonusStats', i + 1) ?? 0;
    const value = score(data, 'overrideStats', i + 1) || addScore(base + extra, key, mods);
    if (!Number.isInteger(value) || value < 1 || value > 30) {
      throw new Error('The export needs all six ability scores from 1 to 30.');
    }
    return [key, value];
  }));
}

function equipmentGroup(key: string) {
  if (key.includes('armor') || key === 'shields') return 'armor';
  if (/weapon|firearm|sword|rapier|bow|whip|scimitar/.test(key)) return 'weapons';
  return 'tools';
}

function proficiencyLists(build: MechanicalBuild, mods: RawObj[]) {
  const skills = new Set(SKILL_KEYS.map(k => k.replaceAll('_', '-')));
  for (const mod of mods) {
    const key = asString(mod.subType);
    const name = asString(mod.friendlySubtypeName) || key.replaceAll('-', ' ');
    if (!key || key.startsWith('choose-') || skills.has(key) || key.endsWith('-saving-throws')) continue;
    if (mod.type === 'language') build.proficiencies.languages.push(name);
    if (mod.type !== 'proficiency' || key === 'initiative') continue;
    build.proficiencies[equipmentGroup(key)].push(name);
  }
}

function skillRanks(build: MechanicalBuild, mods: RawObj[]) {
  const has = (type: string, subType: string) => mods.some(m => m.type === type && m.subType === subType);
  for (const ability of ABILITIES) {
    build.saves[ability] = has('proficiency', scoreKey(ability) + '-saving-throws');
  }
  for (const skill of SKILL_KEYS) {
    const sub = skill.replaceAll('_', '-');
    if (has('expertise', sub)) build.skills[skill] = 'expertise';
    else if (has('proficiency', sub)) build.skills[skill] = 'proficient';
    else if (has('half-proficiency', sub) || has('half-proficiency', 'ability-checks')) build.skills[skill] = 'half';
  }
}

/** The 2024 Alert feat adds proficiency. Older Alert grants its own flat modifier. */
function alertFeat(data: RawObj) {
  return records(data.feats).map(row => object(row.definition)).find(def => {
    const book = asNumber(records(def.sources)[0]?.sourceId) ?? asNumber(def.sourceId);
    return !def.isLegacy && (book === 145 || book === 148) && asString(def.name) === 'Alert';
  });
}

function initiativeBonus(build: MechanicalBuild, mods: RawObj[], data: RawObj, proficiency: number) {
  const alert = alertFeat(data);
  const trained = alert || mods.some(m => m.type === 'proficiency' && m.subType === 'initiative' && !m.restriction);
  // Some exports encode the feat as a flat bonus. Keep other independent bonuses.
  const others = mods.filter(m => alert?.id == null || m.componentId !== alert.id || m.subType !== 'initiative');
  return bonusFor(build, others, 'initiative', 'ability-checks') + (trained ? proficiency : 0);
}

function applyChecks(build: MechanicalBuild, mods: RawObj[], data: RawObj, standard: ReturnType<typeof computed>) {
  const initiative = initiativeBonus(build, mods, data, standard.proficiencyBonus);
  if (initiative) build.printed.initiative = standard.initiative + initiative;
  for (const key of PASSIVE_SKILLS) {
    const total = 10 + (build.printed.skills[key] ?? standard.skills[key]) + bonusFor(build, mods, 'passive-' + key);
    if (total !== standard.passives[key]) build.printed.passives[key] = total;
  }
}

/** Keep only the totals that differ from what the sheet computes from ranks and scores. */
export function applyTraining(build: MechanicalBuild, mods: RawObj[], data: RawObj) {
  skillRanks(build, mods);
  proficiencyLists(build, mods);
  const standard = computed(build);
  for (const skill of SKILL_KEYS) {
    const bonus = bonusFor(build, mods, skill.replaceAll('_', '-'), 'ability-checks');
    if (bonus) build.printed.skills[skill] = standard.skills[skill] + bonus;
  }
  applyChecks(build, mods, data, standard);
  for (const ability of ABILITIES) {
    const bonus = bonusFor(build, mods, scoreKey(ability) + '-saving-throws', 'saving-throws');
    if (bonus) build.printed.saves[ability] = standard.saves[ability] + bonus;
  }
  for (const entry of standard.casting) {
    const prefix = entry.className.toLowerCase() + '-';
    const attack = bonusFor(build, mods, 'spell-attacks', prefix + 'spell-attacks');
    const dc = bonusFor(build, mods, 'spell-save-dc', prefix + 'spell-save-dc');
    if (attack || dc) {
      build.printed.casting.push({
        className: entry.className, attackBonus: entry.attackBonus + attack, saveDc: entry.saveDc + dc,
      });
    }
  }
}
