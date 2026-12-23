// @vitest-environment jsdom
/** A GM puts a picture from their own device on a person or a faction, kept inside the campaign. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
import { campaign, faction, npc } from '../../helpers/records';
import type * as CampaignServiceModule from '@/services/campaignService';
import type * as PortraitUrlModule from '@/utils/portraitUrl';
import type { Faction, NPC } from '@/types/index';

vi.mock('@/services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const { campaignService } = await import('@/services/campaignService');
const { NpcEditor } = await import('@/components/editors/NpcEditor');
const { FactionEditor } = await import('@/components/editors/FactionEditor');
const { ConfirmDialogProvider } = await import('@/hooks/useConfirmDialog');
const { ToastProvider } = await import('@/hooks/useToast');
const { countPicturesLeftBehind } = await import('@/utils/recordPictures');

const face = (n: number) => `data:image/jpeg;base64,${btoa(`face ${n}`)}`;
const picture = () => new File(['x'], 'face.png', { type: 'image/png' });

/** Reading a picked picture waits for its answer. */
let reads: { done: (url: string) => void; fail: (problem: Error) => void }[];
vi.mock('@/utils/portraitUrl', async (importOriginal) => ({
  ...await importOriginal<typeof PortraitUrlModule>(),
  portraitFromFile: () => new Promise<string>((done, fail) => { reads.push({ done, fail }); }),
}));
const save = async (url: string) => act(async () => reads.shift()!.done(url));

beforeEach(() => {
  reads = [];
  const records = () => ({ npcs: [npc('mira'), npc('vesk')], factions: [faction('crows')] });
  campaignService._updateState((d) => {
    d.campaigns = [campaign('A', records()), campaign('B', records())] as never;
    d.activeCampaignId = 'A';
    d.appStatus = 'editing';
  });
});

afterEach(() => {
  cleanup();
  restoreViewport();
});

const doc = (id: string) => campaignService.getState().campaigns.find((row) => row.id === id)!;
const person = (id: string, of = 'A'): NPC => doc(of).npcs.find((row) => row.id === id)!;
const crows = (): Faction => doc('A').factions[0];

/** The page the store draws, so a save comes back into the editor as it does in the app. */
function Shown({ id, children }: { id: string; children: (docId: string, id: string) => React.ReactNode }) {
  const state = React.useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  return <ToastProvider><ConfirmDialogProvider>{children(state.activeCampaignId!, id)}</ConfirmDialogProvider></ToastProvider>;
}
const npcPage = (id = 'mira') => (
  <Shown id={id}>
    {(docId, shown) => (
      <NpcEditor npc={person(shown, docId)} factions={[]} onUpdate={campaignService.updateNpc} onDelete={vi.fn()} isMockMode />
    )}
  </Shown>
);
const factionPage = () => (
  <Shown id="crows">
    {() => (
      <FactionEditor faction={crows()} allNpcs={[]} onUpdate={campaignService.updateFaction} onDelete={vi.fn()} isMockMode />
    )}
  </Shown>
);
const pick = async (button: RegExp, file = picture()) => {
  const input = screen.getByLabelText<HTMLInputElement>((name) => button.test(name) && /picture/.test(name));
  fireEvent.change(input, { target: { files: [file] } });
  await act(async () => {});
};

describe('uploading a face or a crest', () => {
  it.each(['classic', 'illustrated'] as const)('puts a portrait on the person, on the %s page', async (layout) => {
    setLayoutViewport(layout);
    render(npcPage());
    await pick(/portrait/i);
    await save(face(1));
    expect(person('mira').portraitUrl).toBe(face(1));
    expect(document.querySelector(`img[src="${face(1)}"]`)).toBeTruthy();
  });

  it('saves a crest, and an export takes it along', async () => {
    setLayoutViewport('classic');
    render(factionPage());
    await pick(/crest/i);
    await save(face(2));
    expect(crows().crestUrl).toBe(face(2));
    expect(countPicturesLeftBehind(doc('A'))).toBe(0);
  });

  it.each(['classic', 'illustrated'] as const)('says what is wrong and leaves the record alone, on the %s page', async (layout) => {
    setLayoutViewport(layout);
    render(npcPage());
    await pick(/portrait/i);
    await act(async () => reads.shift()!.fail(new Error('This picture could not be read.')));
    expect(screen.getByRole('alert').textContent).toBe('This picture could not be read.');
    expect(person('mira').portraitUrl).toBeUndefined();
  });

  it.each(['classic', 'illustrated'] as const)('never puts a late picture on the next person, or on the same person of another campaign, on the %s page', async (layout) => {
    setLayoutViewport(layout);
    const page = render(npcPage());
    await pick(/portrait/i);
    page.rerender(npcPage('vesk'));
    await save(face(1));
    expect(person('vesk').portraitUrl).toBeUndefined();

    await pick(/portrait/i);
    act(() => campaignService._updateState((d) => { d.activeCampaignId = 'B'; }));
    await save(face(2));
    expect(person('vesk', 'B').portraitUrl).toBeUndefined();
  });

  it('puts back the picture it took away, on the page a phone or tablet shows', async () => {
    setLayoutViewport('illustrated');
    act(() => campaignService.updateNpc('mira', { portraitUrl: face(1) }));
    render(npcPage());
    fireEvent.click(screen.getByRole('button', { name: /remove the portrait/i }));
    expect(person('mira').portraitUrl).toBeUndefined();
    expect(document.activeElement?.textContent).toBe('Add a portrait');
    fireEvent.click(screen.getByRole('button', { name: /put back/i }));
    expect(person('mira').portraitUrl).toBe(face(1));
  });
});
