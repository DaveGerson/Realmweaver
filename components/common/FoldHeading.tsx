import React from 'react';
import { twMerge } from 'tailwind-merge';
import { Icons } from './Icons';

interface FoldHeadingProps {
  open: boolean;
  onToggle: () => void;
  /** The heading's words, after its icon when it has one. */
  children: React.ReactNode;
  /** A count, or a few words on what a press does, before the arrow. */
  aside?: React.ReactNode;
  /** The id of what it folds. */
  controls?: string;
  level?: 'h2' | 'h3';
  className?: string;
}

/** A section's heading that folds it: the whole line is the button, and the arrow at its far end turns over when open. */
export const FoldHeading: React.FC<FoldHeadingProps> = ({ open, onToggle, children, aside, controls, level: Heading = 'h3', className }) => (
  <Heading>
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      className={twMerge(
        'flex min-h-11 w-full items-center gap-1.5 rounded-lg px-1 text-left font-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400',
        'transition-colors hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70',
        className,
      )}
    >
      {children}
      <span className="ml-auto flex items-center gap-2 pl-2">
        {aside}
        <Icons.ChevronDown className={twMerge('h-4 w-4 flex-shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </span>
    </button>
  </Heading>
);
