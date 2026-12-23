/**
 * RecordPage: the layout of a record's page (a person, a place; later a faction, an item…).
 *
 * How to use it. Hand it the page's parts; it places them:
 *
 *   <RecordPage kind="person" picture={<RecordPlate kind="person" name={name} />}
 *     ties={<RecordTies>…</RecordTies>} kicker="A person of the Lamp Wardens"
 *     title={<RecordTextLine … as="h1" />} foot={<RecordFoot>…</RecordFoot>}>
 *     …the page's lines, top to bottom…
 *   </RecordPage>
 *
 * What it does. On a wide page there are two columns: the picture with the ties
 * under it (400px), and the text. On a narrow page (under 60rem of its own width: a phone, a
 * preview beside a chat) there is one column: the picture, then the text, then the ties. It is
 * a `Page` in the default light, and its own pane scrolls, so a mood's background stays put.
 * The keyboard follows the reading order in both: on a wide page the ties come right after the
 * picture they sit under (before the text and its foot); on a narrow one they come last. The
 * page measures its own pane to know which (the same 60rem as the layout), and moves the ties
 * without remounting them.
 * In a preview (`isPreview`) it is the same page; the page's own lines leave out what a draft
 * cannot do.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { Page, type PageLight } from '@/components/common/page';
import type { PageMood, PageWeather } from '@/types/index';

interface RecordPageProps {
  /** What kind of record this is ("person", "place"): for a test or a style to find the page by. */
  kind: string;
  /** Viewer light/dark choice (`"light" | "dark"` only — never a mood name). Defaults to `"light"`. */
  light?: PageLight;
  /** Scene/page mood (`"paper" .. "court"`). Defaults to `"paper"`. */
  mood?: PageMood;
  /** Optional scene/page weather (`"rain" .. "bubbles"`). */
  weather?: PageWeather;
  /** Holds atmosphere motion still on this page. */
  still?: boolean;
  /** The picture column's frame (`RecordPlate`). */
  picture: React.ReactNode;
  /** The notes under the picture (`RecordTies`). */
  ties: React.ReactNode;
  /** The quiet line above the name ("A person of the Lamp Wardens"). */
  kicker: React.ReactNode;
  /** The name, as its line. */
  title: React.ReactNode;
  /** A small line under the name (other names it goes by). */
  underTitle?: React.ReactNode;
  /** The page's lines, top to bottom. */
  children: React.ReactNode;
  /** The foot: how to change a line, and the page's few actions (`RecordFoot`). */
  foot: React.ReactNode;
  className?: string;
}

/** The pane's width (in rem) from which the page is two columns: the `@min-[60rem]` of the layout below. */
const TWO_COLUMNS_REM = 60;

/** Whether the pane is two columns wide now, watched as it resizes. False until measured (and where nothing can measure). */
function useTwoColumns(pane: React.RefObject<HTMLDivElement | null>): boolean {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const box = pane.current;
    if (!box) return;
    const measure = (width: number) => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setWide(width >= TWO_COLUMNS_REM * rem);
    };
    // A first guess before the observer reports (whole pixels); then the observer's exact content
    // width, which is what the `@container` query compares, so the two agree at the edge.
    measure(box.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) measure(entry.contentRect.width);
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [pane]);
  return wide;
}

export const RecordPage: React.FC<RecordPageProps> = ({
  kind,
  light = 'light',
  mood = 'paper',
  weather,
  still,
  picture,
  ties,
  kicker,
  title,
  underTitle,
  children,
  foot,
  className,
}) => {
  const paneRef = useRef<HTMLDivElement>(null);
  const wide = useTwoColumns(paneRef);
  const article = (
    <article
      key="text"
      className="flex min-w-0 max-w-[44rem] flex-col gap-[22px] rounded-2xl border border-rw-rule bg-rw-plate/45 p-5 shadow-2xs @min-[42rem]:p-7 @min-[60rem]:col-start-2 @min-[60rem]:row-span-2 @min-[60rem]:row-start-1 @min-[60rem]:p-9"
    >
      <header className="flex flex-col gap-2 border-b border-rw-rule pb-4">
        <p className="rw-quiet">{kicker}</p>
        {title}
        {/* The touch Change button straddles the frame below the title. */}
        {underTitle && <div className="pointer-coarse:mt-6">{underTitle}</div>}
      </header>
      {children}
      {foot}
    </article>
  );
  const tiesBox = (
    <div key="ties" data-record-ties-column className="min-w-0 @min-[60rem]:col-start-1 @min-[60rem]:row-start-2">
      {ties}
    </div>
  );
  return (
    <Page
      light={light}
      mood={mood}
      still={still}
      data-record-page={kind}
      data-weather={weather || undefined}
      className={twMerge('h-full min-w-0 overflow-hidden', className)}
    >
      {/* The pane that scrolls, and the box the layout measures itself by across phone, foldable, tablet and laptop. */}
      <div ref={paneRef} className="@container h-full min-w-0 overflow-y-auto overflow-x-hidden">
        <div
          className={
            'mx-auto grid w-full min-w-0 max-w-[76rem] grid-cols-1 gap-y-6 px-5 pb-14 ' +
            '@min-[42rem]:px-8 @min-[52rem]:px-10 @min-[52rem]:pt-8 ' +
            '@min-[60rem]:grid-cols-[minmax(18rem,25rem)_minmax(0,1fr)] @min-[60rem]:grid-rows-[auto_1fr] ' +
            '@min-[60rem]:gap-x-12 @min-[68rem]:gap-x-14 @min-[60rem]:gap-y-[22px] @min-[60rem]:px-14 @min-[60rem]:pt-10'
          }
        >
          <div className="-mx-5 @min-[42rem]:-mx-8 @min-[52rem]:-mx-10 @min-[60rem]:col-start-1 @min-[60rem]:row-start-1 @min-[60rem]:mx-0">
            {picture}
          </div>
          {/* Every part has its own place in the grid, so the order here is only the keyboard's
              and a screen reader's: keyed, the two swap places without remounting. */}
          {wide ? [tiesBox, article] : [article, tiesBox]}
        </div>
      </div>
    </Page>
  );
};
