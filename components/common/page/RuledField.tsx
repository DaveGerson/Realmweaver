import React, { useId } from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * The ruled line itself, for a field that cannot be a `RuledField` (a textarea, a field
 * with its own menu): no box, one ink rule under the words. Add a height and a text size.
 */
export const ruledInputClasses =
  'block w-full min-w-0 rounded-none border-0 border-b-[1.5px] border-rw-ink bg-transparent p-0 text-rw-ink ' +
  'placeholder:italic placeholder:text-rw-soft disabled:cursor-not-allowed disabled:opacity-60';

interface RuledFieldProps extends Omit<React.ComponentPropsWithRef<'input'>, 'size'> {
  /**
   * The words above the line. They are the field's accessible name, unless `aria-label`
   * gives it another: then they are read as its description.
   */
  label: React.ReactNode;
  /** `md` (17px) for a small field such as a search; `lg` (21px) for the line the reader writes on. */
  size?: 'md' | 'lg';
  /** Classes for the whole field (its width, its place in a grid). */
  className?: string;
}

const LABELS = { md: 'rw-label', lg: 'rw-quiet' } as const;
const INPUTS = { md: 'h-10 text-[1.0625rem]', lg: 'h-11 text-[1.3125rem]' } as const;

/**
 * A ruled text field: an italic label and one line to write on, in place of a boxed input.
 * The label can be a question ("One attack left. What do you do?").
 */
export const RuledField: React.FC<RuledFieldProps> = ({ label, size = 'md', className, id, type = 'text', ...props }) => {
  const ownId = useId();
  const inputId = id ?? ownId;
  const labelId = `${inputId}-label`;
  const described = [props['aria-label'] ? labelId : null, props['aria-describedby']].filter(Boolean).join(' ');
  return (
    <div className={twMerge('flex flex-col gap-0.5', className)}>
      <label id={labelId} htmlFor={inputId} className={LABELS[size]}>
        {label}
      </label>
      <input
        {...props}
        id={inputId}
        type={type}
        aria-describedby={described || undefined}
        className={twMerge(ruledInputClasses, INPUTS[size])}
      />
    </div>
  );
};
