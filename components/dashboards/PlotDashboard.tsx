
import React, { useState, useMemo, useId, Suspense } from 'react';
import type { Plot, PlotStatus } from '../../types/index';
import type { SessionLog } from '../../types/index';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import { useRovingTabIndex, type RovingProps } from '@/hooks/useRovingTabIndex';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { ClockPips } from '../common/ClockPips';
import { inputBaseClasses } from '../common/Textarea';
import { normalizePlotClock, isPlotClockExpired } from '../../utils/plotClock';
import { getPlayedSessionsInOrder } from '../../utils/storyDerivations';
import { DashboardFrame } from './DashboardFrame';
// Lazy-loaded — only bundled when the timeline panel is expanded
const PlotTimeline = React.lazy(() => import('../visualizers/PlotTimeline').then(m => ({ default: m.PlotTimeline })));

/** Returns a Tailwind color class for a completeness dot given a percentage 0-100. */
function completenessColor(pct: number): string {
  if (pct >= 67) return 'bg-green-500';
  if (pct >= 33) return 'bg-amber-500';
  return 'bg-red-500';
}

/** Key fields for Plot completeness: title, description, status != 'active' (has been worked on). */
function plotCompleteness(plot: { title?: string; description?: string; relatedEntityIds?: any[] }): number {
  const checks = [!!(plot.title?.trim()), !!(plot.description?.trim()), (plot.relatedEntityIds?.length ?? 0) > 0];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

/**
 * The timeline is a wide visualisation; on a phone it would push the arcs a
 * screen down, so it starts collapsed below `md` (one tap opens it). Without
 * `matchMedia` (jsdom, very old browsers) it starts open, as it always did.
 */
function startsNarrow(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && !window.matchMedia('(min-width: 768px)').matches;
}

interface PlotDashboardProps {
  plots: Plot[];
  sessionLogs: SessionLog[];
  onPlotCreated: (data: Omit<Plot, 'id'>) => void;
  onSelectPlot: (id: string) => void;
  onSelectSession?: (sessionId: string) => void;
}

/**
 * The title-only creator. Compact and below the list (DashboardFrame's create
 * slot); the workspace focuses the title field when it opens.
 */
const PlotCreator: React.FC<{ onPlotCreated: (data: Omit<Plot, 'id'>) => void; }> = ({ onPlotCreated }) => {
    const [title, setTitle] = useState('');
    const inputId = useId();

    const handleCreate = (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!title.trim()) return;
        onPlotCreated({
            title,
            description: '',
            status: 'active',
            relatedEntityIds: []
        });
        setTitle('');
    };

    return (
        <form onSubmit={handleCreate} data-creation-active-panel="true" className="space-y-3">
            <div>
                <h2 className="font-serif text-lg font-semibold text-slate-100">Start a new arc</h2>
                <p className="mt-0.5 text-sm text-slate-400">
                    A storyline, mystery, or long-term goal. Name it now — give it a clock and a next move in the editor.
                </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor={inputId} className="sr-only">Plot arc title</label>
                <input
                    id={inputId}
                    type="text"
                    data-creation-first-field="true"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="e.g., The Return of the Lich King"
                    className={`${inputBaseClasses} min-h-10 min-w-0 flex-1 px-3 py-2 text-sm`}
                />
                <Button type="submit" disabled={!title.trim()} className="min-h-10 sm:flex-shrink-0">
                    <Icons.Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    Create Plot
                </Button>
            </div>
        </form>
    );
};

export const PlotDashboard: React.FC<PlotDashboardProps> = ({ plots, sessionLogs: allSessionLogs, onPlotCreated, onSelectPlot, onSelectSession }) => {
  // Only what was played: a plan has not moved a plot yet, and the "Outside a session" log is
  // never a session. Worked out once, so the header's count and the
  // timeline's columns agree.
  const sessionLogs = useMemo(
    () => getPlayedSessionsInOrder({ sessionLogs: allSessionLogs }),
    [allSessionLogs],
  );
  // Normalize: plot uses `title`, hook needs `name`
  const normalizedPlots = useMemo(
    () => plots.map(p => ({ ...p, name: p.title })),
    [plots],
  );

  const { filteredEntities: filteredNormalized, searchTerm, setSearchTerm } = useEntitySearch(
    normalizedPlots,
    ['name', 'description'],
  );

  const filteredPlots = useMemo(() => {
    const ids = new Set(filteredNormalized.map(p => p.id));
    return plots.filter(p => ids.has(p.id));
  }, [filteredNormalized, plots]);

  const activePlots = filteredPlots.filter(p => p.status === 'active');
  const resolvedPlots = filteredPlots.filter(p => p.status === 'resolved');
  const dormantPlots = filteredPlots.filter(p => p.status === 'dormant');
  const [timelineOpen, setTimelineOpen] = useState(() => !startsNarrow());
  const timelineId = useId();

  // Each status group is its own roving-tabindex group — keyboard grid
  // navigation stays scoped to the cards actually adjacent on screen.
  // Active Arcs renders `grid-cols-1 sm:grid-cols-2 xl:grid-cols-3` (below), so
  // `columns` must track every breakpoint too, or ArrowDown moves to the card
  // to the right instead of the card below (finding #104).
  const { getRovingProps: getActiveRovingProps } = useRovingTabIndex({ direction: 'both', columns: { base: 1, sm: 2, xl: 3 } });
  const { getRovingProps: getDormantRovingProps } = useRovingTabIndex({ direction: 'vertical', columns: 1 });
  const { getRovingProps: getResolvedRovingProps } = useRovingTabIndex({ direction: 'vertical', columns: 1 });

  const list = (
    <div className="space-y-10">
      {/* Plot Timeline — collapsible bird's-eye view */}
      <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-slate-900/60 shadow-card">
        <button
          type="button"
          aria-expanded={timelineOpen}
          aria-controls={timelineId}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 sm:px-5"
          onClick={() => setTimelineOpen(o => !o)}
        >
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-semibold text-slate-100">Plot Timeline</span>
            <span className="text-xs text-slate-400">
              {plots.length} {plots.length === 1 ? 'arc' : 'arcs'} &middot; {sessionLogs.length} {sessionLogs.length === 1 ? 'session' : 'sessions'}
            </span>
          </span>
          {timelineOpen
            ? <Icons.ChevronUp className="w-4 h-4 flex-shrink-0 text-slate-400" aria-hidden="true" />
            : <Icons.ChevronDown className="w-4 h-4 flex-shrink-0 text-slate-400" aria-hidden="true" />
          }
        </button>
        {timelineOpen && (
          <div id={timelineId} className="border-t border-white/[0.06] px-4 pb-5 pt-3 sm:px-5">
            <Suspense fallback={
              <div className="flex items-center justify-center p-8 text-slate-400">
                <Icons.Loader className="w-5 h-5 animate-spin mr-2" aria-hidden="true" />
                Loading...
              </div>
            }>
              <PlotTimeline
                plots={plots}
                sessionLogs={sessionLogs}
                onSelectPlot={onSelectPlot}
                onSelectSession={onSelectSession}
              />
            </Suspense>
          </div>
        )}
      </section>

      <div className="space-y-8">
        {/* Search */}
        <div className="relative w-full sm:max-w-sm">
          <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search plots..."
            aria-label="Search plots"
            className={`${inputBaseClasses} w-full pl-9 pr-3 py-2 text-sm`}
          />
        </div>

        {searchTerm && filteredPlots.length === 0 && (
          <div className="text-center py-6">
            <Icons.Search className="w-8 h-8 mx-auto mb-2 text-slate-700" aria-hidden="true" />
            <p className="text-slate-400">No plots match "{searchTerm}"</p>
          </div>
        )}

        {/* Active Plots */}
        <section>
          <h2 className="mb-4 flex items-center gap-2 font-serif text-xl font-semibold text-slate-100">
            <span className="h-2 w-2 rounded-full bg-yellow-400" aria-hidden="true"></span> Active Arcs
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {activePlots.map((plot, index) => <PlotCard key={plot.id} plot={plot} onClick={() => onSelectPlot(plot.id)} rovingProps={getActiveRovingProps(index)} />)}
            {activePlots.length === 0 && (
              <p className="text-sm text-slate-400 italic sm:col-span-2 xl:col-span-3">
                {plots.length === 0 ? 'No arcs yet — start your first one below.' : 'Nothing active right now — wake a dormant thread, or start a new arc below.'}
              </p>
            )}
          </div>
        </section>

        {/* Dormant & Resolved (Smaller) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <section>
            <h2 className="mb-3 flex items-center gap-2 font-serif text-lg font-semibold text-slate-300">
              <span className="h-2 w-2 rounded-full bg-slate-500" aria-hidden="true"></span> Dormant / Backburner
            </h2>
            <div className="space-y-2">
              {dormantPlots.map((plot, index) => <PlotCard key={plot.id} plot={plot} onClick={() => onSelectPlot(plot.id)} compact rovingProps={getDormantRovingProps(index)} />)}
              {dormantPlots.length === 0 && <p className="text-sm text-slate-400 italic">No dormant plots — set an arc to dormant to shelve it here.</p>}
            </div>
          </section>
          <section>
            <h2 className="mb-3 flex items-center gap-2 font-serif text-lg font-semibold text-slate-300">
              <span className="h-2 w-2 rounded-full border border-slate-400" aria-hidden="true"></span> Resolved History
            </h2>
            <div className="space-y-2">
              {resolvedPlots.map((plot, index) => <PlotCard key={plot.id} plot={plot} onClick={() => onSelectPlot(plot.id)} compact rovingProps={getResolvedRovingProps(index)} />)}
              {resolvedPlots.length === 0 && <p className="text-sm text-slate-400 italic">No resolved plots yet — finished arcs gather here.</p>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );

  return (
    <DashboardFrame
      eyebrow="Story"
      icon="Plot"
      title="Plots & Arcs"
      description="The threads pulling at your party — what each one wants, and what happens if nobody pulls back."
      createLabel="Start a plot arc"
      createDescription="Name a storyline, mystery, or long-term goal. Add its clock and next move in the editor."
      list={list}
      create={<PlotCreator onPlotCreated={onPlotCreated} />}
    />
  );
};

interface PlotCardProps {
    plot: Plot;
    onClick: () => void;
    compact?: boolean;
    rovingProps: RovingProps;
}

// Quiet status chips: the plot accent (yellow) marks what is live; the rest
// are neutral. Static literals — build-time Tailwind never sees composed names.
const PLOT_STATUS_STYLES: Record<PlotStatus, string> = {
    active: 'bg-yellow-400/10 text-yellow-200 border-yellow-400/30',
    dormant: 'bg-white/[0.04] text-slate-400 border-white/[0.08]',
    resolved: 'bg-white/[0.04] text-slate-300 border-white/[0.08]',
};

const PlotCard: React.FC<PlotCardProps> = ({ plot, onClick, compact, rovingProps }) => {
    const statusStyle = PLOT_STATUS_STYLES[plot.status] ?? PLOT_STATUS_STYLES.active;
    const descSnippet = plot.description ? plot.description.slice(0, 100) + (plot.description.length > 100 ? '…' : '') : '';
    const pct = plotCompleteness(plot);
    // Pressure (unstructured play): the countdown and the plot's own next move,
    // read through utils/plotClock like every other surface.
    const clock = normalizePlotClock(plot.clock);
    const clockExpired = isPlotClockExpired(clock);
    const ifIgnored = plot.ifIgnored?.trim();
    const linkedCount = (plot.relatedEntityIds || []).length;
    return (
        <button
            onClick={onClick}
            {...rovingProps}
            className={`card-parchment group relative flex w-full flex-col gap-2 rounded-xl border border-white/[0.07] border-l-2 border-l-yellow-400/80 p-4 text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-yellow-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${compact ? 'py-3' : ''}`}
        >
            <span className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full ${completenessColor(pct)}`} title={`${pct}% complete`} />
            <div className="flex w-full items-start justify-between gap-2 pr-4">
                <h3 className={`min-w-0 font-serif font-semibold leading-snug text-yellow-100 ${compact ? 'truncate text-[15px]' : 'text-[17px]'}`}>{plot.title}</h3>
                <span className={`mt-0.5 flex-shrink-0 rounded-full border px-2 py-0.5 text-[10px] capitalize ${statusStyle}`}>
                    {plot.status}
                </span>
            </div>
            {!compact && descSnippet && (
                <p className="text-xs leading-relaxed text-slate-400 line-clamp-2">{descSnippet}</p>
            )}
            {!compact && !descSnippet && (
                <p className="text-xs italic text-slate-500">No description yet.</p>
            )}
            {ifIgnored && (
                <p className={`text-xs italic leading-relaxed text-slate-400 ${compact ? 'line-clamp-1' : 'line-clamp-2'}`}>
                    <span className="mr-1 not-italic font-semibold text-slate-300">If ignored:</span>
                    {ifIgnored}
                </p>
            )}
            {(clock || linkedCount > 0) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
                    {clock && (
                        <span className="inline-flex items-center gap-1.5">
                            <ClockPips clock={clock} size="sm" label={plot.title} />
                            <span className="font-mono text-[10px] tabular-nums text-slate-400">{clock.filled}/{clock.segments}</span>
                            {clockExpired && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-yellow-300">Time's up</span>
                            )}
                        </span>
                    )}
                    {linkedCount > 0 && (
                        <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300">
                            {linkedCount} linked {linkedCount === 1 ? 'entity' : 'entities'}
                        </span>
                    )}
                </div>
            )}
        </button>
    );
};
