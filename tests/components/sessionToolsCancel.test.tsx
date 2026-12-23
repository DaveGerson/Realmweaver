// @vitest-environment jsdom
/**
 * Behavioural cancellation tests for session tools migrated to useAiRequest:
 * - SecretsTracker "Generate ten" forwards AbortSignal, exposes Cancel, and drops late batches.
 * - SessionEndWizard exposes Cancel on every step while drafting a recap, drops late replies and keeps what the GM typed.
 * - SessionLogEditor exposes Cancel for GM recap and Process into Log, and drops late writes on cancel or log switch.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Campaign, SessionLog } from '../../types/index';
import type { SecretDraft } from '../../services/aiService';
import type * as CampaignServiceModule from '../../services/campaignService';
import type * as AiServiceModule from '../../services/aiService';

const h = vi.hoisted(() => ({
  secretDeferred: null as null | {
    signal?: AbortSignal;
    resolve: (v: SecretDraft[]) => void;
  },
  recapDeferred: null as null | {
    resolve: (v: { recap: string; looseEnds: string[]; playerFacingRecap: string }) => void;
  },
  enhancedDeferred: null as null | {
    resolve: (v: string) => void;
  },
  analyzeDeferred: null as null | {
    resolve: (v: { entries: { content: string; relatedEntityNames: string[] }[] }) => void;
  },
}));

vi.mock('../../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

vi.mock('../../services/aiService', async (importOriginal) => {
  const mod = await importOriginal<typeof AiServiceModule>();
  return {
    ...mod,
    generateSecretBatch: vi.fn((_prompt: string, _isMock?: boolean, _ctx?: string, signal?: AbortSignal) => {
      return new Promise<SecretDraft[]>((resolve) => {
        h.secretDeferred = { signal, resolve };
      });
    }),
    generateSessionRecap: vi.fn(() => {
      return new Promise<{ recap: string; looseEnds: string[]; playerFacingRecap: string }>((resolve) => {
        h.recapDeferred = { resolve };
      });
    }),
    generateEnhancedText: vi.fn(() => {
      return new Promise<string>((resolve) => {
        h.enhancedDeferred = { resolve };
      });
    }),
    analyzeSessionNotes: vi.fn(() => {
      return new Promise<{ entries: { content: string; relatedEntityNames: string[] }[] }>((resolve) => {
        h.analyzeDeferred = { resolve };
      });
    }),
  };
});

import { campaignService } from '../../services/campaignService';
import { SecretsTracker } from '../../components/tools/SecretsTracker';
import { SessionEndWizard } from '../../components/dialogs/SessionEndWizard';
import { SessionLogEditor } from '../../components/editors/SessionLogEditor';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { ToastProvider } from '../../hooks/useToast';
import { analyzeSessionNotes, generateEnhancedText, generateSessionRecap } from '../../services/aiService';
import { lastSignal } from '../helpers/aiSignals';

function makeLog(id: string, title: string, runningNotes = ''): SessionLog {
  return {
    id,
    title,
    status: 'active',
    sessionDate: '2026-05-01T00:00:00.000Z',
    plannedSceneIds: [],
    prepNotes: '',
    relatedPlotIds: [],
    runningNotes,
    structuredNotes: [],
    encounterLog: [],
    recap: '',
    notableEvents: '',
    looseEnds: '',
  } as unknown as SessionLog;
}

function makeCampaign(): Campaign {
  return {
    id: 'c-cancel',
    title: 'Cancel Harbor',
    settingType: 'custom',
    setting: 'A misty port city',
    npcs: [],
    locations: [],
    factions: [],
    items: [],
    articles: [],
    adventures: [],
    plots: [],
    notes: [],
    secrets: [],
    playerCharacters: [],
    sessionLogs: [makeLog('log-1', 'Session 1', 'The party met the dockmaster.'), makeLog('log-2', 'Session 2', 'Quiet night.')],
    activeSessionId: 'log-1',
    createdAt: '2026-05-01T00:00:00.000Z',
    lastModified: '2026-05-01T00:00:00.000Z',
  } as unknown as Campaign;
}

function wrap(node: React.ReactElement) {
  return (
    <ToastProvider>
      <ConfirmDialogProvider>{node}</ConfirmDialogProvider>
    </ToastProvider>
  );
}

beforeEach(() => {
  h.secretDeferred = null;
  h.recapDeferred = null;
  h.enhancedDeferred = null;
  h.analyzeDeferred = null;
  const c = makeCampaign();
  campaignService._updateState((d) => {
    d.campaigns = [c];
    d.activeCampaignId = c.id;
    d.appStatus = 'editing';
  });
});

afterEach(() => {
  cleanup();
});

describe('session tools useAiRequest cancellation', () => {
  it('SecretsTracker Generate ten passes AbortSignal, cancels cleanly, and drops late drafts', async () => {
    const campaign = campaignService.getActiveCampaign()!;
    render(wrap(<SecretsTracker campaign={campaign} isMockMode={true} variant="page" />));

    fireEvent.click(screen.getByRole('button', { name: 'Generate ten' }));
    await waitFor(() => expect(h.secretDeferred).not.toBeNull());
    expect(h.secretDeferred!.signal?.aborted).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(h.secretDeferred!.signal?.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    await act(async () => {
      h.secretDeferred!.resolve([
        { title: 'Late Secret', content: 'Should never appear.', category: 'secret' },
      ]);
      await Promise.resolve();
    });

    expect(screen.queryByText('Late Secret')).toBeNull();
  });

  it('SecretsTracker discards the batch on screen without stopping the newer one', async () => {
    render(wrap(<SecretsTracker campaign={campaignService.getActiveCampaign()!} isMockMode={true} variant="page" />));
    fireEvent.click(screen.getByRole('button', { name: 'Generate ten' }));
    await act(async () => h.secretDeferred!.resolve([{ title: 'Old lead', content: 'The first batch.', category: 'secret' }]));

    fireEvent.click(screen.getByRole('button', { name: 'Generate ten' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByText('Old lead')).toBeNull();
    expect(h.secretDeferred!.signal?.aborted).toBe(false);
    await act(async () => h.secretDeferred!.resolve([{ title: 'New lead', content: 'The second batch.', category: 'secret' }]));
    expect(screen.getByText('New lead')).toBeTruthy();
  });

  describe('SessionEndWizard while the recap is written', () => {
    const REPLY = { recap: 'They found the key.', looseEnds: ['Who sank the bell?', 'The dockmaster’s debt'], playerFacingRecap: 'You found a key.' };
    const step = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
    const field = (name: string) => screen.getByLabelText(name) as HTMLTextAreaElement;
    const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
    const answer = (reply = REPLY) => act(async () => h.recapDeferred!.resolve(reply));

    function start(log: Partial<SessionLog> = {}) {
      const campaign = campaignService.getActiveCampaign()!;
      render(wrap(
        <SessionEndWizard
          campaign={campaign} sessionLog={{ ...campaign.sessionLogs[0], ...log }} isMockMode={true} onComplete={vi.fn()} onCancel={vi.fn()}
        />,
      ));
      step(/^Generate AI Recap$|^Regenerate$/);
    }

    it('keeps the loose ends and the player recap typed meanwhile', async () => {
      start({ looseEnds: 'The locked door' });
      step(/Loose Ends/);
      type('Loose ends', 'The locked door\nMy own thread');
      step(/Player Recap/);
      type('Player-facing recap', 'My own words.');
      await answer();
      expect(field('Player-facing recap').value).toBe('My own words.');
      step(/Loose Ends/);
      expect(field('Loose ends').value).toBe('The locked door\nMy own thread');
      step(/AI Recap/);
      expect(field('Session recap').value).toBe('They found the key.');
    });

    it('replaces only what it offered and its own player recap when the GM regenerates', async () => {
      start();
      await answer();
      step(/Loose Ends/);
      type('Loose ends', 'My own thread');
      step(/AI Recap/);
      step(/^Regenerate$/);
      await answer({ recap: 'Shorter.', looseEnds: ['The tide clock'], playerFacingRecap: 'You left.' });
      step(/Loose Ends/);
      expect(field('Loose ends').value).toBe('My own thread');
      expect(screen.getByText('The tide clock')).toBeTruthy();
      expect(screen.queryByText('Who sank the bell?')).toBeNull();
      step(/Player Recap/);
      expect(field('Player-facing recap').value).toBe('You left.');
    });

    it('offers Cancel on every step until the reply is in', async () => {
      start();
      for (const name of [/Plot Status/, /Loose Ends/, /Player Recap/, /Save & End/, /AI Recap/]) {
        step(name);
        expect(within(screen.getByRole('status')).getByRole('button', { name: 'Cancel' })).toBeTruthy();
      }
      step(/Loose Ends/);
      fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('status')).toBeNull();
      await answer();
      expect(field('Loose ends').value).toBe('');
    });
  });

  describe('closing SessionEndWizard', () => {
    const REPLY = { recap: 'They found the key.', looseEnds: [], playerFacingRecap: 'You found a key.' };
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
    const settle = () => act(async () => { await Promise.resolve(); });
    const question = () => screen.queryByText('Discard this wrap-up?');

    function open(log: Partial<SessionLog> = {}) {
      const campaign = campaignService.getActiveCampaign()!;
      const onCancel = vi.fn();
      render(wrap(
        <SessionEndWizard
          campaign={campaign} sessionLog={{ ...campaign.sessionLogs[0], ...log }} isMockMode={true} onComplete={vi.fn()} onCancel={onCancel}
        />,
      ));
      return onCancel;
    }

    it.each([['Cancel'], ['Close']])('%s closes at once when nothing was typed or generated', async (button) => {
      const onCancel = open({ recap: 'Saved last time.', looseEnds: 'The locked door', playerRecap: 'You left.' });
      click(button);
      await settle();
      expect(question()).toBeNull();
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it.each([['Cancel'], ['Close']])('%s asks first about a typed recap, and keeps it when the GM stays', async (button) => {
      const onCancel = open();
      fireEvent.change(screen.getByLabelText('Session recap'), { target: { value: 'My own recap.' } });
      click(button);
      await settle();
      expect(question()).toBeTruthy();
      click('Keep working');
      await settle();
      expect(onCancel).not.toHaveBeenCalled();
      expect((screen.getByLabelText('Session recap') as HTMLTextAreaElement).value).toBe('My own recap.');
    });

    it('asks about a generated recap, and closes when the GM discards it', async () => {
      const onCancel = open();
      click('Generate AI Recap');
      await act(async () => h.recapDeferred!.resolve(REPLY));
      click('Cancel');
      await settle();
      click('Discard');
      await settle();
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('asks about words typed on a later step, a loose end not added yet included', async () => {
      const onCancel = open();
      click(/Loose Ends/);
      fireEvent.change(screen.getByPlaceholderText(/loose end/i), { target: { value: 'Who sank the bell?' } });
      click('Close');
      await settle();
      expect(question()).toBeTruthy();
      expect(onCancel).not.toHaveBeenCalled();
    });
  });

  it('SessionEndWizard lets the GM cancel recap generation and drops the late reply', async () => {
    const campaign = campaignService.getActiveCampaign()!;
    const log = campaign.sessionLogs[0];
    render(
      wrap(
        <SessionEndWizard
          campaign={campaign}
          sessionLog={log}
          isMockMode={true}
          onComplete={vi.fn()}
          onCancel={vi.fn()}
        />,
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Generate AI Recap' }));
    const status = await screen.findByRole('status');
    expect(lastSignal(generateSessionRecap).aborted).toBe(false);
    fireEvent.click(within(status).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(lastSignal(generateSessionRecap).aborted).toBe(true);

    await act(async () => {
      h.recapDeferred!.resolve({
        recap: 'Late recap text that should be discarded.',
        looseEnds: ['Late loose end'],
        playerFacingRecap: 'Late player recap',
      });
      await Promise.resolve();
    });

    const recapField = screen.getByLabelText('Session recap') as HTMLTextAreaElement;
    expect(recapField.value).toBe('');
  });

  it('SessionLogEditor stops the prep notes call on Cancel and drops the late draft', async () => {
    const campaign = campaignService.getActiveCampaign()!;
    const onUpdate = vi.fn();
    render(wrap(
      <SessionLogEditor
        log={{ ...campaign.sessionLogs[0], status: 'planned' }} campaign={campaign} onUpdate={onUpdate} onDelete={vi.fn()} isMockMode={true}
      />,
    ));
    const field = screen.getByPlaceholderText(/^Key plot points/) as HTMLTextAreaElement;
    const section = field.closest('section')!;
    fireEvent.click(within(section).getByRole('button', { name: /generate/i }));
    const status = await within(section).findByRole('status');
    fireEvent.click(within(status).getByRole('button', { name: 'Cancel' }));
    expect(lastSignal(generateEnhancedText).aborted).toBe(true);
    await act(async () => h.enhancedDeferred!.resolve('Late prep notes'));
    expect(field.value).toBe('');
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('SessionLogEditor cancels an in-flight GM recap and note analysis on log switch', async () => {
    const campaign = campaignService.getActiveCampaign()!;
    const onUpdate = vi.fn();
    const view = render(
      wrap(
        <SessionLogEditor
          log={campaign.sessionLogs[0]}
          campaign={campaign}
          onUpdate={onUpdate}
          onDelete={vi.fn()}
          isMockMode={true}
        />,
      ),
    );

    // Start GM recap generation via GM recap's AiTextarea button.
    const recapButtons = screen.getAllByRole('button', { name: /ai generate|generate/i });
    fireEvent.click(recapButtons[recapButtons.length - 1]);
    await waitFor(() => expect(h.recapDeferred).not.toBeNull());
    expect(screen.getByText('Drafting GM recap…')).toBeTruthy();

    // Switch to another log before the promise resolves.
    view.rerender(
      wrap(
        <SessionLogEditor
          log={campaign.sessionLogs[1]}
          campaign={campaign}
          onUpdate={onUpdate}
          onDelete={vi.fn()}
          isMockMode={true}
        />,
      ),
    );

    expect(lastSignal(generateSessionRecap).aborted).toBe(true);
    await act(async () => {
      h.recapDeferred!.resolve({ recap: 'Stale recap from log-1', looseEnds: ['Stale'], playerFacingRecap: 'Stale' });
      await Promise.resolve();
    });

    expect(onUpdate).not.toHaveBeenCalled();

    // Open Scratchpad and start Process into Log, then click Cancel.
    fireEvent.click(screen.getByRole('button', { name: /scratchpad/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Process into Log' }));
    await waitFor(() => expect(h.analyzeDeferred).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(lastSignal(analyzeSessionNotes).aborted).toBe(true);

    await act(async () => {
      h.analyzeDeferred!.resolve({ entries: [{ content: 'Late entry', relatedEntityNames: [] }] });
      await Promise.resolve();
    });

    expect(onUpdate).not.toHaveBeenCalled();
  });
});
