// @vitest-environment jsdom
/**
 * SPEC: a note takes `@` like the other pages do. The pick is kept with the note, the words are saved before the GM is
 * anywhere else, and the person's own page lists the note, as it lists an old note that only says the name.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as CampaignServiceModule from '@/services/campaignService';
import type { Campaign } from '@/types/index';
import { makeTestStore, setupTestEnvironment, type CreateCampaignStoreFn } from '../../helpers/testStoreFactory';

setupTestEnvironment();

type Store = ReturnType<CreateCampaignStoreFn>;
const h = vi.hoisted(() => ({ store: null as unknown }));
vi.mock('@/services/campaignService', async (original) => ({
  ...await original<typeof CampaignServiceModule>(),
  campaignService: new Proxy({}, { get: (_target, name) => (h.store as Record<PropertyKey, unknown>)[name] }),
}));
vi.mock('@/hooks/useConfirmDialog', () => ({ useConfirmDialog: () => ({ confirm: vi.fn() }) }));
const { NoteEditor } = await import('@/components/editors/NoteEditor');
const { BacklinksPanel } = await import('@/components/common/BacklinksPanel');

let createCampaignStore: CreateCampaignStoreFn;
let service: Store;
const campaign = (): Campaign => service.getActiveCampaign() as Campaign;
const noteCalled = (title: string) => campaign().notes.find((note) => note.title === title)!;

beforeAll(async () => {
  createCampaignStore = (await vi.importActual<typeof CampaignServiceModule>('@/services/campaignService')).createCampaignStore;
});
beforeEach(() => {
  ({ service } = makeTestStore(createCampaignStore));
  h.store = service;
  service.createNpc({ name: 'Bram Holt' } as never);
  for (const title of ['Second', 'First']) service.createNote({ title, content: '', tags: [] });
});
afterEach(cleanup);

/** The page keeps one editor mounted from note to note. */
const Page: React.FC<{ title: string }> = ({ title }) => {
  React.useSyncExternalStore(service.subscribe, service.getState);
  return <NoteEditor note={noteCalled(title)} onUpdate={service.updateNote} onDelete={vi.fn()} onNavigate={vi.fn()} isMockMode />;
};
const type = (value: string) => fireEvent.change(screen.getByLabelText('Content'), { target: { value } });
const bramsNotes = () => {
  cleanup();
  render(<BacklinksPanel entityId={campaign().npcs[0].id} entityType="npc" onNavigate={vi.fn()} />);
  return screen.queryAllByRole('listitem').map((row) => row.textContent);
};

describe('a note', () => {
  it('offers the campaign\u2019s people after @, keeps the one picked, and shows on their page', () => {
    const { unmount } = render(<Page title="First" />);
    type('The witness is @Bra');
    fireEvent.pointerDown(screen.getByRole('option', { name: /Bram Holt/ }));
    unmount();
    expect(noteCalled('First')).toMatchObject({ content: 'The witness is @Bram Holt ', mentionedEntityIds: [campaign().npcs[0].id] });
    expect(bramsNotes()).toEqual(['First(Mentioned in)']);

    act(() => { service.updateNpc(campaign().npcs[0].id, { name: 'Bram Holt the Elder' }); });
    expect(bramsNotes()).toEqual(['First(Mentioned in)']);
    act(() => { service.deleteNpc(campaign().npcs[0].id); });
    expect(noteCalled('First').mentionedEntityIds).toEqual([]);
  });

  it('saves typed words to the note they were typed in when another opens at once', () => {
    const { rerender } = render(<Page title="First" />);
    type('Bram Holt lied.');
    act(() => rerender(<Page title="Second" />));
    expect(noteCalled('First').content).toBe('Bram Holt lied.');
    expect(noteCalled('Second').content).toBe('');
    expect('mentionedEntityIds' in noteCalled('First')).toBe(false);
    expect(bramsNotes()).toEqual(['First(Mentioned in)']);
  });

  it('shows the names in it as links under the words', () => {
    render(<Page title="First" />);
    type('Bram Holt lied.');
    expect(screen.getByRole('button', { name: 'Show quick info for Bram Holt' })).toBeTruthy();
  });

  it('names the copies when the campaign is duplicated', () => {
    service.updateNote(noteCalled('First').id, { mentionedEntityIds: [campaign().npcs[0].id] });
    const before = campaign().id;
    service.duplicateCampaign(before);
    const copy = service.getState().campaigns.find((one) => one.id !== before && one.notes.length > 0)!;
    expect(copy.notes.find((note) => note.title === 'First')!.mentionedEntityIds).toEqual([copy.npcs[0].id]);
    expect(copy.npcs[0].id).not.toBe(service.getState().campaigns.find((one) => one.id === before)!.npcs[0].id);
  });
});
