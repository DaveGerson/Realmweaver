// @vitest-environment jsdom
/** The Scenes tab moves a scene up or down where its number is, by keyboard and touch. */
import React, { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Adventure, Scene } from '../../types/index';
import { campaign } from '../helpers/records';

vi.mock(import('../../services/campaignService'), async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

import { campaignService } from '../../services/campaignService';
import { AdventureEditor } from '../../components/editors/AdventureEditor';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';

const scene = (id: string): Scene =>
  ({ id, title: id, type: 'social', status: 'planned', readAloudText: '', gmNotes: '', rewards: '', npcIds: [], skillChecks: [] });
const noop = () => {};
const open = () => campaignService.getState().campaigns[0];
const saved = () => open().adventures[0].scenes.map(s => s.id).join('');
const shown = () => screen.getAllByTitle(/^Open/).map(row => row.textContent).join(' ');
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

function Page({ isPreview = false }) {
  const document = useSyncExternalStore(campaignService.subscribe, open);
  return (
    <ConfirmDialogProvider>
      <AdventureEditor adventure={document.adventures[0]} campaign={document} onUpdate={noop} onNavigate={noop} isPreview={isPreview} />
    </ConfirmDialogProvider>
  );
}

function openScenes(ids: string, isPreview = false) {
  const adventure: Adventure = { id: 'adv', title: 'adv', hook: '', theme: '', level: 1, scenes: [...ids].map(scene) };
  campaignService._updateState((d) => {
    d.campaigns = [campaign('A', { adventures: [adventure] })] as never;
    d.activeCampaignId = 'A';
  });
  render(<Page isPreview={isPreview} />);
  fireEvent.click(screen.getByRole('tab', { name: /^Scenes/ }));
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the running order on the Scenes tab', () => {
  it('moves one scene past its neighbour, and the numbers follow', () => {
    openScenes('ABC');
    fireEvent.click(button('Move C up'));
    expect(saved()).toBe('ACB');
    expect(shown()).toMatch(/1A.*2C.*3B/);
    fireEvent.click(button('Move A down'));
    expect(saved()).toBe('CAB');
    expect(screen.getByRole('status').textContent).toBe('A is now scene 2 of 3.');
  });

  it('has no way up from the top or down from the end', () => {
    openScenes('ABC');
    expect([button('Move A up').disabled, button('Move A down').disabled]).toEqual([true, false]);
    expect([button('Move C up').disabled, button('Move C down').disabled]).toEqual([false, true]);
  });

  it('keeps the focus with the scene that moved, on its other button once it can go no further', () => {
    openScenes('ABC');
    button('Move A down').focus();
    fireEvent.click(button('Move A down'));
    expect(document.activeElement).toBe(button('Move A down'));
    fireEvent.click(button('Move A down'));
    expect(document.activeElement).toBe(button('Move A up'));
  });

  it('is not offered for a single scene or an unsaved adventure', () => {
    openScenes('A');
    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull();
    cleanup();
    openScenes('AB', true);
    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull();
  });
});
