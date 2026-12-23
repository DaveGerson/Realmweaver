// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { EditorView } from '../../../types/index';
import { CampaignSidebar } from '../../../components/layout/CampaignSidebar';
import type { Campaign } from '../../../types/index';

afterEach(cleanup);
const campaign = {
  id: 'navigation-campaign', title: 'The Glass Coast', setting: 'An invented coast',
  settingType: 'custom', dmStyle: 'power', featureOverrides: {},
  npcs: [{ id: 'harbour-keeper', name: 'Harbour Keeper' }],
  locations: [], factions: [], items: [], articles: [], sessionLogs: [], playerCharacters: [],
  plots: [], notes: [], secrets: [],
  adventures: [{ id: 'bell', title: 'The Glass Bell', scenes: [{ id: 'harbour', title: 'At the Harbour', type: 'exploration' }] }],
} as unknown as Campaign;
const selectedIds = {
  adventure: null, scene: null, npc: null, location: null, faction: null, item: null,
  article: null, sessionLog: null, playerCharacter: null, plot: null, note: null,
};
const base = { campaign, selectedIds, onSelectView: vi.fn(), onSelect: vi.fn(), onShowGenerator: vi.fn(), onReorderScene: vi.fn() };

describe('DM navigation disclosure', () => {
  it('reveals the selected scene and nested lore ancestors', () => {
    const { rerender } = render(<CampaignSidebar {...base} activeView="adventures" selectedIds={{ ...selectedIds, scene: 'harbour' }} />);
    expect(screen.getByTitle('At the Harbour')).toBeTruthy();
    const withLore = { ...campaign, articles: [
      { id: 'coast', title: 'Coast', parentArticleId: null },
      { id: 'harbour-lore', title: 'Harbour Customs', parentArticleId: 'coast' },
    ] } as unknown as Campaign;
    rerender(<CampaignSidebar {...base} campaign={withLore} activeView="lorebook" selectedIds={{ ...selectedIds, article: 'harbour-lore' }} />);
    expect(screen.getByTitle('Harbour Customs')).toBeTruthy();
  });

  it('keeps destinations visible without expanding the campaign catalog', () => {
    render(<CampaignSidebar {...base} activeView="tonight" />);
    for (const name of ['Party & Characters', 'Session Timeline', 'Adventures', 'NPCs']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name}`) })).toBeTruthy();
    }
    expect(screen.queryByTitle('Harbour Keeper')).toBeNull();
    expect(screen.queryByTitle('The Glass Bell')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^NPCs/ }));
    expect(screen.getByTitle('Harbour Keeper')).toBeTruthy();
  });

  it('reveals search matches then restores the previous disclosure', async () => {
    render(<CampaignSidebar {...base} activeView="tonight" />);
    const search = screen.getByPlaceholderText(/filter/i);
    fireEvent.change(search, { target: { value: 'Harbour' } });
    await waitFor(() => expect(screen.getByTitle('Harbour Keeper')).toBeTruthy());
    fireEvent.change(search, { target: { value: '' } });
    await waitFor(() => expect(screen.queryByTitle('Harbour Keeper')).toBeNull());
  });

  it('finds a record by any of its names, an article below another included', async () => {
    const named = { ...campaign,
      npcs: [{ id: 'keeper', name: 'Harbour Keeper', aliases: ['Gullmother'] }], locations: [{ id: 'quay', name: 'The Quay', aliases: ['Gull Steps'] }],
      articles: [{ id: 'coast', title: 'Coast' }, { id: 'war', title: 'The Rope War', aliases: ['The Gull Winter'], parentArticleId: 'coast' }],
    } as unknown as Campaign;
    render(<CampaignSidebar {...base} campaign={named} activeView="tonight" />);
    fireEvent.change(screen.getByPlaceholderText(/filter/i), { target: { value: ' GULL' } });
    await waitFor(() => expect(screen.getByTitle('Harbour Keeper')).toBeTruthy());
    expect(screen.getByTitle('The Quay')).toBeTruthy();
    expect(screen.getByTitle('The Rope War')).toBeTruthy();
    expect(screen.queryByTitle('Coast')).toBeNull();
  });

  it('says it only checked names, and hands the words on to the search of everything', async () => {
    const onSearchAll = vi.fn();
    render(<CampaignSidebar {...base} activeView="tonight" onSearchAll={onSearchAll} />);
    fireEvent.change(screen.getByPlaceholderText(/filter/i), { target: { value: 'oil' } });
    expect(await screen.findByText(/No names match/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /oil/ }));
    expect(onSearchAll).toHaveBeenCalledExactlyOnceWith('oil');
  });

  it('opens the current character or entity path without reopening stale selections', () => {
    const ids = { ...selectedIds, npc: 'harbour-keeper' };
    const { rerender } = render(<CampaignSidebar {...base} selectedIds={ids} activeView="npcs" />);
    expect(screen.getByTitle('Harbour Keeper')).toBeTruthy();
    rerender(<CampaignSidebar {...base} selectedIds={ids} activeView="tonight" />);
    expect(screen.queryByTitle('Harbour Keeper')).toBeNull();
  });
});

describe('Collapse on the selected path', () => {
  const twoScenes = { ...campaign, adventures: [{ id: 'bell', title: 'The Glass Bell', scenes: [
    { id: 'harbour', title: 'At the Harbour', type: 'exploration' },
    { id: 'lighthouse', title: 'The Lighthouse', type: 'exploration' },
  ] }] } as unknown as Campaign;
  const lore = { ...campaign, articles: [
    { id: 'coast', title: 'Coast', parentArticleId: null },
    { id: 'harbour-lore', title: 'Harbour Customs', parentArticleId: 'coast' },
  ] } as unknown as Campaign;

  it('closes the selected scene’s adventure, keeps it closed while that scene stays selected, and opens it for a new scene', () => {
    const at = (scene: string, doc: Campaign = twoScenes) =>
      <CampaignSidebar {...base} campaign={doc} activeView="adventures" selectedIds={{ ...selectedIds, adventure: 'bell', scene }} />;
    const { rerender } = render(at('harbour'));
    expect(screen.getByTitle('At the Harbour')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse scenes of The Glass Bell' }));
    expect(screen.queryByTitle('At the Harbour')).toBeNull();
    expect(screen.getByRole('button', { name: 'Expand scenes of The Glass Bell' }).getAttribute('aria-expanded')).toBe('false');
    // The GM edits the scene: a new campaign object and a new selection object, the same scene.
    const edited = { ...twoScenes, adventures: twoScenes.adventures.map(adventure => ({ ...adventure, scenes: [...adventure.scenes] })) } as Campaign;
    rerender(at('harbour', edited));
    expect(screen.queryByTitle('At the Harbour')).toBeNull();
    // A scene opened from elsewhere (the command palette, a recent item): its adventure opens again.
    rerender(at('lighthouse', edited));
    expect(screen.getByTitle('The Lighthouse')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Collapse scenes of The Glass Bell' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('closes a lore branch on the selected article’s path', () => {
    render(<CampaignSidebar {...base} campaign={lore} activeView="lorebook" selectedIds={{ ...selectedIds, article: 'harbour-lore' }} />);
    expect(screen.getByTitle('Harbour Customs')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sub-articles of Coast' }));
    expect(screen.queryByTitle('Harbour Customs')).toBeNull();
    expect(screen.getByRole('button', { name: 'Expand sub-articles of Coast' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the open list in one click, as the app clears the selection, and a pick from elsewhere opens it again', () => {
    function Rail() {
      const [view, setView] = useState<EditorView>('npcs');
      const [ids, setIds] = useState({ ...selectedIds, npc: 'harbour-keeper' as string | null });
      return (
        <>
          {/* App's handleSelectView (useEntitySelection): a row click moves to the view and clears the selection. */}
          <CampaignSidebar {...base} activeView={view} selectedIds={ids}
            onSelectView={(next) => { setView(next); setIds({ ...selectedIds, npc: null }); }} />
          {/* App's handleSelect('npc', …), as the command palette or a recent item calls it. */}
          <button type="button" onClick={() => { setView('npcs'); setIds({ ...selectedIds, npc: 'harbour-keeper' }); }}>Palette: Harbour Keeper</button>
        </>
      );
    }
    render(<Rail />);
    const row = () => screen.getByRole('button', { name: /^NPCs/ });
    expect(screen.getByTitle('Harbour Keeper')).toBeTruthy();
    fireEvent.click(row());
    expect(screen.queryByTitle('Harbour Keeper')).toBeNull();
    expect(row().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Palette: Harbour Keeper' }));
    expect(screen.getByTitle('Harbour Keeper')).toBeTruthy();
    expect(row().getAttribute('aria-expanded')).toBe('true');
  });
});
