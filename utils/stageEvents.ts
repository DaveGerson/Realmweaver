/**
 * What a running-log entry says happened on the Stage. New entries carry `stageEvent`; entries saved before that
 * field existed are read from the words `campaignService` wrote.
 */
import type { SessionLogEntry } from '../types/index';

/** How the store words the Stage's entries. */
export const ENTERS_SUFFIX = ' enters the scene';
export const LEAVES_SUFFIX = ' leaves the scene';
export const MOVED_TO_PREFIX = 'Moved to: ';

/** An optional list, or none. */
export const listOf = <T>(value: readonly T[] | null | undefined): readonly T[] => value ?? [];

/**
 * Who entered, who left or that the party moved; undefined for any other entry. A prepared scene that went live
 * (`stageEvent: 'scene'`) is no action of the Stage: `utils/sessionFacts.ts` reads it.
 */
export function stageEventKind(entry: SessionLogEntry): 'enter' | 'leave' | 'move' | undefined {
  if (entry.type !== 'scene-transition') return undefined;
  const action = entry.stageEvent;
  if (action === 'enter' || action === 'leave' || action === 'move') return action;
  if (action !== undefined) return undefined;
  if (entry.content.startsWith(MOVED_TO_PREFIX)) return 'move';
  if (entry.content.endsWith(ENTERS_SUFFIX)) return 'enter';
  if (entry.content.endsWith(LEAVES_SUFFIX)) return 'leave';
  return undefined;
}
