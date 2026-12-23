import React, { useId, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { TextButton } from './TextButton';

interface RunningHeadProps {
  /** The book's name: the campaign, the world or the game. */
  title: React.ReactNode;
  /** Where the reader is in it, in a few words ("the third night"). Left out on a narrow page. */
  where?: React.ReactNode;
  /** Names the links for a screen reader ("Table", "Campaign"). */
  navLabel: string;
  /** The links, as `TextButton`s. On a page narrower than 60rem they fold under "Menu". */
  children?: React.ReactNode;
  className?: string;
}

/** With the rule under it the head is 52px tall, 56px on a wide page. */
const LINE = 'h-[calc(3.25rem-1px)] @min-[60rem]:h-[calc(3.5rem-1px)]';
const LINKS_WIDE =
  '@min-[60rem]:flex @min-[60rem]:basis-auto @min-[60rem]:flex-row @min-[60rem]:items-center ' +
  '@min-[60rem]:gap-[1.875rem] @min-[60rem]:pb-0';
const LINKS_FOLDED = `hidden ${LINKS_WIDE}`;
/** Open on a narrow page, the links take a row of their own under the name: the page moves down, nothing is covered. */
const LINKS_OPEN = `flex basis-full flex-col items-start pb-2 ${LINKS_WIDE}`;

/**
 * The line across the top of a page: the book's name, where the reader is, and the page's
 * links as plain words. It measures its own width, so it folds its links under "Menu" on
 * a narrow page whatever the window's size. It has no ground of its own, opened or closed:
 * the page, and a mood's background effect, show through it.
 */
export const RunningHead: React.FC<RunningHeadProps> = ({ title, where, navLabel, children, className }) => {
  const [open, setOpen] = useState(false);
  const linksId = useId();
  const menuRef = useRef<HTMLButtonElement>(null);
  const hasLinks = React.Children.count(children) > 0;

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) menuRef.current?.focus();
  };

  return (
    <header
      className={twMerge('@container border-b border-rw-rule', className)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open || event.defaultPrevented) return;
        event.preventDefault();
        close(true);
      }}
    >
      <div className="flex flex-wrap items-center gap-x-6 px-5 @min-[60rem]:px-14">
        <div className={`flex min-w-0 flex-1 items-center ${LINE}`}>
          <p className="flex min-w-0 items-baseline gap-3.5">
            <span className="rw-name truncate text-[1.25rem] leading-[1.4] @min-[60rem]:text-[1.375rem]">{title}</span>
            {where && <span className="hidden text-sm italic text-rw-soft @min-[60rem]:inline">{where}</span>}
          </p>
        </div>
        {hasLinks && (
          <>
            <TextButton
              ref={menuRef}
              className="@min-[60rem]:hidden"
              aria-expanded={open}
              aria-controls={linksId}
              onClick={() => setOpen((was) => !was)}
            >
              Menu
            </TextButton>
            {/* A link pressed in the open menu closes it; the link's own handler runs first. */}
            <nav id={linksId} aria-label={navLabel} className={open ? LINKS_OPEN : LINKS_FOLDED} onClick={() => close(false)}>
              {children}
            </nav>
          </>
        )}
      </div>
    </header>
  );
};
