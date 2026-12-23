import React, { useEffect, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { inputBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';
import { useValueBefore } from './useValueBefore';

/**
 * A whole-number box that saves each number in its range as it is typed. An entry outside its range, or a blank one
 * unless `optional`, is marked, and leaving the box with it puts the number from before back.
 */
export const NumberField: React.FC<{
  id: string;
  label: string;
  value: number | undefined;
  low: number;
  high: number;
  optional?: boolean;
  disabled?: boolean;
  onValue: (value: number | undefined) => void;
}> = ({ id, label, value, low, high, optional = false, disabled, onValue }) => {
  const shown = value === undefined ? '' : String(value);
  const [text, setText] = useState(shown);
  const { keep, leave } = useValueBefore(value, onValue);
  useEffect(() => {
    // The record changed under the box (an undo, another tab): show it.
    setText((prev) => {
      const parsed = prev.trim() === '' ? undefined : Number(prev);
      return parsed === value ? prev : shown;
    });
  }, [value, shown]);
  const inRange = (typed: string): boolean => {
    const number = Number(typed);
    return Number.isInteger(number) && number >= low && number <= high;
  };
  const isKept = text.trim() === shown || (text.trim() === '' ? optional : inRange(text));
  return (
    <div>
      <label htmlFor={id} className={fieldLabelClasses}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={low}
        max={high}
        step={1}
        value={text}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (next.trim() === '') {
            if (optional) keep(undefined);
            return;
          }
          if (inRange(next)) keep(Number(next));
        }}
        onBlur={() => {
          leave(isKept);
          setText(shown);
        }}
        aria-invalid={!isKept || undefined}
        className={twMerge(
          inputBaseClasses, 'mt-1 w-full px-3 py-1.5 font-mono text-sm pointer-coarse:min-h-11', !isKept && 'border-red-400/70',
        )}
      />
    </div>
  );
};
