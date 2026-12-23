import type { AttackLine, MechanicalBuild } from '@/types/index';
import { abilityMod, proficiencyBonus, totalLevel } from '../derive';
import { normName } from '../srd';
import { findSrdGearByName, suggestAttackForWeapon, type SrdWeaponEntry } from '../srdGear';
import { displayedActions } from './grants';
import { abilityFromDdbId, asNumber, asString, object, records, type RawObj } from './helpers';
import { characterGear } from './inventory';
import { bonusFor, itemModifiers } from './modifiers';

function signed(n: number) {
  return n < 0 ? String(n) : '+' + n;
}

function martialArts(build: MechanicalBuild, data: RawObj) {
  const monk = build.classes.find(cls => normName(cls.name) === 'monk');
  if (!monk) return 0;
  const armored = records(data.inventory).some(item => item.equipped && object(item.definition).armorTypeId);
  if (armored) return 0;
  return 6 + 2 * [5, 11, 17].filter(level => monk.level >= level).length;
}

function unarmed(build: MechanicalBuild, die: number): AttackLine {
  const str = abilityMod(build.abilities.str);
  const mod = die ? Math.max(str, abilityMod(build.abilities.dex)) : str;
  return {
    id: 'ddb-unarmed', name: 'Unarmed Strike', toHit: signed(mod + proficiencyBonus(totalLevel(build))),
    damage: (die ? '1d' + die + signed(mod) : Math.max(0, 1 + mod)) + ' Bludgeoning',
    notes: die ? 'Martial Arts' : '',
  };
}

function trained(mods: RawObj[], def: RawObj, base?: SrdWeaponEntry) {
  const category = def.categoryId === 1 ? 'simple' : def.categoryId === 2 ? 'martial' : base?.category;
  const names = [def.type, def.name, base?.name].map(v => normName(asString(v))).filter(Boolean);
  if (category) names.push(category + ' weapons');
  return mods.some(mod => mod.type === 'proficiency' && names.includes(asString(mod.subType).replaceAll('-', ' ')));
}

function profile(def: RawObj) {
  const known = findSrdGearByName(asString(def.type)) ?? findSrdGearByName(asString(def.name));
  const base = known?.kind === 'weapon' ? known : undefined;
  const damage = object(def.damage);
  const dice = asString(damage.diceString) || base?.damage;
  const type = asString(def.damageType) || base?.damageType;
  const properties = records(def.properties).map(p => asString(p.name));
  const ranged = def.attackType === 2 || base?.melee === false;
  const finesse = [...properties, ...(base?.properties ?? [])].some(p => normName(p) === 'finesse');
  return { base, dice, type, properties, ranged, finesse };
}

function hitAbility(build: MechanicalBuild, ranged: boolean, agile: boolean) {
  const str = abilityMod(build.abilities.str);
  const dex = abilityMod(build.abilities.dex);
  if (agile) return Math.max(str, dex);
  return ranged ? dex : str;
}

// The v5 action damageTypeId table is distinct from resistance ids.
const ACTION_DAMAGE = [
  '', 'Bludgeoning', 'Piercing', 'Slashing', 'Necrotic', 'Acid', 'Cold', 'Fire',
  'Lightning', 'Thunder', 'Poison', 'Psychic', 'Radiant', 'Force',
];

function actionMod(build: MechanicalBuild, action: RawObj, martialDie: number) {
  const ability = abilityFromDdbId(action.abilityModifierStatId);
  if (martialDie && (!ability || ability === 'str' || ability === 'dex')) return hitAbility(build, false, true);
  if (ability) return abilityMod(build.abilities[ability]);
  return undefined;
}

function isAttackRoll(action: RawObj) {
  return (action.attackTypeRange === 1 || action.attackTypeRange === 2) &&
    !action.saveStatId && typeof action.isProficient === 'boolean';
}

/** Never turn a save, a damage rider or a missing damage formula into an attack roll. */
function actionAttack(action: RawObj, build: MechanicalBuild, die: number) {
  if (!isAttackRoll(action)) return;
  const martialDie = action.isMartialArts ? die : 0;
  const dice = asString(object(action.dice).diceString) || (martialDie ? '1d' + martialDie : '');
  const type = ACTION_DAMAGE[asNumber(action.damageTypeId) ?? 0];
  const mod = actionMod(build, action, martialDie);
  if (!type || mod === undefined || !/^[1-9]\d?d[1-9]\d?$/i.test(dice)) return;
  const hit = mod + (action.isProficient ? proficiencyBonus(totalLevel(build)) : 0);
  const damage = action.isOffhand ? Math.min(mod, 0) : mod;
  return {
    name: asString(action.name), toHit: signed(hit),
    damage: damageText(dice, damage, type), notes: 'Feature action',
  };
}

function damageText(dice: string, bonus: number, type: string) {
  return dice + (bonus ? signed(bonus) : '') + ' ' + type;
}

function damageModifier(item: RawObj, build: MechanicalBuild, mod: number) {
  const style = build.features.some(f => normName(f.name) === 'two-weapon fighting');
  return item.dualWield && !style ? Math.min(mod, 0) : mod;
}

function weaponNotes(build: MechanicalBuild, item: RawObj, base: SrdWeaponEntry | undefined, properties: string[]) {
  const traits = base ? suggestAttackForWeapon(base, build).notes : properties.join(', ');
  return [traits, item.dualWield && 'Dual Wield'].filter(Boolean).join(', ');
}

function weapon(
  item: RawObj, data: RawObj, build: MechanicalBuild, mods: RawObj[], martialDie: number,
): Omit<AttackLine, 'id'> | undefined {
  const original = object(item.definition);
  const def = { ...original, ...records(original.weaponBehaviors)[0] };
  const name = asString(item.alias) || asString(original.name);
  const { base, dice, type, properties, ranged, finesse } = profile(def);
  if (!name || !dice || !type) return;
  const mod = hitAbility(build, ranged, finesse || Boolean(martialDie && def.isMonkWeapon));
  const pb = trained(mods, def, base) ? proficiencyBonus(totalLevel(build)) : 0;
  const magic = bonusFor(build, itemModifiers(item, data), 'magic');
  const attack = bonusFor(build, mods, 'weapon-attacks', ranged ? 'ranged-weapon-attacks' : 'melee-weapon-attacks');
  const damage = magic + damageModifier(item, build, mod);
  const notes = weaponNotes(build, item, base, properties);
  return { name, toHit: signed(mod + pb + magic + attack), damage: damageText(dice, damage, type), notes };
}

/** Include equipment the sheet makes available for attacks. Stored gear alone grants no actions. */
export function ddbAttacks(data: RawObj, build: MechanicalBuild, mods: RawObj[]): AttackLine[] {
  const result: AttackLine[] = [];
  const die = martialArts(build, data);
  for (const item of characterGear(data)) {
    if (!(item.displayAsAttack ?? item.equipped) || item.quantity === 0) continue;
    const attack = weapon(item, data, build, mods, die);
    if (attack) result.push({ ...attack, id: 'ddb-attack-' + (result.length + 1) });
  }
  result.push(unarmed(build, die));
  for (const action of displayedActions(data)) {
    const attack = actionAttack(action, build, die);
    if (attack) result.push({ ...attack, id: 'ddb-action-attack-' + result.length });
  }
  return result;
}
