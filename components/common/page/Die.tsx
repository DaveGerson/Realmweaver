import React from 'react';
import { twMerge } from 'tailwind-merge';

interface DieProps {
  /** The number the die shows, exactly as it was rolled. */
  rolled: number | string;
  /**
   * Which die, by its sides: a triangle for a d4, a square for a d6, a diamond for a d8, a kite
   * for a d10, a pentagon for a d12 and a hexagon for a d20. Any other die takes the hexagon.
   */
  sides?: number;
  /** `md` (42px) beside a roll's total in the margin; `sm` (26px) inside a sentence. */
  size?: 'md' | 'sm';
  className?: string;
}

/** The d20 and the d8 are the mock-ups' own drawings; the rest follow their box and their line. */
const D20 = '20,2 35.6,11 35.6,29 20,38 4.4,29 4.4,11';
const OUTLINES: Record<number, string> = {
  4: '20,4 37.5,34 2.5,34',
  6: '5,5 35,5 35,35 5,35',
  8: '20,2 36,20 20,38 4,20',
  10: '20,2 36,17 20,38 4,17',
  12: '20,2.5 37.1,14.9 30.6,35 9.4,35 2.9,14.9',
  20: D20,
};
/** Where the figure's baseline sits when the outline's middle is not the box's (a triangle's is lower, a kite's higher). */
const LOWER: Record<number, number> = { 4: 4, 10: -1.5 };

/** The smaller die is drawn with a heavier line and a larger figure, so both stay readable. */
const SIZES = {
  md: { box: 'size-[2.625rem]', stroke: '1.2', figure: '14', baseline: '25' },
  sm: { box: 'size-[1.625rem]', stroke: '1.7', figure: '17', baseline: '26' },
} as const;

/**
 * A small drawn die with the number rolled on its face, in the page's ink. It goes before a
 * roll's total (`Numeral` with `rolled`). To a screen reader it is one image: "A d20 that
 * rolled 15".
 */
export const Die: React.FC<DieProps> = ({ rolled, sides = 20, size = 'md', className }) => {
  const drawn = SIZES[size];
  return (
    <svg
      viewBox="0 0 40 40"
      role="img"
      aria-label={`A d${sides} that rolled ${rolled}`}
      className={twMerge('block flex-none', drawn.box, className)}
    >
      <polygon
        points={OUTLINES[sides] ?? D20}
        className="fill-none stroke-rw-ink"
        strokeWidth={drawn.stroke}
        strokeLinejoin="round"
      />
      <text
        x="20"
        y={Number(drawn.baseline) + (LOWER[sides] ?? 0)}
        textAnchor="middle"
        fontSize={drawn.figure}
        fontWeight="600"
        className="fill-rw-ink font-serif"
      >
        {rolled}
      </text>
    </svg>
  );
};
