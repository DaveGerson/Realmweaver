// @vitest-environment jsdom
/**
 * components/views/session/RunningLog.tsx — a `discovery` entry.
 *
 * "Party learned this" (the Callback Machine, the tracker's reveal) writes "Party learned: <title>"
 * into tonight's log as a `discovery` entry tagged with the lead, and a session
 * played in the AI DM app leaves the same entry. The running log shows it like any automatic entry: its words,
 * in the log's default style (the type has no style of its own: `ENTRY_TYPE_STYLES` has no
 * `discovery` key, so the row has no coloured edge or glyph), counted with the rest, and never
 * offered "Make this canon", which is for what the GM typed.
 */

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Campaign, SessionLog } from '../types/index';
import { ToastProvider } from '../hooks/useToast';

const h = vi.hoisted(() => {
  const mockState = { campaigns: [], activeCampaignId: null };
  return {
    addSessionRunnerNote: vi.fn(),
    deleteSessionNote: vi.fn(),
    toggleNoteImportance: vi.fn(),
    updateSessionNoteContent: vi.fn(),
    getActiveCampaign: vi.fn(),
    getState: vi.fn(() => mockState),
  };
});

vi.mock('@/services/campaignService', () => ({ campaignService: h }));

const { RunningLog } = await import('../components/views/session/RunningLog');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const TAPPED = 'Party learned: The oil was watered';
const WRITTEN_BACK = 'Party learned: The bell was cast from a drowned ship';

const CAMPAIGN = { id: 'camp-1', npcs: [], locations: [], items: [], notes: [] } as unknown as Campaign;

function sessionLog(): SessionLog {
  return {
    id: 'log-1',
    title: 'Session Two',
    status: 'active',
    sessionDate: '2026-10-25T19:00:00.000Z',
    plannedSceneIds: [],
    prepNotes: '',
    relatedPlotIds: [],
    runningNotes: '',
    structuredNotes: [
      { id: 'n-1', timestamp: '2026-10-25T19:01:00.000Z', content: 'Mara enters the scene', taggedEntityIds: ['npc-mara'], type: 'scene-transition' },
      { id: 'n-2', timestamp: '2026-10-25T19:02:00.000Z', content: 'The oil smells of salt.', taggedEntityIds: [], type: 'manual' },
      { id: 'n-3', timestamp: '2026-10-25T19:03:00.000Z', content: TAPPED, taggedEntityIds: ['lead-oil'], type: 'discovery', isImportant: false },
      { id: 'wb-lr_g1_7', timestamp: '2026-10-25T19:04:00.000Z', content: WRITTEN_BACK, taggedEntityIds: ['lead-bell'], type: 'discovery', isImportant: false },
    ],
    encounterLog: [],
    recap: '',
    notableEvents: '',
    looseEnds: '',
  } as unknown as SessionLog;
}

describe('RunningLog — a lead the party learned', () => {
  it('shows each discovery entry’s words, counted with the rest', () => {
    render(
      <ToastProvider>
        <RunningLog campaign={CAMPAIGN} sessionLog={sessionLog()} mobileTab="active" />
      </ToastProvider>,
    );
    expect(screen.getByText(TAPPED)).toBeTruthy();
    expect(screen.getByText(WRITTEN_BACK)).toBeTruthy();
    expect(screen.getByText('4 entries')).toBeTruthy();
  });

  it('offers "Make this canon" only on what the GM typed, never on a discovery entry', () => {
    render(
      <ToastProvider>
        <RunningLog campaign={CAMPAIGN} sessionLog={sessionLog()} mobileTab="active" />
      </ToastProvider>,
    );
    expect(screen.getAllByRole('button', { name: 'Make this canon' })).toHaveLength(1);
    // Every entry keeps its row controls (edit, star), discovery entries included.
    expect(screen.getAllByRole('button', { name: 'Edit note' })).toHaveLength(4);
  });

  it('renders in the log’s default style: no coloured edge or glyph of its own', () => {
    render(
      <ToastProvider>
        <RunningLog campaign={CAMPAIGN} sessionLog={sessionLog()} mobileTab="active" />
      </ToastProvider>,
    );
    // The style is the one thing with no role to read it by, so the classes say it.
    const words = screen.getByText(TAPPED);
    expect(words.className).toContain('text-slate-100');
    expect(words.previousElementSibling).toBeNull(); // no glyph before the words
    const row = words.closest('.group')!;
    expect(row.className).not.toContain('border-l-2');
    // A scene transition keeps its own (the blue edge), so the check above is not vacuous.
    expect(screen.getByText('Mara enters the scene').closest('.group')!.className).toContain('border-l-2');
  });
});
