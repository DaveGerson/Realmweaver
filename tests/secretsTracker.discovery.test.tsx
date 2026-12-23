// @vitest-environment jsdom
/** The Leads tracker against a real store: reveal, take back, and what one character alone knows. */
import React, { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SecretsTracker } from '../components/tools/SecretsTracker';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { campaignService } from '../services/campaignService';
import { createDefaultPlayerCharacter } from '../utils/entityUtils';

const Tracker: React.FC = () => {
  const campaign = useSyncExternalStore(campaignService.subscribe, campaignService.getActiveCampaign);
  return <ConfirmDialogProvider><SecretsTracker campaign={campaign!} activeSessionId={campaign!.activeSessionId} /></ConfirmDialogProvider>;
};

beforeEach(() => {
  campaignService.prepareNewCampaign();
  campaignService.createCampaign('The Ashen Compact', 'A dying empire', 'custom');
  campaignService.createSecret({ title: 'The seal is broken', content: 'From the inside.', category: 'clue' });
  const pc = createDefaultPlayerCharacter();
  campaignService.createPlayerCharacter({ ...pc, characterSocial: { ...pc.characterSocial, characterName: 'Kess' } });
});
afterEach(cleanup);

const takeBack = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^Take back/ }));
  // A lead a session log holds is asked about first.
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Take it back' })));
};

describe('SecretsTracker', () => {
  it('records into the live session, says where, and takes it back', async () => {
    campaignService.goLive(campaignService.createFreeformSession('The Low Road'));
    render(<Tracker />);
    fireEvent.click(screen.getByRole('button', { name: /^Party learned this/ }));
    expect(screen.getByText(/The Low Road/)).toBeTruthy();
    const live = () => campaignService.getActiveCampaign()!.sessionLogs[0].structuredNotes!.map(entry => entry.type);
    expect(live()).toContain('discovery');

    await takeBack();
    expect(live()).not.toContain('discovery');
    expect(screen.getByRole('button', { name: /^Party learned this/ })).toBeTruthy();
  });

  it('records one character without telling the party', async () => {
    render(<Tracker />);
    fireEvent.click(screen.getByRole('button', { name: /^Only one character learned this/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Kess learned this alone/ }));
    expect(screen.getByText(/Learned .*Kess/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Party learned this/ })).toBeTruthy();

    await takeBack();
    expect(screen.queryByText(/Learned .*Kess/)).toBeNull();
  });
});
