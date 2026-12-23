import React from 'react';
import { twMerge } from 'tailwind-merge';
import { crestInitial } from '../CampaignCrest';

interface InitialProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'children' | 'aria-hidden'> {
  /** Whose initial: the first letter worth showing is taken from the name ("The Gull Quay" gives G). */
  name: string;
  /** The letter itself, when the name's first letter is not the one to show. */
  letter?: string;
  /** 52px beside a name, 36px in a list of who is here, 30px in one line on a phone. */
  size?: 'sm' | 'md' | 'lg';
  /** `rubric` marks the reader's own character; `ink` a cast entry; `soft` everyone else present. */
  tone?: 'ink' | 'soft' | 'rubric';
}

const SIZES = {
  sm: 'min-w-[1.125rem] text-[1.125rem]',
  md: 'min-w-[1.375rem] text-[1.25rem]',
  lg: 'min-w-[1.875rem] text-[1.75rem]',
} as const;

const TONES = {
  ink: 'text-rw-ink',
  soft: 'text-rw-soft',
  rubric: 'text-rw-rubric',
} as const;

/**
 * A typographic book initial: decoration beside a name (hidden from a screen reader),
 * rendered as clean serif display type without a hollow placeholder circle.
 */
export const Initial: React.FC<InitialProps> = ({ name, letter, size = 'lg', tone = 'ink', className, ...props }) => (
  <span
    {...props}
    aria-hidden="true"
    className={twMerge(
      'inline-flex flex-none items-baseline justify-start font-display font-semibold leading-none',
      SIZES[size],
      TONES[tone],
      className
    )}
  >
    {letter ?? crestInitial(name)}
  </span>
);
