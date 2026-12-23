// @vitest-environment jsdom
/**
 * "Who and what this is about", on a plot and an article: the ties are found by name, a relic and a hero among them,
 * and shown as chips. A tie this list does not offer stays on the record.
 */
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Article, Campaign, Plot } from '@/types/index';
import { computeBacklinks } from '@/utils/backlinkUtils';
import { TEST_TIMEOUT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock('@/services/aiService', () => ({ generateScene: vi.fn(), generateEnhancedText: vi.fn(), generateArticle: vi.fn() }));
const h = vi.hoisted(() => ({ state: { campaigns: [] as unknown[], activeCampaignId: 'saltmere' } }));
vi.mock('@/services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {}, getState: () => h.state, getActiveCampaign: () => h.state.campaigns[0], isPinned: () => false,
  },
}));

const plot = { id: 'arc', title: 'The salt debt', status: 'active', description: '', relatedEntityIds: ['adv', 'gone'] } as unknown as Plot;
const campaign = {
  id: 'saltmere', title: 'Saltmere', setting: '', settingType: 'custom',
  npcs: [{ id: 'vesk', name: 'Vesk', relationships: [] }, { id: 'ilsa', name: 'Ilsa Marren', aliases: ['The Lampwright'], relationships: [] }],
  locations: [{ id: 'quay', name: 'The Quay' }], factions: [{ id: 'wardens', name: 'Lamp Wardens', memberIds: [] }],
  items: [{ id: 'lens', name: 'Storm Lens' }], adventures: [{ id: 'adv', title: 'Tides', scenes: [] }], articles: [],
  playerCharacters: [{ id: 'mira', characterSocial: { characterName: 'Mira of the Storm' } }],
  plots: [plot], notes: [], sessionLogs: [], secrets: [],
} as unknown as Campaign;
h.state.campaigns = [campaign];

const { PlotEditor } = await import('@/components/editors/PlotEditor');
const { ArticleEditor } = await import('@/components/editors/ArticleEditor');
const { DialogShell } = await import('@/components/common/DialogShell');
const { ConfirmDialogProvider } = await import('@/hooks/useConfirmDialog');

afterEach(cleanup);

function PlotPage({ saved, onNavigate }: { saved: (plot: Plot) => void; onNavigate?: () => void }) {
  const [held, setHeld] = useState(plot);
  return (
    <ConfirmDialogProvider>
      <PlotEditor
        plot={held} campaign={campaign} isMockMode onDelete={() => {}} onNavigate={onNavigate}
        onUpdate={(_, change) => { const next = { ...held, ...change }; setHeld(next); saved(next); }}
      />
    </ConfirmDialogProvider>
  );
}

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Add a tie' }));
const type = (words: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Find by name' }), { target: { value: words } });
/** The rows of the open list. */
const rows = () => screen.queryAllByRole('button').filter((row) => row.hasAttribute('aria-pressed')).map((row) => row.textContent);
const chip = (name: string) => screen.queryByRole('button', { name: `Remove ${name}` });

describe('what a plot is about', () => {
  it('takes an item and a hero found by name, and keeps the ties it does not offer', () => {
    const saved = vi.fn<(plot: Plot) => void>();
    render(<PlotPage saved={saved} />);
    open();
    expect(rows()).toEqual(['Ilsa Marren', 'Vesk', 'Mira of the Storm', 'The Quay', 'Lamp Wardens', 'Storm Lens']);
    type('storm');
    expect(rows()).toEqual(['Mira of the Storm', 'Storm Lens']);
    fireEvent.click(screen.getByRole('button', { name: 'Storm Lens' }));
    // It stays open for the next one.
    fireEvent.click(screen.getByRole('button', { name: 'Mira of the Storm' }));
    expect(saved.mock.lastCall?.[0].relatedEntityIds).toEqual(['adv', 'gone', 'lens', 'mira']);

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(chip('Storm Lens')).toBeTruthy();
    fireEvent.click(chip('Mira of the Storm')!);
    expect(saved.mock.lastCall?.[0].relatedEntityIds).toEqual(['adv', 'gone', 'lens']);
    expect(chip('Mira of the Storm')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a tie' }));
  });

  it('finds a person by another of their names, and their chip opens them', () => {
    const onNavigate = vi.fn();
    render(<PlotPage saved={() => {}} onNavigate={onNavigate} />);
    open();
    type('lampwright');
    expect(rows()).toEqual(['Ilsa Marren']);
    fireEvent.click(screen.getByRole('button', { name: 'Ilsa Marren' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show quick info for Ilsa Marren' }));
    fireEvent.click(screen.getByRole('button', { name: 'View Ilsa Marren' }));
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith('npc', 'ilsa');
  });

  it('is on the page of each place it is about', () => {
    const withPlace = { ...campaign, plots: [{ ...plot, relatedEntityIds: ['quay'] }] } as Campaign;
    expect(computeBacklinks('quay', 'location', withPlace).plot?.map(({ name }) => name)).toEqual(['The salt debt']);
  });
});

describe('what an article is about', () => {
  const draft = { id: 'preview', title: 'The founding', content: '', category: 'history', relatedEntityIds: [] } as unknown as Article;

  function Draft() {
    const [held, setHeld] = useState(draft);
    return (
      <ArticleEditor
        isPreview article={held} allArticles={[]} allNpcs={campaign.npcs} allLocations={campaign.locations}
        allFactions={campaign.factions} allItems={campaign.items} isMockMode onDelete={() => {}}
        onUpdate={(_, change) => setHeld((was) => ({ ...was, ...change }))}
      />
    );
  }

  it('shows the chosen records on an article not saved yet, and offers no hero', () => {
    render(<ConfirmDialogProvider><Draft /></ConfirmDialogProvider>);
    expect(screen.getByText('Nobody and nothing tied to this yet.')).toBeTruthy();
    open();
    type('storm');
    expect(rows()).toEqual(['Storm Lens']);
    fireEvent.click(screen.getByRole('button', { name: 'Storm Lens' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(chip('Storm Lens')).toBeTruthy();
    expect(screen.queryByText('Nobody and nothing tied to this yet.')).toBeNull();
  });

  it('in a dialog, Escape closes the list and leaves the draft open', () => {
    const onClose = vi.fn();
    render(<ConfirmDialogProvider><DialogShell isOpen onClose={onClose} ariaLabel="Draft"><Draft /></DialogShell></ConfirmDialogProvider>);
    const dialog = within(screen.getByRole('dialog', { name: 'Draft' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Add a tie' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Find by name' }), { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: 'Find by name' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog.getByRole('button', { name: 'Add a tie' }), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
