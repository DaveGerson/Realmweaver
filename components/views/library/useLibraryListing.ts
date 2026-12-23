import { useMemo, useRef, useState } from 'react';
import type { Campaign } from '../../../types/index';
import { useLayoutFocus } from '@/hooks/useLayoutFocus';
import { readLastOpened, readLibrarySort, saveLibrarySort, sortCampaigns, type LibrarySort } from '@/utils/lastOpened';
import type { NewTable } from '../../dialogs/StartTableDialog';

export interface LibraryActions {
  onSwitchCampaign: (id: string) => void;
  onCreateCampaign: () => void;
  onDuplicateCampaign: (id: string) => void;
  onDeleteCampaign: (id: string) => void;
  /** Runs the same campaign for another group, from its preparation. */
  onStartTable: (id: string, table: NewTable) => void;
}

/** One search and one order, kept when the layout changes. */
export function useLibraryListing(campaigns: Campaign[]) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sort, setSortState] = useState<LibrarySort>(readLibrarySort);
  const [opened] = useState(readLastOpened);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchRef = useLayoutFocus(searchInput);
  const sortRef = useLayoutFocus<HTMLSelectElement>();

  const wanted = searchTerm.trim().toLowerCase();
  const shown = useMemo(
    () =>
      sortCampaigns(campaigns, sort, opened).filter(
        (campaign) =>
          !wanted || [campaign.title, campaign.setting, campaign.officialSetting].some((text) => text?.toLowerCase().includes(wanted)),
      ),
    [campaigns, sort, opened, wanted],
  );
  const setSort = (next: LibrarySort) => {
    setSortState(next);
    saveLibrarySort(next);
  };
  return { count: campaigns.length, shown, opened, searchTerm, setSearchTerm, searchInput, searchRef, sort, setSort, sortRef };
}

/** What both layouts are given. */
export interface LibraryLayoutProps extends Omit<LibraryActions, 'onStartTable'> {
  listing: ReturnType<typeof useLibraryListing>;
  /** Opens the "Start another table" form for a campaign. */
  onNewTable: (campaign: Campaign) => void;
}
