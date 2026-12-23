import React, { useMemo, useState } from 'react';
import type { Campaign } from '@/types';
import { FoldHeading } from '@/components/common/FoldHeading';
import { ContinuityThreadIcon } from '@/components/common/ContinuityThreadIcon';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { computeContinuityThreads } from '@/utils/continuityThreads';

interface LooseEndsPanelProps {
    campaign: Campaign;
    onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  /** Threads listed before "Show all", unless the GM wrote more loose ends than that. Default 6. */
    limit?: number;
}

/**
 * What the campaign still has open, in the Session Runner's rail: the GM's own loose ends first, then its plots,
 * leads and scenes. Same threads as SessionPrepWizard's "Previously on…" panel, computed by
 * utils/continuityThreads.ts. Clicking a thread navigates via the runner's `onNavigate`. Renders nothing when
 * there are no threads.
 */
export const LooseEndsPanel: React.FC<LooseEndsPanelProps> = ({ campaign, onNavigate, limit = 6 }) => {
  // The scene being played is not a loose end yet.
  const threads = useMemo(
    () => computeContinuityThreads(campaign).filter(({ navigateTo }) => navigateTo?.type !== 'scene' || navigateTo.id !== campaign.activeSceneId),
    [campaign]);
    const [isOpen, setIsOpen] = useState(true);
    const [showAll, setShowAll] = useState(false);

    if (threads.length === 0) return null;
  // The GM's own loose ends lead the list and are never held back.
  const shortLength = Math.max(limit, threads.filter(t => t.kind === 'session-loose-ends').length);
  const visible = showAll ? threads : threads.slice(0, shortLength);
    const listId = 'session-loose-ends-list';

    return (
    <section className="mt-6" aria-label="Open threads">
      <FoldHeading
        level="h2" open={isOpen} onToggle={() => setIsOpen(o => !o)} controls={listId}
        aside={<span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] tabular-nums tracking-normal">{threads.length}</span>}
      >
        Open threads
      </FoldHeading>
            {isOpen && (
                <ul id={listId} className="space-y-1">
                    {visible.map(thread => {
                        const target = thread.navigateTo;
                        const content = (
                            <>
                                <ContinuityThreadIcon kind={thread.kind} className="mt-0.5" />
                                <span className="flex flex-col min-w-0">
                  <span className={`text-xs text-slate-300 ${thread.kind === 'session-loose-ends' ? 'break-words' : 'truncate'}`}>{thread.title}</span>
                                    <span className="text-[10px] text-slate-500 line-clamp-2">{thread.summary}</span>
                                </span>
                            </>
                        );
                        return (
                            <li key={thread.id}>
                                {target && onNavigate ? (
                                    <button
                                        type="button"
                                        onClick={() => onNavigate(target.type, target.id)}
                                        title={thread.summary}
                                        className="w-full flex items-start gap-2 px-1.5 py-1.5 rounded-md text-left hover:bg-slate-800 transition-colors"
                                    >
                                        {content}
                                    </button>
                                ) : (
                                    <div className="flex items-start gap-2 px-1.5 py-1.5" title={thread.summary}>
                                        {content}
                                    </div>
                                )}
                            </li>
                        );
                    })}
          {threads.length > shortLength && (
                        <li>
                            <button
                                type="button"
                                onClick={() => setShowAll(s => !s)}
                                aria-expanded={showAll}
                                className="inline-flex min-h-8 items-center rounded-md px-1.5 text-xs font-medium text-amber-300 transition-colors hover:text-amber-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                            >
                                {showAll ? 'Show fewer' : `Show all ${threads.length}`}
                            </button>
                        </li>
                    )}
                </ul>
            )}
        </section>
    );
};
