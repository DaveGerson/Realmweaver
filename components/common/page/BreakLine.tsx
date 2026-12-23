import React from 'react';
import { twMerge } from 'tailwind-merge';

interface BreakLineProps {
  /**
   * The words of the break: a round ("Round one"), or the name of the place a new scene opens
   * in ("The Gull Quay"). Shown, and spoken as the separator's name.
   */
  label: string;
  className?: string;
}

/**
 * A hairline that keeps some length however long the words are. It is a border, not a ground:
 * a forced palette (a Windows contrast theme) repaints every ground as the page's, and keeps a
 * border, in its own text colour.
 */
const RULE = 'min-w-6 flex-1 border-t border-rw-rule';

/**
 * A break in the story: a few italic words centred between two hairlines. For a new round
 * or a change of scene, which names its place, in place of a boxed banner. The rules stay
 * plain: no ornament. A long name wraps between them.
 */
export const BreakLine: React.FC<BreakLineProps> = ({ label, className }) => (
  <div role="separator" aria-label={label} className={twMerge('flex items-center gap-[1.125rem] py-1', className)}>
    <span aria-hidden="true" className={RULE} />
    <span className="min-w-0 text-center font-display text-[1.4375rem] italic leading-tight text-balance text-rw-rubric">
      {label}
    </span>
    <span aria-hidden="true" className={RULE} />
  </div>
);
