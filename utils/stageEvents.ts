/**
 * What a running-log entry says happened on the Stage. New entries carry `stageEvent`; entries saved before that
 * field existed are read from the words `campaignService` wrote.
 */
import type { SessionLogEntry } from '../types/index';

const ENTERS_SUFFIX = ' enters the scene';
const LEAVES_SUFFIX = ' leaves the scene';
const MOVED_TO_PREFIX = 'Moved to: ';

/** Who entered, who left or that the party moved; undefined for any other entry. */
export function stageEventKind(entry: SessionLogEntry): 'enter' | 'leave' | 'move' | undefined {
  if (entry.type !== 'scene-transition') return undefined;
  if (entry.stageEvent) return entry.stageEvent === 'other' ? undefined : entry.stageEvent;
  if (entry.content.startsWith(MOVED_TO_PREFIX)) return 'move';
  if (entry.content.endsWith(ENTERS_SUFFIX)) return 'enter';
  if (entry.content.endsWith(LEAVES_SUFFIX)) return 'leave';
  return undefined;
}
