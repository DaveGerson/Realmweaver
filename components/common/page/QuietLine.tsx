import React from 'react';
import { twMerge } from 'tailwind-merge';

interface QuietLineProps {
  /** What happened, in a few words ("Replies set to long."). */
  children: React.ReactNode;
  /** Its way back or on: one `TextButton` with `size="inline"` and `underline`. */
  action?: React.ReactNode;
  className?: string;
}

/**
 * A quiet italic line with its inline action: what a command or a setting change leaves in
 * the story, in place of a boxed card or a toast that stays.
 */
export const QuietLine: React.FC<QuietLineProps> = ({ children, action, className }) => (
  <p className={twMerge('rw-quiet flex flex-wrap items-center gap-x-3.5', className)}>
    <span>{children}</span>
    {action}
  </p>
);
