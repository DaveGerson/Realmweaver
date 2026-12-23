import React, { useId, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { TextButton } from './TextButton';

interface SpoilerProps {
  /**
   * The italic words that open the secret's line ("What she hides."). They stay in view while
   * it is covered, so they must say what kind of thing is hidden and nothing of what it is.
   */
  lead: string;
  /** The secret. While covered it is not in the page at all. */
  children: React.ReactNode;
  /** The words that mark it as secret, above it, covered and open. */
  label?: string;
  /** Start open. A secret starts covered unless the GM has asked otherwise. */
  defaultOpen?: boolean;
  /** Whose secret this is (a record's id). When it changes, the spoiler covers itself again. */
  resetOn?: unknown;
  className?: string;
}

/**
 * A bar of the cover: a plain block of ink. It is a ground, which a forced palette (a Windows
 * contrast theme) repaints as the page's, so there it keeps its fill in the palette's own text
 * colour: the words stay covered by something that can be seen.
 */
const BAR = 'relative top-[3px] h-5 bg-rw-ink forced-color-adjust-none forced-colors:bg-[CanvasText]';

/**
 * GM-only words, covered until the GM opens them. It is plainly marked as secret, and a
 * real button opens it and covers it again; nothing opens on hover. While covered the words
 * are not rendered: the bars are plain blocks of ink whose lengths say nothing, so a glance,
 * a select-all or a search in the page cannot read the secret. Open, the words sit on the
 * picture-ground colour and the mark stays.
 */
export const Spoiler: React.FC<SpoilerProps> = ({
  lead,
  children,
  label = 'Secret, for the GM alone',
  defaultOpen = false,
  resetOn,
  className,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [shownFor, setShownFor] = useState(resetOn);
  const bodyId = useId();
  // Another record in the same place on the page: cover it before anything is painted.
  if (shownFor !== resetOn) {
    setShownFor(resetOn);
    setOpen(defaultOpen);
  }
  const press = open ? 'Cover it again' : 'Open it';

  return (
    <div
      role="group"
      aria-label={label}
      data-spoiler={open ? 'open' : 'covered'}
      className={twMerge('flex flex-col', className)}
    >
      <div className="flex items-baseline gap-[18px]">
        <p className="rw-heading">{label}</p>
        <TextButton
          tone="ink"
          underline
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${press}: ${lead}`}
          onClick={() => setOpen((was) => !was)}
        >
          {press}
        </TextButton>
      </div>
      {open ? (
        <p id={bodyId} className="rw-body-lg">
          <span className="rw-lead-in rw-accent">{lead}</span>{' '}
          <span className="bg-rw-plate box-decoration-clone px-1.5">{children}</span>
        </p>
      ) : (
        <div id={bodyId}>
          <div className="rw-body-lg flex items-center gap-2">
            <span className="rw-lead-in rw-accent">{lead}</span>
            <span aria-hidden="true" data-spoiler-bar="" className={`${BAR} flex-1`} />
          </div>
          <div aria-hidden="true" className="flex h-[31px] items-center">
            <span data-spoiler-bar="" className={`${BAR} w-[46%]`} />
          </div>
        </div>
      )}
    </div>
  );
};
