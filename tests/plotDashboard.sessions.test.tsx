// @vitest-environment jsdom
/**
 * The "Outside a session" log is never a session.
 *
 * A "Party learned this" tap made while no session is live lands in one undated log whose status
 * is `'outside-session'`. The Plots page filters it out once and hands the same list to its header
 * count and to the Plot Timeline. Otherwise the undated log sorts last (PlotTimeline's
 * `sortedSessions`) as an "S3 Outside a session" column, takes every resolved plot's mark (the
 * timeline puts it on the last column) and joins the dormancy window.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Plot, SessionLog } from '../types/index';
import { WAIT } from './helpers/waits';

// The timeline watches its scroller for overflow; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= ResizeObserverStub;

const { PlotDashboard } = await import('../components/dashboards/PlotDashboard');

afterEach(cleanup);

const log = (id: string, title: string, status: SessionLog['status'], sessionDate: string): SessionLog => ({
  id,
  title,
  status,
  sessionDate,
  plannedSceneIds: [],
  prepNotes: '',
  relatedPlotIds: [],
  runningNotes: '',
  structuredNotes: [],
  encounterLog: [],
} as unknown as SessionLog);

const plots = [
  { id: 'plot-1', title: 'The Drowned Heir', description: 'A lost claimant surfaces.', status: 'resolved', relatedEntityIds: [] },
] as unknown as Plot[];

const sessionLogs: SessionLog[] = [
  log('s1', 'Salt and Silence', 'completed', '2026-05-01T00:00:00.000Z'),
  log('outside', 'Outside a session', 'outside-session', ''),
  log('s2', 'The Tide Turns', 'completed', '2026-05-08T00:00:00.000Z'),
];

describe('the Plots page leaves the "Outside a session" log out', () => {
  it('counts only real sessions, and the timeline draws a column for each of them and no more', async () => {
    render(<PlotDashboard plots={plots} sessionLogs={sessionLogs} onPlotCreated={() => {}} onSelectPlot={() => {}} />);

    // The header's count: two sessions, not three.
    expect(screen.getByRole('button', { name: /Plot Timeline/ }).textContent).toContain('2 sessions');

    // The timeline (lazy) draws one header column per session, titled by the log.
    const first = await screen.findByTitle('Salt and Silence', undefined, WAIT);
    const header = first.parentElement as HTMLElement;
    const columns = within(header).getAllByRole('button');
    expect(columns.map(c => c.getAttribute('title'))).toEqual(['Salt and Silence', 'The Tide Turns']);
    expect(screen.queryByTitle('Outside a session')).toBeNull();
  });

  it('keeps a resolved plot’s mark on the last real session', async () => {
    render(<PlotDashboard plots={plots} sessionLogs={sessionLogs} onPlotCreated={() => {}} onSelectPlot={() => {}} />);
    const resolved = await screen.findByRole('button', { name: 'The Tide Turns: Resolved' }, WAIT);
    expect(resolved).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Outside a session:/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Salt and Silence: Not mentioned' })).toBeTruthy();
  });

  it('with only the "Outside a session" log, says there are no sessions yet', async () => {
    render(
      <PlotDashboard
        plots={plots}
        sessionLogs={[log('outside', 'Outside a session', 'outside-session', '')]}
        onPlotCreated={() => {}}
        onSelectPlot={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: /Plot Timeline/ }).textContent).toContain('0 sessions');
    expect(await screen.findByText(/No session logs yet/, undefined, WAIT)).toBeTruthy();
  });
});
