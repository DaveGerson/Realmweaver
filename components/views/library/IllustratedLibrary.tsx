import React, { useId, useRef, useState } from 'react';
import type { Campaign } from '../../../types/index';
import { Page, QuietLine, RuledField, RunningHead, TextButton, type PageLight } from '../../common/page';
import { BookName } from '../front/BookName';
import { CatalogueLine } from '../front/CatalogueLine';
import { counted, sentenceStart } from '../front/countWords';
import { TextSelect } from '../front/TextSelect';
import { LIBRARY_SORT_OPTIONS, type LibrarySort } from '@/utils/lastOpened';
import { dayWords } from '@/utils/sessionDates';
import { campaignWords } from './campaignWords';
import { useDeleteCampaignConfirm } from './useDeleteCampaignConfirm';
import type { LibraryLayoutProps } from './useLibraryListing';

const PANEL = 'rounded-2xl border border-rw-rule bg-rw-plate/45 p-5 shadow-2xs @min-[60rem]:p-7';
const MORE_ACTION = 'min-h-[44px] rounded-md px-2.5 hover:bg-rw-plate';

/** "three sessions, the last on 12 November", or when it was last opened. */
function lastTouched(campaign: Campaign, openedAt?: number): string | null {
  const { sessions, lastDay, opened } = campaignWords(campaign, openedAt);
  if (sessions === 0) return opened;
  const count = counted(sessions, 'session');
  if (!lastDay) return count;
  const thisYear = lastDay.startsWith(`${new Date().getFullYear()}-`);
  const day = dayWords(lastDay, { day: 'numeric', month: 'long', ...(thisYear ? {} : { year: 'numeric' }) });
  return sessions === 1 ? `${count}, on ${day}` : `${count}, the last on ${day}`;
}

interface CampaignLineProps {
  campaign: Campaign;
  openedAt?: number;
  ruled: boolean;
  onOpen: () => void;
  onNewTable: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  titleId: string;
}

const CampaignLine: React.FC<CampaignLineProps> = ({
  campaign, openedAt, ruled, onOpen, onNewTable, onDuplicate, onDelete, titleId,
}) => {
  const confirmDelete = useDeleteCampaignConfirm();
  const [moreOpen, setMoreOpen] = useState(false);
  const lineRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const actionsId = useId();
  const { schedule, offPath } = campaignWords(campaign);

  const closeMore = () => {
    setMoreOpen(false);
    moreRef.current?.focus();
  };
  const choose = (action: () => void) => () => {
    closeMore();
    action();
  };
  const remove = async () => {
    if (!(await confirmDelete(campaign.title))) return;
    const line = lineRef.current;
    const neighbour = line?.nextElementSibling ?? line?.previousElementSibling ?? null;
    onDelete();
    // The line that held the focus is gone: carry on at its neighbour, or at the page's title.
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      const open = neighbour?.isConnected ? neighbour.querySelector<HTMLElement>('[data-line-open]') : null;
      (open ?? document.getElementById(titleId))?.focus();
    });
  };

  return (
    <CatalogueLine
      ref={lineRef}
      data-campaign-entry={campaign.id}
      name={campaign.title}
      nameAs="h2"
      onNameClick={onOpen}
      ruled={ruled}
      value={lastTouched(campaign, openedAt)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !moreOpen || event.defaultPrevented) return;
        event.preventDefault();
        closeMore();
      }}
      actions={
        <>
          <TextButton
            tone="rubric"
            size="inline"
            className="min-h-[44px] rounded-lg border border-rw-rule bg-rw-paper/80 px-3 text-[0.9375rem] shadow-2xs hover:border-rw-rubric hover:bg-rw-plate"
            data-line-open=""
            aria-label={`Open campaign “${campaign.title}”`}
            onClick={onOpen}
          >
            Open
          </TextButton>
          <TextButton
            ref={moreRef}
            size="inline"
            className="min-h-[44px] rounded-lg border border-rw-rule bg-rw-plate/70 px-3 hover:border-rw-rubric hover:bg-rw-plate"
            aria-expanded={moreOpen}
            aria-controls={actionsId}
            aria-label={`More actions for ${campaign.title}`}
            onClick={() => setMoreOpen((was) => !was)}
          >
            More
          </TextButton>
        </>
      }
    >
      {(schedule || offPath) && (
        <p className="rw-label pb-1">{[schedule, offPath && 'Off the written path'].filter(Boolean).join(' · ')}</p>
      )}
      <div
        id={actionsId}
        role="group"
        aria-label={`Actions for ${campaign.title}`}
        hidden={!moreOpen}
        className="mt-1 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-rw-rule bg-rw-paper/75 px-3 py-1.5"
      >
        <TextButton size="inline" className={MORE_ACTION} onClick={choose(onNewTable)}>Start another table</TextButton>
        <TextButton size="inline" className={MORE_ACTION} aria-label={`Duplicate ${campaign.title}`} onClick={choose(onDuplicate)}>
          Duplicate
        </TextButton>
        <TextButton size="inline" className={MORE_ACTION} aria-label={`Delete ${campaign.title}`} onClick={choose(() => void remove())}>
          Delete
        </TextButton>
      </div>
    </CatalogueLine>
  );
};

/** Phone and tablet layout of the library: a catalogue page. */
export const IllustratedLibrary: React.FC<LibraryLayoutProps & { light: PageLight }> = ({
  listing, light, onSwitchCampaign, onCreateCampaign, onDuplicateCampaign, onDeleteCampaign, onNewTable,
}) => {
  const { count, shown, opened, searchTerm, setSearchTerm, searchInput, searchRef, sort, setSort, sortRef } = listing;
  const titleId = useId();
  return (
    <Page light={light} mood="paper" className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
      <div className="[&_header_button]:min-h-[44px]">
        <RunningHead title={<BookName />} where="your library" navLabel="Library">
          <TextButton className="min-h-[44px]" onClick={onCreateCampaign}>New campaign</TextButton>
        </RunningHead>
      </div>
      <main className="@container min-h-0 overflow-y-auto" aria-labelledby={titleId}>
        <div className="mx-auto flex w-full max-w-[75.75rem] flex-col gap-7 px-5 pb-16 pt-6 @min-[60rem]:px-14 @min-[60rem]:pt-9">
          <header className={`flex flex-col gap-x-8 gap-y-4 @min-[60rem]:flex-row @min-[60rem]:items-end @min-[60rem]:justify-between ${PANEL}`}>
            <div className="flex min-w-0 flex-col gap-2">
              <p className="rw-quiet">
                {count === 0 ? 'No campaigns yet. Create your first one.' : `${sentenceStart(counted(count, 'campaign'))}. Open one to continue.`}
              </p>
              <h1 id={titleId} tabIndex={-1} className="rw-title rw-title-md max-w-full [overflow-wrap:anywhere] @min-[60rem]:rw-title">
                All Campaigns
              </h1>
            </div>
            {count > 0 && (
              <div className="flex min-w-0 max-w-full flex-none flex-wrap items-end gap-4">
                <RuledField
                  ref={searchRef}
                  label="Find a campaign"
                  aria-label="Search campaigns"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  className="w-full max-w-full @min-[30rem]:w-[260px] [&_input]:max-md:min-h-[44px] [&_input]:pointer-coarse:min-h-[44px]"
                />
                <TextSelect<LibrarySort> ref={sortRef} value={sort} options={LIBRARY_SORT_OPTIONS} onChange={setSort} aria-label="Sort campaigns" />
              </div>
            )}
          </header>
          {shown.length > 0 && (
            <section aria-label="Campaigns" className={PANEL}>
              <div className="rounded-xl border border-rw-rule bg-rw-paper/65 px-4 py-1">
                {shown.map((campaign, index) => (
                  <CampaignLine
                    key={campaign.id}
                    campaign={campaign}
                    openedAt={opened[campaign.id]}
                    ruled={index > 0}
                    onOpen={() => onSwitchCampaign(campaign.id)}
                    onNewTable={() => onNewTable(campaign)}
                    onDuplicate={() => onDuplicateCampaign(campaign.id)}
                    onDelete={() => onDeleteCampaign(campaign.id)}
                    titleId={titleId}
                  />
                ))}
              </div>
            </section>
          )}
          {count > 0 && shown.length === 0 && (
            <QuietLine
              className="rounded-xl border border-rw-rule bg-rw-plate/45 px-5 py-4"
              action={
                <TextButton
                  size="inline"
                  underline
                  className="min-h-[44px]"
                  onClick={() => {
                    setSearchTerm('');
                    searchInput.current?.focus();
                  }}
                >
                  Clear the search
                </TextButton>
              }
            >
              No campaigns match &ldquo;{searchTerm.trim()}&rdquo;.
            </QuietLine>
          )}
        </div>
      </main>
    </Page>
  );
};
