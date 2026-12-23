// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';
import { renderWithConfirm as render } from './helpers/renderWithConfirm';
import type { Campaign, SessionLog } from '../types';
import { STRONG_START_OPEN, STRONG_START_CLOSE } from '../utils/strongStartFormat';

const h = vi.hoisted(() => ({
  currentCampaign: null as Campaign | null,
  createSessionLog: vi.fn(),
  updateSessionLog: vi.fn(),
  goLive: vi.fn(),
  generateStrongStart: vi.fn(),
  generateColdOpen: vi.fn(),
  hasColdOpenMaterial: vi.fn(() => true),
  buildCampaignContext: vi.fn(() => 'CTX'),
}));

vi.mock('../services/campaignService', () => ({
  campaignService: {
    inDocument: <T,>(_id: string, write: () => T) => write(),
    getActiveCampaign: () => h.currentCampaign,
    createSessionLog: h.createSessionLog,
    updateSessionLog: h.updateSessionLog,
    goLive: h.goLive,
  },
}));

vi.mock('@/services/aiService', () => ({
  generateStrongStart: h.generateStrongStart,
  generateColdOpen: h.generateColdOpen,
  hasColdOpenMaterial: h.hasColdOpenMaterial,
}));

vi.mock('@/services/contextBuilder', () => ({
  buildCampaignContext: h.buildCampaignContext,
}));

import { SessionPrepWizard } from '../components/dialogs/SessionPrepWizard';

function makeCampaign(overrides: Partial<Campaign> = {}): Campaign {
  const campaign: Campaign = {
    id: 'camp-1',
    title: 'Ashen Crown',
    settingType: 'custom',
    setting: 'Gloomreach',
    npcs: [
      {
        id: 'npc-1',
        name: 'Captain Vane',
        description: 'Scarred watch captain.',
        traits: '',
        backstory: '',
        motivations: '',
        secrets: '',
        stats: '',
        exampleQuote: '',
        knowsPlayerHistory: [],
        relationships: [],
        history: [],
      },
      {
        id: 'npc-2',
        name: 'Sister Mirel',
        description: 'Keeper of the sealed ledger.',
        traits: '',
        backstory: '',
        motivations: '',
        secrets: '',
        stats: '',
        exampleQuote: '',
        knowsPlayerHistory: [],
        relationships: [],
        history: [],
      },
    ],
    locations: [
      { id: 'loc-1', name: 'Old Lighthouse', description: 'Fog-swept tower.', secrets: '', subLocationIds: [], history: [] },
      { id: 'loc-2', name: 'Undercroft', description: 'Flooded vaults.', secrets: '', subLocationIds: [], history: [] },
    ],
    factions: [],
    adventures: [
      {
        id: 'adv-1',
        title: 'The Sunken Ledger',
        level: 3,
        hook: 'Recover the ledger before the tide turns.',
        theme: 'Maritime Intrigue',
        scenes: [
          {
            id: 'sc-1',
            title: 'Lanterns on the Breakwater',
            type: 'social',
            status: 'planned',
            gmNotes: '',
            readAloudText: '',
            skillChecks: [],
            rewards: '',
            npcIds: ['npc-1'],
            locationId: 'loc-1',
          },
          {
            id: 'sc-2',
            title: 'Vault Beneath the Chapel',
            type: 'exploration',
            status: 'planned',
            gmNotes: '',
            readAloudText: '',
            skillChecks: [],
            rewards: '',
            npcIds: ['npc-2'],
            locationId: 'loc-2',
          },
        ],
      },
    ],
    sessionLogs: [],
    playerCharacters: [],
    plots: [
      {
        id: 'plot-1',
        title: 'The Forged Charter',
        description: 'Who signed the harbor decree?',
        status: 'active',
        relatedEntityIds: ['npc-1'],
        mentionedEntityIds: [],
      },
      {
        id: 'plot-2',
        title: 'Bell in the Fog',
        description: 'Toll heard at midnight.',
        status: 'active',
        relatedEntityIds: ['loc-1'],
        mentionedEntityIds: [],
      },
    ],
    notes: [],
    items: [],
    articles: [],
    secrets: [],
    ...overrides,
  };
  h.currentCampaign = campaign;
  return campaign;
}

const STRONG_START_FIELD = /first thing you['’]ll say when the session starts/i;
const nav = () => screen.getByRole('navigation', { name: /wizard steps/i });
const gotoStep = (label: RegExp) => fireEvent.click(within(nav()).getByRole('button', { name: label }));

/** A planned session the GM prepped earlier (invented names only). */
function plannedDraft(overrides: Partial<SessionLog> = {}): SessionLog {
  return {
    id: 'sess-planned-42',
    title: 'Session 1 — Harbor Ambush',
    status: 'planned',
    sessionDate: '2026-04-01T00:00:00.000Z',
    adventureId: 'adv-1',
    plannedSceneIds: ['sc-1'],
    plannedNpcIds: ['npc-1', 'npc-2'],
    plannedLocationIds: ['loc-1'],
    relatedPlotIds: ['plot-1'],
    prepNotes: `${STRONG_START_OPEN}\nA lantern swings from the iron crane.\n${STRONG_START_CLOSE}\n\nWatch the tide clock.`,
    runningNotes: '',
    structuredNotes: [],
    encounterLog: [],
    beats: [
      { id: 'beat-1', title: 'Intercept the courier', isCompleted: false, notes: 'At the stone pier' },
    ],
    recap: '',
    notableEvents: '',
    looseEnds: '',
    ...overrides,
  };
}

/** The fields the wizard sets; an update to an existing session sends nothing else. */
const WIZARD_OWNED_KEYS = [
  'title', 'status', 'adventureId', 'plannedSceneIds', 'prepNotes',
  'plannedNpcIds', 'plannedLocationIds', 'relatedPlotIds', 'beats',
];
/** What a session keeps that the wizard never set: its notes, fights, wrap-up and date. */
const SESSION_NOTE_KEYS = [
  'runningNotes', 'structuredNotes', 'encounterLog', 'recap', 'notableEvents', 'looseEnds', 'sessionDate',
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(res => { resolve = res; });
  return { promise, resolve };
}

describe('SessionPrepWizard — resumable planned draft prep (Roadmap B3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.currentCampaign = null;
    h.createSessionLog.mockImplementation((data: Omit<SessionLog, 'id'>) => {
      const id = 'sess-draft-1';
      h.currentCampaign = { ...h.currentCampaign!, sessionLogs: [...h.currentCampaign!.sessionLogs, { ...data, id }] };
      return id;
    });
    h.generateStrongStart.mockResolvedValue('Rain lashes the breakwater.');
  });

  afterEach(() => {
    cleanup();
    localStorage.clear(); // the wizard remembers Lazy prep here
  });

  it('saves a planned draft without going live and reuses the same SessionLog on subsequent saves and Go Live', () => {
    const campaign = makeCampaign();
    const onComplete = vi.fn();
    const onSaveDraft = vi.fn();

    render(
      <SessionPrepWizard
        campaign={campaign}
        onComplete={onComplete}
        onClose={vi.fn()}
        onSaveDraft={onSaveDraft}
      />
    );

    // Select adventure "The Sunken Ledger"
    fireEvent.click(screen.getByRole('button', { name: /The Sunken Ledger/i }));

    // Save draft on step 1
    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));

    expect(h.createSessionLog).toHaveBeenCalledTimes(1);
    expect(h.updateSessionLog).not.toHaveBeenCalled();
    expect(h.goLive).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(onSaveDraft).toHaveBeenCalledWith('sess-draft-1');
    expect(screen.getByRole('status').textContent).toMatch(/Draft saved/i);

    const firstSavedPayload = h.createSessionLog.mock.calls[0][0] as Omit<SessionLog, 'id'>;
    expect(firstSavedPayload.status).toBe('planned');
    expect(firstSavedPayload.adventureId).toBe('adv-1');
    expect(firstSavedPayload.plannedSceneIds).toEqual(['sc-1', 'sc-2']);

    // Save draft a second time in the same wizard session -> updates in place, no duplicate create
    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    expect(h.createSessionLog).toHaveBeenCalledTimes(1);
    expect(h.updateSessionLog).toHaveBeenCalledTimes(1);
    expect(h.updateSessionLog).toHaveBeenCalledWith('sess-draft-1', expect.objectContaining({
      status: 'planned',
      adventureId: 'adv-1',
    }));

    // Navigate to Go Live step and click Go Live -> updates the existing draft and goes live once
    gotoStep(/^Go Live/i);
    fireEvent.click(screen.getByRole('button', { name: /^Go Live$/i }));

    expect(h.createSessionLog).toHaveBeenCalledTimes(1);
    expect(h.updateSessionLog).toHaveBeenCalledTimes(2);
    expect(h.goLive).toHaveBeenCalledTimes(1);
    expect(h.goLive).toHaveBeenCalledWith('sess-draft-1');
    expect(onComplete).toHaveBeenCalledWith('sess-draft-1');
  });

  it('opens on a fresh plan when planned sessions exist, and Go Live makes a new session', () => {
    const campaign = makeCampaign({ sessionLogs: [plannedDraft()] });
    const onComplete = vi.fn();

    render(
      <SessionPrepWizard
        campaign={campaign}
        onComplete={onComplete}
        onClose={vi.fn()}
      />
    );

    // Nothing from last week's plan is filled in until the GM asks for it.
    expect(screen.getByRole('button', { name: /The Sunken Ledger/i }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: /Lazy prep/i }).getAttribute('aria-pressed')).toBe('false');

    gotoStep(/^Go Live/i);
    expect(screen.queryByDisplayValue('Session 1 — Harbor Ambush')).toBeNull();
    expect(screen.queryByDisplayValue('Watch the tide clock.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Go Live$/i }));
    expect(h.createSessionLog).toHaveBeenCalledTimes(1);
    expect(h.updateSessionLog).not.toHaveBeenCalled();
    expect(h.goLive).toHaveBeenCalledTimes(1);
    expect(h.goLive).toHaveBeenCalledWith('sess-draft-1');
    expect(onComplete).toHaveBeenCalledWith('sess-draft-1');
  });

  it('lists planned sessions newest first, and hides the list once this plan is saved', () => {
    const older = plannedDraft({ id: 'sess-planned-7', title: 'Session 1 — Fog on the Quay' });
    const played = plannedDraft({ id: 'sess-done-1', title: 'Session 0 — The Drowned Bell', status: 'completed' });
    const newer = plannedDraft();
    const campaign = makeCampaign({ sessionLogs: [older, played, newer] });

    render(
      <SessionPrepWizard
        campaign={campaign}
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const resumeButtons = screen.getAllByRole('button', { name: /^Keep prepping / });
    expect(resumeButtons.map(b => b.getAttribute('aria-label'))).toEqual([
      'Keep prepping Session 1 — Harbor Ambush',
      'Keep prepping Session 1 — Fog on the Quay',
    ]);

    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    expect(h.createSessionLog).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole('button', { name: /^Keep prepping / })).toHaveLength(0);
  });

  it('restores saved draft selections when the GM resumes a planned session and passes them to generateStrongStart', async () => {
    const campaign = makeCampaign({ sessionLogs: [plannedDraft()] });
    const onComplete = vi.fn();

    render(
      <SessionPrepWizard
        campaign={campaign}
        onComplete={onComplete}
        onClose={vi.fn()}
      />
    );

    // The GM asks for it by name; a plain line then says which session this is.
    fireEvent.click(screen.getByRole('button', { name: /Keep prepping.*Harbor Ambush/i }));
    expect(screen.getByText('Prepping “Session 1 — Harbor Ambush”.')).toBeTruthy();

    // Adventure and lazy prep mode are restored from the planned draft
    expect(screen.getByRole('button', { name: /The Sunken Ledger/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Lazy prep/i }).getAttribute('aria-pressed')).toBe('true');

    // Step 2 (Strong Start): restored opening text is displayed and drafting uses restored selections
    gotoStep(/^Strong Start/i);
    const strongStartInput = screen.getByRole('textbox', { name: STRONG_START_FIELD }) as HTMLTextAreaElement;
    expect(strongStartInput.value).toBe('A lantern swings from the iron crane.');

    fireEvent.click(screen.getByRole('button', { name: /^Drop into action$/i }));
    await waitFor(() => expect(h.generateStrongStart).toHaveBeenCalledTimes(1));
    const [strongStartInputArg] = h.generateStrongStart.mock.calls[0];
    expect(strongStartInputArg.style).toBe('action');
    expect(strongStartInputArg.campaignContext).toContain('Adventure: The Sunken Ledger');
    expect(strongStartInputArg.campaignContext).toContain('Lanterns on the Breakwater');
    expect(strongStartInputArg.campaignContext).not.toContain('Vault Beneath the Chapel');
    expect(strongStartInputArg.campaignContext).toContain('The Forged Charter');
    expect(strongStartInputArg.campaignContext).not.toContain('Bell in the Fog');
    expect(strongStartInputArg.campaignContext).toContain('Captain Vane');
    expect(strongStartInputArg.campaignContext).toContain('Sister Mirel');
    expect(strongStartInputArg.campaignContext).toContain('Old Lighthouse');
    expect(strongStartInputArg.campaignContext).not.toContain('Undercroft');

    // Step 3 (Beats): restored beat is present
    gotoStep(/^Beats/i);
    expect(screen.getByDisplayValue('Intercept the courier')).toBeTruthy();

    // Step 5 (Go Live): restored title and prep notes are present, and Go Live updates existing draft in place
    gotoStep(/^Go Live/i);
    expect(screen.getByDisplayValue('Session 1 — Harbor Ambush')).toBeTruthy();
    expect(screen.getByDisplayValue('Watch the tide clock.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Go Live$/i }));
    expect(h.createSessionLog).not.toHaveBeenCalled();
    expect(h.updateSessionLog).toHaveBeenCalledWith(
      'sess-planned-42',
      expect.objectContaining({
        title: 'Session 1 — Harbor Ambush',
        adventureId: 'adv-1',
        plannedSceneIds: ['sc-1'],
        plannedNpcIds: expect.arrayContaining(['npc-1', 'npc-2']),
        plannedLocationIds: ['loc-1'],
        relatedPlotIds: ['plot-1'],
      })
    );
    expect(h.goLive).toHaveBeenCalledWith('sess-planned-42');
    expect(onComplete).toHaveBeenCalledWith('sess-planned-42');
  });

  it('Save draft and Go Live on a resumed session change only what the wizard sets', () => {
    const campaign = makeCampaign({
      sessionLogs: [
        plannedDraft({
          runningNotes: 'The ferryman owes the party a favour.',
          structuredNotes: [
            { id: 'entry-1', timestamp: '2026-11-02T19:05:00.000Z', content: 'The harbor captain was bribed.', taggedEntityIds: ['npc-1'], isImportant: true },
          ],
          encounterLog: [{ id: 'enc-1', round: 1, turnIndex: 0, combatants: [] }],
          recap: 'The party slipped past the harbor watch.',
          notableEvents: 'The lighthouse lamp went dark.',
          looseEnds: 'Who paid the ferryman?',
          sessionDate: '2026-11-02T00:00:00.000Z',
        }),
      ],
    });
    const onSaveDraft = vi.fn();

    render(
      <SessionPrepWizard
        campaign={campaign}
        draftSessionId="sess-planned-42"
        onComplete={vi.fn()}
        onClose={vi.fn()}
        onSaveDraft={onSaveDraft}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    gotoStep(/^Go Live/i);
    fireEvent.click(screen.getByRole('button', { name: /^Go Live$/i }));

    expect(h.createSessionLog).not.toHaveBeenCalled();
    expect(h.updateSessionLog).toHaveBeenCalledTimes(2);
    for (const [id, payload] of h.updateSessionLog.mock.calls as Array<[string, Record<string, unknown>]>) {
      expect(id).toBe('sess-planned-42');
      for (const key of Object.keys(payload)) expect(WIZARD_OWNED_KEYS).toContain(key);
      for (const key of SESSION_NOTE_KEYS) expect(key in payload).toBe(false);
    }
    expect(onSaveDraft).toHaveBeenCalledWith('sess-planned-42');
    expect(h.goLive).toHaveBeenCalledWith('sess-planned-42');
  });

  it('leaves a resumed session’s beats alone when Lazy prep is turned off', () => {
    const campaign = makeCampaign({ sessionLogs: [plannedDraft()] });

    render(
      <SessionPrepWizard
        campaign={campaign}
        draftSessionId="sess-planned-42"
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const lazyToggle = screen.getByRole('button', { name: /Lazy prep/i });
    expect(lazyToggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(lazyToggle);
    expect(lazyToggle.getAttribute('aria-pressed')).toBe('false');

    gotoStep(/^Go Live/i);
    fireEvent.click(screen.getByRole('button', { name: /^Go Live$/i }));

    expect(h.updateSessionLog).toHaveBeenCalledTimes(1);
    const [, payload] = h.updateSessionLog.mock.calls[0] as [string, Record<string, unknown>];
    expect('beats' in payload).toBe(false);
  });

  it('a plan saved in this sitting follows Lazy prep on Go Live, as it would without Save draft', () => {
    render(
      <SessionPrepWizard
        campaign={makeCampaign()}
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lazy prep/i }));
    gotoStep(/^Strong Start/i);
    fireEvent.change(screen.getByRole('textbox', { name: STRONG_START_FIELD }), { target: { value: 'The ford runs red.' } });
    gotoStep(/^Beats/i);
    fireEvent.change(screen.getByRole('textbox', { name: /add a beat/i }), { target: { value: 'Ambush at the ford' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add beat$/i }));

    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    const saved = h.createSessionLog.mock.calls[0][0] as Omit<SessionLog, 'id'>;
    expect(saved.beats.map(b => b.title)).toEqual(['Ambush at the ford']);

    gotoStep(/^Adventure/i);
    fireEvent.click(screen.getByRole('button', { name: /Lazy prep/i }));
    gotoStep(/^Go Live/i);
    fireEvent.click(screen.getByRole('button', { name: /^Go Live$/i }));

    expect(h.updateSessionLog).toHaveBeenCalledTimes(1);
    const [id, payload] = h.updateSessionLog.mock.calls[0] as [string, Partial<SessionLog>];
    expect(id).toBe('sess-draft-1');
    // Neither the strong start nor the beats ship with Lazy prep off.
    expect(payload.beats).toEqual([]);
    expect(payload.prepNotes ?? '').not.toContain('The ford runs red.');
  });

  it('names a planned session that has no title, and still opens', () => {
    const untitled = { ...plannedDraft(), title: undefined } as unknown as SessionLog;

    render(
      <SessionPrepWizard
        campaign={makeCampaign({ sessionLogs: [untitled] })}
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Keep prepping Untitled session' }));
    expect(screen.getByText('Prepping “Untitled session”.')).toBeTruthy();
  });

  it('keeps each resumed beat’s tick on Go Live', () => {
    const campaign = makeCampaign({
      sessionLogs: [
        plannedDraft({
          beats: [
            { id: 'beat-1', title: 'Intercept the courier', isCompleted: true, notes: 'At the stone pier' },
            { id: 'beat-2', title: 'Search the lighthouse', isCompleted: false },
          ],
        }),
      ],
    });

    render(
      <SessionPrepWizard
        campaign={campaign}
        draftSessionId="sess-planned-42"
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    gotoStep(/^Go Live/i);
    fireEvent.click(screen.getByRole('button', { name: /^Go Live$/i }));

    const [, payload] = h.updateSessionLog.mock.calls[0] as [string, Partial<SessionLog>];
    expect(payload.beats).toEqual([
      { id: 'beat-1', title: 'Intercept the courier', isCompleted: true, notes: 'At the stone pier' },
      { id: 'beat-2', title: 'Search the lighthouse', isCompleted: false },
    ]);
  });

  it('shows Cancel while a strong start drafts; Cancel stops it and nothing lands', async () => {
    const d = deferred<string>();
    h.generateStrongStart.mockReturnValueOnce(d.promise);

    render(
      <SessionPrepWizard
        campaign={makeCampaign()}
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lazy prep/i }));
    gotoStep(/^Strong Start/i);
    const actionChip = () => screen.getByRole('button', { name: /^Drop into action$/i }) as HTMLButtonElement;
    fireEvent.click(actionChip());

    expect(h.generateStrongStart).toHaveBeenCalledTimes(1);
    const signal = h.generateStrongStart.mock.calls[0][2] as AbortSignal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(actionChip().disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/ }));
    expect(signal.aborted).toBe(true);
    expect(actionChip().disabled).toBe(false);
    expect(screen.queryByRole('button', { name: /^Cancel$/ })).toBeNull();

    await act(async () => { d.resolve('Late text'); });
    expect((screen.getByRole('textbox', { name: STRONG_START_FIELD }) as HTMLTextAreaElement).value).toBe('');
  });

  it('closing the wizard aborts a draft in flight', () => {
    const d = deferred<string>();
    h.generateStrongStart.mockReturnValueOnce(d.promise);

    const { unmount } = render(
      <SessionPrepWizard
        campaign={makeCampaign()}
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Lazy prep/i }));
    gotoStep(/^Strong Start/i);
    fireEvent.click(screen.getByRole('button', { name: /^Drop into action$/i }));
    expect(h.generateStrongStart).toHaveBeenCalledTimes(1);

    unmount();
    expect((h.generateStrongStart.mock.calls[0][2] as AbortSignal | undefined)?.aborted).toBe(true);
  });

  it('ignores late strong-start generation results after switching to another campaign', async () => {
    let resolveFirstDraft: ((text: string) => void) | null = null;
    h.generateStrongStart.mockImplementationOnce(
      () =>
        new Promise<string>(resolve => {
          resolveFirstDraft = resolve;
        })
    );

    const campaignA = makeCampaign({ id: 'camp-A', title: 'Campaign A' });
    const campaignB = makeCampaign({
      id: 'camp-B',
      title: 'Campaign B',
      sessionLogs: [
        {
          id: 'sess-b-1',
          title: 'Session B1',
          status: 'planned',
          sessionDate: '2026-04-02T00:00:00.000Z',
          plannedSceneIds: [],
          prepNotes: `${STRONG_START_OPEN}\nCampaign B Opening\n${STRONG_START_CLOSE}`,
          runningNotes: '',
          structuredNotes: [],
          relatedPlotIds: [],
          encounterLog: [],
          beats: [{ id: 'b-1', title: 'Beat B', isCompleted: false }],
          recap: '',
          notableEvents: '',
          looseEnds: '',
        },
      ],
    });

    const { rerender } = render(
      <SessionPrepWizard
        campaign={campaignA}
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    // Enable lazy prep on Campaign A and start drafting a strong start
    fireEvent.click(screen.getByRole('button', { name: /Lazy prep/i }));
    gotoStep(/^Strong Start/i);
    fireEvent.click(screen.getByRole('button', { name: /^Drop into action$/i }));
    expect(h.generateStrongStart).toHaveBeenCalledTimes(1);

    // Switch active campaign to Campaign B (resuming its planned session) before Campaign A's promise resolves
    rerender(
      <SessionPrepWizard
        campaign={campaignB}
        draftSessionId="sess-b-1"
        onComplete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    // Campaign A's draft request is aborted, not merely hidden
    expect((h.generateStrongStart.mock.calls[0][2] as AbortSignal | undefined)?.aborted).toBe(true);

    // Navigate to Strong Start on Campaign B and verify Campaign B's opening is shown
    gotoStep(/^Strong Start/i);
    expect(
      (screen.getByRole('textbox', { name: STRONG_START_FIELD }) as HTMLTextAreaElement).value
    ).toBe('Campaign B Opening');

    // Resolve the stale Campaign A generation; it must not overwrite Campaign B's opening
    resolveFirstDraft?.('Stale Campaign A Opening');
    await Promise.resolve();

    expect(
      (screen.getByRole('textbox', { name: STRONG_START_FIELD }) as HTMLTextAreaElement).value
    ).toBe('Campaign B Opening');
  });

  it.each([true, false])('preserves manual opening edits made during a request (lazy=%s)', async lazy => {
    const result = deferred<string>();
    h.generateStrongStart.mockReturnValueOnce(result.promise);
    const draft = plannedDraft({ beats: lazy ? plannedDraft().beats : [] });
    render(
      <SessionPrepWizard campaign={makeCampaign({ sessionLogs: [draft] })} draftSessionId={draft.id} onComplete={vi.fn()} onClose={vi.fn()} />
    );
    gotoStep(lazy ? /^Strong Start/i : /^Go Live/i);
    const field = () => screen.getByRole('textbox', {
      name: lazy ? STRONG_START_FIELD : /Read this to open the session/i,
    }) as HTMLTextAreaElement;
    const draftButton = () => screen.getByRole('button', { name: /^Drop into action$/i }) as HTMLButtonElement;
    fireEvent.click(draftButton());
    fireEvent.change(field(), { target: { value: 'My deliberate opening, written while the draft was pending.' } });
    expect((h.generateStrongStart.mock.calls[0][2] as AbortSignal).aborted).toBe(true);
    expect(draftButton().disabled).toBe(false);
    await act(async () => { result.resolve('AI replacement after the manual edit.'); });
    expect(field().value).toBe('My deliberate opening, written while the draft was pending.');
  });

  it('clears an unadded beat when explicitly resuming another plan, once the GM agrees', async () => {
    render(<SessionPrepWizard campaign={makeCampaign({ sessionLogs: [plannedDraft()] })} onComplete={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Lazy prep/i }));
    gotoStep(/^Beats/i);
    fireEvent.change(screen.getByRole('textbox', { name: /Add a beat/i }), { target: { value: 'Beat intended only for the abandoned fresh plan' } });
    gotoStep(/^Adventure/i);
    fireEvent.click(screen.getByRole('button', { name: /Keep prepping.*Harbor Ambush/i }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Discard' })); });
    gotoStep(/^Beats/i);
    expect((screen.getByRole('textbox', { name: /Add a beat/i }) as HTMLInputElement).value).toBe('');
  });
});
