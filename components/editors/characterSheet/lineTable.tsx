/**
 * The sheet's list tables (P13): one markup that is a table from `md` up and a stack of cards below
 * it, switched by CSS alone, so a phone and a desktop can never show different rows.
 *
 * From `md` up it is the plain table the sheet always had: a header row, one row per line, the
 * actions in the last column, a sideways scroll only when the window is narrower than the table.
 * Below `md` every table part turns into a block: the header row is kept for screen readers only,
 * each row is a card (its name and badges first, then its values as labelled pairs two to a line,
 * then the line's buttons along the bottom), and nothing is wider than the screen. A cell with no
 * value leaves its pair out of the card but stays in the row, visually hidden (`sr-only`, which is
 * out of the grid): taking it out of the tree (`display: none`) would shift every later cell of the
 * row under the previous column's header for a screen reader. The labels are real text in each cell
 * (hidden from `md` up and from screen readers, which already have the column header) so the card
 * reads without the header.
 *
 * A table's `columns` are one object, `{ key: 'Header text' }`, and each `Cell` takes its `label`
 * from that same object, so a header and the label of the cell under it cannot drift apart.
 *
 * Changing `display` drops a table's semantics in some browsers, so every part carries its ARIA
 * role: a screen reader still hears a table with rows, headers and cells at any width. The class
 * names are literal strings for Tailwind's build-time scan (CLAUDE.md: no composed class names).
 */
import React from 'react';
import { twMerge } from 'tailwind-merge';
import { TD, TH } from './sheetParts';

/** The least width the table keeps from `md` up before it scrolls sideways. */
type MinWidth = 'md:min-w-[28rem]' | 'md:min-w-[32rem]' | 'md:min-w-[52rem]';

/** A table of lines: `columns` are the header cells (the object's values, in order); the actions column is added after them. */
export const LineTable: React.FC<{
  columns: Readonly<Record<string, string>>;
  /** The screen-reader name of the last column ("Actions", or "Action" for one button). */
  actions?: string;
  minWidth: MinWidth;
  children: React.ReactNode;
}> = ({ columns, actions = 'Actions', minWidth, children }) => (
  <div className="md:overflow-x-auto">
    <table role="table" className={twMerge('w-full border-collapse max-md:block', minWidth)}>
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row">
          {Object.values(columns).map((column) => (
            <th key={column} role="columnheader" scope="col" className={TH}>{column}</th>
          ))}
          <th role="columnheader" scope="col" className={TH}><span className="sr-only">{actions}</span></th>
        </tr>
      </thead>
      <tbody role="rowgroup" className="md:divide-y md:divide-white/[0.06] max-md:block max-md:space-y-3">
        {children}
      </tbody>
    </table>
  </div>
);

/** One line: a card of two columns below `md`, a table row from `md` up. */
export const LineRow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <tr
    role="row"
    className="max-md:relative max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-2.5 max-md:rounded-lg max-md:border max-md:border-white/[0.07] max-md:bg-slate-950/40 max-md:p-3"
  >
    {children}
  </tr>
);

/** The cell with the line's name and badges: the top of the card, across both columns. */
export const NameCell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <td role="cell" className={twMerge(TD, 'max-md:col-span-2 max-md:block max-md:p-0 max-md:text-base max-md:leading-snug')}>
    {children}
  </td>
);

/** Nothing to show: no children, or only blank text. */
const isEmpty = (children: React.ReactNode): boolean =>
  React.Children.toArray(children).every((child) => typeof child === 'string' && child.trim() === '');

/**
 * A value of the line. Below `md` it is a labelled pair (`label` over the value) that is visually
 * hidden when it has no value (still a cell of the row, so the cells after it keep their headers);
 * `wide` takes the whole card's width (a note), and `mono` sets a number in the mono face.
 */
export const Cell: React.FC<{
  label: string;
  mono?: boolean;
  wide?: boolean;
  children?: React.ReactNode;
}> = ({ label, mono = false, wide = false, children }) => (
  <td
    role="cell"
    className={twMerge(
      TD,
      mono && 'font-mono tabular-nums',
      'max-md:block max-md:min-w-0 max-md:break-words max-md:p-0',
      wide && 'max-md:col-span-2',
      isEmpty(children) && 'max-md:sr-only',
    )}
  >
    <span
      aria-hidden="true"
      data-cell-label=""
      className="mb-0.5 block text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400 md:hidden"
    >
      {label}
    </span>
    {children}
  </td>
);

/** The line's buttons: the last column from `md` up, the card's foot below it. */
export const ActionsCell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <td
    role="cell"
    className={twMerge(
      TD,
      'max-md:col-span-2 max-md:flex max-md:justify-end max-md:border-t max-md:border-white/[0.06] max-md:px-0 max-md:pb-0 max-md:pt-2',
    )}
  >
    {children}
  </td>
);
