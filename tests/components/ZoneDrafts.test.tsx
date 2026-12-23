// @vitest-environment jsdom
/**
 * "Draft zones" at a place's battlefield, on the classic and the illustrated place page: the AI drafts zones from what
 * the place says, the GM keeps some, and only those are saved and joined.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Campaign, Location, Zone } from '@/types/index';
import type { ZoneDraft } from '@/services/aiService';
import { restoreViewport, setLayoutViewport } from '@/tests/helpers/layoutViewport';
import { TEST_TIMEOUT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const generateZoneDrafts = vi.hoisted(() => vi.fn());
vi.mock('../../services/aiService', () => ({
  generateNpc: vi.fn(), generatePoiFromLoot: vi.fn(), generateEnhancedText: vi.fn(), generateLocationAspects: vi.fn(), generateZoneDrafts,
}));
vi.mock('../../services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => ({ campaigns: [{ id: 'camp-fen' }], activeCampaignId: 'camp-fen', saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' }),
    getActiveCampaign: () => undefined,
    inDocument: (_doc: string, write: () => unknown) => write(),
  },
}));

const { LocationEditor } = await import('../../components/editors/LocationEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');
const { ToastProvider } = await import('../../hooks/useToast');

const drafted = (label: string, more: Partial<ZoneDraft> = {}): ZoneDraft =>
  ({ label, tags: [], ground: '', ways: [], takenFrom: `words of ${label}`, ...more });
const way = (to: string, words = '', oneWay = false) => ({ to, words, oneWay });

/** A barn: a loft with a drop to the floor, a ladder both ways, and a pit only the floor leads to. */
const BARN: ZoneDraft[] = [
  drafted('The loft', {
    tags: ['high ground', 'cover'], ground: 'Up 15 ft, half cover behind the bales', takenFrom: 'a hay loft over the floor',
    ways: [way('the floor', 'a 15 ft drop', true), way('The ladder', 'one step')],
  }),
  drafted('The floor', { ways: [way('The ladder', 'about 20 ft'), way('The pit', 'a 10 ft drop', true)] }),
  drafted('The ladder'),
  drafted('The pit', { tags: ['a drop'], ways: [way('The cellar', 'a crawl')] }),
];

const zone = (id: string, label: string, more: Partial<Zone> = {}): Zone => ({ id, label, tags: [], adjacent: [], seen: false, ...more });
const place = (zones?: Zone[], more: Partial<Location> = {}) => ({
  id: 'loc-barn', name: 'The Tithe Barn', description: 'A hay loft over the floor.', secrets: '', subLocationIds: [], connections: [],
  pointsOfInterest: [], loot: [], history: [], ...(zones && { zones }), ...more,
}) as Location;

const FEN = {
  id: 'camp-fen', title: 'The Fen', npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [], sessionLogs: [],
  playerCharacters: [], plots: [], notes: [], secrets: [],
} as unknown as Campaign;

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const tick = (name: string) => fireEvent.click(within(screen.getByRole('region', { name: 'Drafted zones' })).getByRole('checkbox', { name }));
const cards = () => within(screen.getByRole('region', { name: 'Drafted zones' })).getAllByRole('listitem')
  .map(card => [...card.querySelectorAll('p')].map(line => line.textContent));
const noDrafts = () => expect(screen.queryByRole('region', { name: 'Drafted zones' })).toBeNull();

beforeEach(() => {
  generateZoneDrafts.mockReset().mockResolvedValue(BARN);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  restoreViewport();
  vi.restoreAllMocks();
});

describe.each(['classic', 'illustrated'] as const)('Draft zones on the %s place page', (layout) => {
  const openBattlefield = () => fireEvent.click(layout === 'classic'
    ? screen.getByRole('tab', { name: 'Battlefield' })
    : screen.getByRole('button', { name: 'Edit battlefield' }));
  const leaveBattlefield = () => fireEvent.click(layout === 'classic'
    ? screen.getByRole('tab', { name: 'Overview' })
    : screen.getByRole('button', { name: 'Close battlefield' }));

  function show(start: Location) {
    setLayoutViewport(layout);
    let now = start;
    const onUpdate = vi.fn((_id: string, changes: Partial<Location>) => {
      now = { ...now, ...changes };
    });
    const page = (location: Location, docId = 'camp-fen') => (
      <ToastProvider>
        <ConfirmDialogProvider>
          <LocationEditor
            location={location} allLocations={[location]} campaign={{ ...FEN, id: docId }}
            onUpdate={onUpdate} onDelete={() => {}} isMockMode={false} campaignContext="THE CAMPAIGN"
          />
        </ConfirmDialogProvider>
      </ToastProvider>
    );
    const view = render(page(start));
    openBattlefield();
    return { onUpdate, saved: () => now.zones, open: (location: Location, docId?: string) => view.rerender(page(location, docId)) };
  }
  /** Shows the place and waits for its drafts. */
  async function draft(start: Location) {
    const shown = show(start);
    press('Draft zones');
    await screen.findByRole('region', { name: 'Drafted zones' });
    return shown;
  }

  it('shows each draft with its tags, ground, ways and what it was taken from, and saves nothing', async () => {
    const { onUpdate } = await draft(place());
    expect(generateZoneDrafts).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'loc-barn' }), false, 'THE CAMPAIGN', expect.any(AbortSignal));
    expect(cards()).toEqual([
      ['The loft (high ground, cover)', 'Up 15 ft, half cover behind the bales', 'To The floor (one way): a 15 ft drop', 'To The ladder: one step', 'Taken from “a hay loft over the floor”'],
      ['The floor', 'To The ladder: about 20 ft', 'To The pit (one way): a 10 ft drop', 'From The loft (one way): a 15 ft drop', 'Taken from “words of The floor”'],
      ['The ladder', 'From The loft: one step', 'From The floor: about 20 ft', 'Taken from “words of The ladder”'],
      ['The pit (a drop)', 'From The floor (one way): a 10 ft drop', 'Taken from “words of The pit”'],
    ]);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('keeps three, joins only those three, lets the fourth go, and gives the focus back', async () => {
    const { onUpdate, saved } = await draft(place([zone('yard', 'The yard')]));
    tick('The ladder');
    expect(cards()[1], 'a way to a zone that is not kept is still shown').not.toContain('To The ladder: about 20 ft');
    press('Keep 3');
    expect(onUpdate).toHaveBeenCalledOnce();
    const [yard, loft, floor, pit] = saved()!;
    expect(saved()).toHaveLength(4);
    expect(yard).toEqual(zone('yard', 'The yard'));
    expect(loft).toEqual(zone(loft.id, 'The loft', {
      tags: ['high ground', 'cover'], ground: 'Up 15 ft, half cover behind the bales', adjacent: [floor.id], ways: [{ to: floor.id, words: 'a 15 ft drop' }],
    }));
    expect(floor).toEqual(zone(floor.id, 'The floor', { adjacent: [pit.id], ways: [{ to: pit.id, words: 'a 10 ft drop' }] }));
    expect(pit).toEqual(zone(pit.id, 'The pit', { tags: ['a drop'] }));
    expect(new Set(saved()!.map(({ id }) => id)).size).toBe(4);
    for (const { id } of [loft, floor, pit]) expect(id).toMatch(/^[a-z0-9-]{1,40}$/);
    noDrafts();
    expect(document.activeElement).toBe(button('Draft zones'));
  });

  it('fills in what the GM left blank at a zone of theirs, and leaves every box they filled', async () => {
    const mine = [
      zone('loft', 'Loft', { tags: ['rotten'], adjacent: ['floor'] }),
      zone('floor', 'the floor', { ground: 'Deep straw', adjacent: ['ladder'] }),
      zone('ladder', 'The Ladder', { adjacent: ['floor'], ways: [{ to: 'floor', words: 'six rungs' }] }),
    ];
    generateZoneDrafts.mockResolvedValue([
      BARN[0],
      drafted('The floor', { ground: 'Bare stone', tags: ['open'], ways: [way('The ladder', 'about 20 ft'), way('The loft', 'a climb')] }),
      drafted('The ladder', { ways: [way('The floor', 'a jump')] }),
    ]);
    const { saved } = await draft(place(mine));
    expect(cards()).toEqual([
      ['Loft', 'Up 15 ft, half cover behind the bales', 'To the floor (one way): a 15 ft drop', 'To The Ladder: one step',
        'You have this zone. This fills in only what you left blank.', 'Taken from “a hay loft over the floor”'],
      ['the floor (open)', 'From Loft (one way): a 15 ft drop', 'You have this zone. This fills in only what you left blank.', 'Taken from “words of The floor”'],
    ]);
    press('Keep 2');
    expect(saved()).toEqual([
      { ...mine[0], ground: 'Up 15 ft, half cover behind the bales', adjacent: ['floor', 'ladder'], ways: [{ to: 'floor', words: 'a 15 ft drop' }, { to: 'ladder', words: 'one step' }] },
      { ...mine[1], tags: ['open'] },
      { ...mine[2], adjacent: ['floor', 'loft'] },
    ]);
  });

  it('joins two zones of the GM’s own that a draft leads between, however often it says so', async () => {
    generateZoneDrafts.mockResolvedValue([drafted('The loft', { ways: [way('The floor')] }), drafted('The floor', { ways: [way('The loft')] })]);
    const { saved } = await draft(place([zone('loft', 'The loft'), zone('floor', 'The floor')]));
    expect(cards()).toHaveLength(1);
    press('Keep 1');
    expect(saved()).toEqual([zone('loft', 'The loft', { adjacent: ['floor'] }), zone('floor', 'The floor', { adjacent: ['loft'] })]);
  });

  it('joins a kept zone to one the GM added by hand while the AI was drafting', async () => {
    let answer!: (drafts: ZoneDraft[]) => void;
    generateZoneDrafts.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const { saved } = show(place());
    press('Draft zones');
    press('Add zone');
    fireEvent.change(screen.getByLabelText('Zone label'), { target: { value: 'the ladder' } });
    await act(async () => answer(BARN));
    tick('The floor');
    tick('The pit');
    press('Keep 1');
    expect(saved()!.map(({ label }) => label)).toEqual(['the ladder', 'The loft']);
    expect(saved()!.map(({ adjacent }) => adjacent)).toEqual([[saved()![1].id], [saved()![0].id]]);
  });

  /** Adds a zone by hand and names it, while the drafts wait. */
  const nameByHand = (label: string) => {
    press('Add zone');
    fireEvent.change(screen.getAllByLabelText('Zone label').at(-1)!, { target: { value: label } });
  };

  it('fills in a zone the GM names by hand while the drafts wait, and makes no second one of that name', async () => {
    const { saved } = await draft(place());
    tick('The ladder');
    tick('The pit');
    nameByHand('the loft');
    expect(cards()[0]).toContain('You have this zone. This fills in only what you left blank.');
    expect(cards()[0].at(-1), 'each draft stays the one it was').toBe('Taken from “a hay loft over the floor”');
    press('Keep 2');
    const [loft, floor] = saved()!;
    expect(saved()!.map(({ label }) => label)).toEqual(['the loft', 'The floor']);
    expect(loft).toMatchObject({ ground: 'Up 15 ft, half cover behind the bales', adjacent: [floor.id], ways: [{ to: floor.id, words: 'a 15 ft drop' }] });
  });

  it('keeps an unticked draft unticked when the GM names that zone by hand', async () => {
    const { saved } = await draft(place());
    tick('The loft');
    nameByHand('The loft');
    press('Keep 3');
    expect(saved()!.map(({ label, ground }) => [label, ground ?? ''])).toEqual([['The loft', ''], ['The floor', ''], ['The ladder', ''], ['The pit', '']]);
  });

  it('still fills in the zone a draft was for when the GM renames it', async () => {
    const { saved } = await draft(place([zone('up', 'The loft'), zone('yard', 'The yard')]));
    fireEvent.change(screen.getAllByLabelText('Zone label')[0], { target: { value: 'The hay store' } });
    for (const name of ['The floor', 'The ladder', 'The pit']) tick(name);
    press('Keep 1');
    expect(saved()!.map(({ id, label, ground }) => [id, label, ground ?? ''])).toEqual([
      ['up', 'The hay store', 'Up 15 ft, half cover behind the bales'], ['yard', 'The yard', ''],
    ]);
  });

  it('discards them all with one press, which can be taken back', async () => {
    const { onUpdate } = await draft(place());
    tick('The pit');
    press('Discard all');
    noDrafts();
    expect(document.activeElement).toBe(button('Draft zones'));
    press('Undo');
    expect(cards()).toHaveLength(4);
    expect(button('Keep 3')).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('says what to do when nothing comes back or the call fails, and leaves the last drafts to choose from', async () => {
    generateZoneDrafts.mockResolvedValueOnce([]);
    show(place());
    press('Draft zones');
    expect((await screen.findByRole('alert')).textContent).toMatch(/write a few lines about this place.*add a zone yourself/i);
    noDrafts();
    press('Draft zones');
    await screen.findByRole('region', { name: 'Drafted zones' });
    expect(screen.queryByRole('alert')).toBeNull();
    tick('The pit');
    generateZoneDrafts.mockRejectedValueOnce(new Error('The provider is asleep'));
    press('Draft zones');
    expect((await screen.findByRole('alert')).textContent).toMatch(/The provider is asleep\. Try again/);
    expect(button('Keep 3')).toBeTruthy();
  });

  it('says so when the drafts would add nothing to the GM’s own zones', async () => {
    generateZoneDrafts.mockResolvedValue([drafted('The floor', { ground: 'Bare stone' })]);
    show(place([zone('floor', 'The floor', { ground: 'Deep straw' })]));
    press('Draft zones');
    expect((await screen.findByRole('alert')).textContent).toMatch(/nothing to add to your zones/i);
    noDrafts();
  });

  it('can be cancelled, and a late answer changes nothing', async () => {
    let answer!: (drafts: ZoneDraft[]) => void;
    generateZoneDrafts.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    show(place());
    press('Draft zones');
    expect(button('Draft zones').disabled).toBe(true);
    press('Cancel');
    expect(document.activeElement).toBe(button('Draft zones'));
    await act(async () => answer(BARN));
    noDrafts();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('has the colours of the page it stands on: the laptop’s ink and gold, or the paper that is light or dark with the page', async () => {
    let fail!: (error: Error) => void;
    generateZoneDrafts.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    const many = Array.from({ length: 11 }, (_, at) => zone(`z${at}`, `Stall ${at + 1}`));
    show(place([
      zone('loft', 'The loft', { adjacent: ['floor'], ways: [{ to: 'floor', words: 'a 15 ft drop' }], tags: [...'abcdefghi'] }),
      zone('floor', 'The floor', { adjacent: ['z0'] }), { ...many[0], adjacent: ['floor'], ways: [{ to: 'floor', words: 'a gate' }] }, ...many.slice(1),
    ]));
    const box = () => {
      if (layout === 'illustrated') return document.getElementById(button('Close battlefield').getAttribute('aria-controls')!)!;
      let around: HTMLElement = button('Add zone');
      while (!around.contains(screen.getByLabelText('Regional effects'))) around = around.parentElement!;
      return around;
    };
    const ofTheOtherPage = () => [box(), ...box().querySelectorAll('*')].map(part => part.getAttribute('class') ?? '')
      .filter(classes => (layout === 'illustrated' ? /-(slate|amber|red|white|black)\b|color-scheme/ : /\brw-/).test(classes));

    for (const words of [/keeps the first 8 tags/, /keeps the first 12 zones/, 'From The loft (one way): a 15 ft drop', 'From Stall 1: a gate']) {
      expect(screen.getByText(words)).toBeTruthy();
    }
    expect(ofTheOtherPage()).toEqual([]);
    press('Draft zones');
    expect(screen.getByText(/^Drafting zones/)).toBeTruthy();
    expect(ofTheOtherPage()).toEqual([]);
    await act(async () => fail(new Error('The provider is asleep')));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(ofTheOtherPage()).toEqual([]);
    press('Draft zones');
    await screen.findByRole('region', { name: 'Drafted zones' });
    tick('The pit');
    expect(ofTheOtherPage()).toEqual([]);
    cleanup();
    show(place());
    expect(screen.getByText('No zones defined for this place.')).toBeTruthy();
    expect(ofTheOtherPage()).toEqual([]);
  });

  it('waits with the drafts while the GM reads the rest of the place, and lets them go with it', async () => {
    let answer!: (drafts: ZoneDraft[]) => void;
    generateZoneDrafts.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const { onUpdate, open } = show(place());
    press('Draft zones');
    leaveBattlefield();
    await act(async () => answer(BARN));
    openBattlefield();
    expect(cards()).toHaveLength(4);

    // A game's copy of the place has the same id: the campaign's drafts are not its own.
    open(place(), 'game-1');
    await waitFor(noDrafts);
    expect(button('Draft zones').disabled).toBe(false);
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
