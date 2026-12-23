// @vitest-environment jsdom
/**
 * LoadingState — the one look for a wait. What a person waiting needs from it: the words say what is
 * loading from the first frame (a screen reader hears them once, through one polite status), a long wait
 * says so without dropping those words, and a way out stays beside them.
 */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadingState } from '@/components/common/LoadingState';

describe('LoadingState', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('says what is loading at once, in one polite status, with the mark hidden from a screen reader', () => {
    render(<LoadingState label="Opening your notebook…" />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Opening your notebook…');
    expect(status.querySelector('svg')?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('adds a slow line once the wait runs long, keeping the words', () => {
    render(<LoadingState label="Setting the table…" slowAfterMs={2000} slowHint="Still here: the host is busy." />);
    act(() => vi.advanceTimersByTime(1999));
    expect(screen.queryByText('Still here: the host is busy.')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('Setting the table…');
    expect(status.textContent).toContain('Still here: the host is busy.');
  });

  it('never says it is slow when the caller has its own stuck state', () => {
    render(<LoadingState label="Checking the AI DM host…" slowAfterMs={null} slowHint="Slow." />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByText('Slow.')).toBeNull();
  });

  it('keeps a way out beside the words, inside the status', () => {
    const cancel = vi.fn();
    render(<LoadingState size="inline" label="Opening Hollowmere…" action={<button type="button" onClick={cancel}>Cancel</button>} />);
    const button = screen.getByRole('button', { name: 'Cancel' });
    expect(screen.getByRole('status').contains(button)).toBe(true);
    button.click();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('shows at once when it takes over from another wait, and waits its 300ms when it starts fresh', () => {
    act(() => vi.advanceTimersByTime(5_000)); // no wait from an earlier test is still fresh
    const first = render(<LoadingState size="screen" label="Loading RealmWeaver…" />);
    expect(screen.getByRole('status').hasAttribute('data-loading-reveal')).toBe(true);
    // The table's wait replaces the app's: no blank beat between them.
    first.rerender(<LoadingState key="table" size="screen" label="Setting the table…" />);
    expect(screen.getByRole('status').textContent).toBe('Setting the table…');
    expect(screen.getByRole('status').hasAttribute('data-loading-reveal')).toBe(false);
    first.unmount();
    act(() => vi.advanceTimersByTime(5_000));
    render(<LoadingState label="Opening your notebook…" />);
    expect(screen.getByRole('status').hasAttribute('data-loading-reveal')).toBe(true);
  });

  it('stops its timer when the wait ends first', () => {
    const view = render(<LoadingState label="Loading workspace…" slowAfterMs={1000} />);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
