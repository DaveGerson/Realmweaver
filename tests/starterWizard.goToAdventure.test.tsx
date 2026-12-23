// @vitest-environment jsdom
/** The end of the starter wizard: "Go to Adventure" opens the adventure it has just saved, not the list it is in. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type * as CampaignServiceModule from '@/services/campaignService';
import type { BatchAddData } from '@/types/index';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { TEST_TIMEOUT, WAIT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

// Real store behaviour, nothing saved.
vi.mock('@/services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

vi.mock('@/services/aiService', () => ({ analyzeWritingStyle: async () => null, getLiveProviderConfigurationError: () => null }));

// The wizard's own steps have their own tests: this one is at its last, with its save made.
vi.mock('@/components/views/FirstCampaignWizard', () => ({
  FirstCampaignWizard: ({ onComplete }: { onComplete: (view: 'npcs' | 'adventures') => void }) => (
    <>
      <button onClick={() => onComplete('adventures')}>Go to Adventure</button>
      <button onClick={() => onComplete('npcs')}>Explore Your World</button>
    </>
  ),
}));

const { default: App } = await import('../App');
const { campaignService } = await import('@/services/campaignService');

const saved = (adventures: string[]) => ({
  npcs: [{ name: 'Ilsa' }], locations: [], factions: [], items: [], adventures: adventures.map(title => ({ title, scenes: [] })),
}) as unknown as BatchAddData;

afterEach(() => {
  cleanup();
  for (const { id } of [...campaignService.getState().campaigns]) campaignService.deleteCampaign(id);
});

async function atTheLastStep(adventures: string[]) {
  campaignService.createCampaign('Saltmere', 'A drowned coast.');
  render(<ToastProvider><ConfirmDialogProvider><App /></ConfirmDialogProvider></ToastProvider>);
  await screen.findByRole('button', { name: 'Go to Adventure' }, WAIT);
  act(() => { campaignService.batchAddToCampaign(saved(adventures)); });
}

it('opens the adventure it saved', async () => {
  await atTheLastStep(['The Bell Below']);
  fireEvent.click(screen.getByRole('button', { name: 'Go to Adventure' }));
  expect(await screen.findByRole('heading', { name: 'The Bell Below', level: 1 }, WAIT)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Explore Your World' })).toBeNull();
});

it('still opens the cast on the other button', async () => {
  await atTheLastStep(['The Bell Below']);
  fireEvent.click(screen.getByRole('button', { name: 'Explore Your World' }));
  expect(await screen.findByRole('heading', { name: 'Ilsa' }, WAIT)).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'The Bell Below', level: 1 })).toBeNull();
});
