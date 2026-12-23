import type { PageAtmosphere } from './PageAtmosphere';

// types/NPC.ts
import type { HistoryEntry } from './common';
import type { StatBlock5e } from './StatBlock5e';
export type { HistoryReferenceType, HistoryEntry } from './common';

export interface EntityRelationship {
  id: string;
  targetId: string;
  relationType: string; // e.g., "Ally", "Rival", "Family"
  description: string;
}

/** An NPC's current life state in this campaign. Undead is a life state; the creature type stays in the stat block. */
export type NPCLifeStatus = 'alive' | 'dead' | 'undead' | 'missing';

export interface NPC extends PageAtmosphere {
  id: string;
  name: string;
  /** Other names this record goes by. Matched in prose like `name`. Non-id-bearing; `undefined` when empty. */
  aliases?: string[];
  description: string; // Physical appearance, mannerisms
  traits: string; // Memorable personality traits or mannerisms
  backstory: string;
  motivations: string;
  secrets: string; // What they know or are hiding
  stats: string; // Could be a simple string for key stats or a link to a stat block
  /** Structured 5.5e stat block. A block without `format` predates `rw.stat-block-5e/1`. */
  statBlock?: StatBlock5e | Record<string, unknown>;
  /** `creature` marks an unnamed monster kept as setting content. Absent for a named NPC. */
  kind?: 'creature';
  /** Absent means nobody has said; it is never read as `alive`. Separate from `history`. */
  lifeStatus?: NPCLifeStatus;
  exampleQuote: string; // A memorable line of dialogue.
  /**
   * How this character SOUNDS: accent, cadence, verbal tics, register.
   * ("Clipped sentences, never uses contractions, calls everyone 'pet'.")
   *
   * Wave 2 / P3 (docs/design/storyteller-first-design.md). Non-id-bearing, so
   * it joins no integrity contract — nothing points at it and it points at
   * nothing. Optional: every save written before this field existed lacks it,
   * and `createDefaultNpc()` does not mint it, so always read it defensively
   * (`npc.voiceNotes ?? ''`).
   */
  voiceNotes?: string;
  /** Link to a portrait image. */
  portraitUrl?: string;
  /** GM organisational tags. Non-id-bearing; `undefined` when empty. */
  tags?: string[];
  factionId?: string;
  knowsPlayerHistory: { playerId: string; details: string }[]; // Deprecated but kept for compatibility
  relationships: EntityRelationship[];
  history: HistoryEntry[];
  mentionedEntityIds?: string[]; // IDs of entities referenced via @-mentions in text fields
}
