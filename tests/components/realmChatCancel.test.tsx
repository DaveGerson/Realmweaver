// @vitest-environment jsdom
/** Cancel in RealmChat: the answer is stopped, the GM gets their words back, and the rest of the talk stays. */
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type * as AiServiceModule from '../../services/aiService';
import { makeCampaign } from '../services/partyKnowledgeFixtures';

const h = vi.hoisted(() => ({
  answers: [] as ((reply: unknown) => void)[],
  requests: [] as { talk: string[]; signal: AbortSignal }[],
}));
vi.mock('../../services/aiService', async (importOriginal) => ({
  ...await importOriginal<typeof AiServiceModule>(),
  chatWithRealmWeaver: (...asked: unknown[]) => {
    h.requests.push({
      talk: (asked[0] as { text: string }[]).map((line) => line.text),
      signal: asked.find((arg) => arg instanceof AbortSignal) as AbortSignal,
    });
    return new Promise((resolve) => h.answers.push(resolve));
  },
}));

import { RealmChatWidget } from '../../components/RealmChat/RealmChatWidget';
import { resetConversationsForTests } from '../../components/RealmChat/conversations';
import { ToastProvider } from '../../hooks/useToast';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';

const reply = (message: string) => ({ message, suggestions: [], draftEntities: [] });
const page = () => document.body.textContent ?? '';
const box = () => screen.getByPlaceholderText<HTMLInputElement>('Type a message...');
const cancel = () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
async function say(words: string) {
  const asked = h.answers.length;
  fireEvent.change(box(), { target: { value: words } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(h.answers).toHaveLength(asked + 1));
}
const answer = (message: string) => act(async () => h.answers.at(-1)!(reply(message)));

beforeEach(async () => {
  h.answers.length = 0;
  h.requests.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  resetConversationsForTests();
  Element.prototype.scrollIntoView = vi.fn();
  render(
    <ToastProvider><ConfirmDialogProvider>
      <RealmChatWidget campaign={makeCampaign({})} onAddToCampaign={vi.fn()} onUpdateCampaign={vi.fn()} isMockMode={false} />
    </ConfirmDialogProvider></ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open RealmChat' }));
  await say('Make a bandit');
  await answer('Meet the bandit.');
});
afterEach(cleanup);

it('stops the answer, puts the words back in the box, and ignores a late reply', async () => {
  await say('Make him a dragon');
  const late = h.answers.at(-1)!;
  cancel();
  expect(h.requests.at(-1)!.signal.aborted).toBe(true);
  expect(box().value).toBe('Make him a dragon');
  expect(document.activeElement).toBe(box());
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  expect(page()).toContain('Meet the bandit.');
  await act(async () => late(reply('A dragon it is.')));
  expect(page()).not.toContain('A dragon it is.');

  await say('Make him older');
  expect(h.requests.at(-1)!.talk).toEqual(['Make a bandit', 'Meet the bandit.', 'Make him older']);
  await answer('Older it is.');
  expect(page()).toContain('Older it is.');
});

it('says nothing when the cancelled call fails, and still waits for the next answer', async () => {
  await say('Make him a dragon');
  const stopped = h.answers.at(-1)!;
  cancel();
  await say('Make him older');
  await act(async () => stopped(Promise.reject(new DOMException('Aborted', 'AbortError'))));
  expect(page()).not.toContain('Sorry, something went wrong.');
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  await answer('Older it is.');
  expect(page()).toContain('Older it is.');
});
