/**
 * utils/build5e/srdGear.ts — $0 static SRD 5.2.1 equipment, armor, shield, and weapon catalog.
 *
 * Exposes fast instant search (`searchSrdGear`), exact lookup (`findSrdGearByName`), and
 * weapon attack pre-fill (`suggestAttackForWeapon`) behind a thin `CompendiumSearch` seam.
 * Zero network or AI cost; all entries are CC BY 4.0 SRD 5.2.1 basics.
 */
import rawCatalog from '../../data/srdGearBasics.json';
import type { Ability, MechanicalBuild } from '../../types/MechanicalBuild';
import { normName } from './srd';

export type SrdArmorCategory = 'light' | 'medium' | 'heavy';

export interface SrdArmorEntry {
  kind: 'armor';
  name: string;
  category: SrdArmorCategory;
  baseAC: number;
  dexCap: number | null;
  strMin: number | null;
  stealthDisadv: boolean;
  weight: string;
  ref: string;
  summary: string;
}

export interface SrdShieldEntry {
  kind: 'shield';
  name: string;
  acBonus: number;
  weight: string;
  ref: string;
  summary: string;
}

export interface SrdWeaponEntry {
  kind: 'weapon';
  name: string;
  category: 'simple' | 'martial';
  melee: boolean;
  damage: string;
  damageType: string;
  properties: string[];
  range: string | null;
  versatile: string | null;
  mastery: string;
  weight: string;
  ref: string;
  summary: string;
}

export interface SrdGearItemEntry {
  kind: 'gear' | 'consumable' | 'container' | 'ammunition' | 'pack';
  name: string;
  defaultQty: number;
  weight: string;
  note: string;
  ref: string;
  summary: string;
}

export type SrdGearCatalogItem =
  | SrdArmorEntry
  | SrdShieldEntry
  | SrdWeaponEntry
  | SrdGearItemEntry;

export interface SuggestedAttack {
  name: string;
  toHit: string;
  damage: string;
  notes: string;
}

interface RawCatalog {
  armors: Array<{
    name: string;
    category: SrdArmorCategory;
    baseAC: number;
    dexCap: number | null;
    strMin: number | null;
    stealthDisadv: boolean;
    weight: string;
    ref: string;
  }>;
  shield: {
    name: string;
    acBonus: number;
    weight: string;
    ref: string;
  };
  weapons: Array<{
    name: string;
    category: 'simple' | 'martial';
    melee: boolean;
    damage: string;
    damageType: string;
    properties: string[];
    range: string | null;
    versatile: string | null;
    mastery: string;
    weight: string;
    ref: string;
  }>;
  gear: Array<{
    name: string;
    kind: 'gear' | 'consumable' | 'container' | 'ammunition' | 'pack';
    defaultQty: number;
    weight: string;
    note: string;
    ref: string;
  }>;
}

const DATA = rawCatalog as RawCatalog;

function armorSummary(a: RawCatalog['armors'][number]): string {
  const dex =
    a.dexCap === null ? ' + DEX' : a.dexCap > 0 ? ` + DEX (max ${a.dexCap})` : '';
  const parts = [`${a.category[0].toUpperCase()}${a.category.slice(1)} armor`, `AC ${a.baseAC}${dex}`];
  if (a.strMin !== null) parts.push(`STR ${a.strMin}`);
  if (a.stealthDisadv) parts.push('Stealth disadv.');
  return parts.join(' · ');
}

function weaponSummary(w: RawCatalog['weapons'][number]): string {
  const parts = [`${w.damage} ${w.damageType}`, w.mastery ? `Mastery: ${w.mastery}` : ''];
  if (w.range) parts.push(`Range ${w.range} ft`);
  return parts.filter(Boolean).join(' · ');
}

export const SRD_ARMORS: readonly SrdArmorEntry[] = DATA.armors.map((a) => ({
  kind: 'armor',
  ...a,
  summary: armorSummary(a),
}));

export const SRD_SHIELD: SrdShieldEntry = {
  kind: 'shield',
  name: DATA.shield.name,
  acBonus: DATA.shield.acBonus,
  weight: DATA.shield.weight,
  ref: DATA.shield.ref,
  summary: `Shield · +${DATA.shield.acBonus} AC`,
};

export const SRD_WEAPONS: readonly SrdWeaponEntry[] = DATA.weapons.map((w) => ({
  kind: 'weapon',
  ...w,
  summary: weaponSummary(w),
}));

export const SRD_ADVENTURING_GEAR: readonly SrdGearItemEntry[] = DATA.gear.map((g) => ({
  ...g,
  summary: g.note || g.weight,
}));

export const SRD_GEAR_CATALOG: readonly SrdGearCatalogItem[] = [
  ...SRD_WEAPONS,
  ...SRD_ARMORS,
  SRD_SHIELD,
  ...SRD_ADVENTURING_GEAR,
];

const BY_NORM_NAME = new Map<string, SrdGearCatalogItem>(
  SRD_GEAR_CATALOG.map((entry) => [normName(entry.name), entry]),
);

/** Thin compendium search contract so UI quick-add stays decoupled from 5.5e data files. */
export interface CompendiumSearch<T> {
  search: (query: string, limit?: number) => T[];
  byName: (name: string) => T | undefined;
}

export function findSrdGearByName(name: string): SrdGearCatalogItem | undefined {
  if (typeof name !== 'string') return undefined;
  return BY_NORM_NAME.get(normName(name));
}

export function searchSrdGear(query: string, limit = 8): SrdGearCatalogItem[] {
  const clean = normName(query);
  if (!clean) {
    return SRD_GEAR_CATALOG.slice(0, limit);
  }
  const exact: SrdGearCatalogItem[] = [];
  const prefix: SrdGearCatalogItem[] = [];
  const contains: SrdGearCatalogItem[] = [];
  for (const item of SRD_GEAR_CATALOG) {
    const key = normName(item.name);
    if (key === clean) {
      exact.push(item);
    } else if (key.startsWith(clean)) {
      prefix.push(item);
    } else if (key.includes(clean) || item.summary.toLowerCase().includes(clean)) {
      contains.push(item);
    }
  }
  return [...exact, ...prefix, ...contains].slice(0, Math.max(1, limit));
}

export const srdGearCompendium: CompendiumSearch<SrdGearCatalogItem> = {
  search: searchSrdGear,
  byName: findSrdGearByName,
};

function abilityMod(build: MechanicalBuild | null, ability: Ability): number {
  const score = build?.abilities?.[ability];
  if (typeof score !== 'number' || !Number.isFinite(score)) return 0;
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonusForBuild(build: MechanicalBuild | null): number {
  const printed = build?.printed?.proficiencyBonus;
  if (typeof printed === 'number' && Number.isFinite(printed)) return Math.trunc(printed);
  const totalLevel = (build?.classes ?? []).reduce((sum, c) => sum + (Number(c.level) || 0), 0);
  if (totalLevel <= 0) return 2;
  return 2 + Math.floor((totalLevel - 1) / 4);
}

function formatWeaponNotes(weapon: SrdWeaponEntry): string {
  const props = weapon.properties.map((prop) => {
    if ((prop === 'Thrown' || prop === 'Ammunition') && weapon.range) {
      return `${prop} (${weapon.range} ft)`;
    }
    if (prop === 'Versatile' && weapon.versatile) {
      return `Versatile (${weapon.versatile})`;
    }
    return prop;
  });
  if (weapon.mastery) {
    props.push(`Mastery: ${weapon.mastery}`);
  }
  return props.join(', ');
}

/** Suggest an `AttackLine` payload for an SRD weapon using the character's abilities + PB. */
export function suggestAttackForWeapon(
  weapon: SrdWeaponEntry,
  build: MechanicalBuild | null,
): SuggestedAttack {
  const strMod = abilityMod(build, 'str');
  const dexMod = abilityMod(build, 'dex');
  const isFinesse = weapon.properties.some((p) => p.toLowerCase() === 'finesse');
  const mod = isFinesse ? Math.max(strMod, dexMod) : weapon.melee ? strMod : dexMod;
  const pb = proficiencyBonusForBuild(build);
  const toHitVal = mod + pb;
  const toHit = toHitVal >= 0 ? `+${toHitVal}` : `${toHitVal}`;
  const dmgMod = mod === 0 ? '' : mod > 0 ? `+${mod}` : `${mod}`;
  const damage = `${weapon.damage}${dmgMod} ${weapon.damageType}`;
  return {
    name: weapon.name,
    toHit,
    damage,
    notes: formatWeaponNotes(weapon),
  };
}

/** Suggest a spell/cantrip attack baseline from the build's highest casting ability + PB. */
export function suggestSpellAttack(build: MechanicalBuild | null): { toHit: string; notes: string } {
  const pb = proficiencyBonusForBuild(build);
  const casting = build?.casting ?? [];
  let bestMod = 0;
  let found = false;
  for (const line of casting) {
    const m = abilityMod(build, line.ability);
    if (!found || m > bestMod) {
      bestMod = m;
      found = true;
    }
  }
  if (!found) {
    bestMod = Math.max(abilityMod(build, 'int'), abilityMod(build, 'wis'), abilityMod(build, 'cha'));
  }
  const total = bestMod + pb;
  return {
    toHit: total >= 0 ? `+${total}` : `${total}`,
    notes: 'Spell attack',
  };
}
