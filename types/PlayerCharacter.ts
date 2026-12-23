import type { MechanicalBuild } from './MechanicalBuild';
import type { NativeSheet, NativeSystem } from './NativeSheet';

export interface AbilityScores {
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
}

export type ProficiencyLevel = "none" | "half" | "proficient" | "expertise";

export interface Skills {
  acrobatics: ProficiencyLevel;
  animal_handling: ProficiencyLevel;
  arcana: ProficiencyLevel;
  athletics: ProficiencyLevel;
  deception: ProficiencyLevel;
  history: ProficiencyLevel;
  insight: ProficiencyLevel;
  intimidation: ProficiencyLevel;
  investigation: ProficiencyLevel;
  medicine: ProficiencyLevel;
  nature: ProficiencyLevel;
  perception: ProficiencyLevel;
  performance: ProficiencyLevel;
  persuasion: ProficiencyLevel;
  religion: ProficiencyLevel;
  sleight_of_hand: ProficiencyLevel;
  stealth: ProficiencyLevel;
  survival: ProficiencyLevel;
}

export interface ClassLevel {
  charClass: string;
  subclass?: string;
  level: number;
}

export interface CharacterSocial {
  characterName: string;
  background: string;
  species: string;
  personality: string;
  appearance: string;
  backstory: string;
  ideals: string;
  bonds: string;
  flaws: string;
}

/** One of a character's relationships, optionally linked to a campaign record. */
export interface StoryTie {
  id: string;
  label: string;
  relationship: string;
  note: string;
  sharedWithDm: boolean;
  /** ID-BEARING: any record of this campaign. Deleting it clears the link and keeps the tie. */
  localEntityId?: string;
  /** A link into the AI DM app's lore graph. Carried unchanged; nothing in this app follows it. */
  loreRef?: { snapshotHash: string; entityId: string };
}

/** A character's structured story. */
export interface StoryProfile {
  version: 1;
  background: string;
  origin: string;
  ideals: string;
  bonds: string;
  flaws: string;
  personality?: string;
  appearance?: string;
  allies?: string;
  backstory?: string;
  notes?: string;
  details?: string;
  sharedWithDm: boolean;
  ties: StoryTie[];
}

export interface CharacterStatistics {
  classes: ClassLevel;
  attributes: AbilityScores;
  skills: Skills;
  actions: string[];
  specialActions: string[];
}

export interface PlayerCharacter {
  id: string;
  /** Groups the versions of one character across campaigns. Absent: this record's own id. Not a link, never remapped. */
  characterCoreId?: string;
  playerName: string;
  /**
   * Table Pulse (storyteller-first-design.md P5's narrowest slice — pillars
   * and hooks stay gated). Free text, one appetite per line: what this
   * PLAYER (not the character) has said they want more of. Optional,
   * non-id-bearing, top-level so `normalizePlayerCharacter`'s nested-block
   * deep-merge never has to know about it. Absent on every save that predates
   * this field — read as `?? []`, never defaulted to `[]` on write.
   */
  playerFlags?: string[];
  /** Link to a portrait image. */
  portraitUrl?: string;
  storyProfile?: StoryProfile;
  /** The full 5.5e build. `characterStatistics` stays the sheet this app edits. */
  mechanicalBuild?: MechanicalBuild;
  /** Sheets for other rulesets. They never supply 5e statistics. */
  nativeSheets?: Partial<Record<NativeSystem, NativeSheet>>;
  characterSocial: CharacterSocial;
  characterStatistics: CharacterStatistics;
}
