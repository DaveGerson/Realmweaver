// @vitest-environment jsdom
/** The Leads tracker against a real store: reveal, take back, and what one character alone knows. */
import React, { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

describe('SecretsTracker', () => {
  it('reveals into the live session, says where, and takes it back', () => {
    campaignService.goLive(campaignService.createFreeformSession('The Low Road'));
    render(<Tracker />);
    fireEvent.click(screen.getByRole('button', { name: 'Reveal to players' }));
    expect(screen.getByText('Party knows: learned in The Low Road')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Mark as unrevealed' }));
    expect(screen.queryByText(/Party knows/)).toBeNull();
  });

  it('records one character without telling the party', () => {
    render(<Tracker />);
    fireEvent.click(screen.getByRole('button', { name: 'Expand details' }));
    const pcId = campaignService.getActiveCampaign()!.playerCharacters[0].id;
    fireEvent.change(screen.getByRole('combobox', { name: 'Learned by one character' }), { target: { value: pcId } });
    expect(screen.getByText('Known by Kess (outside a session)')).toBeTruthy();
    expect(screen.queryByText(/Party knows/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Take back' }));
    expect(screen.queryByText(/Known by/)).toBeNull();
  });
});
