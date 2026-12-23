import React from 'react';
import { twMerge } from 'tailwind-merge';

interface FilledButtonProps extends React.ComponentPropsWithRef<'button'> {
  /** `sm` on a phone (44px), `md` on a page (46px), `lg` on a title page (50px). */
  size?: 'sm' | 'md' | 'lg';
}

const SIZES = {
  sm: 'h-11 px-5 text-[0.9375rem]',
  md: 'h-[2.875rem] px-[1.625rem] text-base',
  lg: 'h-[3.125rem] px-7 text-[1.0625rem]',
} as const;

/**
 * Not now (`disabled`, or `aria-disabled="true"` for one that stays in the tab order): the
 * fill goes and the button is an outline on the page, its words in soft ink. The shape says it
 * as well as the colour (filled against hollow), and the words are read on the page itself,
 * where soft ink is 5.9:1 or better in every colour set and 8:1 or better under "more
 * contrast" (tests/pageMoods.test.ts).
 */
const NOT_NOW =
  'disabled:cursor-not-allowed disabled:border disabled:border-rw-soft disabled:bg-transparent disabled:text-rw-soft disabled:ring-0 ' +
  'aria-disabled:cursor-not-allowed aria-disabled:border aria-disabled:border-rw-soft aria-disabled:bg-transparent aria-disabled:text-rw-soft aria-disabled:ring-0 ' +
  // A forced palette (a Windows contrast theme): the palette's own colour for what cannot be used.
  'forced-colors:disabled:border-[GrayText] forced-colors:disabled:text-[GrayText] ' +
  'forced-colors:aria-disabled:border-[GrayText] forced-colors:aria-disabled:text-[GrayText] ' +
  // Never faded, whatever a caller adds.
  'disabled:opacity-100 aria-disabled:opacity-100';

/**
 * The page's one filled button: ink on the page, the page's colour for its words. A page
 * has at most one, for the action the reader most likely wants next; everything else is a
 * `TextButton`. With `aria-disabled="true"` it stays in the tab order and cannot be pressed.
 */
export const FilledButton: React.FC<FilledButtonProps> = ({
  size = 'md',
  type = 'button',
  className,
  children,
  onClick,
  ...props
}) => {
  const blocked = props['aria-disabled'] === true || props['aria-disabled'] === 'true';
  return (
    <button
      {...props}
      type={type}
      onClick={
        blocked
          ? (event) => {
              // Not now: nothing happens, here or in anything round it (a menu that would close).
              event.preventDefault();
              event.stopPropagation();
            }
          : onClick
      }
      className={twMerge(
        'inline-flex flex-none select-none items-center justify-center whitespace-nowrap rounded-xl font-medium tracking-[0.01em]',
        'bg-rw-ink text-rw-paper ring-1 ring-inset ring-rw-paper/20 transition-[transform,opacity] duration-150 ease-out not-disabled:not-aria-disabled:hover:opacity-92 not-disabled:not-aria-disabled:active:scale-[0.985]',
        // A forced palette (a Windows contrast theme) repaints the fill as the page's: an edge keeps it a button.
        'forced-colors:border',
        SIZES[size],
        // A caller's classes place it and may extend it; the "not now" look comes after them.
        className,
        NOT_NOW
      )}
    >
      {children}
    </button>
  );
};
