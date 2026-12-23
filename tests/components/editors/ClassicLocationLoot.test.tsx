// @vitest-environment jsdom
/** The classic Details tab's "Generate Point of Interest from loot": what the GM does while it runs is kept. */
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AiServiceModule from '@/services/aiService';
import { LocationEditor } from '@/components/editors/LocationEditor';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { campaignService } from '@/services/campaignService';
import type { Location } from '@/types/index';
import { restoreViewport, setLayoutViewport } from '@/tests/helpers/layoutViewport';
import { TEST_TIMEOUT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const ai = vi.hoisted(() => ({ generatePoiFromLoot: vi.fn() }));
vi.mock('@/services/aiService', async (importOriginal) => ({ ...await importOriginal<typeof AiServiceModule>(), ...ai }));

const DRAWN = { name: 'The key hook', passivePerceptionDC: 14, description: 'A bent nail.', investigationChecks: [], interactions: [] };

const place = (id: string, name: string, loot: string): Location => ({
  id, name, description: '', secrets: '', subLocationIds: [], connections: [], pointsOfInterest: [], history: [],
  loot: [{ id: `${id}-loot`, description: loot, pointOfInterestId: undefined }],
});

const PLACES = [place('lighthouse', 'The Lighthouse', 'A brass key'), place('mill', 'The Old Mill', 'A sack of flour')];

/** The two places as the store would keep them, and the one on the page. */
let stored: Location[];
let show: (id: string) => void;

function Page() {
  const [places, setPlaces] = useState(PLACES);
  const [shown, setShown] = useState('lighthouse');
  stored = places;
  show = setShown;
  return (
    <LocationEditor
      location={places.find((each) => each.id === shown)!} allLocations={places} isMockMode
      campaignContext="A coast lit by two suns."
      onUpdate={(id, changes) => setPlaces((all) => all.map((each) => (each.id === id ? { ...each, ...changes } : each)))}
      onDelete={vi.fn()}
    />
  );
}

const saved = (id: string) => stored.find((each) => each.id === id)!;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const lootBoxes = () => screen.getAllByLabelText('Loot description') as HTMLInputElement[];
const details = () => fireEvent.click(screen.getByRole('tab', { name: 'Details' }));

let answer: (value: unknown) => void;
let signal: AbortSignal | undefined;

beforeEach(() => {
  setLayoutViewport('classic');
  campaignService.createCampaign('Tide', 'A coast lit by two suns.');
  ai.generatePoiFromLoot.mockImplementation((...args: unknown[]) => {
    signal = args.find((arg): arg is AbortSignal => arg instanceof AbortSignal);
    return new Promise((resolve) => { answer = resolve; });
  });
  render(<ToastProvider><ConfirmDialogProvider><Page /></ConfirmDialogProvider></ToastProvider>);
  details();
});
afterEach(() => {
  cleanup();
  restoreViewport();
  vi.clearAllMocks();
  campaignService.deleteCampaign(campaignService.getActiveCampaign()!.id);
});

describe('a point of interest drawn from loot on the classic tabs', () => {
  it('keeps the loot and points the GM adds while the AI works', async () => {
    click('Generate Point of Interest from loot');
    click('Add Loot');
    fireEvent.change(lootBoxes()[1], { target: { value: 'A storm lantern' } });
    fireEvent.blur(lootBoxes()[1]);
    click('Add Point of Interest');
    await act(async () => answer(DRAWN));

    const now = saved('lighthouse');
    expect(now.loot?.map((item) => item.description)).toEqual(['A brass key', 'A storm lantern']);
    expect(now.pointsOfInterest).toHaveLength(2);
    const drawn = now.pointsOfInterest!.find((point) => point.name === 'The key hook')!;
    expect(now.loot![0].pointOfInterestId).toBe(drawn.id);
  });

  it('can be cancelled, and the late answer adds nothing', async () => {
    click('Generate Point of Interest from loot');
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Cancel' }));
    expect(signal?.aborted).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
    await act(async () => answer(DRAWN));
    expect(saved('lighthouse').pointsOfInterest).toEqual([]);
  });

  it('is called off when the GM opens another place, which never shows the old wait or error', async () => {
    click('Generate Point of Interest from loot');
    act(() => show('mill'));
    details();
    expect(screen.queryByRole('status')).toBeNull();
    await act(async () => answer(DRAWN));
    expect(PLACES.map(({ id }) => saved(id).pointsOfInterest)).toEqual([[], []]);
  });

  it('offers no second drawing while one runs, so neither is dropped', () => {
    click('Add Loot');
    fireEvent.change(lootBoxes()[1], { target: { value: 'A storm lantern' } });
    const wands = () => screen.getAllByRole('button', { name: 'Generate Point of Interest from loot' }) as HTMLButtonElement[];
    fireEvent.click(wands()[0]);
    expect(wands().map((wand) => wand.disabled)).toEqual([true, true]);
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Cancel' }));
    expect(wands().map((wand) => wand.disabled)).toEqual([false, false]);
  });

  it('is called off when the GM deletes the loot it is drawn from', async () => {
    click('Generate Point of Interest from loot');
    click('Delete loot item');
    expect(signal?.aborted).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
    await act(async () => answer(DRAWN));
    expect(saved('lighthouse')).toMatchObject({ loot: [], pointsOfInterest: [] });
  });

  it("gives the AI the campaign's context", () => {
    click('Generate Point of Interest from loot');
    expect(ai.generatePoiFromLoot).toHaveBeenCalledWith('A brass key', 'A coast lit by two suns.', true, expect.any(AbortSignal));
  });
});
