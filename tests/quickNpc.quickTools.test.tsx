// @vitest-environment jsdom
/**
 * Tests for QuickNpcGenerator Cancel and request lifecycle.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';
import type { Campaign, Scene, Adventure, NPC } from '../types/index';
import { holdEnter, pressEnter } from './helpers/enterKey';

const h = vi.hoisted(() => ({
  generateNpc: vi.fn(),
  createNpc: vi.fn((_data: Record<string, unknown>) => 'npc-new-1'),
  updateScene: vi.fn(),
  addAutoEvent: vi.fn(() => true),
}));

vi.mock('@/services/aiService', () => ({
  generateNpc: h.generateNpc,
}));

vi.mock('@/services/campaignService', () => ({
  campaignService: {
    createNpc: h.createNpc,
    updateScene: h.updateScene,
    addAutoEvent: h.addAutoEvent,
  },
}));

const { QuickNpcGenerator } = await import('../components/views/session/QuickNpcGenerator');

const NPC_DRAFT: Omit<NPC, 'id' | 'factionId'> = {
  name: 'Maren Flint',
  description: 'Watches the ferry dock with dry patience.',
  traits: 'Soft-spoken, keeps receipts',
  backstory: '',
  motivations: '',
  secrets: '',
  stats: '',
  exampleQuote: '',
  knowsPlayerHistory: [],
  relationships: [],
  history: [],
};

const SECOND_NPC_DRAFT: Omit<NPC, 'id' | 'factionId'> = {
  name: 'Corin Hale',
  description: 'Tends the salt warehouse ledger.',
  traits: 'Sharp memory, ink-stained thumbs',
  backstory: '',
  motivations: '',
  secrets: '',
  stats: '',
  exampleQuote: '',
  knowsPlayerHistory: [],
  relationships: [],
  history: [],
};

const ACTIVE_SCENE = { id: 'scene-1', title: 'The Tollhouse', npcIds: ['npc-existing'] } as unknown as Scene;
const ADVENTURE = { id: 'adv-1', title: 'Salt & Ruin' } as unknown as Adventure;
const CAMPAIGN = { id: 'camp-1', title: 'Ashfall', setting: 'A dying empire' } as unknown as Campaign;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderGenerator(onNpcSaved = vi.fn(), onNpcCreated = vi.fn()) {
  return {
    onNpcSaved,
    onNpcCreated,
    ...render(
      <QuickNpcGenerator
        campaign={CAMPAIGN}
        activeScene={ACTIVE_SCENE}
        adventure={ADVENTURE}
        isMockMode
        onNpcSaved={onNpcSaved}
        onNpcCreated={onNpcCreated}
      />,
    ),
  };
}

const promptInput = () => screen.getByLabelText(/who do you need/i) as HTMLInputElement;
const generateButton = () => screen.getByRole('button', { name: /generate|generating/i }) as HTMLButtonElement;
const cancelButton = () => screen.getByRole('button', { name: /^cancel$/i });

beforeEach(() => {
  vi.clearAllMocks();
  h.generateNpc.mockReset();
  h.createNpc.mockReturnValue('npc-new-1');
  h.addAutoEvent.mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('QuickNpcGenerator cancel and request lifecycle', () => {
  it('passes an AbortSignal and keeps the prompt input unlocked while generating', async () => {
    const req = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc.mockReturnValueOnce(req.promise);

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'A wary ferryman' } });
    fireEvent.click(generateButton());

    expect(h.generateNpc).toHaveBeenCalledTimes(1);
    const [prompt, isMock, context, signal] = h.generateNpc.mock.calls[0];
    expect(prompt).toBe('A wary ferryman');
    expect(isMock).toBe(true);
    expect(context).toContain('Ashfall');
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);

    expect(promptInput().disabled).toBe(false);
    fireEvent.change(promptInput(), { target: { value: 'A wary ferryman with a lantern' } });
    expect(promptInput().value).toBe('A wary ferryman with a lantern');

    req.resolve(NPC_DRAFT);
    await screen.findByText('Maren Flint');
  });

  it('aborts the request on Cancel, keeps the prompt, focuses the input, ignores a late resolve, and stays reusable', async () => {
    const first = deferred<Omit<NPC, 'id' | 'factionId'>>();
    const second = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'A wary ferryman' } });
    fireEvent.click(generateButton());

    const firstSignal = h.generateNpc.mock.calls[0][3] as AbortSignal;
    fireEvent.click(cancelButton());

    expect(firstSignal.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: /^cancel$/i })).toBeNull();
    expect(generateButton().disabled).toBe(false);
    expect(promptInput().value).toBe('A wary ferryman');
    expect(document.activeElement).toBe(promptInput());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Maren Flint')).toBeNull();
    expect(h.createNpc).not.toHaveBeenCalled();

    // Late answer after Cancel does nothing.
    await act(async () => {
      first.resolve(NPC_DRAFT);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByText('Maren Flint')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(h.createNpc).not.toHaveBeenCalled();

    // Ready to use again.
    fireEvent.click(generateButton());
    expect(h.generateNpc).toHaveBeenCalledTimes(2);
    const secondSignal = h.generateNpc.mock.calls[1][3] as AbortSignal;
    expect(secondSignal).toBeInstanceOf(AbortSignal);
    expect(secondSignal.aborted).toBe(false);

    second.resolve(SECOND_NPC_DRAFT);
    expect(await screen.findByText('Corin Hale')).toBeTruthy();
  });

  it('ignores a late rejection after Cancel and keeps the prompt', async () => {
    const req = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc.mockReturnValueOnce(req.promise);

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'Dock quartermaster' } });
    fireEvent.click(generateButton());

    fireEvent.click(cancelButton());
    await act(async () => {
      req.reject(new Error('504 gateway timeout'));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(promptInput().value).toBe('Dock quartermaster');
    expect(generateButton().disabled).toBe(false);
  });

  it('cancels Regenerate from a preview, ignores a late resolve, and stays reusable', async () => {
    const first = deferred<Omit<NPC, 'id' | 'factionId'>>();
    const regen = deferred<Omit<NPC, 'id' | 'factionId'>>();
    const third = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(regen.promise)
      .mockReturnValueOnce(third.promise);

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'A wary ferryman' } });
    fireEvent.click(generateButton());
    first.resolve(NPC_DRAFT);
    await screen.findByText('Maren Flint');

    fireEvent.click(screen.getByRole('button', { name: /regenerate/i }));
    const regenSignal = h.generateNpc.mock.calls[1][3] as AbortSignal;
    expect(regenSignal).toBeInstanceOf(AbortSignal);
    expect(regenSignal.aborted).toBe(false);

    fireEvent.click(cancelButton());
    expect(regenSignal.aborted).toBe(true);
    expect(promptInput().value).toBe('A wary ferryman');
    expect(generateButton().disabled).toBe(false);
    expect(screen.queryByText('Maren Flint')).toBeNull();
    expect(h.createNpc).not.toHaveBeenCalled();

    await act(async () => {
      regen.resolve(SECOND_NPC_DRAFT);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByText('Corin Hale')).toBeNull();
    expect(h.createNpc).not.toHaveBeenCalled();

    fireEvent.click(generateButton());
    third.resolve(SECOND_NPC_DRAFT);
    expect(await screen.findByText('Corin Hale')).toBeTruthy();
  });

  it('shows a real failure alert and keeps the prompt', async () => {
    h.generateNpc.mockRejectedValueOnce(new Error('503 service unavailable'));

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'Harbor clerk' } });
    fireEvent.click(generateButton());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('503 service unavailable');
    expect(promptInput().value).toBe('Harbor clerk');
    expect(generateButton().disabled).toBe(false);
  });

  it('aborts the in-flight request on unmount', () => {
    const req = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc.mockReturnValueOnce(req.promise);

    const { unmount } = renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'Harbor clerk' } });
    fireEvent.click(generateButton());

    const signal = h.generateNpc.mock.calls[0][3] as AbortSignal;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
    expect(h.createNpc).not.toHaveBeenCalled();
  });

  it('stays cancelled when Enter is held on Cancel', () => {
    const req = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc.mockReturnValueOnce(req.promise);

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'A wary ferryman' } });
    fireEvent.click(generateButton());

    const signal = h.generateNpc.mock.calls[0][3] as AbortSignal;
    cancelButton().focus();
    holdEnter();

    expect(signal.aborted).toBe(true);
    expect(h.generateNpc).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^cancel$/i })).toBeNull();
    expect(promptInput().value).toBe('A wary ferryman');
    expect(document.activeElement).toBe(promptInput());
  });

  it('does not start a second request when Enter is pressed in the unlocked input while generating', () => {
    const req = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc.mockReturnValueOnce(req.promise);

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'A wary ferryman' } });
    fireEvent.click(generateButton());

    promptInput().focus();
    fireEvent.keyDown(promptInput(), { key: 'Enter' });

    expect(h.generateNpc).toHaveBeenCalledTimes(1);
    expect(cancelButton()).toBeTruthy();
  });

  it('moves focus to the preview card when an answer arrives while Cancel or input is focused, so a late Enter does nothing', async () => {
    const first = deferred<Omit<NPC, 'id' | 'factionId'>>();
    const second = deferred<Omit<NPC, 'id' | 'factionId'>>();
    h.generateNpc
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    renderGenerator();
    fireEvent.change(promptInput(), { target: { value: 'A wary ferryman' } });
    fireEvent.click(generateButton());
    cancelButton().focus();

    await act(async () => {
      first.resolve(NPC_DRAFT);
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: /^cancel$/i })).toBeNull();
    expect(screen.getByText('Maren Flint')).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');

    pressEnter();
    expect(h.createNpc).not.toHaveBeenCalled();
    expect(h.generateNpc).toHaveBeenCalledTimes(1);

    // Discard and verify typing-focus case too.
    fireEvent.click(screen.getByRole('button', { name: /discard/i }));
    fireEvent.click(generateButton());
    promptInput().focus();

    await act(async () => {
      second.resolve(SECOND_NPC_DRAFT);
      await Promise.resolve();
    });
    expect(screen.getByText('Corin Hale')).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });
});
