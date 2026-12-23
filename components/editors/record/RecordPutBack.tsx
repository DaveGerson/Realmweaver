/**
 * RecordPutBack: the way back after a line of a record's page has been changed.
 *
 * How to use it. Put one `RecordPutBackScope` around a record's page, keyed by the record:
 *
 *   <RecordPutBackScope resetOn={npc.id}>…the page…</RecordPutBackScope>
 *
 * A line built on `RecordLine` then offers its way back by itself: give the line a `putBack`
 * that says, when the line closes, how to restore what it held when it opened (or nothing, when
 * nothing changed). `RecordFoot` shows the way back for a line that is no longer on the page (a
 * row emptied and so taken away).
 *
 * What it does. Closing a line never throws away what was typed, whichever way it closes (Escape
 * included). After a line has changed, a quiet "Put it back" stands beside it; pressed, it puts
 * back the words from before that change. Only the latest change can be put back: the next
 * change anywhere on the page, opening that line again, or showing another record takes the
 * offer away. Opening another line and leaving it unchanged is no change, so the offer stays:
 * a GM who looks at a line before deciding still has the way back. Without a scope (a line on
 * its own) each line keeps its own offer.
 */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { TextButton } from '@/components/common/page';
import { INLINE_ACTION } from './recordStyles';

/** The one change the page can put back now. */
export interface PutBackOffer {
  /** The line that changed (`RecordLine`'s own id), or the list a removed row came from. */
  key: string;
  /** What the line is, in the page's words ("How they sound"). */
  label: string;
  /** Put back what the line held before the change. */
  restore: () => void;
  /** The line is no longer on the page (a row emptied and taken away): the foot offers the way back. */
  inFoot?: boolean;
}

interface PutBackScope {
  offer: PutBackOffer | null;
  /** A line changed: this is now the change the page can put back. */
  make: (offer: PutBackOffer) => void;
  /** Take the offer away, if it is still this line's (`key`), or whatever it is (no key). */
  withdraw: (key?: string) => void;
}

const PutBackContext = createContext<PutBackScope | null>(null);

/** The page's put-back, when there is a scope around it. */
export const usePutBackScope = () => useContext(PutBackContext);

export const RecordPutBackScope: React.FC<{ resetOn: unknown; children: React.ReactNode }> = ({ resetOn, children }) => {
  const [offer, setOffer] = useState<PutBackOffer | null>(null);
  // Another record on the same mounted page: nothing of the last one can be put back here.
  const [shownFor, setShownFor] = useState(resetOn);
  if (shownFor !== resetOn) {
    setShownFor(resetOn);
    setOffer(null);
  }
  const make = useCallback((next: PutBackOffer) => setOffer(next), []);
  const withdraw = useCallback((key?: string) => setOffer((was) => (was && (key === undefined || was.key === key) ? null : was)), []);
  const value = useMemo(() => ({ offer, make, withdraw }), [offer, make, withdraw]);
  return <PutBackContext.Provider value={value}>{children}</PutBackContext.Provider>;
};

/** Two values the same as stored data (a list of names, a voice): compared by their JSON. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  } catch {
    return false;
  }
}

/**
 * The quiet "Put it back" under a changed line. `RecordLine` sets it on the line's lower edge,
 * where its "Change" sits, so it takes no room and nothing on the page moves when it comes or
 * goes. Its words are drawn by CSS (`data-words`), so the line still reads, and copies, as its
 * own words alone; its name, "Put it back: <line>", is its `aria-label`.
 */
export const PutBackButton: React.FC<{ label: string; onPress: () => void; className?: string }> = ({ label, onPress, className }) => (
  <TextButton
    size="inline"
    underline
    data-put-back={label}
    data-words="Put it back"
    aria-label={`Put it back: ${label}`}
    className={twMerge(
      INLINE_ACTION,
      'pointer-events-auto h-[18px] px-2 text-[0.8125rem] leading-[18px] after:content-[attr(data-words)]',
      className,
    )}
    onClick={onPress}
  />
);
