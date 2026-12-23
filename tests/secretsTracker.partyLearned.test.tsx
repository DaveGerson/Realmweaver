// @vitest-environment jsdom
/**
 * SPEC — the Secrets tracker's "Party learned this" in `components/tools/SecretsTracker.tsx`.
 *
 * 1. **The tap writes the record, never the mark.** A lead the party has not learned shows a quiet
 *    "Party learned this" (accessible name "Party learned this: <title>"), which calls
 *    `campaignService.recordPartyLearned(id, activeSessionId)` and never
 *    `updateSecret`. Its title says where the record goes: tonight's session log, or the
 *    "Outside a session" log when no session is live.
 * 2. **A refused tap says so.** `recordPartyLearned` answers `false` when the log's entries can't
 *    be read (a hand-edited save); a toast says "Couldn't record it: that session log's entries
 *    can't be read."
 * 3. **Take back takes the entries back.** A learned lead shows what the record holds and a quiet
 *    "Take back" ("Take back: <title>"), which calls `takeBackDiscovery(id)` after confirmation:
 *    it takes back every `discovery` entry for the lead (the GM's taps removed, an AI game's entry
 *    kept, marked taken back). Detailed dialog coverage is in `secretsTracker.unreveal.test.tsx`.
 * 4. **No state line until learned, and no green.** A lead not learned has no state line; a learned
 *    one has an amber check and the session logs's words in slate (Ink & Gold).
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Campaign } from '../types/index';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const h = vi.hoisted(() => ({
  createSecret: vi.fn(),
  updateSecret: vi.fn(),
  recordPartyLearned: vi.fn((_id: string, _sessionId?: string) => true),
  takeBackDiscovery: vi.fn(() => true),
  deleteSecret: vi.fn(),
}));

vi.mock('@/services/campaignService', () => ({
  campaignService: {
    inDocument: <T,>(_id: string, write: () => T): T => write(),
    createSecret: h.createSecret,
    updateSecret: h.updateSecret,
    recordPartyLearned: h.recordPartyLearned,
    takeBackDiscovery: h.takeBackDiscovery,
    deleteSecret: h.deleteSecret,
  },
}));

const { SecretsTracker } = await import('../components/tools/SecretsTracker');
const { ConfirmDialogProvider } = await import('../hooks/useConfirmDialog');
const { ToastProvider } = await import('../hooks/useToast');

const lead = (over: Record<string, unknown>) => ({
  id: 'lead-x',
  title: 'A lead',
  content: 'What the GM prepared.',
  category: 'clue',
  isRevealed: false,
  createdAt: '2026-10-01T00:00:00.000Z',
  linkedEntityIds: [],
  ...over,
});

const campaign = () =>
  ({
    id: 'camp-1',
    title: 'The Sunken Crown',
    setting: 'A drowned empire',
    npcs: [],
    locations: [],
    factions: [],
    items: [],
    adventures: [],
    articles: [],
    sessionLogs: [{ id: 's2', title: 'Session 2', status: 'completed', structuredNotes: [
      { id: 'receipt-oil', type: 'discovery', timestamp: '2026-10-01T20:00:00Z', content: 'Party learned: The oil was watered', taggedEntityIds: ['lead-oil'] },
    ] }],
    playerCharacters: [],
    plots: [],
    notes: [],
    secrets: [
      lead({ id: 'lead-oil', title: 'The oil was watered' }),
      lead({ id: 'lead-bell', title: 'The bell was cast from a drowned ship' }),
    ],
  }) as unknown as Campaign;

const renderTracker = (activeSessionId: string | null = 's3', camp: Campaign = campaign()) =>
  render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <SecretsTracker campaign={camp} activeSessionId={activeSessionId ?? undefined} />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );

const cardOf = (title: string) => screen.getByRole('button', { name: title }).closest('article')!;

beforeEach(() => {
  Object.values(h).forEach((fn) => fn.mockClear());
  h.recordPartyLearned.mockImplementation(() => true);
  h.takeBackDiscovery.mockReturnValue(true);
});

afterEach(() => {
  cleanup();
});

describe('"Party learned this" on the tracker', () => {
  it('a refused Take back reports failure and leaves the learned card intact', async () => {
    h.takeBackDiscovery.mockReturnValueOnce(false);
    renderTracker();
    fireEvent.click(screen.getByRole('button', { name: 'Take back: The oil was watered' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Take it back' }));
    expect(await screen.findByText("Couldn't take it back: the campaign's discovery records can't be read.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take back: The oil was watered' })).toBeTruthy();
    expect(h.updateSecret).not.toHaveBeenCalled();
  });

  it('records the lead in tonight’s log through recordPartyLearned, never the mark', () => {
    renderTracker();
    const tap = screen.getByRole('button', { name: 'Party learned this: The bell was cast from a drowned ship' });
    expect(tap.textContent).toBe('Party learned this');
    expect(tap.getAttribute('title')).toBe("Records it in tonight's session log");
    fireEvent.click(tap);
    expect(h.recordPartyLearned).toHaveBeenCalledTimes(1);
    expect(h.recordPartyLearned).toHaveBeenCalledWith('lead-bell', 's3');
    expect(h.updateSecret).not.toHaveBeenCalled();
    expect(h.takeBackDiscovery).not.toHaveBeenCalled();
  });

  it('with no live session, says the record goes to the “Outside a session” log', () => {
    renderTracker(null);
    const tap = screen.getByRole('button', { name: 'Party learned this: The bell was cast from a drowned ship' });
    expect(tap.getAttribute('title')).toBe('Records it in the “Outside a session” log');
    fireEvent.click(tap);
    expect(h.recordPartyLearned).toHaveBeenCalledWith('lead-bell', undefined);
  });

  it('a refused tap shows a toast saying why', async () => {
    h.recordPartyLearned.mockImplementation(() => false);
    renderTracker();
    fireEvent.click(screen.getByRole('button', { name: 'Party learned this: The bell was cast from a drowned ship' }));
    expect(await screen.findByText("Couldn't record it: that session log's entries can't be read.")).toBeTruthy();
  });

  it('Take back calls takeBackDiscovery, never a bare updateSecret', async () => {
    renderTracker();
    const takeBack = screen.getByRole('button', { name: 'Take back: The oil was watered' });
    expect(takeBack.textContent).toBe('Take back');
    fireEvent.click(takeBack);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Take it back' }));
    await screen.findByRole('button', { name: 'Take back: The oil was watered' });
    expect(h.takeBackDiscovery).toHaveBeenCalledTimes(1);
    expect(h.takeBackDiscovery).toHaveBeenCalledWith('lead-oil');
    expect(h.updateSecret).not.toHaveBeenCalled();
    expect(h.recordPartyLearned).not.toHaveBeenCalled();
  });

  it('each card offers one of the two, and the old toggle is gone', () => {
    renderTracker();
    expect(screen.getAllByRole('button', { name: /^Party learned this:/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Take back:/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Reveal to players' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as unrevealed' })).toBeNull();
    // The learned lead offers no tap, the lead not learned no Take back.
    expect(within(cardOf('The oil was watered')).queryByRole('button', { name: /^Party learned this/ })).toBeNull();
    expect(within(cardOf('The bell was cast from a drowned ship')).queryByRole('button', { name: /^Take back/ })).toBeNull();
  });

  it('a lead not learned has no state line; a learned one reads its record in slate with an amber check', () => {
    renderTracker();
    expect(cardOf('The bell was cast from a drowned ship').querySelector('[data-learned-state]')).toBeNull();
    const line = cardOf('The oil was watered').querySelector('[data-learned-state]') as HTMLElement;
    expect(line.textContent).toBe('Learned in Session 2');
    expect(line.className).toMatch(/\btext-slate-400\b/);
    expect(line.querySelector('svg')?.getAttribute('class')).toMatch(/\btext-amber-300\b/);
    expect(cardOf('The oil was watered').innerHTML).not.toMatch(/green-/);
  });

  // An imported lead has `name` / `description` and no `title`. The card and both buttons name
  // the lead as the session logs's item reads it, never "undefined".
  it('names an imported lead by its name, on the card and on both buttons', () => {
    const oracle = (id: string, name: string, over: Record<string, unknown> = {}) => {
      const { title: _title, content: _content, ...rest } = lead({ id, ...over });
      void _title;
      void _content;
      return { ...rest, name, description: 'It was a signal.' };
    };
    const camp = {
      ...campaign(),
      secrets: [
        oracle('lead-rang', 'The bell rang twice', { npcId: 'npc-1' }),
        oracle('lead-key', 'The crypt key is fake'),
      ],
      sessionLogs: [{ id: 's2', title: 'Session 2', status: 'completed', structuredNotes: [
        { id: 'receipt-key', type: 'discovery', timestamp: '2026-10-01T20:00:00Z', content: 'Party learned: The crypt key is fake', taggedEntityIds: ['lead-key'] },
      ] }],
    } as unknown as Campaign;
    renderTracker('s3', camp);
    expect(screen.getByRole('button', { name: 'The bell rang twice' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Party learned this: The bell rang twice' }));
    expect(h.recordPartyLearned).toHaveBeenCalledWith('lead-rang', 's3');
    expect(screen.getByRole('button', { name: 'Take back: The crypt key is fake' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /undefined/ })).toBeNull();
  });
});
