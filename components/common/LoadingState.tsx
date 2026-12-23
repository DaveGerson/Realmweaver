import React, { useEffect, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { BrandMark } from '@/components/common/BrandMark';

/** After this long a wait says it is taking longer than usual. */
export const LOADING_SLOW_AFTER_MS = 8000;
export const LOADING_SLOW_HINT = 'This is taking longer than usual.';

export type LoadingStateSize = 'screen' | 'panel' | 'inline';

/**
 * Waits on screen now, and when the last one went. A wait that takes over from another (the app's
 * "Loading RealmWeaver…" handing to "Setting the table…") shows at once: the reader has already
 * waited, and a fresh 300ms of nothing between the two reads as a blink.
 */
let waitsShown = 0;
let lastWaitEndedAt = Number.NEGATIVE_INFINITY;
const HANDOVER_MS = 500;

function continuesAWait(): boolean {
  return waitsShown > 0 || Date.now() - lastWaitEndedAt < HANDOVER_MS;
}

export interface LoadingStateProps {
  /** What is loading, in plain words ("Opening your notebook…"). Always shown, never replaced. */
  label: React.ReactNode;
  /**
   * `screen` fills its parent (the app's boot, the table opening), `panel` holds a block of space in a view
   * or dialog, `inline` is one line among other content.
   */
  size?: LoadingStateSize;
  /** When the slow line appears; `null` for a caller that has its own stuck state. */
  slowAfterMs?: number | null;
  /** The slow line's words, when the caller can say more (a hint, a way out). */
  slowHint?: React.ReactNode;
  /** A way out beside the words, e.g. a Cancel `<Button>`. */
  action?: React.ReactNode;
  /**
   * Fade in only after 300ms (default), so a fast load shows nothing. Off for a caller that already waits
   * before showing it, and on its own when this wait takes over from another (no blink between them).
   */
  reveal?: boolean;
  /** `page` on the illustrated page: its own ink. */
  look?: 'form' | 'page';
  className?: string;
}

const FRAME: Record<LoadingStateSize, string> = {
  screen: 'min-h-0 w-full flex-1 flex-col justify-center gap-5 px-6 py-12 text-center',
  panel: 'min-h-48 w-full flex-col justify-center gap-3 px-4 py-12 text-center',
  inline: 'flex-wrap items-center gap-x-3 gap-y-1.5 py-1',
};

const LABEL: Record<LoadingStateSize, string> = {
  screen: 'font-display text-2xl text-slate-100',
  panel: 'font-serif text-[15px] italic text-slate-300',
  inline: 'text-sm text-slate-300',
};

/** The words and the slow line, on the laptop's ink and on the illustrated page (static map). */
const wordsFor = (look: 'form' | 'page', size: LoadingStateSize) => (look === 'page'
  ? { label: 'rw-label', slow: 'rw-label' }
  : { label: LABEL[size], slow: 'text-sm text-slate-400' });

const MARK: Record<LoadingStateSize, { size: number; detail: 'full' | 'simple' }> = {
  screen: { size: 56, detail: 'full' },
  panel: { size: 28, detail: 'simple' },
  inline: { size: 18, detail: 'simple' },
};

/**
 * The one look for a wait: the pulsing d20 mark, what is loading, and — when it runs long — a plain line
 * saying so. The words are in the page from the first frame (a screen reader and a test read them at
 * once); only the eye waits the first 300ms. Reduced motion stills the mark (the app-wide rule).
 */
export const LoadingState: React.FC<LoadingStateProps> = ({
  label,
  size = 'panel',
  slowAfterMs = LOADING_SLOW_AFTER_MS,
  slowHint = LOADING_SLOW_HINT,
  action,
  reveal = true,
  look = 'form',
  className,
}) => {
  const [slow, setSlow] = useState(false);
  // Decided once, as the wait first draws (the wait it takes over from is still mounted then).
  const [continues] = useState(continuesAWait);

  useEffect(() => {
    waitsShown += 1;
    return () => {
      waitsShown -= 1;
      lastWaitEndedAt = Date.now();
    };
  }, []);

  useEffect(() => {
    if (slowAfterMs === null) return;
    const timer = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(timer);
  }, [slowAfterMs]);

  const mark = MARK[size];
  const inline = size === 'inline';
  const words = wordsFor(look, size);
  const slowLine = slow ? (
    <span className={twMerge('block', words.slow, inline && 'basis-full pl-[30px]')} data-loading-slow>
      {slowHint}
    </span>
  ) : null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-loading-state={size}
      data-loading-reveal={reveal && !continues ? '' : undefined}
      className={twMerge('flex items-center', FRAME[size], reveal && !continues && 'animate-loading-reveal', className)}
    >
      <span className="flex-shrink-0 animate-ember" aria-hidden="true">
        <BrandMark size={mark.size} detail={mark.detail} />
      </span>
      {inline ? (
        <>
          <span className={words.label}>{label}</span>
          {action}
          {slowLine}
        </>
      ) : (
        <>
          <span className={twMerge('block max-w-prose', words.label)}>{label}</span>
          {slowLine}
          {action && <span className="flex flex-wrap justify-center gap-2">{action}</span>}
        </>
      )}
    </div>
  );
};
