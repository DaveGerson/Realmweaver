/**
 * The whole App on one campaign at one address. The test file mocks `campaignService` with a store that does not
 * persist (as `appShellA11y.test.tsx` does) before it imports this.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import App from '../../App';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { ToastProvider } from '../../hooks/useToast';
import { campaignService } from '../../services/campaignService';
import type { Campaign } from '../../types/index';
import { releaseTitle } from '../../utils/titleFirst';
import { WAIT } from './waits';

/** Opens the campaign on `page`, as a reload at that address does. */
export async function openAppAt(campaign: Campaign, page: string): Promise<void> {
  releaseTitle();
  window.history.replaceState(null, '', `/doc/${campaign.id}/${page}`);
  campaignService._updateState((draft) => {
    draft.campaigns = [campaign];
    draft.activeCampaignId = campaign.id;
    draft.appStatus = 'editing';
  });
  render(<ToastProvider><ConfirmDialogProvider><App /></ConfirmDialogProvider></ToastProvider>);
  await waitFor(() => expect(screen.getByRole('main')).toBeTruthy(), WAIT);
  await waitFor(() => expect(window.location.pathname).toBe(`/doc/${campaign.id}/${page}`), WAIT);
}
