import React from 'react';
import { twMerge } from 'tailwind-merge';
import { Die } from './Die';

interface NumeralProps {
  /** The number, exactly as the engine gives it. */
  value: number | string;
  /** What the number is ("of 54 hit points", "to hit"). */
  caption: React.ReactNode;
  /** How it was made ("plus 6"). With the die, a roll always says what was rolled and what was added. */
  detail?: React.ReactNode;
  /**
   * `stacked`: the caption under the numeral (a character's state). `beside`: to its right (a
   * roll in the margin). `sentence`: one small sentence, for a roll on a page with no margin.
   */
  layout?: 'stacked' | 'beside' | 'sentence';
  /** For a roll: what the die showed. Draws the die before the total. */
  rolled?: number | string;
  /** For a roll: which die (20 unless said). */
  sides?: number;
  /**
   * For a roll, with `beside`: one sentence of what the roll did, under the numbers. The
   * place is kept for it; nothing fills it yet.
   */
  action?: React.ReactNode;
  className?: string;
}

/**
 * A large numeral with its caption: a number the reader looks for, set in the display face
 * with lining figures, with plain words saying what it is. A roll adds the die it came from.
 */
export const Numeral: React.FC<NumeralProps> = ({
  value,
  caption,
  detail,
  layout = 'stacked',
  rolled,
  sides,
  action,
  className,
}) => {
  if (layout === 'sentence') {
    return (
      <span
        className={twMerge(
          'inline-flex items-center gap-1.5 whitespace-nowrap text-[0.90625rem] leading-[1.55] text-rw-soft',
          className
        )}
      >
        {rolled !== undefined && <Die rolled={rolled} sides={sides} size="sm" />}
        <span>
          <span className="font-semibold text-rw-ink">
            {value} {caption}
          </span>
          {detail && <>, {detail}</>}.
        </span>
      </span>
    );
  }
  if (layout === 'beside') {
    return (
      <div className={twMerge('flex flex-col gap-1', className)}>
        <div className="flex items-center gap-3">
          {rolled !== undefined && <Die rolled={rolled} sides={sides} />}
          <span className="rw-numeral rw-numeral-sm min-w-[2.875rem] text-rw-ink">{value}</span>
          <span className="flex flex-col text-[0.84375rem] leading-[1.45]">
            <span className="text-rw-ink">{caption}</span>
            {detail && <span className="text-rw-soft">{detail}</span>}
          </span>
        </div>
        {action && <p className="rw-note italic">{action}</p>}
      </div>
    );
  }
  return (
    <div className={twMerge('flex flex-none flex-col gap-1', className)}>
      <span className="rw-numeral text-rw-ink">{value}</span>
      <span className="rw-note">{caption}</span>
      {detail && <span className="rw-note">{detail}</span>}
    </div>
  );
};
