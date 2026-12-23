import type { MechanicalBuild } from '@/types/index';
import { abilityMod, totalLevel } from '../derive';
import { normName } from '../srd';
import { asNumber, asString, object, records, type RawObj } from './helpers';
import { bonusFor, modValue } from './modifiers';

const HIT_DIE = new Map([
  ['sorcerer', 6], ['wizard', 6], ['artificer', 8], ['bard', 8], ['cleric', 8],
  ['druid', 8], ['monk', 8], ['rogue', 8], ['warlock', 8], ['fighter', 10],
  ['paladin', 10], ['ranger', 10], ['barbarian', 12],
]);

function hitDice(data: RawObj, warnings: string[]) {
  const pool = new Map<number, number>();
  for (const row of records(data.classes)) {
    const def = object(row.definition);
    const die = asNumber(def.hitDice) || HIT_DIE.get(normName(asString(def.name)));
    if (![6, 8, 10, 12].includes(die)) {
      warnings.push('Check hit dice for ' + asString(def.name) + '.');
      continue;
    }
    pool.set(die, (pool.get(die) ?? 0) + asNumber(row.level));
  }
  return Array.from(pool, ([die, count]) => count + 'd' + die).join(' + ');
}

function maxHp(data: RawObj, build: MechanicalBuild, mods: RawObj[]) {
  const override = asNumber(data.overrideHitPoints);
  if (override) return override;
  const base = asNumber(data.baseHitPoints);
  const level = totalLevel(build);
  const perLevel = mods.filter(m => m.type === 'bonus' && m.subType === 'hit-points-per-level');
  const extra = perLevel.reduce((sum, m) =>
    sum + modValue(m, build.abilities) * (asNumber(m.classLevel) ?? level), 0);
  return base + level * abilityMod(build.abilities.con) + (asNumber(data.bonusHitPoints) ?? 0)
    + bonusFor(build, mods, 'hit-points') + extra;
}

function armored(def: RawObj, dex: number, cap: number) {
  const base = asNumber(def.armorClass);
  if (def.armorTypeId === 3) return base;
  if (def.armorTypeId === 2) return base + Math.min(cap, dex);
  return base + dex;
}

function unarmored(build: MechanicalBuild, mods: RawObj[], shield: number) {
  const formulas = mods.filter(m => m.type === 'set' && m.subType === 'unarmored-armor-class');
  // An unarmored Monk cannot add Wisdom while using a shield.
  const compatible = formulas.filter(m => !shield || m.statId !== 5);
  const extra = compatible.reduce((best, m) => Math.max(best, modValue(m, build.abilities)), 0);
  return 10 + abilityMod(build.abilities.dex) + extra + bonusFor(build, mods, 'unarmored-armor-class');
}

function armorClass(data: RawObj, build: MechanicalBuild, mods: RawObj[], worn: RawObj[], shield: number) {
  const adjustments = records(data.characterValues);
  const override = asNumber(adjustments.find(row => row.typeId === 1)?.value);
  if (override) return override;
  const manual = adjustments.filter(row => row.typeId === 2 || row.typeId === 3)
    .reduce((sum, row) => sum + (asNumber(row.value) ?? 0), 0);
  const dex = abilityMod(build.abilities.dex);
  const cap = mods.find(m => m.type === 'set' && m.subType === 'ac-max-dex-modifier');
  const base = worn.length
    ? Math.max(...worn.map(d => armored(d, dex, asNumber(cap?.value) ?? 2))) + bonusFor(build, mods, 'armored-armor-class')
    : unarmored(build, mods, shield);
  return base + shield + manual + bonusFor(build, mods, 'armor-class');
}

function movement(data: RawObj, build: MechanicalBuild, mods: RawObj[], unencumbered: boolean) {
  const speed = object(object(object(data.race).weightSpeeds).normal);
  const walk = asNumber(speed.walk);
  const unarmored = unencumbered ? bonusFor(build, mods, 'unarmored-movement') : 0;
  if (walk) build.speed = (walk + unarmored + bonusFor(build, mods, 'speed', 'walking-speed')) + ' ft.';
  for (const mod of mods) {
    if (mod.type === 'set-base' && mod.subType === 'darkvision' && mod.value) {
      build.senses.push('Darkvision ' + mod.value + ' ft.');
    }
  }
}

function defenses(build: MechanicalBuild, mods: RawObj[]) {
  const kinds = new Map([['resistance', 'Resistances'], ['immunity', 'Immunities'], ['vulnerability', 'Vulnerabilities']]);
  for (const mod of mods) {
    const kind = kinds.get(asString(mod.type));
    const name = asString(mod.friendlySubtypeName) || asString(mod.subType);
    if (kind && name && !mod.restriction) build.defenses.push(kind + ': ' + name[0].toUpperCase() + name.slice(1));
  }
}

/** A new game starts from maxima. Never turn damage, temporary HP or spent dice into base values. */
export function applyVitals(data: RawObj, build: MechanicalBuild, mods: RawObj[], warnings: string[]) {
  const gear = records(data.inventory).filter(item => item.equipped).map(item => object(item.definition));
  const armor = gear.filter(def => asNumber(def.armorClass) > 0);
  const worn = armor.filter(def => def.armorTypeId !== 4);
  const shield = armor.reduce((max, def) => def.armorTypeId === 4 ? Math.max(max, asNumber(def.armorClass)) : max, 0);
  build.hitDice = hitDice(data, warnings);
  build.hpMax = maxHp(data, build, mods);
  build.ac = armorClass(data, build, mods, worn, shield);
  if (![build.hpMax, build.ac].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error('Check maximum HP and Armor Class in the character export.');
  }
  movement(data, build, mods, !worn.length && !shield);
  defenses(build, mods);
}
