// @vitest-environment jsdom
/**
 * The "Outside a session" log is never a session.
 *
 * A "Party learned this" tap made while no session is live lands in one undated log whose status
 * is `'outside-session'`. The Plots page filters it out once and hands the same list to its header
 * count and to the Plot Timeline, where it would otherwise be a column of its own and join the last
 * three sessions. A session only planned is left out the same way: it has not moved a plot yet.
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
  log('s3', 'The Bell Below', 'planned', '2026-05-15'),
];

describe('the Plots page leaves out the "Outside a session" log and what is only planned', () => {
  it('counts only played sessions, and the timeline draws a column for each of them and no more', async () => {
    render(<PlotDashboard plots={plots} sessionLogs={sessionLogs} onPlotCreated={() => {}} onSelectPlot={() => {}} />);

    // The header's count: two sessions, not four.
    expect(screen.getByRole('button', { name: /Plot Timeline/ }).textContent).toContain('2 sessions');

    // The timeline (lazy) draws one header column per session, titled by the log.
    const first = await screen.findByTitle('Salt and Silence', undefined, WAIT);
    const header = first.parentElement as HTMLElement;
    const columns = within(header).getAllByRole('button');
    expect(columns.map(c => c.getAttribute('title'))).toEqual(['Salt and Silence', 'The Tide Turns']);
    expect(screen.queryByTitle('Outside a session')).toBeNull();
  });

  it('puts them oldest first, whatever order the campaign keeps', async () => {
    render(<PlotDashboard plots={plots} sessionLogs={[...sessionLogs].reverse()} onPlotCreated={() => {}} onSelectPlot={() => {}} />);
    const cells = await screen.findAllByRole('button', { name: /: Not mentioned$/ }, WAIT);
    expect(cells.map(cell => cell.getAttribute('aria-label'))).toEqual(['Salt and Silence: Not mentioned', 'The Tide Turns: Not mentioned']);
  });

  it('with nothing played, says so', async () => {
    render(
      <PlotDashboard
        plots={plots}
        sessionLogs={sessionLogs.filter(session => session.status !== 'completed')}
        onPlotCreated={() => {}}
        onSelectPlot={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: /Plot Timeline/ }).textContent).toContain('0 sessions');
    expect(await screen.findByText(/No session played yet/, undefined, WAIT)).toBeTruthy();
  });
});
