import React from 'react';
import { twMerge } from 'tailwind-merge';

interface DotsProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'children' | 'role' | 'aria-label'> {
  /** How many dots are filled; the rest are hollow. */
  filled: number;
  /** How many dots there are. */
  total: number;
  /** What the row says, spoken: "2 of 3 left", "2 of 6 on its clock". */
  label: string;
  /** 7px for a resource in a list, 9px for a clock beside a heading. */
  size?: 'sm' | 'md';
}

const ROW = { sm: 'gap-1', md: 'gap-[5px]' } as const;
const DOT = { sm: 'size-[7px]', md: 'size-[9px]' } as const;

/**
 * A filled dot is a ground, and a forced palette (a Windows contrast theme) repaints every
 * ground as the page's: there the dot keeps its fill, in the palette's own text colour, or
 * "2 of 3" would show as three rings. A hollow dot is a border, which a forced palette keeps.
 */
const FILLED = 'bg-rw-ink forced-color-adjust-none forced-colors:bg-[CanvasText]';
const HOLLOW = 'border border-rw-ink';

const count = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** More dots than this are not read at a glance: the count is written in figures. */
const MOST_DOTS = 12;

/**
 * A row of dots, filled and hollow: a small count the reader takes in at a glance (uses
 * left of a resource, a plot's clock). Past a dozen it is written as figures ("14 of 20").
 * Either way a screen reader hears the label, not the dots. Any other attribute is passed
 * on to the row: `aria-hidden` where the words beside it already say the count.
 */
export const Dots: React.FC<DotsProps> = ({ filled, total, label, size = 'sm', className, ...props }) => {
  const all = count(total);
  const inked = Math.min(count(filled), all);
  if (all > MOST_DOTS) {
    return (
      <span {...props} role="img" aria-label={label} className={twMerge('inline-flex flex-none items-center text-rw-ink', className)}>
        {inked} of {all}
      </span>
    );
  }
  return (
    <span {...props} role="img" aria-label={label} className={twMerge('inline-flex flex-none items-center', ROW[size], className)}>
      {Array.from({ length: all }, (_, i) => (
        <span
          key={i}
          data-dot={i < inked ? 'filled' : 'hollow'}
          className={twMerge('rounded-xs', DOT[size], i < inked ? FILLED : HOLLOW)}
        />
      ))}
    </span>
  );
};
