/**
 * npcLife.ts — an NPC record's typed life (`NPC.lifeStatus`).
 * It is one of four values; an imported record may hold anything, and anything else reads as absent: no badge, never a guess.
 */
import type { NPCLifeStatus } from '../types/index';

/** The lives a record holds, in the order the page shows them. */
export const NPC_LIFE_STATUSES: readonly NPCLifeStatus[] = ['alive', 'dead', 'undead', 'missing'];

/** A stored `lifeStatus` when it is one of the four, else undefined (absent). */
export function readLifeStatus(value: unknown): NPCLifeStatus | undefined {
  return typeof value === 'string' && (NPC_LIFE_STATUSES as readonly string[]).includes(value)
    ? (value as NPCLifeStatus)
    : undefined;
}

/** A record's life on its badge: "Recorded dead". */
export const LIFE_BADGE: Record<NPCLifeStatus, string> = {
  alive: 'Recorded alive',
  dead: 'Recorded dead',
  undead: 'Recorded undead',
  missing: 'Recorded missing',
};
