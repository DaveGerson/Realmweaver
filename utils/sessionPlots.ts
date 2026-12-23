/**
 * The plots a session is about, for the live cockpit and the end-of-session review, and what its record says of each.
 * Open it when the two list different plots, a plot marked at the table is missing from the review, or a screen says a
 * plot moved when nobody marked it.
 */

import type { Plot, PlotSessionStatus, SessionLog } from '@/types/index';

type SessionPlots = Partial<Pick<SessionLog, 'relatedPlotIds' | 'plotProgressions'>>;

/** How the GM marked a plot in a session, or `linked`: the session was about it, and nobody said how it went. */
export type PlotMark = PlotSessionStatus | 'linked';

const MARKS: ReadonlySet<string> = new Set<PlotSessionStatus>(['advanced', 'stalled', 'unchanged']);

/** What a session's record says of a plot, or nothing. A link alone never says that the plot moved. */
export function plotMark(session: SessionPlots, plotId: string): PlotMark | null {
  const marks = session.plotProgressions ?? {};
  if (Object.hasOwn(marks, plotId) && MARKS.has(marks[plotId])) return marks[plotId];
  return session.relatedPlotIds?.includes(plotId) ? 'linked' : null;
}

/** The plots the session was prepped around that still exist. */
export function linkedPlotIds(session: SessionPlots, plots: readonly Plot[] = []): string[] {
  return (session.relatedPlotIds ?? []).filter(id => plots.some(plot => plot.id === id));
}

/**
 * The linked plots, or every active one when the session linked none (a "Just start playing" session never does),
 * and any plot marked at the table, whatever its status is now.
 */
export function sessionPlotIds(session: SessionPlots, plots: readonly Plot[] = []): string[] {
  const linked = linkedPlotIds(session, plots);
  const marks = session.plotProgressions ?? {};
  const marked = plots.filter(plot => (marks[plot.id] ?? 'unchanged') !== 'unchanged').map(plot => plot.id);
  const base = linked.length > 0 ? linked : plots.filter(plot => plot.status === 'active').map(plot => plot.id);
  return [...new Set([...base, ...marked])];
}
