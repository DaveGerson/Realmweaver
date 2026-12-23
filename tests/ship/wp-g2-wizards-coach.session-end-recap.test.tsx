// @vitest-environment jsdom
/**
 * wp-g2-wizards-coach — findings #25 and #81
 *
 * #25 (data loss): SessionEndWizard step 4 collects a player-facing recap in an
 * editable textarea, but `handleSaveAndEnd` (SessionEndWizard.tsx:149) writes
 * only `{ recap, looseEnds, plotProgressions }` to `updateSessionLog` before
 * calling `endSession()`. `SessionLog.playerRecap?: string` already exists
 * (types/SessionLog.ts:68) and nothing in the repo ever assigns it, so the DM's
 * edited recap is discarded the moment the session ends.
 *   Contract after #552: `endSession` must receive `playerRecap` with the current
 *   textarea contents (alongside recap / looseEnds / plotProgressions) in the
 *   same guarded write. A separate update could overwrite a closed session.
 *
 * #81 (error handling): `handleCopyPlayerRecap` (SessionEndWizard.tsx:142) calls
 * `navigator.clipboard.writeText(...)` with no `.catch` and sets the "Copied!"
 * success state synchronously, so a denied permission (rejected promise) or a
 * non-secure context (`navigator.clipboard === undefined`, e.g. the app served
 * over plain http on a LAN address) still reports success.
 *   Contract: the success state may only be shown after the write resolves; a
 *   missing clipboard API or a rejection must be handled (no unhandled
 *   rejection, no crash) and must NOT render "Copied!".
 *
 * W16b: the player recap is drafted from the GM's own notes, so it can carry
 *   what the party hasn't found.
 *   Contract: under a draft (generated or typed) the step shows one quiet line,
 *   "Check it for secrets before you share it.", as the field's description;
 *   with no draft there is no line.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Campaign, SessionLog } from '../../types/index';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { ToastProvider } from '../../hooks/useToast';

const h = vi.hoisted(() => ({
  updateSessionLog: vi.fn(),
  endSession: vi.fn(() => true),
}));

vi.mock('../../services/campaignService', () => ({
    campaignService: {
        updateSessionLog: h.updateSessionLog,
        endSession: h.endSession,
    },
}));

vi.mock('../../services/aiService', () => ({
    generateSessionRecap: vi.fn(async () => ({ recap: '', looseEnds: [], playerFacingRecap: '' })),
}));

import { SessionEndWizard } from '../../components/dialogs/SessionEndWizard';
import { generateSessionRecap } from '../../services/aiService';
import { TEST_TIMEOUT } from '../helpers/waits';

// Each test renders the Session End wizard: at load ~20 one took 2.6 s, over half of CI's default 5
// s a test, so the file's tests get a loaded machine's budget.
vi.setConfig({ testTimeout: TEST_TIMEOUT });

const campaign = {
    id: 'c1',
    title: 'Ashfall',
    settingType: 'custom',
    setting: 'A dying empire',
    articles: [], adventures: [], npcs: [], locations: [], factions: [], items: [],
    sessionLogs: [], playerCharacters: [], plots: [], notes: [],
} as unknown as Campaign;

const sessionLog = {
    id: 'sess-1',
    title: 'Session 1',
    status: 'active',
    sessionDate: new Date('2026-01-01').toISOString(),
    plannedSceneIds: [],
    prepNotes: '',
    relatedPlotIds: [],
    runningNotes: '',
    structuredNotes: [],
    encounterLog: [],
    recap: '',
    notableEvents: '',
    looseEnds: '',
} as unknown as SessionLog;

const renderWizard = (log: SessionLog = sessionLog, selectedCampaign: Campaign = campaign) =>
  render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <SessionEndWizard
          campaign={selectedCampaign}
          sessionLog={log}
          isMockMode={true}
          onComplete={() => {}}
          onCancel={() => {}}
        />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );

/** Navigate to step 4 and type a player-facing recap. */
const typePlayerRecap = (text: string) => {
    fireEvent.click(screen.getByRole('button', { name: /Player Recap/i }));
    const textarea = screen.getByPlaceholderText('Write a player-facing recap...');
    fireEvent.change(textarea, { target: { value: text } });
};

beforeEach(() => {
    h.updateSessionLog.mockClear();
    h.endSession.mockClear();
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('SessionEndWizard — player-facing recap persistence (#25)', () => {
    it('sends one cancellable recap request', async () => {
        vi.mocked(generateSessionRecap).mockClear();
        renderWizard(sessionLog, { ...campaign, activeSessionId: 'newer-session' });
        fireEvent.click(screen.getByRole('button', { name: /Generate AI Recap/i }));
        await waitFor(() => expect(generateSessionRecap).toHaveBeenCalledWith(
            expect.any(String), expect.any(String), expect.any(String), true,
            expect.any(AbortSignal),
        ));
    });

  it('saves the hand-written player recap with the rest of the wrap-up when the session ends', () => {
    renderWizard();

    typePlayerRecap('The heroes escaped the vault with the ledger.');

    fireEvent.click(screen.getByRole('button', { name: /Save & End/i }));
    fireEvent.click(screen.getByRole('button', { name: /^End Session$/i }));

    expect(h.updateSessionLog).not.toHaveBeenCalled();
    expect(h.endSession).toHaveBeenCalledTimes(1);
    expect(h.endSession).toHaveBeenCalledWith({
      campaignId: campaign.id,
      sessionId: sessionLog.id,
      appearedNpcIds: [],
      wrapUp: {
        playerRecap: 'The heroes escaped the vault with the ledger.',
        recap: '', looseEnds: '', plotProgressions: {},
      },
    });
  });

  it('does not blank a previously saved player recap when the DM re-runs the wizard without editing it (verifier problem 2)', () => {
    // Regression: `playerRecap` state was `useState('')`, unseeded from
    // sessionLog.playerRecap unlike its recap/looseEnds siblings — so
    // clicking straight through to Save & End on a log that already has a
    // saved player recap silently overwrote it with ''.
    const logWithSavedRecap = {
      ...sessionLog,
      playerRecap: 'PREVIOUSLY SAVED PLAYER RECAP',
    } as SessionLog;

    renderWizard(logWithSavedRecap);

    // Click straight through to Save & End without touching the textarea.
    fireEvent.click(screen.getByRole('button', { name: /Save & End/i }));
    fireEvent.click(screen.getByRole('button', { name: /^End Session$/i }));

    expect(h.updateSessionLog).not.toHaveBeenCalled();
    expect(h.endSession).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'sess-1',
      wrapUp: expect.objectContaining({ playerRecap: 'PREVIOUSLY SAVED PLAYER RECAP' }),
    }));
  });
});

describe('SessionEndWizard — the player recap asks to be checked before it is shared (W16b)', () => {
    const HINT = 'Check it for secrets before you share it.';

    it('shows the hint under the generated draft, as the field’s description', async () => {
        vi.mocked(generateSessionRecap).mockResolvedValueOnce({
            recap: 'The party climbed the tower.',
            looseEnds: [],
            playerFacingRecap: 'You climbed the drowned bell tower.',
        });
        renderWizard();
        fireEvent.click(screen.getByRole('button', { name: /Generate AI Recap/i }));
        await waitFor(() => expect(screen.getByRole('textbox', { name: 'Session recap' })).toHaveProperty('value', 'The party climbed the tower.'));
        fireEvent.click(screen.getByRole('button', { name: /Player Recap/i }));

        const draft = screen.getByRole('textbox', { name: 'Player-facing recap', description: HINT });
        expect(draft).toHaveProperty('value', 'You climbed the drowned bell tower.');
        // Under the draft: after the field, before the Copy button.
        const hint = screen.getByText(HINT);
        const copy = screen.getByRole('button', { name: /Copy to Clipboard/i });
        expect(draft.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(hint.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('has no hint while there is no draft, and shows it once one is written', () => {
        renderWizard();
        fireEvent.click(screen.getByRole('button', { name: /Player Recap/i }));
        expect(screen.queryByText(HINT)).toBeNull();

        typePlayerRecap('You escaped the vault.');
        expect(screen.getByRole('textbox', { name: 'Player-facing recap', description: HINT })).toBeTruthy();
    });
});

describe('SessionEndWizard — clipboard failures must not report success (#81)', () => {
    it('does not show "Copied!" when the clipboard write is rejected', async () => {
        const writeText = vi.fn(() => Promise.reject(new Error('permission denied')));
        vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: { writeText } });

        renderWizard();
        typePlayerRecap('Spoiler-free recap.');

        fireEvent.click(screen.getByRole('button', { name: /Copy to Clipboard/i }));

        await waitFor(() => expect(writeText).toHaveBeenCalledWith('Spoiler-free recap.'));
        // Flush the rejected promise's microtask queue.
        await Promise.resolve();
        await Promise.resolve();

        expect(screen.queryByText(/Copied!/i)).toBeNull();
    });

    it('shows "Copied!" only after a successful clipboard write resolves', async () => {
        let resolveWrite: () => void = () => {};
        const writeText = vi.fn(() => new Promise<void>(res => { resolveWrite = res; }));
        vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: { writeText } });

        renderWizard();
        typePlayerRecap('Spoiler-free recap.');

        fireEvent.click(screen.getByRole('button', { name: /Copy to Clipboard/i }));

        // Still pending — no success state yet.
        expect(screen.queryByText(/Copied!/i)).toBeNull();

        resolveWrite();
        await waitFor(() => expect(screen.getByText(/Copied!/i)).toBeTruthy());
    });

    it('does not throw when navigator.clipboard is unavailable (non-secure context)', () => {
        vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: undefined });

        renderWizard();
        typePlayerRecap('Spoiler-free recap.');

        const copyButton = screen.getByRole('button', { name: /Copy to Clipboard/i });

        // React reports handler exceptions through the window 'error' event rather
        // than rethrowing out of dispatch, so capture them here instead of try/catch.
        const uncaught: unknown[] = [];
        const onError = (e: ErrorEvent) => { uncaught.push(e.error ?? e.message); e.preventDefault(); };
        window.addEventListener('error', onError);
        try {
            fireEvent.click(copyButton);
        } catch (err) {
            uncaught.push(err);
        } finally {
            window.removeEventListener('error', onError);
        }

        expect(uncaught).toEqual([]);
        expect(screen.queryByText(/Copied!/i)).toBeNull();
    });

    it('surfaces a failure toast when the clipboard write is rejected (verifier problem 6)', async () => {
        const writeText = vi.fn(() => Promise.reject(new Error('permission denied')));
        vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: { writeText } });

        renderWizard();
        typePlayerRecap('Spoiler-free recap.');

        fireEvent.click(screen.getByRole('button', { name: /Copy to Clipboard/i }));

        await waitFor(() => expect(screen.getByRole('alert').textContent ?? '').toMatch(/copy failed/i));
    });

    it('surfaces a failure toast when navigator.clipboard is unavailable (verifier problem 6)', async () => {
        vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: undefined });

        renderWizard();
        typePlayerRecap('Spoiler-free recap.');

        fireEvent.click(screen.getByRole('button', { name: /Copy to Clipboard/i }));

        await waitFor(() => expect(screen.getByRole('alert').textContent ?? '').toMatch(/copy failed/i));
    });
});

describe('SessionEndWizard: the plots to review', () => {
  it('offers the active plots, and one marked at the table, when the session linked none', () => {
    const plots = [
      { id: 'tide', title: 'The rising tide', status: 'active' },
      { id: 'ash', title: 'The ash crown', status: 'resolved' },
      { id: 'old', title: 'An old feud', status: 'resolved' },
    ] as unknown as Campaign['plots'];
    renderWizard({ ...sessionLog, relatedPlotIds: [], plotProgressions: { ash: 'advanced' } }, { ...campaign, plots });
    fireEvent.click(screen.getByRole('button', { name: /Plot/i }));
    expect(screen.getByRole('button', { name: /The rising tide/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /The ash crown/ }).textContent).toMatch(/advanced/i);
    expect(screen.queryByText('An old feud')).toBeNull();
  });
});
