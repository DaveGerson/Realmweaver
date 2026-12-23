// @vitest-environment jsdom
/**
 * SPEC — wherever a session's log entries are drawn by type, a `discovery-withdrawn`
 * entry (an AI game's "Party learned: <title>" whose lead the GM took back with "Mark as
 * unrevealed") shows its words with the plain tag "taken back", in the quiet style of an automatic
 * entry, and is never offered "Make this canon", like every automatic entry.
 *
 * The two renderers of `structuredNotes` by type: the Session Runner's running log
 * (`components/views/session/RunningLog.tsx`) and the Session Log editor
 * (`components/editors/SessionLogEditor.tsx`).
 */

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Campaign, SessionLog } from '../types/index';
import { TEST_TIMEOUT } from './helpers/waits';

// The session log editor is a heavy render on a loaded machine.
vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('../services/aiService', () => ({
  generateEnhancedText: vi.fn(async () => ''),
  analyzeSessionNotes: vi.fn(async () => ({ entries: [] })),
  startAudioTranscription: vi.fn(async () => ({ stop: async () => {} })),
}));

const h = vi.hoisted(() => {
  // One stable snapshot: `useSyncExternalStore` (BacklinksPanel) loops on a fresh object per call.
  const mockState = { campaigns: [], activeCampaignId: null };
  return {
    addSessionRunnerNote: vi.fn(),
    deleteSessionNote: vi.fn(),
    toggleNoteImportance: vi.fn(),
    updateSessionNoteContent: vi.fn(),
    addAutoEvent: vi.fn(),
    getActiveCampaign: vi.fn(),
    getState: vi.fn(() => mockState),
    subscribe: vi.fn(() => () => {}),
  };
});

vi.mock('../services/campaignService', () => ({ campaignService: h }));

const { RunningLog } = await import('../components/views/session/RunningLog');
const { SessionLogEditor } = await import('../components/editors/SessionLogEditor');
const { ToastProvider } = await import('../hooks/useToast');
const { ConfirmDialogProvider } = await import('../hooks/useConfirmDialog');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const LEARNED = 'Party learned: The bell was cast from a drowned ship';
const TAKEN_BACK = 'Party learned: The oil was watered';
const MANUAL = 'The oil smells of salt.';

const sessionLog = (): SessionLog =>
  ({
    id: 'wb-g1-9',
    title: 'The game: played 2026-10-25',
    status: 'completed',
    sessionDate: '2026-10-25T19:00:00.000Z',
    plannedSceneIds: [],
    prepNotes: '',
    relatedPlotIds: [],
    runningNotes: '',
    structuredNotes: [
      { id: 'n-1', timestamp: '2026-10-25T19:01:00.000Z', content: MANUAL, taggedEntityIds: [], type: 'manual' },
      { id: 'wb-lr_g1_7', timestamp: '2026-10-25T19:02:00.000Z', content: TAKEN_BACK, taggedEntityIds: ['lead-oil'], type: 'discovery-withdrawn', isImportant: false },
      { id: 'wb-lr_g1_8', timestamp: '2026-10-25T19:03:00.000Z', content: LEARNED, taggedEntityIds: ['lead-bell'], type: 'discovery', isImportant: false },
    ],
    encounterLog: [],
    recap: '',
    notableEvents: '',
    looseEnds: '',
  }) as unknown as SessionLog;

const campaign = (log: SessionLog) =>
  ({
    id: 'camp-1',
    title: 'The Sunken Crown',
    setting: 'A drowned empire',
    npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [], playerCharacters: [], plots: [], notes: [],
    sessionLogs: [log],
    secrets: [
      { id: 'lead-oil', title: 'The oil was watered', content: 'x', category: 'clue', isRevealed: false, createdAt: '2026-10-01T00:00:00.000Z' },
      { id: 'lead-bell', title: 'The bell was cast from a drowned ship', content: 'x', category: 'clue', isRevealed: true, createdAt: '2026-10-01T00:00:00.000Z' },
    ],
  }) as unknown as Campaign;

/** The row (or card) an entry's words sit in. */
const rowOf = (words: string, selector: string) => screen.getByText(words).closest(selector) as HTMLElement;

describe('current discovery receipts without recorded times', () => {
  it.each(['runner', 'editor'] as const)('%s shows taken-back history and honest missing times', surface => {
    const log = sessionLog();
    const withdrawn = 'Party learned: The tidal bell';
    log.structuredNotes = [
      { id: 'withdrawn', type: 'discovery-withdrawn', timestamp: '', content: withdrawn, taggedEntityIds: ['lead-oil'] },
      { id: 'learned', type: 'discovery', timestamp: 'invalid-time', content: LEARNED, taggedEntityIds: ['lead-bell'] },
    ];
    render(<ToastProvider><ConfirmDialogProvider>{surface === 'runner'
      ? <RunningLog campaign={campaign(log)} sessionLog={log} mobileTab="active" />
      : <SessionLogEditor log={log} campaign={campaign(log)} onUpdate={vi.fn()} onDelete={vi.fn()} isMockMode />
    }</ConfirmDialogProvider></ToastProvider>);
    expect(screen.getAllByText('Time not recorded')).toHaveLength(2);
    expect(rowOf(withdrawn, '.group').textContent).toContain('taken back');
    expect(rowOf(LEARNED, '.group').textContent).not.toContain('taken back');
    expect(screen.queryByRole('button', { name: 'Make this canon' })).toBeNull();
    expect(screen.queryByText('Invalid Date')).toBeNull();
  });
});

describe('a taken-back entry in the running log', () => {
  const renderLog = () =>
    render(
      <ToastProvider>
        <RunningLog campaign={campaign(sessionLog())} sessionLog={sessionLog()} mobileTab="active" />
      </ToastProvider>,
    );

  it('shows its words and the plain tag "taken back"; a learned entry has no tag', () => {
    renderLog();
    const row = rowOf(TAKEN_BACK, '.group');
    expect(row.textContent).toContain('taken back');
    expect(rowOf(LEARNED, '.group').textContent).not.toContain('taken back');
    expect(screen.getAllByText('taken back')).toHaveLength(1);
  });

  it('is never offered "Make this canon": only the typed note is', () => {
    renderLog();
    expect(screen.getAllByRole('button', { name: 'Make this canon' })).toHaveLength(1);
    expect(rowOf(MANUAL, '.group').querySelector('[aria-label="Make this canon"]')).not.toBeNull();
    expect(rowOf(TAKEN_BACK, '.group').querySelector('[aria-label="Make this canon"]')).toBeNull();
  });

  it('reads in quiet ink with an automatic entry’s edge', () => {
    renderLog();
    // The style is the one thing with no role to read it by, so the classes say it.
    expect(screen.getByText(TAKEN_BACK).className).toContain('text-slate-400');
    expect(rowOf(TAKEN_BACK, '.group').className).toContain('border-l-2');
  });
});

describe('a taken-back entry in the Session Log editor', () => {
  const renderEditor = () => {
    const log = sessionLog();
    render(
      <ConfirmDialogProvider>
        <ToastProvider>
          <SessionLogEditor log={log} campaign={campaign(log)} onUpdate={vi.fn()} onDelete={vi.fn()} isMockMode={true} />
        </ToastProvider>
      </ConfirmDialogProvider>,
    );
  };

  it('shows its words and the plain tag "taken back"; a learned entry has no tag', () => {
    renderEditor();
    const card = rowOf(TAKEN_BACK, '.group');
    expect(card.textContent).toContain('taken back');
    expect(rowOf(LEARNED, '.group').textContent).not.toContain('taken back');
    expect(screen.getAllByText('taken back')).toHaveLength(1);
    // Its lead's chip still names it.
    expect(card.textContent).toContain('The oil was watered');
  });

  it('is never offered "Make this canon": only the typed note is', () => {
    renderEditor();
    expect(screen.getAllByRole('button', { name: 'Make this canon' })).toHaveLength(1);
    expect(rowOf(TAKEN_BACK, '.group').querySelector('[aria-label="Make this canon"]')).toBeNull();
  });
});
