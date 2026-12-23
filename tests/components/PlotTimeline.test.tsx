// @vitest-environment jsdom
/**
 * The Plot Timeline draws what the GM recorded and nothing else: a mark where one was made, a small dot where a session
 * was only linked to the plot, and an ending beside the plot's name, since no session says when it was. What a session
 * says of a plot is `plotMark` (`tests/sessionFacts.test.ts`).
 */
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Plot, SessionLog } from '@/types/index';
import { PlotTimeline } from '@/components/visualizers/PlotTimeline';

beforeAll(() => {
  // jsdom has no ResizeObserver, and lays nothing out: every width is 0 until a test names one.
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const plot = (id: string, title: string, status: Plot['status'] = 'active'): Plot =>
  ({ id, title, status, description: '', relatedEntityIds: ['ilsa'] });

const played = (id: string, title: string, fields: Partial<SessionLog> = {}) =>
  ({ id, title, status: 'completed', relatedPlotIds: [], ...fields }) as unknown as SessionLog;

const lamp = plot('lamp', 'The Dark Lamp');

describe('a session on the Plot Timeline', () => {
  it('that was only linked to a plot is not said to have moved it', () => {
    render(<PlotTimeline plots={[lamp]} sessionLogs={[played('s1', 'Session 1', { relatedPlotIds: ['lamp'] })]} />);
    expect(screen.getByRole('button', { name: 'Session 1: In play, not marked' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Session 1: Advanced/ })).toBeNull();
  });

  it('shows the mark the GM made', () => {
    const sessions = [
      played('s1', 'Session 1', { relatedPlotIds: ['lamp'], plotProgressions: { lamp: 'stalled' } }),
      played('s2', 'Session 2', { plotProgressions: { lamp: 'advanced' } }),
      played('s3', 'Session 3'),
    ];
    render(<PlotTimeline plots={[lamp]} sessionLogs={sessions} />);
    for (const name of ['Session 1: Stalled', 'Session 2: Advanced', 'Session 3: Not mentioned']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });
});

describe('a plot that is over', () => {
  it('says so beside its name, and in no session', () => {
    const plots = [plot('crown', 'The Lost Crown', 'resolved'), lamp];
    render(<PlotTimeline plots={plots} sessionLogs={[played('s1', 'Session 1', { plotProgressions: { crown: 'stalled' } })]} />);
    expect(screen.getByRole('button', { name: /^The Lost Crown.*resolved/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'The Dark Lamp' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Session 1: Stalled' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Session 1: Resolved/ })).toBeNull();
  });
});

describe('the note that a plot has not moved', () => {
  const note = () => screen.queryByRole('button', { name: /^The Dark Lamp hasn.t moved/ });
  const three = (...marks: Partial<SessionLog>[]) =>
    render(<PlotTimeline plots={[lamp]} sessionLogs={marks.map((fields, i) => played(`s${i}`, `Session ${i + 1}`, fields))} />);

  it('goes by the marks of the last three sessions', () => {
    three({ plotProgressions: { lamp: 'advanced' } }, { plotProgressions: { lamp: 'stalled' } }, { plotProgressions: { lamp: 'unchanged' } }, {});
    expect(note()).toBeTruthy();
  });

  it.each([
    ['nobody marked it', [{}, {}, {}]],
    ['a session was linked to it and nobody said how it went', [{ plotProgressions: { lamp: 'stalled' as const } }, { relatedPlotIds: ['lamp'] }, {}]],
    ['it moved in one of them', [{ plotProgressions: { lamp: 'advanced' as const } }, { plotProgressions: { lamp: 'stalled' as const } }, {}]],
    ['only two were played', [{ plotProgressions: { lamp: 'stalled' as const } }, {}]],
  ])('is not there when %s', (_why, marks) => {
    three(...marks);
    expect(note()).toBeNull();
  });
});

describe('more sessions than fit', () => {
  it('open at the newest one, and again when the columns change width', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    const { container } = render(<PlotTimeline plots={[lamp]} sessionLogs={[played('s1', 'Session 1'), played('s2', 'Session 2')]} />);
    const scroller = container.querySelector('.overflow-x-auto')!;
    expect(scroller.scrollLeft).toBe(1000);

    scroller.scrollLeft = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Compact' }));
    expect(scroller.scrollLeft).toBe(1000);
  });
});
