// types/StatBlock5e.ts

/**
 * The 5.5e stat block a creature or NPC record stores (`rw.stat-block-5e/1`), with its tactics
 * brief and roleplay notes. This type is the format's definition and holds data only: nothing in
 * this app generates one. `NPC.stats` (free text) stays the field the editors and the combat
 * tracker use. `gear` holds item record ids that no integrity pass follows.
 */

/** A trait, action, reaction or legendary action: `text` is the printed text, always kept. */
export interface StatFeature {
  name: string;
  text: string;
  recharge?: string;
  uses?: string;
  cost?: number;
  /** What a parser read of `text`. */
  parsed?: Record<string, unknown>;
}

/** How a creature fights, in words; each text at most 300 characters. */
export interface TacticsBrief {
  wants: string;
  opening: string;
  targets: string;
  signature: string;
  breaksWhen: string;
  protects?: string;
  whenBloodied?: string;
  talks?: string;
  combatRole?: string;
  positioning?: string;
  actionLoop?: string;
  moraleStyle?: string;
  personalAgenda?: string;
  /** A GM edit sets `gm`. */
  writtenBy: 'ai' | 'gm';
}

/** How a creature speaks and behaves; `fromRecord` means the NPC record's own voice, motives and traits count too. */
export interface RoleplayNotes {
  voice?: string;
  manner?: string;
  wantsAndFears?: string;
  lines?: string[];
  never?: string;
  fromRecord?: boolean;
}

export type StatBlockSize = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gargantuan';
export type StatBlockSourceKind = 'srd' | 'authored' | 'ai_built' | 'imported';

export interface StatBlock5e {
  format: 'rw.stat-block-5e/1';
  name: string;
  archetype?: string;
  size?: StatBlockSize;
  creatureType?: string;
  tags?: string[];
  alignment?: string;
  cr?: string;
  xp?: number;
  proficiencyBonus?: number;
  initiative?: { bonus: number; score: number };
  habitat?: string[];
  treasure?: string[];
  ac?: { value: number; text?: string };
  hp?: { average: number; formula?: string };
  /** Feet. */
  speed?: Partial<Record<'walk' | 'fly' | 'swim' | 'climb' | 'burrow', number>> & { hover?: boolean };
  abilities?: Partial<Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>>;
  saves?: Record<string, number>;
  skills?: Record<string, number>;
  senses?: { text: string; passivePerception?: number };
  languages?: string;
  resistances?: string[];
  immunities?: string[];
  vulnerabilities?: string[];
  conditionImmunities?: string[];
  traits?: StatFeature[];
  actions?: StatFeature[];
  bonusActions?: StatFeature[];
  reactions?: StatFeature[];
  legendary?: {
    /** Only when the block states it: an old blob lists legendary actions and no number. */
    uses?: number;
    usesInLair?: number;
    resistance?: number;
    resistanceInLair?: number;
    actions: StatFeature[];
  };
  lair?: { regionalEffects?: string; lairActions?: StatFeature[] };
  spellcasting?: {
    source?: string;
    ability: string;
    saveDc?: number;
    attackBonus?: number;
    atWill?: string[];
    perDay?: Record<string, string[]>;
    slots?: Record<string, number>;
    spells?: { name: string; level?: number | null; state?: 'prepared' | 'always'; ref?: string }[];
  };
  /** Item record ids. */
  gear?: string[];
  tactics?: TacticsBrief;
  roleplay?: RoleplayNotes;
  source?: { kind: StatBlockSourceKind; ref?: string };
  /** What no parser read; it asks the GM for a ruling. */
  unparsed?: { key: string; text: string }[];
}

// --- The display view of an older, untyped block (`utils/mechanicsReaders.ts`) ---

export const CREATURE_SIZES_5E = [
  'tiny',
  'small',
  'medium',
  'large',
  'huge',
  'gargantuan',
] as const;

export type CreatureSize5e = (typeof CREATURE_SIZES_5E)[number];

export const STAT_BLOCK_ABILITIES_5E = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

export type StatBlockAbilityKey = (typeof STAT_BLOCK_ABILITIES_5E)[number];

export interface StatBlockEntry5e {
  name: string;
  text?: string;
  description?: string;
}

export interface NormalizedStatBlockEntry5e {
  name: string;
  text: string;
}

export interface StatBlockSpellcasting5e {
  ability?: string;
  saveDc?: number;
  attackBonus?: number;
  spells?: string[];
}

/**
 * GM-only display of a legacy or typed block. This projection drops names, tactics and
 * other stored fields. Only the complete StatBlock5e in ./StatBlock5e carries a format.
 */
export interface NormalizedStatBlock5e {
  size?: CreatureSize5e;
  creatureType?: string;
  alignment?: string;
  ac?: number;
  hp?: number;
  hitDice?: string;
  speed?: string;
  cr?: string | number;
  proficiencyBonus?: number;
  abilities?: Partial<Record<StatBlockAbilityKey, number>>;
  saves?: Record<string, number>;
  skills?: Record<string, number>;
  spellcasting?: StatBlockSpellcasting5e;
  senses?: string;
  languages?: string;
  traits?: NormalizedStatBlockEntry5e[];
  actions?: NormalizedStatBlockEntry5e[];
  bonusActions?: NormalizedStatBlockEntry5e[];
  reactions?: NormalizedStatBlockEntry5e[];
  legendaryActions?: NormalizedStatBlockEntry5e[];
}
