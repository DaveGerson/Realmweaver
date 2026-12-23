// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Campaign, Secret } from '../types/index';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
const writes = vi.hoisted(() => ({ updateSecret: vi.fn(), createSecret: vi.fn(), deleteSecret: vi.fn() }));
vi.mock('@/services/campaignService', () => ({ campaignService: writes }));
const { SecretsTracker } = await import('../components/tools/SecretsTracker');
const { ConfirmDialogProvider } = await import('../hooks/useConfirmDialog');

const tracker = (links: Partial<Secret> = {}, openLead?: { id: string }) => {
  const campaign = {
    id: 'campaign', title: 'The Keep', activeSceneId: 'outside',
    npcs: [{ id: 'gate', name: 'Gatekeeper' }], locations: [{ id: 'gate', name: 'Old Gate' }],
    adventures: [{ scenes: [{ id: 'outside', npcIds: ['gate'] }] }],
    factions: [], items: [], articles: [], notes: [], plots: [], sessionLogs: [], playerCharacters: [],
    secrets: [{ id: 'key', title: 'Hidden key', content: 'Under the rock', category: 'clue',
      createdAt: '2026-10-01', linkedEntityIds: ['gate'], ...links }],
  } as unknown as Campaign;
  return <ConfirmDialogProvider><SecretsTracker campaign={campaign} variant="page" openLead={openLead} /></ConfirmDialogProvider>;
};

const button = (name: string | RegExp) => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Choosing which record a lead names', () => {
  it('offers a choice on an old collision, preserves the chosen location and excludes an NPC-only scene', () => {
    const { rerender } = render(tracker());
    expect(screen.getByText(/Check the link/)).toBeTruthy();
    expect(writes.updateSecret).not.toHaveBeenCalled();
    fireEvent.click(button(/^Old Gate \(/));
    const location = { linkedEntityIds: ['gate'], linkedEntityRefs: ['rec:locations/gate'] };
    expect(writes.updateSecret).toHaveBeenCalledWith('key', location);
    rerender(tracker(location));
    expect(screen.queryByText(/Check the link/)).toBeNull();
    expect(screen.getByText('Old Gate')).toBeTruthy();
    expect(screen.queryByText('Gatekeeper')).toBeNull();
    fireEvent.click(button('Here now'));
    expect(screen.queryByText('Hidden key')).toBeNull();
  });

  it('lets a GM link both records then remove only the NPC', () => {
    const { rerender } = render(tracker({ linkedEntityRefs: ['rec:locations/gate'] }));
    fireEvent.click(button('Hidden key'));
    fireEvent.click(button('Link entity'));
    expect(button('Gatekeeper').getAttribute('aria-pressed')).toBe('false');
    expect(button('Old Gate').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Gatekeeper'));
    const both = { linkedEntityIds: ['gate'], linkedEntityRefs: ['rec:locations/gate', 'rec:npcs/gate'] };
    expect(writes.updateSecret).toHaveBeenCalledWith('key', both);
    rerender(tracker(both));
    fireEvent.click(button('Done'));
    fireEvent.click(button('Remove Gatekeeper'));
    expect(writes.updateSecret).toHaveBeenLastCalledWith('key', {
      linkedEntityIds: ['gate'], linkedEntityRefs: ['rec:locations/gate'],
    });
  });

  it('saves a new selection with its type and the original compatibility id', () => {
    render(tracker({ linkedEntityIds: [] }));
    fireEvent.click(button('Add a lead'));
    fireEvent.change(screen.getByPlaceholderText('Title...'), { target: { value: 'Alarm' } });
    fireEvent.change(screen.getByPlaceholderText(/The actual secret/), { target: { value: 'Bell' } });
    fireEvent.click(button('Link entities'));
    fireEvent.click(button('Old Gate'));
    fireEvent.click(button('Done'));
    fireEvent.click(button('Add'));
    expect(writes.createSecret).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Alarm', linkedEntityIds: ['gate'], linkedEntityRefs: ['rec:locations/gate'],
    }));
  });
});

describe('A lead asked for by name', () => {
  it('is listed past a filter pressed before, not past one pressed after, and again when it is asked for again', () => {
    const { rerender } = render(tracker());
    fireEvent.click(button('Rumors'));
    expect(screen.queryByText('Hidden key')).toBeNull();
    rerender(tracker({}, { id: 'key' }));
    expect(screen.getByText('Hidden key')).toBeTruthy();
    const asked = { id: 'key' };
    rerender(tracker({}, asked));
    fireEvent.click(button('Revelations'));
    expect(screen.queryByText('Hidden key')).toBeNull();
    rerender(tracker({}, asked));
    expect(screen.queryByText('Hidden key')).toBeNull();
    rerender(tracker({}, { id: 'key' }));
    expect(screen.getByText('Hidden key')).toBeTruthy();
  });
});

describe('Editing a lead in place', () => {
  it('saves its words and leaves its links alone', () => {
    render(tracker({ notes: 'Old note', linkedEntityRefs: ['rec:npcs/gate'] }));
    fireEvent.click(button('Edit Hidden key'));
    fireEvent.change(screen.getByLabelText('Content'), { target: { value: 'Behind the bell' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'rumor' } });
    fireEvent.change(screen.getByLabelText('DM notes'), { target: { value: '' } });
    fireEvent.click(button('Save'));
    // Only what changed: a title rewritten elsewhere meanwhile stays.
    expect(writes.updateSecret).toHaveBeenCalledExactlyOnceWith('key', {
      content: 'Behind the bell', category: 'rumor', notes: undefined,
    });
    expect(screen.queryByLabelText('Content')).toBeNull();
  });

  it('keeps the words being typed when the card’s title is pressed', () => {
    render(tracker());
    fireEvent.click(button('Edit Hidden key'));
    fireEvent.change(screen.getByLabelText('Content'), { target: { value: 'Behind the bell' } });
    fireEvent.click(button('Hidden key'));
    expect((screen.getByLabelText('Content') as HTMLTextAreaElement).value).toBe('Behind the bell');
  });

  it('keeps the card being edited in view when a filter would hide it', () => {
    render(tracker());
    fireEvent.click(button('Edit Hidden key'));
    fireEvent.change(screen.getByLabelText('Content'), { target: { value: 'Behind the bell' } });
    fireEvent.click(button('Rumors'));
    expect((screen.getByLabelText('Content') as HTMLTextAreaElement).value).toBe('Behind the bell');
    fireEvent.click(button('Cancel'));
    expect(screen.queryByText('Hidden key')).toBeNull();
  });

  it('opens to read when it was deleted while being edited, and then restored', async () => {
    const { rerender } = render(tracker());
    fireEvent.click(button('Edit Hidden key'));
    fireEvent.click(button(/^Delete/));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(writes.deleteSecret).toHaveBeenCalledWith('key'));
    rerender(tracker({ id: 'another', title: 'Another' }));
    rerender(tracker());
    expect((button('Edit Hidden key') as HTMLButtonElement).disabled).toBe(false);
  });

  it('writes nothing when nothing changed', () => {
    render(tracker());
    fireEvent.click(button('Edit Hidden key'));
    fireEvent.click(button('Save'));
    expect(writes.updateSecret).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Content')).toBeNull();
  });

  it('still shows, and can clear, what a lead supports after it stops being a clue', () => {
    render(tracker({ category: 'rumor', revealsSecretId: 'key' }));
    fireEvent.click(button('Expand details'));
    const supports = screen.getByLabelText('Supports revelation') as HTMLSelectElement;
    expect(supports.selectedOptions[0].textContent).toBe('Hidden key');
    fireEvent.change(supports, { target: { value: '' } });
    expect(writes.updateSecret).toHaveBeenCalledExactlyOnceWith('key', { revealsSecretId: undefined });
  });

  it('changes nothing on Cancel or Escape, and will not save an empty lead', () => {
    render(tracker());
    fireEvent.click(button('Edit Hidden key'));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: ' ' } });
    expect((button('Save') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button('Cancel'));
    fireEvent.click(button('Edit Hidden key'));
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Hidden key');
    fireEvent.keyDown(screen.getByLabelText('Title'), { key: 'Escape' });
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(writes.updateSecret).not.toHaveBeenCalled();
  });
});
