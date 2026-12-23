/** The GM's own words outlast an AI draft: when a draft takes their place, the GM can put them back. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { ToastOptions } from '../../hooks/useToast';
import { newId } from '../../utils/newId';

/** How long something just taken away can be brought back with Undo. */
export const UNDO_MS = 10_000;

/** `next` in place of `before`: words the GM typed over that meanwhile stay, with `next` below them. */
export function inPlaceOf(before: string, current: string | null | undefined, next: string): string {
  if (!current?.trim() || current === before) return next;
  return `${current.trimEnd()}\n\n${next}`;
}

/** Undo beside a message that something was removed or ended. Words a draft replaced use `useDraftUndo`. */
export const withUndo = (undo: () => void): ToastOptions => ({ action: { label: 'Undo', onAction: undo }, durationMs: UNDO_MS });

/** The last draft in a box, and what the GM had written there; that is blank when the draft replaced nothing of theirs. */
interface Offer {
  mine: string;
  draft: string;
}

/** By box. Kept outside the components, so one can outlast its page; a reload empties it. */
const offers = new Map<string, Offer>();
const watchers = new Set<() => void>();

function setOffer(box: string, offer: Offer | null) {
  if (offer) offers.set(box, offer);
  else offers.delete(box);
  watchers.forEach((tell) => tell());
}

function watchOffers(tell: () => void) {
  watchers.add(tell);
  return () => { watchers.delete(tell); };
}

/**
 * What a draft replaced in one box, for `ReplacedWords` to offer beside it. The offer goes with the form, unless
 * `keepAs` names a box to keep it for.
 */
export function useDraftUndo(rewrite: (change: (now: string) => string) => void, keepAs?: string) {
  const [ownBox] = useState(newId);
  const box = keepAs ?? ownBox;
  const offer = useSyncExternalStore(watchOffers, () => offers.get(box));

  const withdraw = useCallback(() => setOffer(box, null), [box]);
  useEffect(() => (keepAs ? undefined : withdraw), [keepAs, withdraw]);

  /** A draft took the place of what the box held. The last draft, left as it came, is not the GM's writing. */
  function noteDraft(before: string, draft: string) {
    if (before === draft) return;
    const last = offers.get(box);
    setOffer(box, { mine: last ? inPlaceOf(last.draft, before, last.mine).trimEnd() : before, draft });
  }

  const putMineBack = offer?.mine.trim() ? () => {
    withdraw();
    rewrite((now) => inPlaceOf(offer.draft, now, offer.mine));
  } : null;

  return { noteDraft, putMineBack, withdraw };
}
