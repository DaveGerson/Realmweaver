// @vitest-environment jsdom
/**
 * SPEC — "Take back" in
 * `components/tools/SecretsTracker.tsx` asks first when a session log holds an entry for the lead.
 * The words: the button "Take back",
 * the dialog "Take back “Party learned”?" and its confirm "Take it back".
 *
 * 1. **The dialog names each session.** With "Party learned: <title>" entries in two sessions, the
 *    dialog ("Take back “Party learned”?") names both by title, each with what happens to its entry: the
 *    GM's tap reads "your tap, removed", an entry from the AI DM app (an id starting `wb-`) reads
 *    "from an AI game's record, kept and marked taken back". A session with no title reads
 *    "Untitled session". It names at most 8, then "and N more".
 * 2. **Cancel changes nothing; confirm takes it back.** Its confirm label is "Take it back", and it
 *    is not a danger action (nothing is lost).
 * 3. **No entry anywhere, no learning.** A lead without a discovery entry offers recording.
 * 4. **The dialog says what the store does.** On one campaign, the sessions the dialog says keep an
 *    entry are the sessions the real `takeBackDiscovery` leaves a `discovery-withdrawn` entry in, and
 *    the sessions it says lose a tap are the ones it removes one from.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Campaign, SessionLog, SessionLogEntry } from '../types/index';
import { TEST_TIMEOUT, WAIT } from './helpers/waits';
import { makeTestStore } from './helpers/testStoreFactory';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const h = vi.hoisted(() => ({
  createSecret: vi.fn(),
  updateSecret: vi.fn(),
  recordPartyLearned: vi.fn(() => true),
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

const { SecretsTracker, sessionsHoldingLead, unrevealSessionLines } = await import('../components/tools/SecretsTracker');
const { ConfirmDialogProvider } = await import('../hooks/useConfirmDialog');
const { ToastProvider } = await import('../hooks/useToast');

const TAP = 'your tap, removed';
const KEPT = "from an AI game's record, kept and marked taken back";
const AT = '2026-10-25T20:00:00.000Z';

const entry = (id: string, lead: string, type: SessionLogEntry['type'] = 'discovery'): SessionLogEntry => ({
  id, timestamp: AT, content: `Party learned: ${lead}`, taggedEntityIds: [lead], type, isImportant: false,
});

const log = (id: string, title: string, structuredNotes: SessionLogEntry[]): SessionLog =>
  ({
    id, title, status: 'completed', sessionDate: AT, plannedSceneIds: [], prepNotes: '', relatedPlotIds: [],
    runningNotes: '', encounterLog: [], recap: '', notableEvents: '', looseEnds: '', structuredNotes,
  }) as SessionLog;

const lead = (over: Record<string, unknown>) => ({
  id: 'lead-x',
  title: 'A lead',
  content: 'What the GM prepared.',
  category: 'clue',
  isRevealed: true,
  createdAt: '2026-10-01T00:00:00.000Z',
  linkedEntityIds: [],
  ...over,
});

const campaign = (sessionLogs: SessionLog[]) =>
  ({
    id: 'camp-1',
    title: 'The Sunken Crown',
    setting: 'A drowned empire',
    npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [], playerCharacters: [], plots: [], notes: [],
    sessionLogs,
    secrets: [
      lead({ id: 'lead-oil', title: 'The oil was watered', revealedInSessionId: 's2' }),
      lead({ id: 'lead-bell', title: 'The bell was cast from a drowned ship' }),
    ],
  }) as unknown as Campaign;

/** A tap in Session 2, an AI game's entry in its session, and a session with nothing for the lead. */
const twoSessions = () => [
  log('s2', 'Session 2', [entry('n-tap', 'lead-oil'), entry('n-other', 'lead-bell')]),
  log('wb-g1-9', 'The game: played 2026-10-25', [entry('wb-lr_g1_7', 'lead-oil')]),
  log('s4', 'Session 4', [{ id: 'n-4', timestamp: AT, content: 'The oil smells of salt.', taggedEntityIds: ['lead-oil'], type: 'manual' }]),
];

const renderTracker = (logs: SessionLog[]) =>
  render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <SecretsTracker campaign={campaign(logs)} activeSessionId="s3" variant="page" />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );

/** "Take back" on the card whose title is `title`. */
const toggleOn = (title: string) => {
  const card = screen.getByRole('button', { name: title }).closest('article')!;
  return within(card as HTMLElement).getByRole('button', { name: `Take back: ${title}` });
};

const DIALOG = 'Take back “Party learned”?';

beforeEach(() => {
  Object.values(h).forEach((fn) => fn.mockClear());
});

afterEach(() => {
  cleanup();
});

describe('"Take back" asks first when a session log holds the lead', () => {
  it('names both sessions with what happens to each entry; Cancel calls nothing', async () => {
    renderTracker(twoSessions());
    fireEvent.click(toggleOn('The oil was watered'));

    const dialog = await screen.findByRole('dialog', { name: DIALOG }, WAIT);
    const items = within(dialog).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual([`Session 2 — ${TAP}`, `The game: played 2026-10-25 — ${KEPT}`]);
    // The untouched session is not named.
    expect(within(dialog).queryByText(/Session 4/)).toBeNull();
    // The message names the lead, and the list is read with it as the description.
    expect(within(dialog).getByText(/no longer count as having learned "The oil was watered"/)).toBeTruthy();
    const described = (dialog.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '');
    expect(described.join(' ')).toContain(KEPT);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
    expect(h.takeBackDiscovery).not.toHaveBeenCalled();
    expect(h.updateSecret).not.toHaveBeenCalled();
  });

  it('confirm ("Take it back", not a danger action) calls takeBackDiscovery once', async () => {
    renderTracker(twoSessions());
    fireEvent.click(toggleOn('The oil was watered'));
    const dialog = await screen.findByRole('dialog', { name: DIALOG }, WAIT);
    const confirm = within(dialog).getByRole('button', { name: 'Take it back' });
    // The danger variant is the one thing with no role to read it by, so its class says it.
    expect(confirm.className).not.toMatch(/red/);
    fireEvent.click(confirm);
    await waitFor(() => expect(h.takeBackDiscovery).toHaveBeenCalledTimes(1), WAIT);
    expect(h.takeBackDiscovery).toHaveBeenCalledWith('lead-oil');
    expect(h.updateSecret).not.toHaveBeenCalled();
  });

  it('no discovery entry offers recording, never Take back', () => {
    renderTracker([log('s2', 'Session 2', [entry('n-tap', 'lead-oil')])]);
    expect(screen.queryByRole('button', { name: 'Take back: The bell was cast from a drowned ship' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Party learned this: The bell was cast from a drowned ship' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.takeBackDiscovery).not.toHaveBeenCalled();
  });

  it('a session holding both says both; an untitled one reads "Untitled session"', () => {
    const sessions = sessionsHoldingLead(
      [
        log('s1', '  ', [entry('n-1', 'lead-oil')]),
        log('s2', 'Session 2', [entry('n-2', 'lead-oil'), entry('wb-lr_g2_1', 'lead-oil')]),
        // Already taken back, or another type: not an entry for the lead.
        log('s3', 'Session 3', [entry('wb-lr_g3_1', 'lead-oil', 'discovery-withdrawn'), entry('n-3', 'lead-oil', 'manual')]),
      ],
      'lead-oil',
    );
    expect(sessions).toEqual([
      { sessionId: 's1', title: 'Untitled session', tap: true, kept: false },
      { sessionId: 's2', title: 'Session 2', tap: true, kept: true },
    ]);
    expect(unrevealSessionLines(sessions)).toEqual([`Untitled session — ${TAP}`, `Session 2 — ${TAP}; ${KEPT}`]);
  });

  it('names at most 8 sessions, then "and N more"', () => {
    const logs = Array.from({ length: 11 }, (_, i) => log(`s${i + 1}`, `Session ${i + 1}`, [entry(`n-${i}`, 'lead-oil')]));
    const lines = unrevealSessionLines(sessionsHoldingLead(logs, 'lead-oil'));
    expect(lines).toHaveLength(9);
    expect(lines[7]).toBe(`Session 8 — ${TAP}`);
    expect(lines[8]).toBe('and 3 more');
    expect(unrevealSessionLines(sessionsHoldingLead(logs.slice(0, 8), 'lead-oil'))).toHaveLength(8);
  });
});
