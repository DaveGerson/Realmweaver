import React, { useEffect, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { StatBlock5e } from '../../../types/StatBlock5e';
import { formatChallengeRating, parseChallengeRating, xpForChallengeRating } from '../../../utils/encounterDifficulty';
import { inputBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';
import { useValueBefore } from './useValueBefore';

/** An edit of the challenge rating, blank for none. The XP follows it, unless the block states an XP of its own. */
export function ratingEdit(cr: string): (next: StatBlock5e) => void {
  return next => {
    const usual = next.cr === undefined ? null : xpForChallengeRating(next.cr);
    if (next.xp === undefined || next.xp === usual) next.xp = xpForChallengeRating(cr) ?? undefined;
    if (next.xp === undefined) delete next.xp;
    if (cr) next.cr = cr;
    else delete next.cr;
  };
}

interface ChallengeRatingBoxProps {
  id: string;
  value: string | undefined;
  /** A rating as a stat block prints it: "1/4", "5". Blank for none. */
  onRating: (cr: string) => void;
}

/**
 * The challenge rating as text. Each entry that reads as a rating is saved as it is typed. Anything else is marked, and
 * leaving the box with it puts the rating from before back.
 */
export const ChallengeRatingBox: React.FC<ChallengeRatingBoxProps> = ({ id, value, onRating }) => {
  const shown = value ?? '';
  const [text, setText] = useState(shown);
  const { keep, leave } = useValueBefore(shown, onRating);
  useEffect(() => {
    // The record changed under the box (an undo, another tab): show it. "0.25" stays while it is being typed.
    setText(typed => (value !== undefined && parseChallengeRating(typed) === parseChallengeRating(value) ? typed : shown));
  }, [value, shown]);
  const type = (typed: string) => {
    setText(typed);
    const rating = parseChallengeRating(typed);
    if (rating !== null) keep(formatChallengeRating(rating));
  };
  const unreadable = !!text.trim() && text !== value && parseChallengeRating(text) === null;
  return (
    <div>
      <label htmlFor={id} className={fieldLabelClasses}>CR</label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        maxLength={40}
        value={text}
        onChange={event => type(event.target.value)}
        onBlur={() => {
          leave(parseChallengeRating(text) !== null);
          setText(shown);
        }}
        aria-invalid={unreadable || undefined}
        className={twMerge(
          inputBaseClasses, 'mt-1 w-full px-3 py-1.5 font-mono text-sm pointer-coarse:min-h-11', unreadable && 'border-red-400/70',
        )}
      />
    </div>
  );
};
