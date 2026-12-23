
import React, { useRef, useState, useEffect, useCallback } from 'react';
import type { Plot } from '../../types/index';
import type { SessionLog, PlotSessionStatus } from '../../types/index';
import { Icons } from '../common/Icons';

export interface PlotTimelineProps {
  plots: Plot[];
  sessionLogs: SessionLog[];
  onSelectPlot?: (plotId: string) => void;
  onSelectSession?: (sessionId: string) => void;
}

// Ordered by sessionDate ascending, so the timeline reads left-to-right chronologically.
function sortedSessions(sessionLogs: SessionLog[]): SessionLog[] {
  return [...sessionLogs].sort((a, b) => {
    if (!a.sessionDate && !b.sessionDate) return 0;
    if (!a.sessionDate) return 1;
    if (!b.sessionDate) return -1;
    return a.sessionDate.localeCompare(b.sessionDate);
  });
}

// Every row is a plot, so every row wears the plot accent (yellow, per
// ENTITY_TYPE_CONFIG) — the old rotation through emerald / violet / sky / rose
// read as locations, factions, items and sessions. The track is a hairline;
// the stretch where the plot was in play is a soft yellow bar. Static classes.
const ROW_SWATCH = 'bg-yellow-400/80';
const ROW_TRACK = 'bg-white/[0.08]';
const ROW_ACTIVE = 'bg-yellow-400/55';
const GRIDLINE_B = 'border-b border-white/[0.06]';
const GRIDLINE_R = 'border-r border-white/[0.06]';
const FOCUS_RING_INSET = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70';

// Returns the PlotSessionStatus recorded for a given plot in a given session,
// or null if the session has no record of this plot.
export function getPlotSessionStatus(
  session: SessionLog,
  plotId: string
): PlotSessionStatus | 'resolved' | null {
  // Check explicit per-plot status first
  if (session.plotProgressions && session.plotProgressions[plotId]) {
    return session.plotProgressions[plotId];
  }
  // Fall back to relatedPlotIds (treated as "advanced" if present, but without explicit status)
  if (session.relatedPlotIds?.includes(plotId)) {
    return 'advanced';
  }
  return null;
}

// PlotSessionStatus (session.plotProgressions) has no 'resolved' value of its own —
// resolution lives on the Plot itself (Plot.status). Combine the two so a plot marked
// resolved actually renders as resolved somewhere on the timeline: we surface it on the
// most recent session column, since that's the closest thing to "when" a DM would place it.
export function getEffectiveSessionStatus(
  session: SessionLog,
  plot: Plot,
  isMostRecentSession: boolean
): PlotSessionStatus | 'resolved' | null {
  if (plot.status === 'resolved' && isMostRecentSession) {
    return 'resolved';
  }
  return getPlotSessionStatus(session, plot.id);
}

interface TooltipState {
  visible: boolean;
  // Anchor element rect, used for clamped positioning
  anchorRect: DOMRect | null;
  content: string;
}

// ---- Status indicator sub-component ----
// Semantic, calm: green = the plot moved, gold = stalled, a grey ring =
// mentioned but unchanged, a faint ring = not mentioned, a green check =
// resolved. The legend below uses the same classes.
const STATUS_DOT_CLASSES = {
  none: 'inline-block w-3 h-3 rounded-full border border-slate-600 bg-slate-900',
  advanced: 'inline-block w-3.5 h-3.5 rounded-full bg-green-400',
  stalled: 'inline-block w-3.5 h-3.5 rounded-full bg-amber-400',
  unchanged: 'inline-block w-3.5 h-3.5 rounded-full border-2 border-slate-400 bg-slate-900',
} as const;
const RESOLVED_CHECK_CLASSES = 'w-3.5 h-3.5 text-green-400';

interface StatusDotProps {
  status: PlotSessionStatus | 'resolved' | null;
  label: string;
  onMouseEnter: (e: React.MouseEvent) => void;
  onMouseLeave: () => void;
}

const StatusDot: React.FC<StatusDotProps> = ({ status, label, onMouseEnter, onMouseLeave }) => {
  if (status === 'resolved') {
    return (
      <span
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        aria-label={label}
        role="img"
        className="inline-flex flex-shrink-0 items-center"
      >
        <Icons.Check className={RESOLVED_CHECK_CLASSES} aria-hidden="true" />
      </span>
    );
  }

  const dotClass =
    status === null ? STATUS_DOT_CLASSES.none
    : status === 'advanced' ? STATUS_DOT_CLASSES.advanced
    : status === 'stalled' ? STATUS_DOT_CLASSES.stalled
    : status === 'unchanged' ? STATUS_DOT_CLASSES.unchanged
    : null;
  if (!dotClass) return null;

  return (
    <span
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      aria-label={label}
      role="img"
      className={`${dotClass} flex-shrink-0`}
    />
  );
};

// ---- Dormant / dangling warnings ----
interface PlotWarning {
  plotId: string;
  plotTitle: string;
  type: 'dormant' | 'dangling';
}

function computeWarnings(plots: Plot[], sessions: SessionLog[]): PlotWarning[] {
  const warnings: PlotWarning[] = [];

  for (const plot of plots) {
    if (plot.status !== 'active') continue;

    // Dangling thread: active plot with no related entities
    if (!plot.relatedEntityIds || plot.relatedEntityIds.length === 0) {
      warnings.push({ plotId: plot.id, plotTitle: plot.title, type: 'dangling' });
    }

    // Dormant: no status change in 3+ consecutive sessions
    if (sessions.length >= 3) {
      const lastThree = sessions.slice(-3);
      const allUnchangedOrAbsent = lastThree.every(s => {
        const st = getPlotSessionStatus(s, plot.id);
        return st === null || st === 'unchanged' || st === 'stalled';
      });
      // Only flag as dormant if the plot was mentioned at least once in those 3 sessions
      const everMentioned = lastThree.some(s => getPlotSessionStatus(s, plot.id) !== null);
      if (allUnchangedOrAbsent && everMentioned) {
        if (!warnings.find(w => w.plotId === plot.id && w.type === 'dormant')) {
          warnings.push({ plotId: plot.id, plotTitle: plot.title, type: 'dormant' });
        }
      }
    }
  }

  return warnings;
}

// Compact threshold: switch to session numbers only when more than this many sessions
const COMPACT_THRESHOLD = 8;

/** Phone width (below `md`)? False without `matchMedia` (jsdom). */
function startsNarrow(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && !window.matchMedia('(min-width: 768px)').matches;
}

// ---- Viewport-clamped Tooltip ----
// Rendered via a portal-like fixed div that measures itself and then adjusts position.
interface ClampedTooltipProps {
  anchorRect: DOMRect | null;
  content: string;
  visible: boolean;
}

const ClampedTooltip: React.FC<ClampedTooltipProps> = ({ anchorRect, content, visible }) => {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    if (!visible || !anchorRect || !tooltipRef.current) {
      setPosition(null);
      return;
    }

    const el = tooltipRef.current;
    const tooltipWidth = el.offsetWidth || 160;
    const tooltipHeight = el.offsetHeight || 32;

    // Default: centered above the anchor, 8px gap
    let left = anchorRect.left + anchorRect.width / 2 - tooltipWidth / 2;
    let top = anchorRect.top - tooltipHeight - 8;

    // Clamp horizontally within viewport with 8px margins
    left = Math.max(8, Math.min(left, window.innerWidth - tooltipWidth - 8));

    // If the tooltip would clip at the top, flip it below the anchor
    const shouldFlip = top < 8;
    if (shouldFlip) {
      top = anchorRect.bottom + 8;
    }

    // Clamp vertically (bottom edge)
    top = Math.max(8, Math.min(top, window.innerHeight - tooltipHeight - 8));

    setFlipped(shouldFlip);
    setPosition({ left, top });
  }, [visible, anchorRect, content]);

  return (
    <div
      ref={tooltipRef}
      aria-hidden
      className="fixed z-50 pointer-events-none rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-center text-xs text-slate-200 shadow-float max-w-[200px] transition-opacity duration-100"
      style={{
        left: position?.left ?? -9999,
        top: position?.top ?? -9999,
        opacity: visible && position ? 1 : 0,
      }}
    >
      {content}
    </div>
  );
};

// ---- Main component ----
export const PlotTimeline: React.FC<PlotTimelineProps> = ({
  plots,
  sessionLogs,
  onSelectPlot,
  onSelectSession,
}) => {
  const sessions = sortedSessions(sessionLogs);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipState>({ visible: false, anchorRect: null, content: '' });
  const [hasOverflow, setHasOverflow] = useState(false);

  // Compact mode: show session numbers only when many sessions exist, on a
  // phone-width screen (120px title columns leave room for one session), or
  // when the user toggles it.
  const [isNarrow] = useState(startsNarrow);
  const defaultCompact = sessions.length > COMPACT_THRESHOLD || isNarrow;
  const [compactMode, setCompactMode] = useState(defaultCompact);

  // Update compactMode default when session count crosses threshold
  useEffect(() => {
    setCompactMode(sessions.length > COMPACT_THRESHOLD || isNarrow);
  }, [sessions.length, isNarrow]);

  const warnings = computeWarnings(plots, sessions);

  // Detect horizontal overflow in the session grid to show the fade gradient
  const checkOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setHasOverflow(el.scrollWidth > el.clientWidth);
  }, []);

  useEffect(() => {
    checkOverflow();
    const el = scrollRef.current;
    if (!el) return;

    const observer = new ResizeObserver(checkOverflow);
    observer.observe(el);
    // Also watch the inner child so content changes are detected
    if (el.firstElementChild) observer.observe(el.firstElementChild);

    return () => observer.disconnect();
  }, [checkOverflow, sessions.length]);

  const showTooltip = (e: React.MouseEvent, content: string) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setTooltip({ visible: true, anchorRect: rect, content });
  };

  const hideTooltip = () => setTooltip(t => ({ ...t, visible: false }));

  if (plots.length === 0) {
    return (
      <p className="py-6 text-center text-sm italic text-slate-400">
        No plots to display. Create a plot arc to see the timeline.
      </p>
    );
  }

  // Column width varies by mode:
  // - Compact: 48px (session numbers only)
  // - Expanded: flexible min 80px max 160px; we compute a target based on available space
  const COMPACT_COL_WIDTH = 48;
  const EXPANDED_COL_WIDTH = 120;
  const COL_WIDTH = compactMode ? COMPACT_COL_WIDTH : EXPANDED_COL_WIDTH;
  const ROW_HEIGHT = 40; // px per plot row
  const LABEL_WIDTH = 152; // px for fixed left label column

  // Stalled arcs each get their own actionable row. Active arcs with nothing
  // linked are gathered into ONE quiet line — a campaign of title-only plots
  // used to raise a banner per plot.
  const dormantWarnings = warnings.filter(w => w.type === 'dormant');
  const danglingWarnings = warnings.filter(w => w.type === 'dangling');

  return (
    <div className="relative select-none">
      {/* Viewport-clamped tooltip */}
      <ClampedTooltip
        anchorRect={tooltip.anchorRect}
        content={tooltip.content}
        visible={tooltip.visible}
      />

      {/* Compact/Expanded toggle — only shown when there are sessions */}
      {sessions.length > 0 && (
        <div className="flex justify-end mb-2">
          <button
            type="button"
            onClick={() => setCompactMode(v => !v)}
            className={`flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-slate-200 ${FOCUS_RING_INSET}`}
            title={compactMode ? 'Show full session titles' : 'Show compact session numbers'}
          >
            <Icons.Sliders className="w-3 h-3" aria-hidden="true" />
            {compactMode ? 'Expand' : 'Compact'}
          </button>
        </div>
      )}

      <div className="flex">
        {/* ---- Fixed left column: plot name labels ---- */}
        <div className="flex-shrink-0 z-20" style={{ width: LABEL_WIDTH }}>
          {/* Header spacer aligned with the scrolling session header */}
          <div
            className="sticky top-0 z-20 border-b border-white/[0.08] bg-slate-900"
            style={{ height: ROW_HEIGHT }}
          />
          {/* One label row per plot */}
          {plots.map(plot => (
            <button
              type="button"
              key={plot.id}
              className={`group flex w-full cursor-pointer items-center pr-3 text-left ${GRIDLINE_B} ${FOCUS_RING_INSET}`}
              style={{ height: ROW_HEIGHT }}
              onClick={() => onSelectPlot?.(plot.id)}
              title={plot.title}
            >
              {/* Plot-accent swatch */}
              <span className={`mr-2 h-5 w-1.5 flex-shrink-0 rounded-full ${ROW_SWATCH}`} aria-hidden="true" />
              <span className="truncate font-serif text-[13px] leading-tight text-slate-200 transition-colors group-hover:text-amber-200">
                {plot.title}
              </span>
            </button>
          ))}
        </div>

        {/* ---- Scrollable right section: session columns ---- */}
        <div className="relative flex-1" style={{ minWidth: 0 }}>
          <div
            ref={scrollRef}
            className="overflow-x-auto custom-scrollbar"
            style={{ minWidth: 0 }}
            onScroll={checkOverflow}
          >
            {sessions.length === 0 ? (
              <div className="flex items-center justify-center h-full px-8 py-6">
                <p className="text-xs italic text-slate-400">No session logs yet — tag this arc in a session to chart it here.</p>
              </div>
            ) : (
              <div style={{ width: Math.max(sessions.length * COL_WIDTH, 1), minWidth: '100%' }}>
                {/* Session header row */}
                <div className="sticky top-0 z-10 flex border-b border-white/[0.08] bg-slate-900" style={{ height: ROW_HEIGHT }}>
                  {sessions.map((session, si) => (
                    <button
                      type="button"
                      key={session.id}
                      className={`group flex flex-shrink-0 cursor-pointer flex-col items-center justify-center px-1 transition-colors hover:bg-white/[0.04] ${si < sessions.length - 1 ? GRIDLINE_R : ''} ${FOCUS_RING_INSET}`}
                      style={{ width: COL_WIDTH }}
                      onClick={() => onSelectSession?.(session.id)}
                      title={session.title || `Session ${si + 1}`}
                    >
                      {compactMode ? (
                        // Compact: just the session number
                        <span className="text-xs font-medium tabular-nums text-slate-400 group-hover:text-slate-200 transition-colors">
                          S{si + 1}
                        </span>
                      ) : (
                        // Expanded: number + truncated title
                        <>
                          <span className="text-[10px] tabular-nums text-slate-500 group-hover:text-slate-300 transition-colors">
                            S{si + 1}
                          </span>
                          <span className="text-xs text-slate-400 group-hover:text-slate-200 transition-colors truncate w-full text-center px-1 leading-tight">
                            {session.title || `Session ${si + 1}`}
                          </span>
                        </>
                      )}
                    </button>
                  ))}
                </div>

                {/* Plot rows */}
                {plots.map(plot => (
                  <div
                    key={plot.id}
                    role="presentation"
                    className={`relative flex transition-colors hover:bg-white/[0.02] ${GRIDLINE_B}`}
                    style={{ height: ROW_HEIGHT }}
                  >
                    {/* Hairline track spanning all columns */}
                    <div className={`pointer-events-none absolute left-0 right-0 top-1/2 h-0.5 -translate-y-1/2 ${ROW_TRACK}`} />

                    {/* Session cells */}
                    {sessions.map((session, si) => {
                      const status = getEffectiveSessionStatus(session, plot, si === sessions.length - 1);
                      const active = status !== null;

                      // Build tooltip string
                      const sessionLabel = session.title || `Session ${si + 1}`;
                      let statusLabel = 'Not mentioned';
                      if (status === 'advanced') statusLabel = 'Advanced';
                      else if (status === 'stalled') statusLabel = 'Stalled';
                      else if (status === 'unchanged') statusLabel = 'Unchanged';
                      else if (status === 'resolved') statusLabel = 'Resolved';
                      const tooltipContent = `${sessionLabel}: ${statusLabel}`;

                      return (
                        <button
                          type="button"
                          key={session.id}
                          aria-label={tooltipContent}
                          className={`relative flex flex-shrink-0 cursor-pointer items-center justify-center ${si < sessions.length - 1 ? GRIDLINE_R : ''} ${FOCUS_RING_INSET}`}
                          style={{ width: COL_WIDTH }}
                          onClick={e => { e.stopPropagation(); onSelectSession?.(session.id); }}
                        >
                          {/* The stretch of track where the plot was in play */}
                          {active && (
                            <span className={`pointer-events-none absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 ${ROW_ACTIVE}`} />
                          )}

                          {/* Status dot */}
                          <span className="relative z-10">
                            <StatusDot
                              status={status}
                              label={statusLabel}
                              onMouseEnter={e => showTooltip(e, tooltipContent)}
                              onMouseLeave={hideTooltip}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right-edge fade gradient — visible when content overflows */}
          {hasOverflow && (
            <div
              className="absolute top-0 right-0 bottom-0 w-10 pointer-events-none"
              style={{
                background: 'linear-gradient(to left, #141419, transparent)', // slate-900, the panel
              }}
            />
          )}
        </div>
      </div>

      {/* ---- Legend ---- */}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 px-1">
        {[
          { label: 'Advanced', el: <span className={STATUS_DOT_CLASSES.advanced} /> },
          { label: 'Stalled', el: <span className={STATUS_DOT_CLASSES.stalled} /> },
          { label: 'Unchanged', el: <span className={STATUS_DOT_CLASSES.unchanged} /> },
          { label: 'Not mentioned', el: <span className={STATUS_DOT_CLASSES.none} /> },
          { label: 'Resolved', el: <Icons.Check className={`${RESOLVED_CHECK_CLASSES} inline-block`} /> },
        ].map(({ label, el }) => (
          <span key={label} className="flex items-center gap-1.5 text-xs text-slate-400">
            <span aria-hidden="true" className="inline-flex">{el}</span>
            {label}
          </span>
        ))}
      </div>

      {/* ---- Health notes ---- */}
      {(dormantWarnings.length > 0 || danglingWarnings.length > 0) && (
        <div className="mt-4 space-y-2">
          {dormantWarnings.map((w, idx) => (
            <button
              type="button"
              key={`${w.plotId}-dormant-${idx}`}
              aria-label={`${w.plotTitle}: stalled or unchanged for 3+ sessions`}
              className={`flex w-full items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-left text-xs text-slate-300 transition-colors hover:border-white/[0.12] hover:bg-white/[0.04] ${FOCUS_RING_INSET}`}
              onClick={() => onSelectPlot?.(w.plotId)}
            >
              <Icons.AlertTriangle className="mt-px h-3.5 w-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-100">{w.plotTitle}</strong> has stalled or been unchanged for 3+ sessions — consider advancing it.
              </span>
            </button>
          ))}
          {danglingWarnings.length > 0 && (
            <p className="px-1 text-xs italic leading-relaxed text-slate-400">
              Not tied to any NPC, place or faction yet:{' '}
              {danglingWarnings.map((w, idx) => (
                <React.Fragment key={`${w.plotId}-dangling`}>
                  {onSelectPlot ? (
                    <button
                      type="button"
                      aria-label={`${w.plotTitle}: active with no linked entities`}
                      className="rounded not-italic text-slate-300 underline decoration-white/20 underline-offset-2 transition-colors hover:text-amber-200 hover:decoration-amber-300/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                      onClick={() => onSelectPlot(w.plotId)}
                    >
                      {w.plotTitle}
                    </button>
                  ) : (
                    <span className="not-italic text-slate-300">{w.plotTitle}</span>
                  )}
                  {idx < danglingWarnings.length - 1 ? ', ' : '.'}
                </React.Fragment>
              ))}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
