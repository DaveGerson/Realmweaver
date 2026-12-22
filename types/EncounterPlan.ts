// types/EncounterPlan.ts

/**
 * A fight prepared for a scene (`rw.encounter-plan/1`): who is in it, its phases and its stakes.
 * GM prep only. The live fight is an `Encounter`.
 *
 * A plan written by the AI DM app can also carry `keyFigures` and each group's `playedBy`, which
 * say what its agents play. They are carried untouched and have no meaning here.
 */

export type PlannedTacticalRole = 'mook' | 'lieutenant' | 'boss' | 'operative' | 'bystander';

/** One group of creatures: a named `template` or a `custom` block. Its ids name creatures in the plan, not records. */
export interface PlannedGroup {
  template?: string;
  custom?: Record<string, unknown>;
  /** 1 to 12; defaults to 1. */
  count?: number;
  side: string;
  faction?: string;
  tacticalRole?: PlannedTacticalRole;
  hiddenAllegiance?: string;
  disguised?: boolean;
  ids?: string[];
  names?: string[];
  canon?: string[];
  initiativeGroup?: string;
}

/** A turn the fight can take, in words. */
export interface SetPiecePhase {
  id: string;
  title: string;
  trigger: string;
  changes: string;
  cue?: string;
  status?: 'waiting' | 'active' | 'done';
}

export interface EncounterPlan {
  format: 'rw.encounter-plan/1';
  title: string;
  stakes?: string;
  scene?: string;
  /** ID-BEARING: a Location. Swept on delete and remapped by both id-remap passes. */
  locationId?: string;
  groups: PlannedGroup[];
  objectives?: { id: string; label: string; faction?: string }[];
  hazards?: { id: string; label: string; segments?: number; effectHint?: string }[];
  phases?: SetPiecePhase[];
  twists?: string[];
  /** A group's id: the creature whose lair this is. */
  lairOf?: string;
}
