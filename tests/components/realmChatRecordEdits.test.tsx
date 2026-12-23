// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Campaign, NPC } from '@/types/index';
import { createDefaultNpc } from '@/utils/entityUtils';
import { TEST_TIMEOUT, WAIT } from '@/tests/helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
const { chat, drafted } = vi.hoisted(() => ({ chat: vi.fn(), drafted: vi.fn() }));
vi.mock('@/services/aiService', () => ({ chatWithRealmWeaver: chat }));
vi.mock('@/components/editors/NpcEditor', () => ({
  NpcEditor: ({ npc, onUpdate }: { npc: NPC; onUpdate: (id: string, words: Partial<NPC>) => void }) => {
    drafted(npc);
    return <textarea aria-label="Description" value={npc.description} onChange={(e) => onUpdate(npc.id, { description: e.target.value })} />;
  },
}));
const { RealmChatWidget } = await import('@/components/RealmChat/RealmChatWidget');
const { forgetConversation, resetConversationsForTests } = await import('@/components/RealmChat/conversations');

const mara = {
  ...createDefaultNpc(), id: 'mara', name: 'Mara',
  description: 'Keeps the ledger.', motivations: 'Guard the harbour.', secrets: 'Owes the guild.',
};
const campaign = (id: string, npc: object = mara) => ({
  id, title: id, setting: 'A harbour', settingType: 'custom', npcs: [npc], locations: [], factions: [], items: [],
  adventures: [], articles: [], sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
}) as unknown as Campaign;

const update = vi.fn();
const widget = (c: Campaign) => (
  <RealmChatWidget campaign={c} onAddToCampaign={vi.fn()} onUpdateCampaign={update} isMockMode onNavigate={vi.fn()} />
);

function send(words: string) {
  const input = screen.getByPlaceholderText('Type a message...');
  fireEvent.change(input, { target: { value: words } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

async function askForEdit() {
  fireEvent.click(screen.getByRole('button', { name: 'Open RealmChat' }));
  send('Give Mara a darker motive');
  await waitFor(() => expect(chat).toHaveBeenCalled(), WAIT);
}

/** Loads the saved record into the chat, as the picker does. */
function loadMara() {
  fireEvent.click(screen.getByRole('button', { name: 'Open RealmChat' }));
  fireEvent.click(screen.getByRole('button', { name: 'Load an existing entity' }));
  fireEvent.click(screen.getByRole('button', { name: 'Mara' }));
}

const reply = (data: object, message = 'Here she is.') => ({
  message, suggestions: [], draftEntities: [{ id: 'mara', type: 'npc', status: 'draft', data: { ...mara, ...data } }],
});

async function approve() {
  fireEvent.click(await screen.findByRole('button', { name: /Mara/ }, WAIT));
  fireEvent.click(await screen.findByRole('button', { name: 'Approve' }, WAIT));
}

/** How often the GM is told that newer words stay in `field`: in the talk, and beside the open draft. */
const keptNotes = (field: string) => screen.queryAllByText(new RegExp(`You changed its ${field} on its own page`)).length;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  chat.mockResolvedValue({
    message: 'Here she is.', suggestions: [],
    draftEntities: [{ id: 'mara', type: 'npc', status: 'draft', data: { ...mara, motivations: 'Sink the guild.', secrets: 'Killed the clerk.' } }],
  });
});
afterEach(() => { cleanup(); sessionStorage.clear(); resetConversationsForTests(); vi.clearAllMocks(); });

describe('RealmChat edits to a record already in the campaign', () => {
  it('saves only the fields the chat changed', async () => {
    render(widget(campaign('harbour')));
    await askForEdit();
    await approve();
    expect(update).toHaveBeenCalledWith('npc', 'mara', { motivations: 'Sink the guild.', secrets: 'Killed the clerk.' });
  });

  it('keeps what the GM wrote while the draft was open, and says so', async () => {
    const { rerender } = render(widget(campaign('harbour')));
    await askForEdit();
    rerender(widget(campaign('harbour', { ...mara, description: 'Lost an eye last night.', secrets: 'Is the clerk.' })));
    await approve();
    expect(update).toHaveBeenCalledWith('npc', 'mara', { motivations: 'Sink the guild.' });
    expect(keptNotes('secrets')).toBeGreaterThan(0);
  });

  it('saves a rewrite the GM asked for after changing the same words, under the new name', async () => {
    chat.mockResolvedValueOnce(reply({ motivations: 'Sink the guild.' }))
      .mockResolvedValueOnce(reply({ motivations: 'Sink the guild.', name: 'Marla', description: 'Lost an eye, and hides it.' }));
    const { rerender } = render(widget(campaign('harbour')));
    await askForEdit();
    await screen.findByText('Here she is.', undefined, WAIT);
    rerender(widget(campaign('harbour', { ...mara, description: 'Lost an eye last night.', motivations: 'Find the clerk.' })));
    send('Call her Marla and say more about the eye');
    fireEvent.click(await screen.findByRole('button', { name: /Marla/ }, WAIT));
    // It wrote from the GM's description, not from the one it was first given.
    expect(chat.mock.calls[1][1][0].data.description).toBe('Lost an eye last night.');
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }, WAIT));
    // The motive was drafted before the GM rewrote it, so theirs stays.
    expect(update).toHaveBeenCalledWith('npc', 'mara', { name: 'Marla', description: 'Lost an eye, and hides it.' });
    expect(keptNotes('motivations')).toBeGreaterThan(0);
  });

  it('keeps the words typed in a draft when the record’s page also changed, and saves them on a second Approve', async () => {
    const { rerender } = render(widget(campaign('harbour')));
    loadMara();
    rerender(widget(campaign('harbour', { ...mara, description: 'Lost an eye last night.' })));
    fireEvent.click(await screen.findByRole('button', { name: /Mara/ }, WAIT));
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Lost an eye, and hides it.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(update).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toBe('Lost an eye, and hides it.');
    expect(keptNotes('description')).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(update).toHaveBeenCalledExactlyOnceWith('npc', 'mara', { description: 'Lost an eye, and hides it.' });
    expect(screen.queryByLabelText('Description')).toBeNull();
  });

  it('does not take a double click, or Enter held down, for a second Approve', async () => {
    const { rerender } = render(widget(campaign('harbour')));
    await askForEdit();
    rerender(widget(campaign('harbour', { ...mara, secrets: 'Is the clerk.' })));
    fireEvent.click(await screen.findByRole('button', { name: /Mara/ }, WAIT));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }), { detail: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }), { detail: 2 });
    // A browser clicks the button for each key press that is not stopped.
    expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Approve' }), { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Approve' }), { key: 'Enter', repeat: true })).toBe(false);
    expect(update).toHaveBeenCalledExactlyOnceWith('npc', 'mara', { motivations: 'Sink the guild.' });
  });

  it('keeps the warning beside the draft through another question and a reload, until the words agree', async () => {
    const page = { ...mara, motivations: 'Find the clerk.' };
    chat.mockResolvedValueOnce(reply({ motivations: 'Sink the guild.' }))
      .mockResolvedValueOnce(reply({ motivations: 'Sink the guild.', description: 'Tall.' }, 'Now she is tall.'));
    const { rerender } = render(widget(campaign('harbour')));
    await askForEdit();
    rerender(widget(campaign('harbour', page)));
    const beside = () => screen.getByRole('status', { name: 'About this draft' }).textContent;
    await approve();
    expect(beside()).toMatch(/You changed its motivations on its own page/);
    send('Now describe her');
    await screen.findByText('Now she is tall.', undefined, WAIT);
    expect(beside()).toMatch(/You changed its motivations on its own page/);
    cleanup();
    resetConversationsForTests();
    const again = render(widget(campaign('harbour', page)));
    fireEvent.click(screen.getByRole('button', { name: 'Open RealmChat' }));
    fireEvent.click(screen.getByRole('button', { name: /Mara/ }));
    expect(beside()).toMatch(/You changed its motivations on its own page/);
    again.rerender(widget(campaign('harbour', { ...page, motivations: 'Sink the guild.' })));
    expect(beside()).not.toMatch(/on its own page/);
  });

  it('gives the chat the words now on the record’s page, not the ones first loaded', async () => {
    const { rerender } = render(widget(campaign('harbour')));
    loadMara();
    rerender(widget(campaign('harbour', { ...mara, motivations: 'Find the clerk.' })));
    chat.mockResolvedValueOnce(reply({ motivations: 'Find the clerk, and silence him.' }));
    send('Make her motive darker');
    await screen.findByText('Here she is.', undefined, WAIT);
    expect(chat.mock.calls[0][1][0].data.motivations).toBe('Find the clerk.');
  });

  it('asks before a second rewrite replaces words written on the page since the first', async () => {
    chat.mockResolvedValueOnce(reply({ motivations: 'Sink the guild.' }))
      .mockResolvedValueOnce(reply({ motivations: 'Sink the guild, then the harbour.' }, 'Darker still.'));
    const { rerender } = render(widget(campaign('harbour')));
    await askForEdit();
    await screen.findByText('Here she is.', undefined, WAIT);
    rerender(widget(campaign('harbour', { ...mara, motivations: 'Find the clerk.' })));
    send('Make it darker still');
    await screen.findByText('Darker still.', undefined, WAIT);
    await approve();
    expect(update).not.toHaveBeenCalled();
    expect(keptNotes('motivations')).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(update).toHaveBeenCalledExactlyOnceWith('npc', 'mara', { motivations: 'Sink the guild, then the harbour.' });
  });

  it('forgets a deleted campaign’s talk and drafts', async () => {
    render(widget(campaign('harbour')));
    await askForEdit();
    await screen.findByText('Here she is.', undefined, WAIT);
    expect(sessionStorage.length).toBeGreaterThan(0);
    cleanup();
    forgetConversation('harbour');
    expect(sessionStorage.length).toBe(0);
    render(widget(campaign('harbour')));
    fireEvent.click(screen.getByRole('button', { name: 'Open RealmChat' }));
    expect(screen.queryByText('Here she is.')).toBeNull();
  });

  it('drafts the whole record when the reply leaves fields out, and saves only what it changed', async () => {
    chat.mockResolvedValueOnce({
      message: 'Here she is.', suggestions: [],
      draftEntities: [{ id: 'mara', type: 'npc', status: 'draft', data: { name: 'Mara', motivations: 'Sink the guild.' } }],
    });
    render(widget(campaign('harbour', { ...mara, aliases: ['The Ledger'] })));
    await askForEdit();
    fireEvent.click(await screen.findByRole('button', { name: /Mara/ }, WAIT));
    expect(drafted.mock.lastCall?.[0]).toMatchObject({ aliases: ['The Ledger'], motivations: 'Sink the guild.' });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(update).toHaveBeenCalledWith('npc', 'mara', { motivations: 'Sink the guild.' });
  });

  it('keeps an unapproved draft, and what it is compared with, through a reload', async () => {
    render(widget(campaign('harbour')));
    await askForEdit();
    await screen.findByText('Here she is.', undefined, WAIT);
    cleanup();
    resetConversationsForTests();
    render(widget(campaign('harbour', { ...mara, secrets: 'Is the clerk.' })));
    fireEvent.click(screen.getByRole('button', { name: 'Open RealmChat' }));
    expect(screen.getByText('Here she is.')).toBeTruthy();
    await approve();
    expect(update).toHaveBeenCalledWith('npc', 'mara', { motivations: 'Sink the guild.' });
  });

  it('compares a draft with its own campaign’s record when a branch holds the same one', async () => {
    const inBranch = { ...mara, motivations: 'Leave the harbour.' };
    const { rerender } = render(widget(campaign('harbour')));
    await askForEdit();
    await screen.findByText('Here she is.', undefined, WAIT);
    rerender(widget(campaign('branch', inBranch)));
    expect(screen.queryByRole('button', { name: /Mara/ })).toBeNull();
    chat.mockResolvedValueOnce({
      message: 'Here she is in the branch.', suggestions: [],
      draftEntities: [{ id: 'mara', type: 'npc', status: 'draft', data: { ...inBranch, secrets: 'Sold the ledger.' } }],
    });
    send('Give her a secret');
    await screen.findByText('Here she is in the branch.', undefined, WAIT);
    rerender(widget(campaign('harbour')));
    await approve();
    expect(update).toHaveBeenLastCalledWith('npc', 'mara', { motivations: 'Sink the guild.', secrets: 'Killed the clerk.' });
    // The GM gives her a secret in the branch, so the chat's stays out of it.
    rerender(widget(campaign('branch', { ...inBranch, secrets: 'Has a twin.' })));
    await approve();
    expect(update).toHaveBeenCalledTimes(1);
    expect(keptNotes('secrets')).toBeGreaterThan(0);
  });
});
