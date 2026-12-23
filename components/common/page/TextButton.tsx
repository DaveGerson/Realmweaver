import React from 'react';
import { twMerge } from 'tailwind-merge';

interface TextButtonProps extends React.ComponentPropsWithRef<'button'> {
  /** `soft` for the many quiet actions, `ink` for the next most important, `rubric` for the page's one accent. */
  tone?: 'soft' | 'ink' | 'rubric';
  /** Underlined at rest. Every text button is underlined under the pointer. */
  underline?: boolean;
  /**
   * `xs` for an entry's own small actions ("Read aloud", "Take back"): 24px tall, 13.5px words.
   * `inline` sits in a sentence (28px tall). Both are 40px tall for a finger. The rest are 44px
   * or taller. A caller's own minimum height (`min-h-[44px]`) holds for a finger too.
   */
  size?: 'xs' | 'inline' | 'sm' | 'md' | 'lg';
}

/** Under the pointer, only while it can be pressed. */
const TONES = {
  soft: 'text-rw-soft not-disabled:not-aria-disabled:hover:text-rw-ink',
  ink: 'text-rw-ink',
  rubric: 'rw-accent',
} as const;

const SIZES = {
  xs: 'h-6 text-[0.84375rem] underline-offset-[3px]',
  inline: 'h-7 text-sm',
  sm: 'h-11 text-sm',
  md: 'h-11 text-[0.9375rem]',
  lg: 'h-[3.125rem] text-[1.0625rem] underline-offset-[5px]',
} as const;

/**
 * A caller's own minimum height (`min-h-[44px]`, `min-h-11`), with no variant before it. A finger's
 * 40px comes later in the stylesheet than any plain class, so it would undercut that minimum on a
 * touch screen: a caller that sets one owns the finger's height too.
 */
const OWN_MIN_HEIGHT = /(?:^|\s)min-h-/;

/**
 * Not now (`disabled`, or `aria-disabled="true"` for one that stays in the tab order): soft
 * ink, which is 5.9:1 or better on the page in every colour set (8:1 or better under "more
 * contrast"), never faded. Since a quiet action is already soft ink, it is told apart by more
 * than colour: its words go italic, it loses its underline, and the pointer says it cannot be
 * pressed. In a forced palette (a Windows contrast theme) it takes the palette's own colour
 * for what cannot be used.
 */
const NOT_NOW =
  'disabled:cursor-not-allowed disabled:italic disabled:text-rw-soft disabled:no-underline ' +
  'aria-disabled:cursor-not-allowed aria-disabled:italic aria-disabled:text-rw-soft aria-disabled:no-underline ' +
  'forced-colors:disabled:text-[GrayText] forced-colors:aria-disabled:text-[GrayText] ' +
  // Never faded, whatever a caller adds.
  'disabled:opacity-100 aria-disabled:opacity-100';

/**
 * The page's plain text button: words, no box and no icon. Every action on a page that is
 * not its one `FilledButton` is one of these. With `aria-disabled="true"` it stays in the tab
 * order and cannot be pressed.
 */
export const TextButton: React.FC<TextButtonProps> = ({
  tone = 'soft',
  underline = false,
  size = 'sm',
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
        'inline-flex flex-none items-center whitespace-nowrap font-normal not-italic underline-offset-4',
        // The colour of the words only: the focus ring must show at once, not fade in.
        'transition-[color] duration-150 not-disabled:not-aria-disabled:hover:underline',
        // 40px for a finger, unless the caller has set its own minimum (see OWN_MIN_HEIGHT).
        !OWN_MIN_HEIGHT.test(className ?? '') && 'pointer-coarse:min-h-10',
        TONES[tone],
        SIZES[size],
        underline && 'underline',
        // A caller's classes place it and may extend it; the "not now" look comes after them, so
        // no caller can fade it or colour it below 4.5:1.
        className,
        NOT_NOW
      )}
    >
      {children}
    </button>
  );
};
