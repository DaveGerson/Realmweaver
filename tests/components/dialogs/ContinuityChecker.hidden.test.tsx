// @vitest-environment jsdom
/** A finding the GM hid stays hidden the next time they prepare, in that campaign, until its problem changes. */
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContinuityChecker } from '@/components/dialogs/ContinuityChecker';
import { useContinuityCount } from '@/hooks/useContinuityCount';
import type { Campaign, SessionLog } from '@/types';
import { createDefaultPlot } from '@/utils/entityUtils';
import { campaign } from '../../helpers/records';

/** A campaign whose active plots no session moved, which is one warning a plot. */
const withPlots = (id: string, ...titles: string[]): Campaign =>
  campaign(id, { plots: titles.map((title, at) => ({ ...createDefaultPlot(), id: `p${at}`, title })) });

const saltmere = withPlots('saltmere', 'The Long Tide', 'The Rope War', 'The Lamp');

const listed = () => screen.queryAllByRole('article').map(card => ['The Long Tide', 'The Rope War', 'The Lamp', 'The Dark Lamp'].find(title => card.textContent?.includes(`"${title}"`)));

async function check(which: Campaign) {
  cleanup();
  render(<ContinuityChecker campaign={which} onClose={vi.fn()} />);
  await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
}
const hide = (at: number) => fireEvent.click(screen.getAllByRole('button', { name: 'Hide this' })[at]);

beforeEach(() => localStorage.clear());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); cleanup(); });

it('keeps a finding hidden when the checker opens again, and in that campaign only', async () => {
  await check(saltmere);
  expect(listed()).toEqual(['The Long Tide', 'The Rope War', 'The Lamp']);
  hide(1);
  await check(saltmere);
  expect(listed()).toEqual(['The Long Tide', 'The Lamp']);
  expect(screen.getByText(/1 hidden/)).toBeTruthy();
  await check({ ...saltmere, id: 'other' });
  expect(listed()).toHaveLength(3);
});

it('shows the hidden ones last, and puts one back for good', async () => {
  await check(saltmere);
  hide(0);
  const show = screen.getByRole('button', { name: 'Show them' });
  fireEvent.click(show);
  expect(listed()).toEqual(['The Rope War', 'The Lamp', 'The Long Tide']);
  const back = screen.getByRole('button', { name: /put it back/i });
  back.focus();
  fireEvent.click(back);
  expect(document.activeElement?.closest('article')?.textContent).toContain('The Long Tide');
  expect(listed()).toEqual(['The Long Tide', 'The Rope War', 'The Lamp']);
  expect(screen.queryByText(/\d hidden/)).toBeNull();
  await check(saltmere);
  expect(listed()).toHaveLength(3);
});

it('lists a hidden problem again once it changes', async () => {
  await check(saltmere);
  hide(2);
  await check(withPlots('saltmere', 'The Long Tide', 'The Rope War', 'The Dark Lamp'));
  expect(listed()).toEqual(['The Long Tide', 'The Rope War', 'The Dark Lamp']);
  await check(saltmere);
  expect(listed()).toHaveLength(3);
});

it('never calls a campaign clear while something is hidden', async () => {
  await check(withPlots('saltmere', 'The Lamp'));
  hide(0);
  expect(screen.getByText('Nothing new. 1 hidden.')).toBeTruthy();
  expect(screen.queryByText(/all clear|no issues found/i)).toBeNull();
  await check(withPlots('saltmere'));
  expect(screen.getByText(/no issues found/i)).toBeTruthy();
});

it('hands the keyboard to the next finding', async () => {
  await check(saltmere);
  hide(0);
  expect(document.activeElement?.textContent).toContain('The Rope War');
});

it('hides a finding for now on a browser that keeps nothing', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  await check(saltmere);
  hide(0);
  expect(listed()).toHaveLength(2);
});

describe('the count in the header, with the checker closed', () => {
  const session = (at: number, plotProgressions: SessionLog['plotProgressions'] = {}) =>
    ({ id: `s${at}`, title: `Session ${at}`, status: 'completed', sessionDate: `2026-0${at}-01`, relatedPlotIds: [], plotProgressions });
  const lamp = (...sessions: object[]) => ({ ...withPlots('saltmere', 'The Lamp'), sessionLogs: sessions }) as Campaign;
  const quiet = lamp(session(1));

  /** Shows the count for a campaign, and lets the check run after each change to it. */
  function count(first: Campaign) {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ which }) => useContinuityCount(which, false), { initialProps: { which: first } });
    const settle = () => act(() => vi.advanceTimersByTime(60_000));
    settle();
    return { result, change: rerender, become: (which: Campaign) => { rerender({ which }); settle(); return result.current; } };
  }

  it('warns again of a problem that was solved and came back', async () => {
    await check(quiet);
    hide(0);
    cleanup();
    const { result, become } = count(quiet);
    expect(result.current).toBe(0);
    expect(become(lamp(session(1), session(2, { p0: 'advanced' })))).toBe(0);
    expect(become(lamp(session(1), session(2, { p0: 'advanced' }), session(3), session(4), session(5)))).toBe(1);
  });

  it('keeps the rest hidden, and writes only when there is something to forget', async () => {
    const two = withPlots('saltmere', 'The Lamp', 'The Rope War');
    await check(two);
    hide(1);
    hide(0);
    cleanup();
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const { result, change, become } = count(two);
    for (let key = 0; key < 20; key += 1) change({ which: { ...two, setting: `A harbour${key}` } });
    expect(become({ ...two, setting: 'A harbour.' })).toBe(0);
    expect(write).not.toHaveBeenCalled();

    const solved = { ...two, plots: two.plots.map(plot => plot.id === 'p0' ? { ...plot, status: 'resolved' as const } : plot) };
    become(solved);
    become({ ...solved, setting: 'A quiet harbour.' });
    expect(write).toHaveBeenCalledTimes(1);
    expect(become(two)).toBe(1);
    expect(result.current).toBe(1);
  });
});
