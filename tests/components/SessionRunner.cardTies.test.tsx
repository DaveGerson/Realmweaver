// @vitest-environment jsdom
/**
 * SPEC: the people and the place on stage bring what the GM already wrote about them
 * (components/views/session/CardTies.tsx, on ActiveScenePanel's cards).
 *
 * 1. A person's card names the articles, scenes and records tied to them, even when an article
 *    is tied only by its Related Entities and never writes the name.
 * 2. What is kept at the place on stage is on the Location card, with the place's own loot lines.
 * 3. A person's card says what they carry, and what they look like.
 * 4. Three mentions at most, the rest behind one button. Nothing tied, no line.
 * 5. The names are links when the screen can go there, plain words when it cannot.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign, Location, NPC, Scene } from '../../types/index';
import { recordMentions } from '../../utils/backlinkUtils';
import { createDefaultLocation, createDefaultNpc, createDefaultScene } from '../../utils/entityUtils';

const { ActiveScenePanel } = await import('../../components/views/session/ActiveScenePanel');

afterEach(cleanup);

const vesk = { ...createDefaultNpc(), id: 'vesk', name: 'Vesk', description: 'A rope-maker with burnt hands.' } as NPC;
const oona = { ...createDefaultNpc(), id: 'oona', name: 'Oona' } as NPC;
const cellar = { ...createDefaultLocation(), id: 'cellar', name: 'The Wet Cellar', loot: [{ id: 'l1', description: 'A tin of lamp oil', claimed: false }] } as unknown as Location;
const scene = { ...createDefaultScene(), id: 's1', title: 'Below', npcIds: ['vesk', 'oona'], locationId: 'cellar' } as Scene;

const article = (id: string, title: string) => ({ id, title, content: 'Nobody is named here.', category: 'lore', relatedEntityIds: ['vesk'] });

const campaignWith = (over: Record<string, unknown> = {}) => ({
  id: 'c', title: 'Saltmere', npcs: [vesk, oona], locations: [cellar], factions: [], items: [], articles: [], plots: [], notes: [],
  secrets: [], playerCharacters: [], sessionLogs: [], adventures: [{ id: 'a', title: 'Tides', scenes: [scene] }], ...over,
}) as unknown as Campaign;

const renderPanel = (campaign: Campaign, onNavigate?: () => void) => render(
  <ActiveScenePanel
    activeScene={scene}
    activeSceneLocation={cellar}
    activeSceneNpcs={[vesk, oona]}
    sceneNpcRelationshipMap={new Map()}
    castDynamicsSummary={null}
    campaign={campaign}
    previousSession={null}
    mobileTab="active"
    onAdvanceScene={vi.fn()}
    onNavigate={onNavigate}
  />,
);

describe('a person on stage', () => {
  it('brings the article tied to them only by its Related Entities, and nobody else gets the line', () => {
    renderPanel(campaignWith({ articles: [article('war', 'The Rope War')] }));
    expect(screen.getAllByText('Mentioned in')).toHaveLength(1);
    expect(screen.getByText(/The Rope War/)).toBeTruthy();
  });

  it('shows how they look and what they carry', () => {
    renderPanel(campaignWith({ items: [{ id: 'lens', name: 'Storm Lens', holderId: 'vesk' }] }));
    expect(screen.getByText('A rope-maker with burnt hands.')).toBeTruthy();
    expect(screen.getByText('Carries').parentElement?.textContent).toContain('Storm Lens');
    expect(screen.queryByText('Kept here')?.parentElement?.textContent).not.toContain('Storm Lens');
  });

  it('names three mentions, then the rest after one press', () => {
    const titles = ['Ash', 'Brine', 'Cord', 'Dusk', 'Ebb', 'Fog'];
    const campaign = campaignWith({ articles: titles.map(title => article(title, title)) });
    renderPanel(campaign);
    const line = () => screen.getByText('Mentioned in').parentElement?.textContent ?? '';
    const named = () => recordMentions(campaign, 'vesk', 'npc').filter(entry => line().includes(entry.name));
    expect(named()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /3 more/ }));
    expect(named()).toHaveLength(6);
  });
});

describe('the place on stage', () => {
  it('names what is kept there: held items, then its own finds', () => {
    renderPanel(campaignWith({ items: [{ id: 'lens', name: 'Storm Lens', holderId: 'cellar' }] }));
    const words = screen.getByText('Kept here').parentElement?.textContent ?? '';
    expect(words.indexOf('Storm Lens')).toBeGreaterThan(-1);
    expect(words.indexOf('A tin of lamp oil')).toBeGreaterThan(words.indexOf('Storm Lens'));
  });

  it('brings the articles tied to it', () => {
    renderPanel(campaignWith({ articles: [{ ...article('flood', 'The Flood Year'), relatedEntityIds: ['cellar'] }] }));
    expect(screen.getByText('Mentioned in').parentElement?.textContent).toContain('The Flood Year');
  });
});

describe('the names', () => {
  const campaign = campaignWith({ articles: [article('war', 'The Rope War')] });

  it('open their card where the screen can go there', () => {
    renderPanel(campaign, vi.fn());
    expect(screen.getByRole('button', { name: /The Rope War/ })).toBeTruthy();
  });

  it('are plain words where it cannot', () => {
    renderPanel(campaign);
    expect(screen.queryByRole('button', { name: /The Rope War/ })).toBeNull();
  });
});
