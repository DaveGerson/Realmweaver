import type { Ability, MechanicalBuild, PlayerCharacter } from '@/types/index';
import { characterCoreId } from '../characterCore';
import { safePortraitUrl } from '../portraitUrl';
import { createDefaultPlayerCharacter } from '../entityUtils';
import { initialNativeSheet, type NativeSystem } from '../nativeSheet';
import { classCasting, classSlots } from './ddb/classMagic';
import { manualBuild } from './manualBuild';
import { ABILITIES } from './readBuild';
import { srdRef } from './srd';

type ClassStart = { die: number; saves: Ability[]; priority: Ability[] };
const defaults: Record<string, ClassStart> = {
  Barbarian: { die: 12, saves: ['str', 'con'], priority: ['str', 'con', 'dex'] },
  Bard: { die: 8, saves: ['dex', 'cha'], priority: ['cha', 'dex', 'con'] },
  Cleric: { die: 8, saves: ['wis', 'cha'], priority: ['wis', 'con', 'str'] },
  Druid: { die: 8, saves: ['int', 'wis'], priority: ['wis', 'con', 'dex'] },
  Fighter: { die: 10, saves: ['str', 'con'], priority: ['str', 'con', 'dex'] },
  Monk: { die: 8, saves: ['str', 'dex'], priority: ['dex', 'wis', 'con'] },
  Paladin: { die: 10, saves: ['wis', 'cha'], priority: ['str', 'cha', 'con'] },
  Ranger: { die: 10, saves: ['str', 'dex'], priority: ['dex', 'wis', 'con'] },
  Rogue: { die: 8, saves: ['dex', 'int'], priority: ['dex', 'con', 'int'] },
  Sorcerer: { die: 6, saves: ['con', 'cha'], priority: ['cha', 'con', 'dex'] },
  Warlock: { die: 8, saves: ['wis', 'cha'], priority: ['cha', 'con', 'dex'] },
  Wizard: { die: 6, saves: ['int', 'wis'], priority: ['int', 'con', 'dex'] },
};
/** The twelve classes available for a new 2024 starter sheet. */
export const SRD_CLASSES = Object.keys(defaults);

function startingAc(name: string, mod: (key: Ability) => number): number {
  const extra = name === 'Monk' ? mod('wis') : name === 'Barbarian' ? mod('con') : 0;
  return 10 + mod('dex') + Math.max(0, extra);
}

/** An editable starting point using the standard array and fixed HP after level one. */
export function srdDraft(name: string, level: number, scores?: MechanicalBuild['abilities']): MechanicalBuild {
  if (!Object.hasOwn(defaults, name) || !Number.isInteger(level) || level < 1 || level > 20) {
    throw new Error('Choose a 2024 class and level from 1 to 20.');
  }
  const { die, saves, priority } = defaults[name];
  const b = manualBuild(createDefaultPlayerCharacter());
  b.issues = [];
  b.classes = [{ id: 'class-1', name, level, ref: srdRef('class', name) }];
  const order = [...new Set([...priority, ...ABILITIES])];
  for (const [index, key] of order.entries()) {
    const value = scores ? scores[key] : [15, 14, 13, 12, 10, 8][index];
    if (!Number.isInteger(value) || value < 1 || value > 30) {
      throw new Error('Ability scores must be whole numbers from 1 to 30.');
    }
    b.abilities[key] = value;
    b.saves[key] = saves.includes(key);
  }
  const mod = (key: Ability) => Math.floor((b.abilities[key] - 10) / 2);
  b.ac = startingAc(name, mod);
  b.hpMax = Math.max(1, die + mod('con')) + (level - 1) * Math.max(1, die / 2 + 1 + mod('con'));
  b.hitDice = level + 'd' + die;
  b.speed = '30 ft.';
  b.casting = classCasting(b.classes);
  b.slots = classSlots(b.classes);
  return b;
}

/** Copy a character to a different ruleset without transporting game state or local tie IDs. */
export function identityOnly(pc: PlayerCharacter, system: NativeSystem | 'dnd5e-2024'): PlayerCharacter {
  const next: PlayerCharacter = {
    ...createDefaultPlayerCharacter(),
    id: pc.id,
    characterCoreId: characterCoreId(pc),
    playerName: pc.playerName,
    characterSocial: {
      ...pc.characterSocial,
      species: pc.characterSocial.species || pc.mechanicalBuild?.species?.name || '',
      background: pc.characterSocial.background || pc.mechanicalBuild?.background?.name || '',
    },
  };
  const portrait = safePortraitUrl(pc.portraitUrl);
  if (portrait) next.portraitUrl = portrait;
  const story = pc.storyProfile;
  if (story) {
    next.storyProfile = {
      ...story,
      ties: [],
    };
  }
  if (system === 'dnd5e-2024') next.mechanicalBuild = manualBuild(createDefaultPlayerCharacter());
  else next.nativeSheets = { [system]: initialNativeSheet(system) };
  return next;
}
