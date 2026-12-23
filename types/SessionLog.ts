
// types/SessionLog.ts
import type { Encounter } from './Encounter';
import type { DiceRoll } from './DiceRoll';

export interface Beat {
  id: string;
  title: string;
  notes?: string;
  isCompleted: boolean;
}

// `outside-session` marks the one log that holds what the party learned while no session was live.
// `campaignService.recordPartyLearned` makes it on first use and finds it again by this status,
// never by its title. It is not a session: anything that counts, numbers, lists or draws sessions
// leaves it out (`utils/partyKnowledge.isPlayableSession`).
export type SessionStatus = 'planned' | 'active' | 'completed' | 'outside-session';

export type PlotSessionStatus = 'advanced' | 'stalled' | 'unchanged';

// `entity-created` is the auto entry for a Location/Item/Note promoted from a
// note via "Make this canon" (a promoted NPC uses `npc-created`, which the
// roster tooling already understands). Auto entries are never themselves
// offered for promotion, so a promotion note can't be re-canonised.
//
// What the party knows is these entries, not a flag on the Secret (`utils/partyKnowledge`):
// `discovery` — "Party learned: <title>", tagged with the Secret.
// `discovery-alone` — "<Name> learned: <title>", tagged with exactly [Secret, PC]. One character
// knows it; the party does not.
// `discovery-withdrawn` — a `discovery` receipt from an AI-run session that the GM took back. It is
// kept so the same receipt cannot be adopted twice, and counts for nothing.
// Nothing that keeps or drops entries by type may drop these.
//
// `npc-appearance` — the GM confirmed at session end that the tagged NPCs appeared. It grants no
// party knowledge.
export type SessionLogEntryType = 'manual' | 'scene-transition' | 'npc-appearance' | 'combat' | 'npc-created' | 'entity-created' | 'dice-roll' | 'coach-used' | 'world-moved' | 'discovery' | 'discovery-alone' | 'discovery-withdrawn';

/**
 * The Stage — where the party is and who is with them RIGHT NOW, independent
 * of any prepped Scene. It is the live, DM-edited truth of the table: a
 * freeform session runs entirely on it, and a scene-driven session layers it
 * over the active scene (scene cast ∪ stage cast). Entering a prepped scene
 * clears it; leaving a scene seeds it from that scene so the room persists
 * when the script ends. Session-scoped, so it lives on the SessionLog.
 *
 * `locationId` and `npcIds` are id-bearing: they are swept by
 * `_purgeEntityReferences` and remapped by both id-remap passes.
 */
export interface SessionStage {
  /** A campaign Location the party is at, when one is linked. */
  locationId?: string;
  /** A freeform place ("a nameless roadside shrine") when nothing is linked. */
  place?: string;
  /** NPCs the DM has put on stage, beyond the active scene's own cast. */
  npcIds: string[];
  /** One line: what is happening right now. */
  focus?: string;
}

export interface SessionLogEntry {
  id: string;
  timestamp: string; // ISO string
  content: string;
  taggedEntityIds: string[];
  type?: SessionLogEntryType;
  /** On a `discovery` entry: the title as the party learned it. `content` can be edited; this is the record. */
  partyLearnedTitle?: string;
  /**
   * A scene transition's original action. Editing its prose cannot change who entered or left.
   * `scene`: a prepared scene went live, tagged with the place the party was at in it.
   */
  stageEvent?: 'enter' | 'leave' | 'move' | 'scene' | 'other';
  tags?: string[];      // User-applied category tags like "Combat", "Decision", "Loot"
  isImportant?: boolean; // Starred/flagged entries
}

export interface SessionLog {
  id: string;
  title: string;
  status: SessionStatus;
  
  // Scheduling
  sessionDate: string; 
  
  // Planning Context
  adventureId?: string;
  plannedSceneIds: string[];
  prepNotes: string;
  plannedNpcIds?: string[];
  plannedLocationIds?: string[];
  
  // Plot Tracking
  relatedPlotIds: string[]; // IDs of plots advanced in this session
  plotProgressions?: Record<string, PlotSessionStatus>; // Per-plot status for this session

  // Execution - Unstructured
  runningNotes: string; 
  
  // Execution - Structured
  structuredNotes: SessionLogEntry[];

  // Combat History
  encounterLog: Encounter[]; // Archived encounters from this session

  // Dice Rolls
  diceRolls?: DiceRoll[];

  // Beats (lightweight freeform planning checklist)
  beats?: Beat[];

  // The Stage — live where/who/what, independent of prepped scenes (unstructured play)
  stage?: SessionStage;

  // Session Timer
  startedAt?: string; // ISO string, persisted on first go-live so timer survives re-mounts

  // Post-Session
  recap: string;
  notableEvents: string;
  looseEnds: string;
  /** The promises the GM let go of when ending this session, in the words they stood in. They are closed, and never come back by themselves. */
  looseEndsLetGo?: string[];
  playerRecap?: string;

  // Episode identity, written by an AI-run session. This app carries it and does not write it.
  episodeNumber?: number;
  episodeTitle?: string;
  checkpointId?: string;
  storyBreakAt?: string; // ISO string
}
