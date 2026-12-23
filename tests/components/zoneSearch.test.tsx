// @vitest-environment jsdom
/**
 * A tactical GM finds "rope bridge". The search bar finds a zone by its name or by a tag, says which place it is in,
 * and opens that place at its battlefield with the zone in hand, on the classic editor and on the illustrated page.
 */
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Campaign, Location, Zone } from '@/types/index';
import { restoreViewport, setLayoutViewport } from '@/tests/helpers/layoutViewport';
import { TEST_TIMEOUT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('@/services/aiService', () => ({
  generateNpc: vi.fn(), generatePoiFromLoot: vi.fn(), generateEnhancedText: vi.fn(), generateLocationAspects: vi.fn(),
}));
vi.mock('@/services/campaignService', () => {
  const state = { campaigns: [], activeCampaignId: 'camp', saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' };
  return {
    campaignService: {
      subscribe: () => () => {}, getState: () => state, getActiveCampaign: () => undefined,
      inDocument: (_id: string, write: () => unknown) => write(),
    },
  };
});

const { CommandPalette } = await import('@/components/common/CommandPalette');
const { LocationEditor } = await import('@/components/editors/LocationEditor');
const { ConfirmDialogProvider } = await import('@/hooks/useConfirmDialog');

const zone = (id: string, label: string, tags: string[] = [], adjacent: string[] = []): Zone =>
  ({ id, label, tags, adjacent, seen: false });
const place = (id: string, name: string, zones?: Zone[]) => ({
  id, name, description: `${name}, in the hills.`, secrets: '', subLocationIds: [], connections: [],
  pointsOfInterest: [], loot: [], history: [], zones,
}) as unknown as Location;

const gorge = place('loc/gorge', 'Whistling Gorge', [
  { ...zone('near', 'Near ledge', ['high ground'], ['bridge']), ground: 'Slick with spray', ways: [{ to: 'bridge', words: 'a running jump' }] },
  zone('bridge', 'The rope bridge', ['chokepoint', 'over a drop'], ['near', 'gone']),
  zone('draft', ' ', ['chokepoint']),
]);
const tower = place('tower', 'Old Lighthouse', [zone('near', 'Lamp room'), zone('stair', 'Winding stair', ['Chokepoint'])]);
const campaign = {
  id: 'camp', title: 'Hills', npcs: [], locations: [gorge, tower], factions: [], items: [], adventures: [], articles: [],
  sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
} as unknown as Campaign;

const noop = () => {};

/** The page round the search bar: it opens the place it is asked for, over the one already open. */
function Page({ start, opened }: { start?: Location; opened: (id: string) => void }) {
  const [shown, show] = useState(start?.id);
  const [searching, search] = useState(true);
  const location = campaign.locations.find(one => one.id === shown);
  const select = { onSelectNpc: noop, onSelectFaction: noop, onSelectItem: noop, onSelectAdventure: noop, onSelectArticle: noop,
    onSelectSessionLog: noop, onSelectPlot: noop, onSelectPlayerCharacter: noop, onSelectScene: noop, onSelectNote: noop, onOpenCoach: noop };
  return (
    <ConfirmDialogProvider>
      {location && (
        <LocationEditor location={location} allLocations={campaign.locations} campaign={campaign} onUpdate={noop} onDelete={noop} isMockMode={false} />
      )}
      <button type="button" onClick={() => search(true)}>Search again</button>
      <CommandPalette
        isOpen={searching} onClose={() => search(false)} npcs={[]} locations={campaign.locations} factions={[]} items={[]}
        adventures={[]} articles={[]} sessionLogs={[]} plots={[]} playerCharacters={[]} notes={[]} recentItems={[]}
        onSelectLocation={(id) => { opened(id); show(id); }} onNavigateTo={noop} {...select}
      />
    </ConfirmDialogProvider>
  );
}

function find(words: string): HTMLElement[] {
  fireEvent.change(screen.getByRole('combobox'), { target: { value: words } });
  return screen.queryAllByRole('option');
}

const zoneInHand = () => document.activeElement?.closest('[role="group"]')?.getAttribute('aria-label');

afterEach(() => {
  cleanup();
  restoreViewport();
});

describe('a zone in the search bar', () => {
  it('is found by its name, with the place it is in', () => {
    render(<Page opened={noop} />);
    const [found, ...more] = find('rope bridge');
    expect(more).toEqual([]);
    expect(found.textContent).toContain('The rope bridge');
    expect(found.textContent).toContain('Whistling Gorge');
  });

  it('is found by its tag, so one tag lists both chokepoints and no unnamed draft', () => {
    render(<Page opened={noop} />);
    const found = within(screen.getByRole('listbox'));
    expect(find('chokepoint')).toHaveLength(2);
    expect(found.getByRole('option', { name: /The rope bridge/ })).toBeTruthy();
    expect(found.getByRole('option', { name: /Winding stair.*Old Lighthouse/ })).toBeTruthy();
  });

  it('is found by the GM’s words for its ground and for a way out of it, at the side they were typed', () => {
    render(<Page opened={noop} />);
    for (const words of ['slick with spray', 'running jump']) {
      const [found, ...more] = find(words);
      expect(more).toEqual([]);
      expect(found.textContent).toContain('Near ledge');
    }
  });

  it.each(['classic', 'illustrated'] as const)('opens its place at the battlefield, on the %s layout', async (layout) => {
    setLayoutViewport(layout);
    const opened = vi.fn();
    render(<Page start={tower} opened={opened} />);
    fireEvent.click(find('rope bridge')[0]);
    expect(opened).toHaveBeenCalledExactlyOnceWith('loc/gorge');
    await waitFor(() => expect(zoneInHand()).toBe('The rope bridge'));
    expect(screen.getAllByLabelText('Zone label')).toHaveLength(3);
  });

  it.each(['classic', 'illustrated'] as const)('comes to hand on the place already open, each time it is asked for, on the %s layout', async (layout) => {
    setLayoutViewport(layout);
    render(<Page start={gorge} opened={noop} />);
    for (const [words, label] of [['rope bridge', 'The rope bridge'], ['near ledge', 'Near ledge'], ['near ledge', 'Near ledge']]) {
      fireEvent.click(find(words)[0]);
      await waitFor(() => expect(zoneInHand()).toBe(label));
      act(() => (document.activeElement as HTMLElement).blur());
      fireEvent.click(screen.getByRole('button', { name: 'Search again' }));
    }
  });

  it.each(['classic', 'illustrated'] as const)('goes from one place’s battlefield straight to another’s, on the %s layout', async (layout) => {
    setLayoutViewport(layout);
    render(<Page start={tower} opened={noop} />);
    for (const [words, label] of [['winding stair', 'Winding stair'], ['rope bridge', 'The rope bridge'], ['lamp room', 'Lamp room']]) {
      fireEvent.click(find(words)[0]);
      await waitFor(() => expect(zoneInHand()).toBe(label));
      fireEvent.click(screen.getByRole('button', { name: 'Search again' }));
    }
  });

  it('opens the battlefield for that one visit: the place, found by its own name later, opens as it always did', async () => {
    setLayoutViewport('illustrated');
    render(<Page start={tower} opened={noop} />);
    const battlefield = () => screen.getByRole('button', { name: 'Edit battlefield' }).getAttribute('aria-expanded');
    fireEvent.click(find('rope bridge')[0]);
    await waitFor(() => expect(zoneInHand()).toBe('The rope bridge'));
    for (const name of ['Old Lighthouse', 'Whistling Gorge']) {
      fireEvent.click(screen.getByRole('button', { name: 'Search again' }));
      fireEvent.click(find(name)[0]);
      expect(battlefield()).toBe('false');
    }
  });
});
