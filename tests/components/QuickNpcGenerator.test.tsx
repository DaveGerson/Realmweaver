// @vitest-environment jsdom
/**
 * SPEC: Quick NPC shows everything it is about to save (components/views/session/QuickNpcGenerator.tsx).
 *
 * 1. The preview shows the whole description, what the person wants and how they sound: the lines
 *    the stage card shows once they are saved.
 * 2. Every other text the draft holds is in a closed fold under them, a field this screen has no
 *    words for included. No fold when there is nothing in it.
 * 3. The edit form holds all of it. What the GM clears is saved empty, a past line can be left
 *    out, and what is saved is exactly what the form holds.
 * 4. Saving without editing is one press and saves the draft as it came.
 * 5. The draft and the GM's changes to it stay until another draft is here: through Back to Preview, and
 *    through a Regenerate that is cancelled or fails.
 * 6. With a scene open, saving marks nobody as met. With none, they go on the Stage.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Campaign, NPC } from '../../types/index';

const h = vi.hoisted(() => ({
  generateNpc: vi.fn(),
  createNpc: vi.fn((_draft: Record<string, unknown>) => 'npc-new'),
  bringIntoScene: vi.fn(),
}));

vi.mock('@/services/aiService', () => ({ generateNpc: h.generateNpc }));
vi.mock('@/services/campaignService', () => ({
  campaignService: { createNpc: h.createNpc, bringIntoScene: h.bringIntoScene },
}));

const { QuickNpcGenerator } = await import('../../components/views/session/QuickNpcGenerator');

type Draft = Omit<NPC, 'id' | 'factionId'>;

const DRAFT: Draft = {
  name: 'Tamsin Reed',
  description: 'A ferry pilot with rope-scarred palms. She squints at the far bank as if it owes her money. Her coat is two sizes too large and full of twine.',
  traits: 'Answers late.',
  exampleQuote: 'Mind the wet board.',
  motivations: 'To buy back the second ferry.',
  voiceNotes: 'Slow, with long pauses.',
  backstory: 'Raised on the river by an aunt who smuggled salt.',
  secrets: 'She cut the rope the night of the flood.',
  stats: 'Commoner, good with a boathook.',
  knowsPlayerHistory: [],
  relationships: [],
  history: [
    { id: 'h1', summary: 'Pulled two drowning men out in spring.', referenceType: 'manual' },
    { id: 'h2', summary: 'Lost the second ferry at cards.', referenceType: 'manual' },
  ],
};

const campaign = { id: 'c', title: 'Saltmere', setting: 'A river town' } as unknown as Campaign;

const onAScene = { ...campaign, activeSceneId: 'quay', adventures: [{ id: 'adv', scenes: [{ id: 'quay' }] }] } as unknown as Campaign;

const generate = async (draft: Draft = DRAFT, shown = campaign) => {
  h.generateNpc.mockResolvedValue(draft);
  render(<QuickNpcGenerator campaign={shown} isMockMode onNpcSaved={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'a ferry pilot' } });
  fireEvent.click(screen.getByRole('button', { name: /generate/i }));
  await screen.findByRole('button', { name: /save/i });
};
const save = () => fireEvent.click(screen.getByRole('button', { name: /save/i }));
const saved = () => h.createNpc.mock.calls[0][0] as unknown as Draft;
const texts = (value: unknown): string[] => {
  if (typeof value === 'string') return value ? [value] : [];
  return [];
};

beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

describe('the preview', () => {
  it('shows what they want and how they sound without opening anything', async () => {
    await generate();
    for (const words of [DRAFT.description, DRAFT.motivations, DRAFT.voiceNotes!]) {
      expect(screen.getByText(words).closest('details')).toBeNull();
    }
  });

  it('shows every text it saves, a field it has no words for included', async () => {
    await generate({ ...DRAFT, occupation: 'Pilot of the last rope ferry' } as Draft);
    const seen = document.body.textContent ?? '';
    save();
    const draft = saved();
    const words = [...Object.values(draft).flatMap(texts), ...draft.history.map(entry => entry.summary)];
    expect(words.length).toBeGreaterThan(10);
    for (const each of words) expect(seen).toContain(each);
  });

  it('keeps the rest folded, and has no fold when there is no rest', async () => {
    await generate();
    expect(screen.getByRole('group')).toHaveProperty('open', false);
    expect(within(screen.getByRole('group')).getByText(DRAFT.secrets)).toBeTruthy();
    cleanup();
    await generate({ ...DRAFT, backstory: '', secrets: ' ', stats: '', history: [] });
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('saves the draft as it came, in one press', async () => {
    await generate();
    save();
    expect(h.createNpc.mock.calls).toEqual([[DRAFT]]);
  });

  it.each([['open', onAScene, false], ['not open', campaign, true]])('with a scene %s, says whether the party met them', async (_when, shown, met) => {
    await generate(DRAFT, shown);
    save();
    expect(h.bringIntoScene.mock.calls).toEqual([['npc-new', met]]);
  });
});

describe('the edit form', () => {
  const edit = async (draft?: Draft) => {
    await generate(draft);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  };
  const field = (words: string) => screen.getByDisplayValue(words);

  it('saves a cleared field empty and everything else as the form holds it', async () => {
    await edit();
    fireEvent.change(field(DRAFT.motivations), { target: { value: '' } });
    fireEvent.change(field(DRAFT.secrets), { target: { value: '' } });
    fireEvent.change(field(DRAFT.backstory), { target: { value: 'Nobody knows.' } });
    save();
    expect(saved()).toEqual({ ...DRAFT, motivations: '', secrets: '', backstory: 'Nobody knows.' });
  });

  it('holds every text the draft would save, so nothing is kept unseen', async () => {
    await edit();
    for (const words of Object.values(DRAFT).flatMap(texts)) expect(field(words)).toBeTruthy();
    for (const { summary } of DRAFT.history) expect(screen.getByText(summary)).toBeTruthy();
  });

  it('leaves out a past line the GM removes', async () => {
    await edit();
    const line = screen.getByText('Lost the second ferry at cards.').closest('li') as HTMLElement;
    fireEvent.click(within(line).getByRole('button', { name: /leave this out/i }));
    save();
    expect(saved().history.map(entry => entry.id)).toEqual(['h1']);
  });
});

describe('Regenerate', () => {
  const OTHER: Draft = { ...DRAFT, name: 'Corin Hale', motivations: 'To be left alone.' };
  const CHANGED = 'To sink the first ferry.';

  /** A draft whose wants the GM has rewritten, back on its preview, with Regenerate pressed and not yet answered. */
  const regenerateChanged = async () => {
    await generate();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByDisplayValue(DRAFT.motivations), { target: { value: CHANGED } });
    fireEvent.click(screen.getByRole('button', { name: 'Back to Preview' }));
    let answer!: (draft: Draft) => void;
    let fail!: (reason: Error) => void;
    h.generateNpc.mockReturnValueOnce(new Promise<Draft>((resolve, reject) => { answer = resolve; fail = reject; }));
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    return { answer, fail };
  };

  it('keeps the draft and its changes on screen while it runs and after Cancel', async () => {
    const { answer } = await regenerateChanged();
    expect(screen.getByText(CHANGED)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Regenerate' }));
    await act(async () => answer(OTHER));
    expect(screen.queryByText(OTHER.name)).toBeNull();
    save();
    expect(saved()).toEqual({ ...DRAFT, motivations: CHANGED });
  });

  it('keeps them when the request fails, and says so', async () => {
    const { fail } = await regenerateChanged();
    await act(async () => fail(new Error('503 service unavailable')));
    expect(screen.getByRole('alert').textContent).toContain('503');
    save();
    expect(saved()).toEqual({ ...DRAFT, motivations: CHANGED });
  });

  it('replaces them when another draft arrives', async () => {
    const { answer } = await regenerateChanged();
    await act(async () => answer(OTHER));
    expect(screen.queryByText(CHANGED)).toBeNull();
    save();
    expect(saved()).toEqual(OTHER);
  });

  it('saves the draft on screen while another is on its way, and drops that one', async () => {
    await regenerateChanged();
    save();
    expect(saved()).toEqual({ ...DRAFT, motivations: CHANGED });
    expect(h.bringIntoScene.mock.calls).toEqual([['npc-new', true]]);
    expect((h.generateNpc.mock.calls.at(-1)![3] as AbortSignal).aborted).toBe(true);
  });
});
