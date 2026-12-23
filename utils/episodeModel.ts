/**
 * Shared Episode / Recap / Checkpoint normalization. Reads legacy "Chapter" labels and human `SessionLog` rows as one Episode model.
 */

import type { SessionLog } from '@/types/SessionLog';

export interface UnifiedEpisode {
  id: string;
  episodeNumber: number;
  title: string;
  status: SessionLog['status'];
  recap: string;
  playerRecap?: string;
  checkpointId?: string;
  storyBreakAt?: string;
  sessionDate: string;
}

function positiveIntOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : fallback;
}

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveEpisodeTitle(log: SessionLog, episodeNumber: number): string {
  const rawTitle = cleanString(log.episodeTitle) || cleanString(log.title);
  return rawTitle.replace(/^chapter(?=\s|:)/i, 'Episode') || `Episode ${episodeNumber}`;
}

/** Normalize a human or AI-DM-written `SessionLog` into the shared Episode contract. */
export function sessionLogToEpisode(log: SessionLog, fallbackNumber: number): UnifiedEpisode {
  const safeFallback = positiveIntOr(fallbackNumber, 1);
  const episodeNumber = positiveIntOr(log.episodeNumber, safeFallback);
  const playerRecap = cleanString(log.playerRecap);
  const checkpointId = cleanString(log.checkpointId);
  const storyBreakAt = cleanString(log.storyBreakAt);
  return {
    id: log.id,
    episodeNumber,
    title: resolveEpisodeTitle(log, episodeNumber),
    status: log.status,
    recap: cleanString(log.recap),
    ...(playerRecap ? { playerRecap } : {}),
    ...(checkpointId ? { checkpointId } : {}),
    ...(storyBreakAt ? { storyBreakAt } : {}),
    sessionDate: typeof log.sessionDate === 'string' ? log.sessionDate : '',
  };
}

/** Filter out `outside-session` discovery buckets and return ordered Episodes (1..N). */
export function listEpisodesFromSessionLogs(
  logs: readonly SessionLog[] | null | undefined,
): UnifiedEpisode[] {
  if (!Array.isArray(logs)) return [];
  const realLogs = logs.filter((l) => l && l.status !== 'outside-session');
  return realLogs.map((log, index) => sessionLogToEpisode(log, index + 1));
}
