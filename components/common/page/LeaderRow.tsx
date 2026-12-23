import React from 'react';
import { twMerge } from 'tailwind-merge';

interface LeaderListProps {
  /** One column, or two side by side as on the table's picture page. */
  columns?: 1 | 2;
  /** Names the list for a screen reader, when no heading does. */
  label?: string;
  className?: string;
  children: React.ReactNode;
}

const COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2' } as const;

/** The list that holds `LeaderRow`s. */
export const LeaderList: React.FC<LeaderListProps> = ({ columns = 1, label, className, children }) => (
  <ul aria-label={label} className={twMerge('grid gap-x-7 gap-y-2 text-sm', COLUMNS[columns], className)}>
    {children}
  </ul>
);

interface LeaderRowProps extends Omit<React.HTMLAttributes<HTMLElement>, 'children'> {
  /** A list item, inside a `LeaderList` (the default); or a plain row inside an item that holds more than the row. */
  as?: 'li' | 'div';
  /** What the row is about ("Second Wind"). */
  label: React.ReactNode;
  /** Attributes for the label's own element: `truncate` for a name that must give way, a title, a test hook. */
  labelProps?: React.HTMLAttributes<HTMLSpanElement> & Record<`data-${string}`, string>;
  /** Its value at the far end: `Dots`, a number, a few words. */
  children: React.ReactNode;
}

/**
 * A dotted leader row, as in a book's table of contents: a name, a dotted line, its value.
 * For short facts that pair a name with a small value. The dots run between the name and
 * the value, never under words. Goes inside a `LeaderList`; any other attribute is passed
 * on to the row.
 */
export const LeaderRow: React.FC<LeaderRowProps> = ({ as: Row = 'li', label, labelProps, children, className, ...props }) => (
  <Row {...props} className={twMerge('flex min-w-0 items-baseline gap-2', className)}>
    <span {...labelProps} className={twMerge('min-w-0', labelProps?.className)}>
      {label}
    </span>
    <span aria-hidden="true" className="min-w-3 flex-1 border-b border-dotted border-rw-soft" />
    {children}
  </Row>
);
