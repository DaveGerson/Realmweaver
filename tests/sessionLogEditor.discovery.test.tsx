// @vitest-environment jsdom
/**
 * components/editors/SessionLogEditor.tsx — a `discovery` entry on the session log page.
 *
 * "Party learned this" and a session played in the AI DM app leave "Party learned: <title>" in a
 * session's log, tagged with the lead (a Secret). Reviewing that log afterwards, the entry reads
 * as written, its tag chip names the lead (never "Unknown Entity"), and it is offered no "Make
 * this canon" (that is for what the GM typed).
 */

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Campaign, SessionLog } from '../types/index';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('../services/aiService', () => ({
  generateEnhancedText: vi.fn(async () => ''),
  analyzeSessionNotes: vi.fn(async () => ({ entries: [] })),
  startAudioTranscription: vi.fn(async () => ({ stop: async () => {} })),
}));

const h = vi.hoisted(() => {
  // One stable snapshot: `useSyncExternalStore` readers need the same object back.
  const mockState = { campaigns: [], activeCampaignId: null };
  return {
    getActiveCampaign: vi.fn(),
    getState: vi.fn(() => mockState),
    subscribe: vi.fn(() => () => {}),
  };
});

vi.mock('../services/campaignService', () => ({ campaignService: h }));

const { SessionLogEditor } = await import('../components/editors/SessionLogEditor');
const { ToastProvider } = await import('../hooks/useToast');
const { ConfirmDialogProvider } = await import('../hooks/useConfirmDialog');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const log = {
  id: 'log-2',
  title: 'Session Two',
  status: 'completed',
  sessionDate: '2026-10-25T19:00:00.000Z',
  plannedSceneIds: [],
  prepNotes: '',
  relatedPlotIds: [],
  runningNotes: '',
  structuredNotes: [
    { id: 'n-1', timestamp: '2026-10-25T19:01:00.000Z', content: 'Mara enters the scene', taggedEntityIds: ['npc-mara'], type: 'scene-transition' },
    { id: 'n-2', timestamp: '2026-10-25T19:03:00.000Z', content: 'Party learned: The oil was watered', taggedEntityIds: ['lead-oil'], type: 'discovery', isImportant: false },
  ],
  encounterLog: [],
  recap: '',
  notableEvents: '',
  looseEnds: '',
} as unknown as SessionLog;

const campaign = {
  id: 'camp-1',
  title: 'The Sunken Crown',
  setting: 'A drowned empire',
  npcs: [{ id: 'npc-mara', name: 'Mara', history: [] }],
  locations: [],
  factions: [],
  items: [],
  adventures: [],
  articles: [],
  sessionLogs: [log],
  playerCharacters: [],
  plots: [],
  notes: [],
  secrets: [
    { id: 'lead-oil', title: 'The oil was watered', content: 'What the GM prepared.', category: 'clue', isRevealed: true, revealedInSessionId: 'log-2', linkedEntityIds: [], createdAt: '2026-10-01T00:00:00.000Z' },
  ],
} as unknown as Campaign;

describe('SessionLogEditor — a lead the party learned', () => {
  it('reads as written, its chip names the lead, and it is never offered "Make this canon"', () => {
    render(
      <ConfirmDialogProvider>
        <ToastProvider>
          <SessionLogEditor log={log} campaign={campaign} onUpdate={vi.fn()} onDelete={vi.fn()} isMockMode={true} />
        </ToastProvider>
      </ConfirmDialogProvider>,
    );
    const words = screen.getByText('Party learned: The oil was watered');
    const card = words.closest('.group')!;
    expect(card.textContent).toContain('The oil was watered');
    expect(screen.queryByText('Unknown Entity')).toBeNull();
    // The NPC's chip still reads as before.
    expect(screen.getByText('Mara')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make this canon' })).toBeNull();
  });
});
