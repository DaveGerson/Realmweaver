/**
 * utils/build5e/labels.ts — the names the sheet and its live checks print for abilities and
 * skills. One place, so a check's label and the sheet's row always read the same.
 */
import type { Ability, ResourceLine, SkillKey } from '../../types/MechanicalBuild';

export const ABILITY_NAME: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

export const ABILITY_ABBR: Record<Ability, string> = {
  str: 'STR',
  dex: 'DEX',
  con: 'CON',
  int: 'INT',
  wis: 'WIS',
  cha: 'CHA',
};

/** "sleight_of_hand" -> "Sleight of Hand". */
export const skillLabel = (key: SkillKey): string =>
  key.split('_').map((word) => (word === 'of' ? word : word[0].toUpperCase() + word.slice(1))).join(' ');

/** When a limited-use feature comes back, as the Features tab shows it and the importer's issues say it. */
export const RECHARGE_LABEL: Record<ResourceLine['recharge'], string> = {
  short: 'short rest',
  long: 'long rest',
  other: 'other',
};
