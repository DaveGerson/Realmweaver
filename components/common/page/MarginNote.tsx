import React, { useId } from 'react';
import { twMerge } from 'tailwind-merge';

interface MarginNoteProps {
  /** What the note is about, in the rubric: the words in the text it belongs to, or who is speaking ("you"). */
  title?: React.ReactNode;
  /** The note: a sentence, or a roll (`Numeral`s). A speaker's mark has a title and nothing else. */
  children?: React.ReactNode;
  /**
   * `right` (the default): a block in the margin column beside its paragraph.
   * `left`: the mark for whose line this is. Put it first inside the line's paragraph; it hangs
   * in the left margin on the first line's baseline, and the text does not move. It is at most
   * 96px wide: a longer name is cut short there and shown whole on hover.
   * `inline`: the same mark on a page with no margin. It leads the line.
   */
  side?: 'right' | 'left' | 'inline';
  /** Its name for a screen reader when it has no title ("Your rolls"). */
  label?: string;
  /** So a link in the text can point at the note. */
  id?: string;
  className?: string;
}

/** Read aloud after a mark, so "you" and the line it marks do not run together. */
const AFTER_A_MARK = <span className="sr-only">: </span>;

/**
 * A note in the margin, beside the line it belongs to: a fact about something the text
 * names, the mark that says whose line this is, or a roll. Small and soft, never boxed.
 */
export const MarginNote: React.FC<MarginNoteProps> = ({ title, children, side = 'right', label, id, className }) => {
  const titleId = useId();
  if (side === 'left') {
    // A box of no width where the line starts; written right to left, its words run out into
    // the margin, and being words on the line they sit on its baseline. (The cut-off is on a
    // block inside the mark: clipping the mark itself would move its baseline.)
    return (
      <span dir="rtl" className={twMerge('inline-block w-0 whitespace-nowrap', className)}>
        <span
          dir="ltr"
          id={id}
          title={typeof title === 'string' ? title : undefined}
          className="mr-3 inline-block max-w-24 text-[0.875rem] italic leading-[1.5] rw-accent"
        >
          <span className="block truncate text-right">
            {title}
            {children}
          </span>
          {AFTER_A_MARK}
        </span>
      </span>
    );
  }
  if (side === 'inline') {
    return (
      <span id={id} className={twMerge('mr-2 text-[0.84375rem] italic rw-accent', className)}>
        {title}
        {children}
        {AFTER_A_MARK}
      </span>
    );
  }
  return (
    <aside
      id={id}
      role="note"
      aria-label={label}
      aria-labelledby={title && !label ? titleId : undefined}
      className={twMerge('rw-note flex flex-col gap-[3px]', className)}
    >
      {title && (
        <span id={titleId} className="italic rw-accent">
          {title}
        </span>
      )}
      {children}
    </aside>
  );
};
