
// types/Scene.ts
import type { SkillCheck } from './SkillCheck';
import type { EncounterPlan } from './EncounterPlan';

export type SceneType = 'combat' | 'social' | 'exploration' | 'puzzle';
export type SceneStatus = 'planned' | 'in-progress' | 'completed';

/**
 * Represents a discrete unit of gameplay or narrative within an **Adventure**.
 * A Scene contains the static preparation data (Read-aloud text, GM notes, Skill checks)
 * needed to run a specific segment of the game.
 *
 * Note: A Scene of type 'combat' describes the setup for a fight, whereas an
 * **Encounter** object tracks the dynamic mechanical state (HP, Initiative) of that fight while it runs.
 */
export interface Scene {
  id: string;
  title: string;
  type: SceneType;
  status: SceneStatus; // Tracks scene progress during a live session
  readAloudText: string; // Box text for players
  gmNotes: string; // GM-facing notes, scene goals, etc.
  skillChecks: SkillCheck[]; // Explicit skill checks in the scene
  rewards: string; // Loot, XP, or other rewards
  locationId?: string; // Reference to a campaign-level Location
  npcIds: string[]; // References to campaign-level NPCs
  mentionedEntityIds?: string[]; // IDs of entities referenced via @-mentions in text fields
  /** The fight prepared for this scene. */
  encounter?: EncounterPlan;
  /** GM organisational tags. Non-id-bearing; `undefined` when empty. */
  tags?: string[];
}
