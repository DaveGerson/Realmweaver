import type { NativeSheet, NativeSystem } from '../../types/NativeSheet';
export type { NativeSheet, NativeSystem } from '../../types/NativeSheet';

/** Each stat owns one die. Changing a die swaps it with the previous holder. */
export const KID_DICE = [4, 6, 8, 10, 12, 20] as const;
/** Choice of age group determines the two age bonuses. */
export const AGES = ['Kid', 'Teen', 'Adult'] as const;
/** A Blades resistance die comes from the first dot of each action in its group. */
export const RESISTANCES = {
  Insight: ['hunt', 'study', 'survey', 'tinker'],
  Prowess: ['finesse', 'prowl', 'skirmish', 'wreck'],
  Resolve: ['attune', 'command', 'consort', 'sway'],
};

/** One integer field, its editor limits and its starting value for a fresh sheet. */
export interface Score {
  label: string;
  min: number;
  max: number;
  start: number;
  /** The current value must fit under this other track. */
  ceiling?: string;
}

interface NativeFields {
  label: string;
  stats: Record<string, Score>;
  tracks: Record<string, Score>;
  details: Record<string, string>;
  abilities: string;
  gear: string;
}

const score = (label: string, start = 0, min = 0, max = Number.MAX_SAFE_INTEGER, ceiling?: string): Score =>
  ({ label, start, min, max, ceiling });
const rating = (label: string) => score(label, 0, 0, 4);
const die = (label: string, sides: number) => score(label, sides, 4, 20);
const characteristic = (label: string) => score(label, 0, -5, 5);

/** The form, portable reader and in-sheet rollers use the same stat and track keys. */
export const FIELDS: Record<NativeSystem, NativeFields> = {
  'kids-on-bikes': {
    label: 'Kids on Bikes',
    stats: {
      brains: die('Brains', 20), brawn: die('Brawn', 4), fight: die('Fight', 6),
      flight: die('Flight', 12), charm: die('Charm', 8), grit: die('Grit', 10),
    },
    tracks: { adversity: score('Adversity tokens', 3) },
    details: {
      age: 'Age group', trope: 'Trope', fear: 'Fears', motivation: 'Motivation',
      flaws: 'Flaws', relationships: 'Relationships', bike: 'Bike', injuries: 'Injuries',
    },
    abilities: 'Strengths', gear: 'Backpack',
  },
  'blades-in-the-dark': {
    label: 'Blades in the Dark',
    stats: {
      hunt: rating('Hunt'), study: rating('Study'), survey: rating('Survey'), tinker: rating('Tinker'),
      finesse: rating('Finesse'), prowl: rating('Prowl'), skirmish: rating('Skirmish'), wreck: rating('Wreck'),
      attune: rating('Attune'), command: rating('Command'), consort: rating('Consort'), sway: rating('Sway'),
    },
    tracks: {
      stress: score('Stress', 0, 0, 9), trauma: score('Trauma', 0, 0, 4), load: score('Load'),
      coin: score('Coin', 0, 0, 4), stash: score('Stash', 0, 0, 40), healing: score('Healing', 0, 0, 4),
      playbookXp: score('Playbook XP'), insightXp: score('Insight XP'),
      prowessXp: score('Prowess XP'), resolveXp: score('Resolve XP'),
    },
    details: {
      alias: 'Alias', playbook: 'Playbook', heritage: 'Heritage', background: 'Background', vice: 'Vice',
      friend: 'Friend', rival: 'Rival', traumas: 'Traumas', harm1: 'Level 1 harm', harm2: 'Level 2 harm',
      harm3: 'Level 3 harm', armor: 'Armor used',
    },
    abilities: 'Special abilities', gear: 'Loadout',
  },
  'draw-steel': {
    label: 'Draw Steel',
    stats: {
      might: characteristic('Might'), agility: characteristic('Agility'), reason: characteristic('Reason'),
      intuition: characteristic('Intuition'), presence: characteristic('Presence'),
    },
    tracks: {
      level: score('Level', 1, 1, 10),
      stamina: score('Stamina', 18, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 'maxStamina'),
      maxStamina: score('Maximum stamina', 18, 1),
      recoveries: score('Recoveries', 8, 0, Number.MAX_SAFE_INTEGER, 'maxRecoveries'),
      maxRecoveries: score('Maximum recoveries', 8), recoveryValue: score('Recovery value', 6),
      heroicResource: score('Heroic resource', 0, Number.MIN_SAFE_INTEGER),
      victories: score('Victories'), xp: score('XP'), speed: score('Speed', 5), stability: score('Stability'),
    },
    details: {
      ancestry: 'Ancestry', culture: 'Culture', career: 'Career', heroClass: 'Class', subclass: 'Subclass',
      kit: 'Kit', size: 'Size', resourceName: 'Heroic resource name', skills: 'Skills',
      languages: 'Languages', conditions: 'Conditions', complication: 'Complication',
    },
    abilities: 'Abilities', gear: 'Gear and treasures',
  },
};

/** Recognize only a ruleset whose fields we can preserve and edit. */
export function isNativeSystem(value: unknown): value is NativeSystem {
  return typeof value === 'string' && Object.hasOwn(FIELDS, value);
}

/** Heading shown on a non-D&D character sheet. */
export function nativeSystemName(system: NativeSystem): string {
  return FIELDS[system].label;
}

function startingScores(fields: Record<string, Score>): Record<string, number> {
  return Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.start]));
}

/** New sheets have editable starter values. A read never replaces an existing score with a default. */
export function initialNativeSheet(system: NativeSystem): NativeSheet {
  const fields = FIELDS[system];
  return {
    format: 'rw.native-sheet/1',
    system,
    stats: startingScores(fields.stats),
    tracks: startingScores(fields.tracks),
    details: Object.fromEntries(Object.keys(fields.details).map(key => [key, key === 'age' ? 'Kid' : ''])),
    abilities: [], gear: [], notes: '',
  };
}
