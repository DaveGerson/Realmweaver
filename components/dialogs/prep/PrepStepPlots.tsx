import React, { useMemo } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Plot } from '@/types/index';
import { Icons } from '@/components/common/Icons';
import {
  CheckSquare,
  FOCUS_RING,
  STEP_LEDE_CLASSES,
  STEP_TITLE_CLASSES,
  choiceCardClasses,
} from './PrepStepScenes';

const plotStatusBadge = (status: Plot['status']) => {
  switch (status) {
    case 'resolved':
      return <span className="flex-shrink-0 rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">Resolved</span>;
    case 'dormant':
      return <span className="flex-shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Dormant</span>;
    default:
      return <span className="flex-shrink-0 rounded-full bg-yellow-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-yellow-200">Active</span>;
  }
};

export interface PrepStepPlotsProps {
  plots: ReadonlyArray<Plot>;
  selectedPlotIds: ReadonlySet<string>;
  onTogglePlot: (id: string) => void;
}

export const PrepStepPlots: React.FC<PrepStepPlotsProps> = ({ plots, selectedPlotIds, onTogglePlot }) => {
  const activePlots = useMemo(() => plots.filter((p) => p.status === 'active'), [plots]);
  const inactivePlots = useMemo(() => plots.filter((p) => p.status !== 'active'), [plots]);

  return (
    <div className="space-y-4">
      <div>
        <h3 className={STEP_TITLE_CLASSES}>Plot Threads</h3>
        <p className={STEP_LEDE_CLASSES}>Mark which plot arcs are relevant to this session.</p>
      </div>

      {activePlots.length === 0 && (
        <p className="py-2 text-sm italic text-slate-400">
          No active plot threads — create plots from the Plots section when a story starts pulling.
        </p>
      )}

      <div className="space-y-2">
        {activePlots.map((plot) => {
          const selected = selectedPlotIds.has(plot.id);
          return (
            <button
              type="button"
              key={plot.id}
              onClick={() => onTogglePlot(plot.id)}
              aria-pressed={selected}
              className={twMerge(choiceCardClasses(selected), 'flex items-start gap-3 p-4')}
            >
              <CheckSquare checked={selected} className="mt-1" />
              <span className="min-w-0 flex-1">
                <span className="mb-0.5 flex items-center gap-2">
                  <span className="truncate font-serif text-[15px] font-medium text-slate-50">{plot.title}</span>
                  {plotStatusBadge(plot.status)}
                </span>
                {plot.description && (
                  <span className="line-clamp-2 block text-xs leading-relaxed text-slate-400">{plot.description}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {inactivePlots.length > 0 && (
        <details className="group">
          <summary
            className={twMerge(
              'inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-lg px-1 text-sm text-slate-400 transition-colors hover:text-slate-200 md:min-h-8 [&::-webkit-details-marker]:hidden',
              FOCUS_RING,
            )}
          >
            <Icons.ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
            Show resolved / dormant plots ({inactivePlots.length})
          </summary>
          <div className="mt-2 space-y-2">
            {inactivePlots.map((plot) => {
              const selected = selectedPlotIds.has(plot.id);
              return (
                <button
                  type="button"
                  key={plot.id}
                  onClick={() => onTogglePlot(plot.id)}
                  aria-pressed={selected}
                  className={twMerge(choiceCardClasses(selected), 'flex items-start gap-3 p-3', !selected && 'bg-transparent')}
                >
                  <CheckSquare checked={selected} className="mt-0.5" />
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate font-serif text-sm text-slate-300">{plot.title}</span>
                    {plotStatusBadge(plot.status)}
                  </span>
                </button>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
};
