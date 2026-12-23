// @vitest-environment jsdom
/**
 * wp-f1-session-editors — findings #43 and #68 (same defect, two reports)
 *
 * The "GM recap" button in the Session Log editor. It sends the request End Session sends for the
 * GM's recap (`generateSessionRecap`), so a GM gets the same recap from either place.
 *
 * Contract:
 *  1. A failed request, or a reply with no recap, gives an error toast and changes nothing.
 *  2. The request carries campaign context, the scratchpad, the log entries and the plots.
 *  3. The button saves at once, so it asks for no player recap and writes no field but the GM's.
 *  4. Words typed in the recap while the draft is written stay.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Campaign, SessionLog } from '../../types/index';

const generateSessionRecap = vi.fn();
const analyzeSessionNotes = vi.fn();

vi.mock('../../services/aiService', () => ({
  generateSessionRecap: (...args: unknown[]) => generateSessionRecap(...args),
  analyzeSessionNotes: (...args: unknown[]) => analyzeSessionNotes(...args),
}));

const { SessionLogEditor } = await import('../../components/editors/SessionLogEditor');
const { ToastProvider } = await import('../../hooks/useToast');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');

const campaign = {
  id: 'camp-1',
  title: 'The Sunken Crown',
  setting: 'A drowned empire of brass and salt',
  npcs: [], locations: [], factions: [], items: [], adventures: [],
  articles: [], sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
} as unknown as Campaign;

const log: SessionLog = {
  id: 'log-1',
  title: 'Session One',
  status: 'planned',
  sessionDate: '2026-05-01T00:00:00.000Z',
  plannedSceneIds: [],
  prepNotes: '',
  relatedPlotIds: [],
  runningNotes: 'The party fought a kraken.',
  structuredNotes: [],
  encounterLog: [],
  recap: '',
  notableEvents: '',
  looseEnds: '',
} as SessionLog;

/** A reply with only a recap, so nothing else is filled. */
const recapOnly = (recap: string) => ({ recap, looseEnds: [] as string[], playerFacingRecap: '' });

function renderEditor(shownLog: SessionLog = log, inCampaign: Campaign = campaign) {
  const onUpdate = vi.fn();
  const result = render(
    <ConfirmDialogProvider>
      <ToastProvider>
        <SessionLogEditor
          log={shownLog}
          campaign={inCampaign}
          onUpdate={onUpdate}
          onDelete={vi.fn()}
          isMockMode={false}
        />
      </ToastProvider>
    </ConfirmDialogProvider>,
  );
  return { ...result, onUpdate };
}

/** The "Generate" affordance rendered by AiTextarea for the Session Recap field. */
function clickGenerateRecap(container: HTMLElement) {
  const recapField = container.querySelector('textarea[name="recap"]');
  expect(recapField).toBeTruthy();
  const block = recapField!.closest('div')!.parentElement!;
  const generateBtn = Array.from(block.querySelectorAll('button')).find(b =>
    /generate/i.test(b.textContent || ''),
  );
  expect(generateBtn).toBeTruthy();
  fireEvent.click(generateBtn!);
}

let unhandled: unknown[] = [];
const onUnhandled = (e: PromiseRejectionEvent | { reason?: unknown }) => {
  unhandled.push((e as PromiseRejectionEvent).reason ?? e);
};

beforeEach(() => {
  unhandled = [];
  generateSessionRecap.mockReset();
  process.on('unhandledRejection', onUnhandled);
});

afterEach(() => {
  process.off('unhandledRejection', onUnhandled);
  cleanup();
});

describe('wp-f1-session-editors #43/#68 — AI recap failure handling', () => {
  it('shows an error toast when recap generation rejects', async () => {
    generateSessionRecap.mockRejectedValue(new Error('CLI timed out after 120s'));
    const { container } = renderEditor();

    clickGenerateRecap(container);

    await waitFor(() => {
      expect(screen.getByText(/fail|error|could not/i)).toBeTruthy();
    });
  });

  it('does not leak an unhandled promise rejection when recap generation fails', async () => {
    generateSessionRecap.mockRejectedValue(new Error('proxy returned 504'));
    const { container } = renderEditor();

    clickGenerateRecap(container);

    // Let the rejection propagate and the microtask/macrotask queues drain.
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(unhandled).toEqual([]);
  });

  it('passes campaign context to the request (CLAUDE.md: always pass campaignContext)', async () => {
    generateSessionRecap.mockResolvedValue(recapOnly('A cohesive recap.'));
    const { container } = renderEditor();

    clickGenerateRecap(container);

    await waitFor(() => expect(generateSessionRecap).toHaveBeenCalled());
    const [, , context] = generateSessionRecap.mock.calls[0];
    expect(typeof context).toBe('string');
    expect(context as string).toContain(campaign.title);
  });
});

describe('the same GM recap as End Session', () => {
  const at = '2026-05-01T20:00:00.000Z';
  const played = {
    ...log,
    structuredNotes: [{ id: 'n1', timestamp: at, content: 'The mate is a spy.', taggedEntityIds: [], type: 'manual' }],
  } as unknown as SessionLog;
  const saga = {
    ...campaign,
    plots: [{ id: 'p1', title: 'The Brass Throne', description: 'The mate wants it.', status: 'active' }],
  } as unknown as Campaign;

  async function draft(reply: unknown) {
    generateSessionRecap.mockResolvedValue(reply);
    const { container, onUpdate } = renderEditor({ ...played, recap: 'An older recap.' }, saga);
    await act(async () => clickGenerateRecap(container));
    return { sent: generateSessionRecap.mock.calls[0], onUpdate };
  }

  it('sends the scratchpad, the entries and the plots', async () => {
    const { sent } = await draft(recapOnly('The kraken sank.'));
    expect(sent[0]).toContain('The party fought a kraken.');
    expect(sent[0]).toContain('The mate is a spy.');
    expect(sent[1]).toContain('The Brass Throne');
  });

  it('writes the GM recap and no other field, whatever else the reply holds', async () => {
    const { onUpdate } = await draft({ recap: 'The kraken sank.', looseEnds: ['Who fed it?'], playerFacingRecap: 'You won.' });
    expect(onUpdate.mock.calls).toEqual([['log-1', { recap: 'The kraken sank.' }]]);
  });

  it.each([[{}], [{ recap: '  ' }]])('keeps the recap and says so when the reply holds none: %j', async (reply) => {
    const { onUpdate } = await draft(reply);
    expect(screen.getByText(/fail/i)).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
