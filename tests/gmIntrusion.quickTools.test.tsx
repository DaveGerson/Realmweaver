// @vitest-environment jsdom
/**
 * SPEC — components/views/session/QuickToolsPanel.tsx + GmIntrusionCard.tsx
 * (§4.2 of the lazy-dm-lens research report; Monte Cook / Cypher System)
 *
 * GM Intrusion sits next to the Callback Machine's "Complicate This" button
 * in Quick Tools. Same zero-prompt, one-request, in-flight-latched idiom —
 * see `tests/callbackMachine.quickTools.test.tsx` for the sibling spec this
 * one deliberately mirrors — but with the one behavioral difference that is
 * the whole point of the feature: GM Intrusion has no material precondition,
 * so it never shows an "empty" state and never refuses to run, even against
 * a campaign so bare that the Callback Machine's own sampler would return
 * nothing to spend.
 *
 * 1. **A second button, always there, nothing to type.** GM Intrusion sits
 *    alongside Complicate This and DM Coach. Pressing it is the whole
 *    interaction.
 * 2. **Pressing it asks the facade for one intrusion**, passing the panel's
 *    own mock-mode flag, a coach-variant campaign context, and a derived
 *    scene-on-stage line — never a DM-typed prompt.
 * 3. **One press is one request** — the button disables while in flight, and
 *    an impatient double-press produces exactly one call and one card.
 * 4. **The result card offers Use It and Another**, mirroring the Callback
 *    card's own actions.
 * 5. **Use It logs a `coach-used` entry, once**, only confirms when the write
 *    actually landed, and says so when it did not.
 * 6. **A failed generation shows an alert and writes nothing**, and the last
 *    intrusion stays.
 * 7. **It never shows an "empty" state and never refuses to run** — the one
 *    behavioral difference from Callback — even against a campaign bare
 *    enough that Callback's own sampler would return nothing.
 * 8. Slate/amber only — no indigo anywhere in the flow.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { Campaign, SessionLog, Scene, Adventure } from '../types/index';
import { ToastProvider } from '../hooks/useToast';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';

const h = vi.hoisted(() => ({
  generateCallbackComplication: vi.fn(),
  generateGmIntrusion: vi.fn(),
  buildCampaignContext: vi.fn((_options: Record<string, unknown>) => 'COACH-CONTEXT'),
  addAutoEvent: vi.fn((_type: string, _content: string) => true),
  recordPartyLearned: vi.fn(() => true),
  getActiveCampaign: vi.fn(),
  addDiceRollToSession: vi.fn(),
  createNpc: vi.fn(),
  updateNpc: vi.fn(),
  updateScene: vi.fn(),
  createSecret: vi.fn(),
  updateSecret: vi.fn(),
  deleteSecret: vi.fn(),
  updateSessionLog: vi.fn(),
  addSessionRunnerNote: vi.fn(),
  getState: vi.fn(() => ({ campaigns: [], activeCampaignId: null })),
  subscribe: vi.fn(() => () => {}),
}));

vi.mock('@/services/aiService', () => ({
  generateCallbackComplication: h.generateCallbackComplication,
  generateGmIntrusion: h.generateGmIntrusion,
  generateExtras: vi.fn(async () => []),
  generateNpc: vi.fn(),
  generateEnhancedText: vi.fn(),
}));

vi.mock('@/services/contextBuilder', () => ({ buildCampaignContext: h.buildCampaignContext }));

vi.mock('@/services/campaignService', () => ({
  campaignService: {
    inDocument: <T,>(_id: string, write: () => T): T => write(),
    addAutoEvent: h.addAutoEvent,
    recordPartyLearned: h.recordPartyLearned,
    getActiveCampaign: h.getActiveCampaign,
    addDiceRollToSession: h.addDiceRollToSession,
    addSessionRunnerNote: h.addSessionRunnerNote,
    createNpc: h.createNpc,
    updateNpc: h.updateNpc,
    updateScene: h.updateScene,
    createSecret: h.createSecret,
    updateSecret: h.updateSecret,
    deleteSecret: h.deleteSecret,
    updateSessionLog: h.updateSessionLog,
    getState: h.getState,
    subscribe: h.subscribe,
  },
}));

const { QuickToolsPanel } = await import('../components/views/session/QuickToolsPanel');

// --- fixtures -------------------------------------------------------------

const INTRUSION = 'A side door bangs open and a stranger stumbles in, already mid-sentence.';

function session(over: Partial<SessionLog> & { id: string }): SessionLog {
  return {
    title: `Session ${over.id}`,
    status: 'completed',
    sessionDate: '2026-01-01',
    plannedSceneIds: [],
    prepNotes: '',
    relatedPlotIds: [],
    runningNotes: '',
    structuredNotes: [],
    encounterLog: [],
    recap: '',
    notableEvents: '',
    looseEnds: '',
    ...over,
  } as SessionLog;
}

function scene(over: Record<string, unknown>): Scene {
  return {
    type: 'social',
    status: 'planned',
    readAloudText: '',
    gmNotes: '',
    skillChecks: [],
    rewards: '',
    npcIds: [],
    ...over,
  } as unknown as Scene;
}

const LIVE_SCENE = scene({
  id: 'scene-live',
  title: 'The Ashen Gate Tollhouse',
  status: 'in-progress',
  npcIds: ['npc-here'],
  locationId: 'loc-hall',
});

const ADVENTURE = {
  id: 'adv-1',
  title: 'Salt & Ruin',
  hook: '',
  theme: '',
  level: 1,
  scenes: [LIVE_SCENE],
} as unknown as Adventure;

/** Someone met last time and not on stage: something for Complicate This to spend. */
const DORMANT_LOGS = [
  session({
    id: 's1',
    structuredNotes: [{
      id: 'n1', timestamp: '2026-01-01T20:00:00.000Z', content: 'Serah bargained.', type: 'npc-appearance',
      taggedEntityIds: ['npc-serah'],
    }],
  }),
  session({ id: 's2', sessionDate: '2026-02-01', status: 'active', plannedSceneIds: ['scene-live'] }),
];

const LIVE_SESSION = session({ id: 's2', sessionDate: '2026-02-01', status: 'active', plannedSceneIds: ['scene-live'] });

function makeCampaign(over: Record<string, unknown> = {}): Campaign {
  return {
    id: 'camp-1',
    title: 'Ashfall',
    setting: 'A dying empire',
    settingType: 'custom',
    npcs: [
      { id: 'npc-serah', name: 'Serah Vane' },
      { id: 'npc-here', name: 'Doryn' },
    ],
    locations: [{ id: 'loc-hall', name: 'The Salt Hall' }],
    factions: [],
    items: [],
    adventures: [ADVENTURE],
    articles: [],
    sessionLogs: [LIVE_SESSION],
    playerCharacters: [],
    plots: [{ id: 'plot-hollow', title: 'The Hollow Crown', description: '', status: 'active', relatedEntityIds: [] }],
    notes: [],
    secrets: [],
    activeSessionId: 's2',
    activeSceneId: 'scene-live',
    ...over,
  } as unknown as Campaign;
}

function renderPanel(over: { campaign?: Campaign; activeScene?: Scene | null; isMockMode?: boolean } = {}) {
  const campaign = over.campaign ?? makeCampaign();
  return render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <QuickToolsPanel
          campaign={campaign}
          sessionLog={LIVE_SESSION}
          activeScene={over.activeScene === undefined ? LIVE_SCENE : over.activeScene}
          activeSceneNpcs={[{ id: 'npc-here', name: 'Doryn' }]}
          plotSessionStatus={{}}
          isMockMode={over.isMockMode ?? true}
          mobileTab="tools"
          canShowCombatTracker
          canShowSecretsTracker
          onOpenCoach={() => {}}
          onOpenCombat={() => {}}
          onCyclePlotStatus={() => {}}
        />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );
}

const intrusionButton = () => screen.getByRole('button', { name: /gm intrusion/i });
const complicateButton = () => screen.getByRole('button', { name: /complicate this/i });
const useItButton = () => screen.getByRole('button', { name: /use it/i });
const anotherButton = () => screen.getByRole('button', { name: /another/i });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.buildCampaignContext.mockReturnValue('COACH-CONTEXT');
  h.addAutoEvent.mockReturnValue(true);
  h.getActiveCampaign.mockReturnValue(makeCampaign());
  h.generateGmIntrusion.mockResolvedValue(INTRUSION);
  h.generateCallbackComplication.mockResolvedValue('A callback complication.');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// --- 0. an answer moves no tool, and can be closed ---------------------------

const isBefore = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('a twist opens under both twist tools, which come after every other tool', () => {
  const buttonsAbove = (part: Element) => screen.getAllByRole('button').filter(button => isBefore(button, part));
  const tools = () => {
    const names = screen.getAllByRole('button').map(button => button.textContent);
    return names.slice(0, names.indexOf('Browse dormant material'));
  };

  it('lists the two of them last', () => {
    renderPanel();
    expect(tools().slice(-3)).toEqual(['Leads & Lore', 'Complicate This', 'GM Intrusion']);
  });

  it.each([
    ['Complicate This', complicateButton, h.generateCallbackComplication, 'Close this complication'],
    ['GM Intrusion', intrusionButton, h.generateGmIntrusion, 'Close this intrusion'],
  ] as const)('%s: its wait, its answer and its failure', async (name, button, generate, close) => {
    renderPanel({ campaign: makeCampaign({ sessionLogs: DORMANT_LOGS }) });
    const before = tools();
    const first = deferred<string>();
    generate.mockReturnValueOnce(first.promise);
    fireEvent.click(button());
    expect(buttonsAbove(screen.getByRole('group', { name })).map(one => one.textContent)).toEqual(before);
    await act(async () => { first.resolve(INTRUSION); });
    expect(buttonsAbove(screen.getByRole('button', { name: close })).map(one => one.textContent)).toEqual(before);

    generate.mockRejectedValueOnce(new Error('504 gateway timeout'));
    fireEvent.click(button());
    expect(buttonsAbove(await screen.findByRole('alert')).map(one => one.textContent)).toEqual(before);
  });

  it('puts the tool pressed last on top when both have answered', async () => {
    renderPanel({ campaign: makeCampaign({ sessionLogs: DORMANT_LOGS }) });
    fireEvent.click(complicateButton());
    const complication = await screen.findByText('A callback complication.');
    fireEvent.click(intrusionButton());
    expect(isBefore(screen.getByRole('group', { name: 'GM Intrusion' }), complication)).toBe(true);
    const intrusion = await screen.findByText(INTRUSION);
    expect(isBefore(intrusion, complication)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Another complication' }));
    expect(isBefore(await screen.findByText('A callback complication.'), screen.getByText(INTRUSION))).toBe(true);
  });
});

describe('a twist card can be closed', () => {
  it.each([
    ['complication', complicateButton, 'A callback complication.', INTRUSION],
    ['intrusion', intrusionButton, INTRUSION, 'A callback complication.'],
  ] as const)('the %s goes, the other stays, and its tool has the focus', async (kind, button, words, otherWords) => {
    renderPanel({ campaign: makeCampaign({ sessionLogs: DORMANT_LOGS }) });
    fireEvent.click(complicateButton());
    fireEvent.click(intrusionButton());
    await screen.findByText(words);
    await screen.findByText(otherWords);
    fireEvent.click(screen.getByRole('button', { name: `Use it — this ${kind}` }));
    expect(h.addAutoEvent).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: `Close this ${kind}` }));
    expect(screen.queryByText(words)).toBeNull();
    expect(screen.getByText(otherWords)).toBeTruthy();
    expect(document.activeElement).toBe(button());
    // The line in the running log is left alone.
    expect(h.addAutoEvent).toHaveBeenCalledTimes(1);
    expect(h.updateSessionLog).not.toHaveBeenCalled();
  });

  it('an Enter held down on Close is not read as a new press of the tool', async () => {
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    const close = screen.getByRole('button', { name: 'Close this intrusion' });
    close.focus();
    // False: the browser presses nothing for this key until it is let go.
    expect(fireEvent.keyDown(close, { key: 'Enter' })).toBe(false);
    expect(document.activeElement).toBe(close);
    fireEvent.keyUp(close, { key: 'Enter' });
    expect(screen.queryByText(INTRUSION)).toBeNull();
    expect(document.activeElement).toBe(intrusionButton());
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(1);
  });
});

describe('a tool that opens in the column opens under its own button', () => {
  it('Leads & Lore', () => {
    renderPanel();
    const leads = screen.getByRole('button', { name: /leads & lore/i });
    const before = screen.getAllByRole('button');
    fireEvent.click(leads);
    const opened = screen.getAllByRole('button').filter(button => !before.includes(button));
    expect(opened.length).toBeGreaterThan(0);
    for (const button of opened) expect(isBefore(leads, button) && isBefore(button, complicateButton())).toBe(true);
  });
});

// --- 1. a second button, zero prompt ---------------------------------------

describe('a second button next to Complicate This, nothing to type', () => {
  it('sits alongside Complicate This and DM Coach', () => {
    renderPanel();
    expect(intrusionButton()).toBeTruthy();
    expect(complicateButton()).toBeTruthy();
    expect(screen.getByRole('button', { name: /dm coach/i })).toBeTruthy();
  });

  it('never asks the DM to write anything, before or after generating', async () => {
    renderPanel();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

// --- 2. what the press does --------------------------------------------------

describe('pressing it asks the facade for one intrusion', () => {
  it('passes the mock-mode flag first, a coach-variant context, and a derived scene line', async () => {
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);

    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(1);
    const [isMockMode, campaignContext, sceneSummary] = h.generateGmIntrusion.mock.calls[0];
    expect(isMockMode).toBe(true);
    expect(campaignContext).toBe('COACH-CONTEXT');
    expect(sceneSummary).toContain('The Ashen Gate Tollhouse');

    const options = h.buildCampaignContext.mock.calls[0][0] as Record<string, unknown>;
    expect(options.variant).toBe('coach');
  });

  it('still works with no scene on stage', async () => {
    renderPanel({ activeScene: null });
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(1);
  });
});

// --- 3. one press, one request -----------------------------------------------

describe('one press is one request', () => {
  it('disables the button while in flight and ignores a second press', async () => {
    const gate = deferred<string>();
    h.generateGmIntrusion.mockReturnValue(gate.promise);
    renderPanel();

    fireEvent.click(intrusionButton());
    await waitFor(() => expect((intrusionButton() as HTMLButtonElement).disabled).toBe(true));

    fireEvent.click(intrusionButton());
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(1);

    gate.resolve(INTRUSION);
    await screen.findByText(INTRUSION);
    expect((intrusionButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it('renders one card, not two, after an impatient double press', async () => {
    renderPanel();
    fireEvent.click(intrusionButton());
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    expect(screen.getAllByText(INTRUSION)).toHaveLength(1);
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(1);
  });
});

// --- 4. Use It and Another ----------------------------------------------------

describe('the result card offers Use It and Another', () => {
  it('logs a coach-used entry naming the intrusion, once', async () => {
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);

    fireEvent.click(useItButton());
    await waitFor(() => expect(h.addAutoEvent).toHaveBeenCalledTimes(1));
    expect(h.addAutoEvent.mock.calls[0][0]).toBe('coach-used');
    expect(String(h.addAutoEvent.mock.calls[0][1])).toContain(INTRUSION);
    expect(await screen.findByText(/logged/i)).toBeTruthy();

    fireEvent.click(useItButton());
    expect(h.addAutoEvent).toHaveBeenCalledTimes(1);
  });

  it('says so when no session was live to take it, and can be used again', async () => {
    h.addAutoEvent.mockReturnValueOnce(false);
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    fireEvent.click(useItButton());
    expect(await screen.findByText(/couldn't add this intrusion/i)).toBeTruthy();
    expect(screen.queryByText(/logged/i)).toBeNull();

    fireEvent.click(useItButton());
    expect(await screen.findByText(/logged/i)).toBeTruthy();
  });

  it('Another resamples and shows a fresh intrusion', async () => {
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);

    h.generateGmIntrusion.mockResolvedValue('A second, entirely different twist.');
    fireEvent.click(anotherButton());

    await screen.findByText('A second, entirely different twist.');
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(INTRUSION)).toBeNull();
  });
});

// --- 4b. Cancel ----------------------------------------------------------------

describe('Cancel gives up on a slow intrusion', () => {
  const cancelButton = () =>
    within(screen.getByRole('group', { name: 'GM Intrusion' })).getByRole('button', { name: 'Cancel' });

  it('stops the call, drops a late answer and leaves the tool ready', async () => {
    const slow = deferred<string>();
    h.generateGmIntrusion.mockReturnValueOnce(slow.promise);
    renderPanel();
    fireEvent.click(intrusionButton());
    const signal = h.generateGmIntrusion.mock.calls[0][4] as AbortSignal;
    expect(signal.aborted).toBe(false);

    fireEvent.click(cancelButton());
    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: /^cancel/i })).toBeNull();
    expect((intrusionButton() as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(intrusionButton());

    // The next press runs at once, and the cancelled answer never lands over it.
    const next = deferred<string>();
    h.generateGmIntrusion.mockReturnValueOnce(next.promise);
    fireEvent.click(intrusionButton());
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(2);
    await act(async () => slow.resolve('A twist nobody waited for.'));
    expect(screen.queryByText('A twist nobody waited for.')).toBeNull();
    fireEvent.click(intrusionButton());
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(2);
    await act(async () => next.resolve(INTRUSION));
    expect(screen.getByText(INTRUSION)).toBeTruthy();
    expect(h.addAutoEvent).not.toHaveBeenCalled();
  });

  it('brings back the intrusion Another was replacing, still marked as logged', async () => {
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    fireEvent.click(useItButton());
    await screen.findByText(/logged/i);

    const slow = deferred<string>();
    h.generateGmIntrusion.mockReturnValueOnce(slow.promise);
    fireEvent.click(anotherButton());
    expect(screen.queryByText(INTRUSION)).toBeNull();
    fireEvent.click(cancelButton());

    expect(screen.getByText(INTRUSION)).toBeTruthy();
    expect(screen.getByText(/logged/i)).toBeTruthy();
    await act(async () => slow.reject(new Error('aborted')));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(h.addAutoEvent).toHaveBeenCalledTimes(1);
  });

  it('takes two presses in one tick as one request', async () => {
    renderPanel();
    const button = intrusionButton();
    await act(async () => {
      button.click();
      button.click();
    });
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(1);
  });

  it('does not bring an old error back', async () => {
    h.generateGmIntrusion.mockRejectedValueOnce(new Error('504 gateway timeout'));
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByRole('alert');

    h.generateGmIntrusion.mockReturnValueOnce(deferred<string>().promise);
    fireEvent.click(intrusionButton());
    fireEvent.click(cancelButton());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

// --- 5. failure ----------------------------------------------------------------

describe('a failed generation says so and changes nothing', () => {
  it('shows an alert and writes nothing to the store', async () => {
    h.generateGmIntrusion.mockRejectedValue(new Error('504 gateway timeout'));
    renderPanel();

    fireEvent.click(intrusionButton());
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(h.addAutoEvent).not.toHaveBeenCalled();
  });

  it('keeps the last intrusion, with its Use It, when Another fails', async () => {
    renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    h.generateGmIntrusion.mockRejectedValueOnce(new Error('504 gateway timeout'));
    fireEvent.click(anotherButton());
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(INTRUSION)).toBeTruthy();
    fireEvent.click(useItButton());
    expect(await screen.findByText(/logged/i)).toBeTruthy();
  });

  it('leaves the button usable for a second try', async () => {
    h.generateGmIntrusion.mockRejectedValueOnce(new Error('504 gateway timeout'));
    renderPanel();

    fireEvent.click(intrusionButton());
    await screen.findByRole('alert');
    await waitFor(() => expect((intrusionButton() as HTMLButtonElement).disabled).toBe(false));

    h.generateGmIntrusion.mockResolvedValue(INTRUSION);
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
  });
});

// --- 6 & 7. zero-precondition — the one difference from Callback --------------

describe('never an "empty" state — the one behavioral difference from Callback', () => {
  const bare = () =>
    makeCampaign({
      npcs: [],
      plots: [],
      secrets: [],
      adventures: [],
      sessionLogs: [LIVE_SESSION],
      activeSceneId: undefined,
    });

  it('still generates and completes against a campaign with nothing dormant to spend', async () => {
    renderPanel({ campaign: bare(), activeScene: null });
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    expect(h.generateGmIntrusion).toHaveBeenCalledTimes(1);
  });

  it('never shows Callback-style empty-state copy for GM Intrusion', async () => {
    renderPanel({ campaign: bare(), activeScene: null });
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    expect(screen.queryByText(/nothing dormant/i)).toBeNull();
  });

  it('the same bare campaign would leave Callback with nothing to spend, unlike GM Intrusion', async () => {
    renderPanel({ campaign: bare(), activeScene: null });
    fireEvent.click(complicateButton());
    const message = await screen.findByRole('status');
    expect(message.textContent).toMatch(/nothing dormant/i);
    expect(h.generateCallbackComplication).not.toHaveBeenCalled();
  });
});

// --- 8. on-theme -----------------------------------------------------------------

describe('slate and amber only', () => {
  it('uses no indigo anywhere in the flow', async () => {
    const { container } = renderPanel();
    fireEvent.click(intrusionButton());
    await screen.findByText(INTRUSION);
    fireEvent.click(useItButton());
    await waitFor(() => expect(h.addAutoEvent).toHaveBeenCalledTimes(1));
    expect(container.innerHTML).not.toMatch(/indigo/);
  });
});
