// @vitest-environment jsdom
/** A GM keeps pictures and maps on a place, on the laptop's form and on the page a phone or tablet shows. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
import { campaign, location } from '../../helpers/records';
import { playPictureRoute, SENT_PICTURE } from '../../helpers/pictureRoute';
import type * as CampaignServiceModule from '@/services/campaignService';
import type { Location, PlacePicture } from '@/types/index';

vi.mock('@/services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const { campaignService } = await import('@/services/campaignService');
const { LocationEditor } = await import('@/components/editors/LocationEditor');
const { ConfirmDialogProvider } = await import('@/hooks/useConfirmDialog');
const { ToastProvider } = await import('@/hooks/useToast');
const { countPicturesLeftBehind } = await import('@/utils/recordPictures');

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const kept = (n: number) => `/api/pictures/${String(n).repeat(64)}.webp`;
const LAYOUTS = ['classic', 'illustrated'] as const;

const VIEW: PlacePicture = { id: 'p1', kind: 'view', url: kept(1), caption: 'The keep at dusk' };
const FLOOR: PlacePicture = { id: 'p2', kind: 'zone-map', url: kept(2), caption: 'The ground floor' };

let sent: ReturnType<typeof playPictureRoute>;

const start = (places: Location[]) =>
  campaignService._updateState((d) => {
    d.campaigns = [campaign('A', { locations: places })] as never;
    d.activeCampaignId = 'A';
    d.appStatus = 'editing';
  });

beforeEach(() => {
  sent = playPictureRoute((n) => kept(n + 2));
  start([location('keep'), location('inn')]);
});

afterEach(() => {
  cleanup();
  restoreViewport();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const saved = () => campaignService.getState().campaigns[0];
const place = (id = 'keep') => saved().locations.find((row) => row.id === id)!;

function Page({ id }: { id: string }) {
  React.useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  return (
    <ToastProvider>
      <ConfirmDialogProvider>
        <LocationEditor
          location={place(id)} onUpdate={campaignService.updateLocation} onDelete={vi.fn()} isMockMode
          allLocations={saved().locations} allFactions={[]}
        />
      </ConfirmDialogProvider>
    </ToastProvider>
  );
}
const open = (layout: typeof LAYOUTS[number], id = 'keep') => {
  setLayoutViewport(layout);
  return render(<Page id={id} />);
};
const section = () => within(screen.getByRole('region', { name: 'Pictures and maps' }));
/** Opens the boxes of a picture: on the form they are always open. */
const change = (layout: typeof LAYOUTS[number], name: string) => {
  if (layout === 'illustrated') fireEvent.click(section().getByRole('button', { name: `Change: Picture: ${name}` }));
};
const addPicture = async () => {
  const file = new File([PNG], 'map.png', { type: 'image/png' });
  fireEvent.change(section().getByLabelText('Add a picture or map: picture file'), { target: { files: [file] } });
};

describe.each(LAYOUTS)('a place’s pictures on the %s page', (layout) => {
  it('adds a map from this device, says what it is, and an export counts it', async () => {
    open(layout);
    await addPicture();
    await waitFor(() => expect(place().pictures).toHaveLength(1));
    expect(sent).toEqual([SENT_PICTURE]);
    fireEvent.change(section().getByRole('combobox', { name: 'What is it?' }), { target: { value: 'region-map' } });
    const caption = section().getByRole<HTMLInputElement>('textbox', { name: 'Caption' });
    fireEvent.change(caption, { target: { value: 'The ' } });
    expect(caption.value).toBe('The ');
    fireEvent.change(caption, { target: { value: 'The coast' } });
    fireEvent.blur(caption);
    await waitFor(() => expect(place().pictures).toEqual([{ id: expect.any(String), kind: 'region-map', url: kept(3), caption: 'The coast' }]));
    expect(section().getByRole('img', { name: 'The coast' }).getAttribute('src')).toBe(kept(3));
    expect(countPicturesLeftBehind(saved())).toBe(1);
  });

  it('takes one away, keeps the keyboard on the list, and puts it back where it was', async () => {
    start([{ ...location('keep'), pictures: [VIEW, FLOOR] }, location('inn')]);
    open(layout);
    change(layout, 'The keep at dusk');
    fireEvent.click(section().getByRole('button', { name: 'Remove the picture: The keep at dusk' }));
    expect(place().pictures).toEqual([FLOOR]);
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Add a picture or map'));
    fireEvent.click(screen.getByRole('button', { name: /put back the picture/i }));
    expect(place().pictures).toEqual([VIEW, FLOOR]);
  });

  it('stores no empty list, and never puts one place’s picture back on another', () => {
    start([{ ...location('keep'), pictures: [VIEW] }, location('inn')]);
    const page = open(layout);
    change(layout, 'The keep at dusk');
    fireEvent.click(section().getByRole('button', { name: /Remove the picture/ }));
    expect(place().pictures).toBeUndefined();
    page.rerender(<Page id="inn" />);
    expect(screen.queryByRole('button', { name: /put back the picture/i })).toBeNull();
    expect(place('inn').pictures).toBeUndefined();
  });

  it('opens a picture full size, and says when this computer doesn’t hold it', () => {
    start([{ ...location('keep'), pictures: [FLOOR] }, location('inn')]);
    open(layout);
    const link = section().getByRole('link', { name: 'Open full size: The ground floor' });
    expect(link.getAttribute('href')).toBe(kept(2));
    fireEvent.error(within(link).getByRole('img'));
    expect(section().getByRole('status').textContent).toMatch(/missing/);
    expect(section().queryByRole('img')).toBeNull();
    expect(place().pictures).toEqual([FLOOR]);
  });

  it('opens a place saved before places had pictures, and writes nothing on it', async () => {
    const before = structuredClone(place());
    open(layout).unmount();
    await act(async () => {});
    expect(place()).toEqual(before);
  });
});

it('shows the first view, never a map, at the head of the page a phone or tablet shows', () => {
  start([{ ...location('keep'), pictures: [FLOOR, VIEW] }]);
  open('illustrated');
  const head = screen.getAllByRole('img').filter((img) => !img.closest('[aria-label="Pictures and maps"]'));
  const shown = head.map((img) => img.getAttribute('src')).filter(Boolean);
  expect(new Set(shown)).toEqual(new Set([kept(1)]));
});

describe('a picture that lands on the page a phone or tablet shows', () => {
  /** Holds the host's answer until `land` is called. */
  const holdUpload = () => {
    let answer = () => {};
    const waiting = new Promise<void>((resolve) => { answer = resolve; });
    const host = globalThis.fetch;
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      await waiting;
      return host(...args);
    });
    return () => act(async () => answer());
  };

  it('leaves the line being typed in open, and that line’s way back whole', async () => {
    start([{ ...location('keep'), pictures: [VIEW] }]);
    open('illustrated');
    const land = holdUpload();
    await addPicture();
    change('illustrated', 'The keep at dusk');
    const caption = section().getByRole<HTMLInputElement>('textbox', { name: 'Caption' });
    caption.focus();
    fireEvent.change(caption, { target: { value: 'The keep at' } });
    await land();
    await waitFor(() => expect(section().getAllByRole('img')).toHaveLength(2));
    expect(document.activeElement).toBe(caption);
    fireEvent.change(caption, { target: { value: 'The keep at dawn' } });
    fireEvent.keyDown(caption, { key: 'Escape' });
    expect(place().pictures?.map((row) => row.caption)).toEqual(['The keep at dawn', undefined]);
    fireEvent.click(section().getByRole('button', { name: /^Put it back/ }));
    expect(place().pictures?.map((row) => row.caption)).toEqual(['The keep at dusk', undefined]);
  });

  it('opens to be named when the GM is still at the button', async () => {
    open('illustrated');
    const land = holdUpload();
    section().getByRole('button', { name: 'Add a picture or map' }).focus();
    await addPicture();
    await land();
    await waitFor(() => expect(document.activeElement).toBe(section().getByRole('combobox', { name: 'What is it?' })));
  });

  it('shows a missing view at the head again once the same picture is added back', async () => {
    const again = { ...VIEW, url: kept(3) }; // the library gives the same picture the same link
    start([{ ...location('keep'), pictures: [again] }]);
    open('illustrated');
    const shown = () => screen.queryAllByRole('img').filter((img) => img.getAttribute('src') === kept(3));
    const atHead = shown().filter((img) => !img.closest('[aria-label="Pictures and maps"]')).length;
    expect(atHead).toBeGreaterThan(0);
    while (shown().length > 0) fireEvent.error(shown()[0]);
    change('illustrated', 'The keep at dusk');
    fireEvent.click(section().getByRole('button', { name: /Remove the picture/ }));
    await addPicture();
    await waitFor(() => expect(section().getAllByRole('img')).toHaveLength(1));
    expect(shown()).toHaveLength(atHead + 1);
  });
});
