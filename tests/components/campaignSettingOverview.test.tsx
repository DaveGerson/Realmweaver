// @vitest-environment jsdom
/** The transcription key on Setting Overview is folded away and never printed. */
import React, { useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign } from '../../types/index';
import { campaign } from '../helpers/records';

vi.mock(import('../../services/campaignService'), async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

import { campaignService } from '../../services/campaignService';
import { CampaignSettingEditor } from '../../components/editors/CampaignSettingEditor';

const stored = () => campaignService.getState().campaigns[0];

const key = () => screen.queryByLabelText<HTMLInputElement>('Google Cloud API key');
const fold = () => screen.getByRole('button', { name: /live transcription/i });

function Page() {
  const doc = useSyncExternalStore(campaignService.subscribe, stored);
  return <CampaignSettingEditor campaign={doc} onUpdate={campaignService.updateCampaign} isMockMode />;
}

function show(over: Partial<Campaign> = {}) {
  campaignService._updateState(draft => {
    draft.campaigns = [campaign('A', over)] as never;
    draft.activeCampaignId = 'A';
    draft.appStatus = 'editing';
  });
  return render(<Page />);
}

afterEach(cleanup);

describe('the transcription key', () => {
  it('is saved from the fold, said to be saved, and never printed', () => {
    const { container, unmount } = show();
    expect(key()).toBeNull();
    fireEvent.click(fold());
    fireEvent.change(key()!, { target: { value: 'a-made-up-key' } });
    fireEvent.blur(key()!);
    expect(stored().gcpApiKey).toBe('a-made-up-key');
    expect(fold().textContent).toContain('key saved');
    expect(container.textContent).not.toContain('a-made-up-key');
    expect(key()!.type).toBe('password');
    unmount();
    render(<Page />);
    expect(fold().textContent).toContain('key saved');
  });
});
