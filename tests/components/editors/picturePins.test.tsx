// @vitest-environment jsdom
/**
 * A GM pins people, places and zones on a place's picture, by pointer and by keyboard, on the laptop's form and on the
 * page a phone or tablet shows.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
import { campaign, faction, location, npc } from '../../helpers/records';
import { playPictureRoute } from '../../helpers/pictureRoute';
import type * as CampaignServiceModule from '@/services/campaignService';
import type { Location, PicturePin, PlacePicture } from '@/types/index';

vi.mock('@/services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const { campaignService } = await import('@/services/campaignService');
const { LocationEditor } = await import('@/components/editors/LocationEditor');
const { ConfirmDialogProvider } = await import('@/hooks/useConfirmDialog');
const { ToastProvider } = await import('@/hooks/useToast');

const kept = (n: number) => `/api/pictures/${String(n).repeat(64)}.webp`;
const LAYOUTS = ['classic', 'illustrated'] as const;
type Layout = typeof LAYOUTS[number];

const pin = (id: string, more: Partial<PicturePin> = {}): PicturePin => ({ id, label: '', x: 50, y: 50, playersMaySee: false, ...more });
const COAST: PlacePicture = { id: 'coast', kind: 'region-map', url: kept(1), caption: 'The coast' };
const PINNED: PlacePicture = {
  ...COAST,
  pins: [
    pin('a', { x: 10, y: 20, target: { type: 'location', id: 'inn' } }),
    pin('b', { x: 80, y: 90, label: 'Her hiding place', target: { type: 'npc', id: 'mira' }, playerLabel: 'A cove', playersMaySee: true }),
    pin('c', { x: 50, y: 50, target: { type: 'zone', id: 'stair' } }),
  ],
};
const ZONES = [{ id: 'stair', label: 'The spiral stair', tags: [], adjacent: [], seen: false }];

const start = (pictures: PlacePicture[]) =>
  campaignService._updateState((d) => {
    d.campaigns = [campaign('A', {
      locations: [{ ...location('keep'), pictures, zones: ZONES }, { ...location('inn'), name: 'The Drowned Rat' }],
      npcs: [{ ...npc('mira'), name: 'Mira Vell' }],
      factions: [{ ...faction('lamps'), name: 'The Lamp Wardens' }],
    })] as never;
    d.activeCampaignId = 'A';
    d.appStatus = 'editing';
  });

// A picture 200 wide and 100 tall, 10 from the left and 20 from the top.
const BOX = { left: 10, top: 20, width: 200, height: 100, right: 210, bottom: 120, x: 10, y: 20, toJSON: () => ({}) };

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX);
  playPictureRoute(() => kept(7));
});
afterEach(() => {
  cleanup();
  restoreViewport();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const saved = () => campaignService.getState().campaigns[0];
const place = (): Location => saved().locations.find((row) => row.id === 'keep')!;
const pins = () => place().pictures?.[0]?.pins;
const onNavigate = vi.fn();

function Page() {
  React.useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  return (
    <ToastProvider>
      <ConfirmDialogProvider>
        <LocationEditor
          location={place()} campaign={saved()} onUpdate={campaignService.updateLocation} onDelete={vi.fn()} isMockMode
          allLocations={saved().locations} allFactions={saved().factions} onNavigate={onNavigate}
        />
      </ConfirmDialogProvider>
    </ToastProvider>
  );
}
const open = (layout: Layout, pictures: PlacePicture[]) => {
  start(pictures);
  setLayoutViewport(layout);
  return render(<Page />);
};
const section = () => within(screen.getByRole('region', { name: 'Pictures and maps' }));
const edit = () => fireEvent.click(section().getByRole('button', { name: /^(Add|Edit) pins/ }));
const button = (name: string | RegExp) => section().getByRole('button', { name });
/** Leaves the box being typed in, which saves it. */
const leave = () => fireEvent.blur(document.activeElement ?? document.body);
const saves = (expected: unknown) => {
  leave();
  return waitFor(() => expect(pins()).toEqual(expected));
};
/** jsdom has no pointer events of its own, so their places are put on the event. */
const pointer = (kind: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel', on: HTMLElement, clientX: number, clientY: number) => {
  const event = createEvent[kind](on);
  Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: clientY }, button: { value: 0 }, pointerId: { value: 1 } });
  fireEvent(on, event);
};

describe.each(LAYOUTS)('pins on a place’s picture on the %s page', (layout) => {
  it('puts one where the GM presses, tied to what they choose, for the GM alone', async () => {
    open(layout, [COAST]);
    edit();
    fireEvent.click(button('Put a pin on The coast'), { detail: 1, clientX: 60, clientY: 90 });
    const search = await section().findByRole('textbox', { name: 'Find by name' });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: 'drowned' } });
    fireEvent.click(button('The Drowned Rat'));
    await saves([{ id: expect.any(String), label: '', x: 25, y: 70, target: { type: 'location', id: 'inn' }, playersMaySee: false }]);
    expect(section().queryByRole('textbox', { name: 'Find by name' })).toBeNull(); // one is chosen, so the list is done
    expect(section().getByRole('button', { name: 'Pin 1: The Drowned Rat, bottom left' })).toBeTruthy();
  });

  it('offers people, places, factions, items and this place’s zones, and no player character', () => {
    open(layout, [COAST]);
    edit();
    fireEvent.click(button('Add a pin'));
    for (const name of ['Mira Vell', 'The Drowned Rat', 'The Lamp Wardens', 'The spiral stair']) expect(button(name)).toBeTruthy();
    fireEvent.change(section().getByRole('textbox', { name: 'Find by name' }), { target: { value: 'stair' } });
    fireEvent.click(button('The spiral stair'));
    expect(section().getByRole('button', { name: 'Pin 1: The spiral stair, middle' })).toBeTruthy();
  });

  it('is done whole from the keyboard: added, moved, named, shown to players and set by numbers', async () => {
    open(layout, [COAST]);
    edit();
    fireEvent.click(button('Put a pin on The coast'), { detail: 0 }); // Enter on the picture
    fireEvent.keyDown(section().getByRole('textbox', { name: 'Find by name' }), { key: 'Escape' });
    const mark = button('Pin 1: Unnamed pin, middle');
    fireEvent.keyDown(mark, { key: 'ArrowLeft', shiftKey: true });
    fireEvent.keyDown(mark, { key: 'ArrowUp' });
    expect(section().getByText('Unnamed pin: 40% from the left, 49% from the top').getAttribute('role')).toBe('status');
    const name = section().getByRole<HTMLInputElement>('textbox', { name: 'Name on the picture' });
    fireEvent.change(name, { target: { value: 'The ' } });
    expect(name.value).toBe('The ');
    fireEvent.change(name, { target: { value: 'The reef' } });
    fireEvent.change(section().getByRole('textbox', { name: 'Name for players, if it differs' }), { target: { value: 'White water' } });
    fireEvent.click(section().getByRole('checkbox', { name: 'Players may see this pin' }));
    const left = section().getByRole<HTMLInputElement>('spinbutton', { name: 'From left (%)' });
    fireEvent.change(left, { target: { value: '' } });
    expect(left.value).toBe('');
    fireEvent.change(left, { target: { value: '133' } });
    fireEvent.blur(left);
    expect(left.value).toBe('100');
    await saves([{ id: expect.any(String), label: 'The reef', x: 100, y: 49, playerLabel: 'White water', playersMaySee: true }]);
  });

  it('moves one by dragging it, and leaves it where it was when the drag is broken off', async () => {
    open(layout, [PINNED]);
    edit();
    const mark = button('Pin 1: The Drowned Rat, top left');
    pointer('pointerDown', mark, 30, 40);
    pointer('pointerMove', mark, 32, 41); // a shaky press is no drag
    expect(mark.style.left).toBe('10%');
    pointer('pointerMove', mark, 90, 65);
    expect([mark.style.left, mark.style.top]).toEqual(['40%', '45%']);
    pointer('pointerCancel', mark, 90, 65);
    expect(mark.style.left).toBe('10%');
    pointer('pointerDown', mark, 30, 40);
    pointer('pointerMove', mark, 90, 65);
    pointer('pointerUp', mark, 90, 65);
    await saves([{ ...PINNED.pins![0], x: 40, y: 45 }, PINNED.pins![1], PINNED.pins![2]]);
  });

  it('takes one away, keeps the keyboard in the list, and puts it back where it was', async () => {
    open(layout, [PINNED]);
    edit();
    fireEvent.click(button('Pin 2: Her hiding place, bottom right'));
    fireEvent.click(button('Remove the pin: Her hiding place'));
    expect(document.activeElement?.textContent).toContain('Add a pin');
    await saves([PINNED.pins![0], PINNED.pins![2]]);
    fireEvent.click(screen.getByRole('button', { name: 'Put back the pin' }));
    await saves(PINNED.pins);
  });

  it('stores no empty list', async () => {
    open(layout, [{ ...COAST, pins: [pin('a')] }]);
    edit();
    fireEvent.click(button('Pin 1: Unnamed pin, middle'));
    fireEvent.click(button('Remove the pin: Unnamed pin'));
    leave();
    await waitFor(() => expect(place().pictures).toEqual([{ ...COAST, pins: undefined }]));
  });

  it('says in the list all that the picture shows, and opens what a pin marks', async () => {
    open(layout, [PINNED]);
    const list = within(section().getByRole('list', { name: 'Pins on The coast' }));
    const rows = list.getAllByRole('listitem').map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual([
      '1The Drowned Rat (top left)',
      '2Her hiding place: Mira Vell (bottom right; players may see it; players read “A cove”)',
      '3The spiral stair (middle)',
    ]);
    fireEvent.click(list.getByRole('button', { name: 'Show quick info for Mira Vell' }));
    expect(await screen.findByRole('dialog', { name: /Mira Vell/ })).toBeTruthy();
    fireEvent.click(list.getByRole('button', { name: 'Show the zone The spiral stair' }));
    expect(await screen.findByDisplayValue('The spiral stair')).toBeTruthy(); // at the battlefield, open
  });

  it('keeps the pins under a better picture, and puts the old one back', async () => {
    open(layout, [PINNED]);
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])], 'coast.png', { type: 'image/png' });
    fireEvent.change(section().getByLabelText('Change the picture: The coast: picture file'), { target: { files: [file] } });
    await waitFor(() => expect(section().getByRole('img', { name: 'The coast' }).getAttribute('src')).toBe(kept(7)));
    leave();
    await waitFor(() => expect(place().pictures).toEqual([{ ...PINNED, url: kept(7) }]));
    fireEvent.click(screen.getByRole('button', { name: 'Put back the old picture' }));
    leave();
    await waitFor(() => expect(place().pictures).toEqual([PINNED]));
  });

  it('takes the pins of a zone away with the zone', async () => {
    open(layout, [PINNED]);
    fireEvent.click(button('Show the zone The spiral stair'));
    await screen.findByDisplayValue('The spiral stair');
    fireEvent.click(screen.getByRole('button', { name: 'Remove zone The spiral stair' }));
    leave();
    await waitFor(() => expect(place().zones).toBeUndefined());
    expect(pins()?.map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('lets a GM read and change the pins of a picture this computer doesn’t hold', async () => {
    open(layout, [PINNED]);
    fireEvent.error(section().getByRole('img'));
    expect(section().getByRole('list', { name: 'Pins on The coast' })).toBeTruthy();
    edit();
    expect(section().getByRole('status').textContent).toMatch(/missing/);
    fireEvent.click(button(/^Her hiding place/));
    fireEvent.change(section().getByRole('spinbutton', { name: 'From top (%)' }), { target: { value: '5' } });
    await saves([PINNED.pins![0], { ...PINNED.pins![1], y: 5 }, PINNED.pins![2]]);
  });
});

it('is changed in the paper and ink of the page a phone or tablet shows, in its light and its dark look', () => {
  open('illustrated', [PINNED]);
  edit();
  const ofTheLaptop = () => [...document.getElementById(button('Done with pins: The coast').getAttribute('aria-controls')!)!.parentElement!.querySelectorAll('*')]
    .map((part) => part.getAttribute('class') ?? '')
    .filter((classes) => /-(slate|amber|white|black)\b|color-scheme/.test(classes));
  expect(ofTheLaptop()).toEqual([]);
  fireEvent.click(button(/^Her hiding place/)); // its fields, and what it marks
  fireEvent.click(button('Change'));
  fireEvent.change(section().getByRole('textbox', { name: 'Find by name' }), { target: { value: 'mira' } });
  expect(section().getByRole('button', { name: 'Mira Vell', pressed: true })).toBeTruthy();
  expect(ofTheLaptop()).toEqual([]);
  fireEvent.click(button('Done'));
  fireEvent.click(button('Remove Mira Vell'));
  expect(section().getByText('Nothing yet. A name alone will do.')).toBeTruthy();
  expect(ofTheLaptop()).toEqual([]);
});

it('offers no way back for a line that was opened and left as it was, whatever was saved first', () => {
  const { caption, ...rest } = PINNED;
  open('illustrated', [{ ...rest, caption }]); // its pins were saved before its caption
  fireEvent.click(button('Change: Picture: The coast'));
  fireEvent.keyDown(section().getByRole('textbox', { name: 'Caption' }), { key: 'Escape' });
  expect(section().queryByRole('button', { name: /^Put it back/ })).toBeNull();
});

it('puts a caption back on the page a phone or tablet shows without taking the pins placed since', async () => {
  open('illustrated', [COAST]);
  fireEvent.click(button('Change: Picture: The coast'));
  const caption = section().getByRole('textbox', { name: 'Caption' });
  caption.focus();
  fireEvent.change(caption, { target: { value: 'The coast at war' } });
  fireEvent.keyDown(caption, { key: 'Escape' });
  edit();
  fireEvent.click(button('Add a pin'));
  await saves([pin(expect.any(String) as unknown as string)]);
  fireEvent.click(button('Put it back: Picture: The coast at war'));
  await waitFor(() => expect(place().pictures?.[0].caption).toBe('The coast'));
  expect(pins()).toHaveLength(1);
});
