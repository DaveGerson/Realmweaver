import React from 'react';
import type { Campaign } from '../../../types/index';
import { Button } from '../../common/Button';
import { CampaignCrest } from '../../common/CampaignCrest';
import { Icons } from '../../common/Icons';
import { PageHeader } from '../../common/PageHeader';
import { inputBaseClasses } from '../../common/Textarea';
import { useDeleteCampaignConfirm } from './useDeleteCampaignConfirm';
import { LIBRARY_SORT_OPTIONS, type LibrarySort } from '@/utils/lastOpened';
import { dayWords } from '@/utils/sessionDates';
import { campaignWords } from './campaignWords';
import type { LibraryLayoutProps } from './useLibraryListing';

function MenuAction({
  label, icon, onChoose, destructive = false,
}: { label: string; icon: React.ReactNode; onChoose: () => void; destructive?: boolean }) {
  return (
    <Button
      variant={destructive ? 'danger' : 'ghost'}
      size="sm"
      onClick={(event) => {
        const disclosure = event.currentTarget.closest('details');
        disclosure?.removeAttribute('open');
        disclosure?.querySelector<HTMLElement>('summary')?.focus();
        onChoose();
      }}
      className="flex min-h-10 w-full justify-start gap-2 px-2.5 text-left pointer-coarse:min-h-11"
    >
      {icon}
      {label}
    </Button>
  );
}

interface CampaignRowProps {
  campaign: Campaign;
  openedAt?: number;
  onOpen: () => void;
  onNewTable: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const CampaignRow: React.FC<CampaignRowProps> = ({ campaign, openedAt, onOpen, onNewTable, onDuplicate, onDelete }) => {
  const confirmDelete = useDeleteCampaignConfirm();
  const words = campaignWords(campaign, openedAt);
  return (
    <article
      data-campaign-entry={campaign.id}
      className="relative flex min-w-0 flex-wrap items-center gap-3 border-b border-white/[0.06] px-3 py-3 transition-colors last:border-b-0 hover:bg-white/[0.025] sm:px-4"
    >
      <CampaignCrest title={campaign.title} size={34} />
      <div className="min-w-0 flex-1 basis-[13rem]">
        <h2 className="truncate font-serif text-[17px] font-semibold leading-tight text-slate-50">{campaign.title}</h2>
        <p className="mt-0.5 truncate text-sm text-slate-400">{words.setting || 'Campaign setting not described yet'}</p>
        {(words.schedule || words.offPath) && (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-amber-200">
            {words.schedule && (
              <span className="inline-flex items-center gap-1.5">
                <Icons.PlayerCharacters className="h-3.5 w-3.5" aria-hidden="true" />
                {words.schedule}
              </span>
            )}
            {words.offPath && <span title={campaign.tableRun?.divergenceNote}>Off the written path</span>}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-1 basis-[12rem] flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400 sm:justify-end">
        {words.opened && <span className="first-letter:uppercase">{words.opened}</span>}
        {words.sessions > 0 && <span>{words.sessions} {words.sessions === 1 ? 'session' : 'sessions'}</span>}
        {words.lastDay && <span>Last session {dayWords(words.lastDay, { month: 'short', day: 'numeric' })}</span>}
      </div>
      <details
        className="relative order-3 sm:order-none"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.currentTarget.removeAttribute('open');
          event.currentTarget.querySelector<HTMLElement>('summary')?.focus();
        }}
      >
        <summary
          role="button"
          aria-label={`More actions for ${campaign.title}`}
          className="flex min-h-10 min-w-10 cursor-pointer list-none items-center justify-center gap-1 rounded-lg px-2 text-slate-300 hover:bg-white/[0.07] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70 [&::-webkit-details-marker]:hidden pointer-coarse:min-h-11"
        >
          <span className="hidden text-xs sm:inline">More actions</span>
          <Icons.ChevronDown className="h-4 w-4" aria-hidden="true" />
        </summary>
        <div
          role="group"
          aria-label={`Actions for ${campaign.title}`}
          className="absolute left-0 top-full z-20 mt-1 w-60 rounded-xl border border-white/10 bg-slate-900 p-1.5 shadow-float sm:left-auto sm:right-0"
        >
          <MenuAction
            label="Start another table"
            icon={<Icons.PlayerCharacters className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />}
            onChoose={onNewTable}
          />
          <MenuAction
            label={`Duplicate ${campaign.title}`}
            icon={<Icons.Duplicate className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />}
            onChoose={onDuplicate}
          />
          <MenuAction
            label={`Delete ${campaign.title}`}
            icon={<Icons.Trash className="h-4 w-4 shrink-0" aria-hidden="true" />}
            onChoose={() => void confirmDelete(campaign.title).then((ok) => ok && onDelete())}
            destructive
          />
        </div>
      </details>
      <Button
        variant="secondary"
        size="sm"
        onClick={onOpen}
        aria-label={`Open campaign “${campaign.title}”`}
        className="order-2 min-h-10 w-full sm:order-none sm:w-auto pointer-coarse:min-h-11"
      >
        <Icons.ArrowRight className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        Open
      </Button>
    </article>
  );
};

/** Desktop layout of the library. */
export const ClassicLibrary: React.FC<LibraryLayoutProps> = ({
  listing, onSwitchCampaign, onCreateCampaign, onDuplicateCampaign, onDeleteCampaign, onNewTable,
}) => {
  const { count, shown, opened, searchTerm, setSearchTerm, searchRef, sort, setSort, sortRef } = listing;
  return (
    <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          className="mb-8"
          eyebrow="Your library"
          icon="AllCampaigns"
          title="All Campaigns"
          description={count === 0
            ? 'No campaigns yet. Create your first one.'
            : `${count} campaign${count === 1 ? '' : 's'}. Open one to continue.`}
          actions={
            <>
              {count > 0 && (
                <>
                  <div className="relative w-full sm:w-64">
                    <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input
                      type="text"
                      ref={searchRef}
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="Search campaigns"
                      aria-label="Search campaigns"
                      className={`${inputBaseClasses} min-h-10 w-full py-2 pl-9 pr-3 text-sm pointer-coarse:min-h-11`}
                    />
                  </div>
                  <select
                    ref={sortRef}
                    value={sort}
                    onChange={(event) => setSort(event.target.value as LibrarySort)}
                    aria-label="Sort campaigns"
                    className={`${inputBaseClasses} min-h-10 w-full px-3 py-2 text-sm sm:w-auto pointer-coarse:min-h-11`}
                  >
                    {LIBRARY_SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </>
              )}
              <Button onClick={onCreateCampaign} className="min-h-10 w-full sm:w-auto pointer-coarse:min-h-11">
                <Icons.Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                New campaign
              </Button>
            </>
          }
        />
        {shown.length > 0 && (
          <div className="overflow-visible rounded-xl border border-white/[0.07] bg-slate-900/45">
            {shown.map((campaign) => (
              <CampaignRow
                key={campaign.id}
                campaign={campaign}
                openedAt={opened[campaign.id]}
                onOpen={() => onSwitchCampaign(campaign.id)}
                onNewTable={() => onNewTable(campaign)}
                onDuplicate={() => onDuplicateCampaign(campaign.id)}
                onDelete={() => onDeleteCampaign(campaign.id)}
              />
            ))}
          </div>
        )}
        {count > 0 && shown.length === 0 && (
          <p className="mt-2 text-sm italic text-slate-400">No campaigns match &ldquo;{searchTerm.trim()}&rdquo;.</p>
        )}
      </div>
    </main>
  );
};
