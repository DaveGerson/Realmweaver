import React from 'react';
import { twMerge } from 'tailwind-merge';

interface TextSelectOption<Value extends string> {
  value: Value;
  /** The words the control reads as while this one is chosen ("Recently updated first"). */
  label: string;
}

interface TextSelectProps<Value extends string> {
  ref?: React.Ref<HTMLSelectElement>;
  value: Value;
  options: ReadonlyArray<TextSelectOption<Value>>;
  onChange: (next: Value) => void;
  /** What is being chosen, for a screen reader ("Sort worlds and campaigns"). */
  'aria-label': string;
  className?: string;
}

/**
 * A structured folio choice pill for picking one of a few options on an Illustrated page
 * (such as the library's sort). Keeps native `<select>` keyboard, screen-reader, and mobile
 * picker behavior with clear bordered vellum/candlelight chrome.
 */
export const TextSelect = <Value extends string>({
  value,
  options,
  onChange,
  className,
  ...props
}: TextSelectProps<Value>): React.ReactElement => (
  <select
    {...props}
    value={value}
    onChange={(event) => onChange(event.target.value as Value)}
    className={twMerge(
      'h-11 min-h-[44px] min-w-0 max-w-full flex-none cursor-pointer rounded-lg border border-rw-rule bg-rw-plate/75 px-3 py-1.5',
      'text-sm font-medium text-rw-ink shadow-2xs transition-colors duration-150 hover:border-rw-rubric hover:bg-rw-plate',
      'focus:outline-hidden focus-visible:ring-2 focus-visible:ring-rw-rubric',
      className,
    )}
  >
    {options.map((option) => (
      <option key={option.value} value={option.value} className="bg-rw-paper text-rw-ink">
        {option.label}
      </option>
    ))}
  </select>
);
