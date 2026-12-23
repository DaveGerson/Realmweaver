/**
 * The plots a session is about, for the live cockpit and the end-of-session review. Open it when the two list
 * different plots, or a plot marked at the table is missing from the review.
 *
 */

import type { Plot, SessionLog } from '@/types/index';

type SessionPlots = Partial<Pick<SessionLog, 'relatedPlotIds' | 'plotProgressions'>>;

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
