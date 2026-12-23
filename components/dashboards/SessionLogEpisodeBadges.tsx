import React from 'react';
import type { Adventure } from '@/types/Adventure';
import type { SessionLog } from '@/types/SessionLog';
import { listEpisodesFromSessionLogs, type UnifiedEpisode } from '@/utils/episodeModel';

/** Project non-`outside-session` SessionLogs onto `UnifiedEpisode` keyed by log id. */
export function buildEpisodeLookup(
  logs: readonly SessionLog[] | null | undefined,
): Map<string, UnifiedEpisode> {
  return new Map(listEpisodesFromSessionLogs(logs).map((episode) => [episode.id, episode]));
}

/**
 * Compact `Episode N` and optional `Checkpoint` pills rendered inside `SessionLogDashboard`
 * cards to unify human SessionLog chronology with the shared Episode model.
 */
export function SessionLogEpisodeBadges({
  episode,
}: {
  episode?: UnifiedEpisode;
}): React.ReactElement | null {
  if (!episode) return null;
  return (
    <>
      <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 ring-1 ring-inset ring-amber-300/25">
        Episode {episode.episodeNumber}
      </span>
      {episode.checkpointId && (
        <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] text-slate-300 ring-1 ring-inset ring-white/[0.1]">
          Checkpoint
        </span>
      )}
    </>
  );
}

/**
 * Status + Episode + Adventure badge strip shared between planned and completed SessionLog cards.
 */
export function SessionLogStatusRow({
  session,
  adventures,
  episode,
  kind,
}: {
  session: SessionLog;
  adventures?: readonly Adventure[];
  episode?: UnifiedEpisode;
  kind: 'planned' | 'completed';
}): React.ReactElement {
  const linkedAdventure = session.adventureId
    ? adventures?.find((a) => a.id === session.adventureId)
    : undefined;
  const beatCount = session.beats?.length ?? 0;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <SessionLogEpisodeBadges episode={episode} />
      {kind === 'planned' ? (
        <span className="rounded-full bg-rose-400/10 px-2 py-0.5 text-[10px] font-medium text-rose-200 ring-1 ring-inset ring-rose-400/25">
          Planned
        </span>
      ) : (
        <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] text-slate-400 ring-1 ring-inset ring-white/[0.08]">
          Completed
        </span>
      )}
      {linkedAdventure && (
        <span className="max-w-[140px] truncate rounded-full bg-orange-400/10 px-2 py-0.5 text-[10px] text-orange-200 ring-1 ring-inset ring-orange-400/25">
          {linkedAdventure.title}
        </span>
      )}
      {kind === 'planned' && beatCount > 0 && (
        <span className="text-[10px] tabular-nums text-slate-400">{beatCount} beats</span>
      )}
    </div>
  );
}
