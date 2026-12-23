import type { EncounterPlan } from './EncounterPlan';
import type { Zone } from './Positions';

export type CombatantType = 'pc' | 'npc' | 'monster';

/**
 * A condition applied to a combatant (e.g. "Poisoned").
 * `roundsRemaining` is optional — omitted means the condition lasts until removed.
 * When set, it decrements each time the encounter's round advances and the
 * condition is dropped when it reaches 0.
 */
export interface CombatCondition {
  name: string;
  roundsRemaining?: number;
}

/**
 * Represents a participant in a combat encounter.
 * Tracks dynamic state like current HP and Initiative.
 */
export interface Combatant {
  id: string;
  /** ID-BEARING: the campaign NPC or creature record this combatant is. */
  npcId?: string;
  /** The player character this row is: who keeps its wounds. A hero typed in by hand, or saved before this field, has none. */
  pcId?: string;
  name: string;
  type: CombatantType;
  initiative: number;
  hp: number;
  maxHp: number;
  ac?: number;
  /** Challenge rating as printed in a stat block ("1/4", "5"). Used by the difficulty readout. */
  cr?: string;
  /** Character level (PCs). Used to derive party XP thresholds. */
  level?: number;
  /** Structured conditions. Optional — encounters saved before this field existed have none. */
  conditions?: CombatCondition[];
  /** On the party's side. It keeps its turn but is not counted as a foe. Unset: a foe. */
  ally?: boolean;
  /** An `Encounter.zones[].id`. */
  zoneId?: string;
  /** The players do not know it is there. */
  hidden?: boolean;
  notes?: string; // Freeform notes
}

/**
 * Represents the active, mechanical state of a combat scenario (D&D 5e mechanics).
 * Unlike a **Scene**, which contains the static preparation data, an Encounter tracks
 * dynamic values like Initiative order, current HP, rounds, and turns during live gameplay.
 */
export interface Encounter {
  id: string;
  sessionId?: string; // Links this encounter to a specific session
  sceneId?: string; // Links this encounter to the scene it originated from
  /** The other scenes whose prepared fights joined this one while it ran. */
  joinedSceneIds?: string[];
  round: number;
  turnIndex: number; // Index of the currently active combatant in the sorted list
  combatants: Combatant[];
  /**
   * The player characters this board has had on it, whoever was taken off since: a hero who is not here is new to the
   * campaign. Absent on a board saved before this field, which cannot tell the two apart.
   */
  seatedPcIds?: string[];
  /** The zones the fight is fought across (`rw.positions/1`). */
  zones?: Zone[];
  /** What the foes want, the terrain and the triggers, in the GM's words. */
  tacticsBrief?: string;
  /** The plan this fight was staged from. */
  encounterPlan?: EncounterPlan;
}
