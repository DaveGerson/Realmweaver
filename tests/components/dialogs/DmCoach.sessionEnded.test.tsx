// @vitest-environment jsdom
/**
 * The session can end while the coach is open. A press that the session log then refuses says so, in every tool, and
 * the same words can still be kept as a Campaign Note.
 */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DmCoach } from '../../../components/dialogs/DmCoach';
import { campaign, npc, session } from '../../helpers/records';
import { TEST_TIMEOUT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock('../../../services/aiService', () => ({
  generateNarration: async () => 'Gulls wheel over the empty boats.',
  generateImprovisation: vi.fn(),
  generateRollableTable: async () => ({ title: 'Quay trouble', dieType: 'd4', entries: [{ range: '1-4', result: 'Rain.' }] }),
  generateNpcRoleplay: async () => ({ dialogue: 'Nobody passes.', moodCue: 'Gruff' }),
  generateImprovIdeas: vi.fn(),
}));

afterEach(cleanup);

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const prompt = (value: string) =>
  fireEvent.change(screen.getByRole('combobox', { name: 'DM Coach prompt' }), { target: { value } });

const MAKE: Record<string, () => Promise<void>> = {
  Narrate: async () => { prompt('The quay'); press('Generate'); await screen.findByText(/Gulls wheel/); },
  Table: async () => { press('Table'); prompt('The quay'); press('Generate'); await screen.findByText('Rain.'); },
  Roleplay: async () => {
    press('Roleplay');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'warden' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Roleplay message input' }), { target: { value: 'Let us in.' } });
    press('Send message');
    await screen.findByText('Nobody passes.');
  },
};

it.each(Object.keys(MAKE))('%s: says the session has ended, and then keeps the words as a note', async tool => {
  const saveAsNote = vi.fn(() => true);
  const quay = campaign('quay', {
    npcs: [npc('warden', { name: 'The Warden' })], sessionLogs: [session('tonight', { status: 'active' })], activeSessionId: 'tonight',
  });
  render(<DmCoach campaign={quay} onClose={() => {}} isMockMode={false} onSendToNotes={() => false} onSaveAsNote={saveAsNote} />);
  await MAKE[tool]();
  press('Add to session log');
  expect(screen.getByRole('status').textContent).toMatch(/session has ended/i);
  expect(saveAsNote).not.toHaveBeenCalled();
  press('Save to Campaign Notes');
  expect(saveAsNote).toHaveBeenCalledOnce();
  expect(button('Saved to Campaign Notes')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
});

it('never passes a note that was not saved off as saved', async () => {
  render(<DmCoach campaign={campaign('quay')} onClose={() => {}} isMockMode={false} onSendToNotes={() => false} onSaveAsNote={() => false} />);
  await MAKE.Narrate();
  press('Save to Campaign Notes');
  expect(screen.getByRole('status').textContent).toMatch(/could not be saved/i);
  expect(button('Save to Campaign Notes')).toBeTruthy();
});
