/**
 * The Sheet tab's fields (plan S9a). Each one keeps the text the owner is typing apart from the
 * build's value, so a half-typed number or a line break in the middle of a list never snaps back;
 * it commits to the draft only what it can read, and shows the build's own value again when the
 * owner leaves the field. A number field commits each valid prefix as it is typed, so one whose
 * entry ends out of range puts back the number it had when the owner began (see `NumberField`). A field is keyed to its character by the sheet, so nothing typed for one
 * character shows on the next.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { inputBaseClasses, textareaBaseClasses } from '../../common/Textarea';
import { parseScore } from '../../../utils/build5e/editSheet';

type FieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur' | 'type' | 'min' | 'max'>;

/** A typed number, read as `parseScore` does, with a leading + allowed: a modifier as the PDF prints it ("+4"). */
const readNumber = (text: string, min: number, max: number): number | null => parseScore(text.replace(/^(\s*)\+(?=\d)/, '$1'), min, max);

/**
 * A whole number within `min`..`max`. Anything else typed is not committed; the field says what it
 * takes, in words, until the owner types a number it accepts or leaves the field.
 *
 * Each valid prefix commits as the owner types ("3" of "35" for a score of 8), so an entry that
 * ends out of range would leave that prefix behind. The field remembers its value on entering and,
 * on leaving with text it does not accept, commits that value back if it committed anything since
 * (and shows it). An invalid entry that committed nothing needs no commit: the build never changed.
 *
 * `commitOn="leave"` commits the entry once, when the owner leaves the field or presses Enter, and
 * nothing before: for a field whose row may vanish the moment its number is right (a printed
 * total that now equals its formula), so the owner is never cut off in the middle of typing.
 * `format` is how the field writes its number when it is not being typed ("+4" for a modifier).
 */
export const NumberField: React.FC<FieldProps & {
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
  commitOn?: 'type' | 'leave';
  format?: (value: number) => string;
}> = ({ value, min, max, onCommit, commitOn = 'type', format = String, className, ...rest }) => {
  const hintId = useId();
  const [text, setText] = useState(format(value));
  const invalid = readNumber(text, min, max) === null;
  /** The field's value when the owner entered it (or just before the first thing typed, if it was never entered). */
  const before = useRef<number | null>(null);
  /** Whether this field has committed anything since the owner entered it. */
  const committed = useRef(false);

  // The value moved by something other than this field (a restore, the store's answer): show it.
  useEffect(() => {
    setText((typed) => (readNumber(typed, min, max) === value ? typed : format(value)));
    // `format` is a function of the caller's; a new one each render must not retype the field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, min, max]);

  /** On leave: the entry, if it is a number the field takes and not the one it has. */
  const commitEntry = () => {
    const next = readNumber(text, min, max);
    if (next !== null && next !== value) onCommit(next);
    return next;
  };

  return (
    <>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? hintId : undefined}
        className={twMerge(
          inputBaseClasses,
          'px-2 py-1 text-center font-mono tabular-nums',
          invalid && 'border-red-400/70',
          className,
        )}
        onFocus={(event) => {
          before.current = value;
          committed.current = false;
          event.target.select();
        }}
        onChange={(event) => {
          const typed = event.target.value;
          setText(typed);
          if (commitOn === 'leave') return;
          const next = readNumber(typed, min, max);
          if (before.current === null) before.current = value;
          if (next !== null && next !== value) {
            committed.current = true;
            onCommit(next);
          }
        }}
        onKeyDown={(event) => {
          if (commitOn === 'leave' && event.key === 'Enter') commitEntry();
        }}
        onBlur={() => {
          if (commitOn === 'leave') {
            const next = commitEntry();
            setText(format(next ?? value));
            return;
          }
          const back = before.current;
          const putBack = readNumber(text, min, max) === null && committed.current;
          before.current = null;
          committed.current = false;
          if (putBack && back !== null) {
            if (back !== value) onCommit(back);
            setText(format(back));
          } else {
            setText(format(value));
          }
        }}
      />
      {invalid ? <span id={hintId} className="block text-[11px] leading-tight text-red-300">Use {min} to {max}</span> : null}
    </>
  );
};

/** Free text, committed as it is typed. */
export const TextField: React.FC<FieldProps & {
  value: string;
  onCommit: (value: string) => void;
}> = ({ value, onCommit, className, ...rest }) => (
  <input
    {...rest}
    type="text"
    autoComplete="off"
    value={value}
    className={twMerge(inputBaseClasses, 'px-2 py-1 text-sm', className)}
    onChange={(event) => {
      if (event.target.value !== value) onCommit(event.target.value);
    }}
  />
);

const toItems = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);
const sameItems = (a: string[], b: string[]): boolean => a.length === b.length && a.every((item, i) => item === b[i]);

/** A list written one item to a line: trimmed, blank lines left out, committed as it is typed. */
export const ListField: React.FC<Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onBlur'> & {
  items: string[];
  onCommit: (items: string[]) => void;
}> = ({ items, onCommit, className, ...rest }) => {
  const [text, setText] = useState(items.join('\n'));

  useEffect(() => {
    setText((typed) => (sameItems(toItems(typed), items) ? typed : items.join('\n')));
  }, [items]);

  return (
    <textarea
      {...rest}
      rows={Math.min(8, Math.max(2, text.split('\n').length))}
      value={text}
      className={twMerge(textareaBaseClasses, 'px-2 py-1.5 text-sm leading-relaxed', className)}
      onChange={(event) => {
        const typed = event.target.value;
        setText(typed);
        const next = toItems(typed);
        if (!sameItems(next, items)) onCommit(next);
      }}
      onBlur={() => setText(items.join('\n'))}
    />
  );
};
