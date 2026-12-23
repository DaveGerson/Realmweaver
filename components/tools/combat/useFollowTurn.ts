/**
 * Keeps whoever is up in view: after Next Turn, and when the tracker opens mid-fight, the list scrolls so the current
 * row is at the top. It scrolls only the nearest scrolling parent (the runner's drawer, or the page's main area).
 */
import { useEffect, useRef } from 'react';
import type { Encounter } from '@/types/index';

function scrollParentOf(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement;
  while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
  return parent;
}

const prefersStill = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Scrolls so `row` sits just under `heads`, the sticky column heads. */
function bringToTop(row: HTMLElement, heads: HTMLElement | null, smooth: boolean) {
  const scroller = scrollParentOf(row);
  if (typeof scroller?.scrollTo !== 'function') return;
  const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - (heads?.offsetHeight ?? 0);
  scroller.scrollTo({ top: scroller.scrollTop + offset, behavior: smooth && !prefersStill() ? 'smooth' : 'auto' });
}

/**
 * Refs for the order's list and its column heads, and `follow`, to call as the turn moves on. Nothing scrolls while
 * the GM types, sorts or adds someone.
 */
export function useFollowTurn(encounter: Encounter) {
  const listRef = useRef<HTMLOListElement>(null);
  const headsRef = useRef<HTMLDivElement>(null);
  const due = useRef<'opening' | 'next turn' | null>(encounter.turnIndex > 0 ? 'opening' : null);
  useEffect(() => {
    const moved = due.current;
    due.current = null;
    const row = moved && listRef.current?.querySelector<HTMLElement>('[aria-current="step"]');
    if (row) bringToTop(row, headsRef.current, moved === 'next turn');
  }, [encounter]);
  return { listRef, headsRef, follow: () => { due.current = 'next turn'; } };
}
