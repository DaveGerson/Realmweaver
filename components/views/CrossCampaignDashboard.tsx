import React, { useState } from 'react';
import type { Campaign } from '../../types/index';
import { useUiStyle } from '@/utils/uiStyle';
import type { PageLight } from '../common/page';
import { StartTableDialog } from '../dialogs/StartTableDialog';
import { ClassicLibrary } from './library/ClassicLibrary';
import { IllustratedLibrary } from './library/IllustratedLibrary';
import { useLibraryListing, type LibraryActions, type LibraryLayoutProps } from './library/useLibraryListing';

interface CrossCampaignDashboardProps extends LibraryActions {
  campaigns: Campaign[];
  light?: PageLight;
}

/** The library: every campaign, with one search and one order behind both layouts. */
export const CrossCampaignDashboard: React.FC<CrossCampaignDashboardProps> = ({
  campaigns, light = 'light', onStartTable, ...actions
}) => {
  const [tableFor, setTableFor] = useState<Campaign | null>(null);
  const listing = useLibraryListing(campaigns);
  const classic = useUiStyle() === 'classic';
  const layout: LibraryLayoutProps = { ...actions, listing, onNewTable: setTableFor };
  return (
    <>
      {classic ? <ClassicLibrary {...layout} /> : <IllustratedLibrary {...layout} light={light} />}
      {tableFor && (
        <StartTableDialog
          campaign={tableFor}
          onClose={() => setTableFor(null)}
          onStart={(table) => {
            onStartTable(tableFor.id, table);
            setTableFor(null);
          }}
        />
      )}
    </>
  );
};
