// @vitest-environment jsdom
/**
 * SPEC — components/views/session/DormantShelf.tsx (§4.7 of the lazy-dm-lens
 * research report; Monte Cook: "prep what excites you, discard freely" —
 * unused prep is inventory, not a failure)
 *
 * The Callback Machine's own sampler (`QuickToolsPanel.tsx`'s "Complicate
 * This") is random. Browse the Shelf is the same inventory
 * (`utils/dormantMaterial.ts`'s `collectDormantCandidates`, read-only here),
 * made choosable.
 *
 * 1. **Collapsed by default**, so it costs nothing to a DM who never opens
 *    it — no bucket, no "Spend this" button, no result card in the DOM.
 * 2. **Expanding it lists every non-empty bucket** the campaign actually has
 *    dormant material in, grouped and labelled.
 * 3. **"Spend this" calls the exact same `generateCallbackComplication`
 *    facade** the Callback Machine uses, with a material array containing
 *    exactly the one clicked piece — bypassing the random sampler entirely.
 * 4. **One press is one request** — one line says it is working, and a second
 *    click on any "Spend this" button in that window is a no-op.
 * 5. **The result card offers Use It**, which logs a `coach-used` entry once,
 *    only confirms when the write actually landed, and says so when it did
 *    not. A lead spent and used can then be recorded as learned.
 * 6. **A failed generation shows an alert and writes nothing**, and the last
 *    complication stays.
 * 7. **The answer, or the alert, opens in the row that was spent**, and stays
 *    on screen when that row leaves the shelf.
 * 8. **People no session has used stand last**, five first, and are never
 *    drawn at random (`tests/dormantMaterial.sampler.test.ts`).
 * 9. **An empty shelf says so, once expanded**, rather than showing nothing
 *    or erroring.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { Campaign, Scene } from '../types/index';
import { ToastProvider } from '../hooks/useToast';

const h = vi.hoisted(() => ({
  generateCallbackComplication: vi.fn(),
  buildCampaignContext: vi.fn((_options: Record<string, unknown>) => 'COACH-CONTEXT'),
  addAutoEvent: vi.fn((_type: string, _content: string) => true),
  recordPartyLearned: vi.fn((_leadId: string, _sessionId: string) => true),
  getActiveCampaign: vi.fn(),
}));

vi.mock('@/services/aiService', () => ({
  generateCallbackComplication: h.generateCallbackComplication,
}));

vi.mock('@/services/contextBuilder', () => ({ buildCampaignContext: h.buildCampaignContext }));

vi.mock('@/services/campaignService', () => ({
  campaignService: {
    inDocument: (_id: string, write: () => unknown) => write(),
    addAutoEvent: h.addAutoEvent,
    recordPartyLearned: h.recordPartyLearned,
    getActiveCampaign: h.getActiveCampaign,
  },
}));

const { DormantShelf } = await import('../components/views/session/DormantShelf');

// --- fixtures ---------------------------------------------------------------
// Mirrors tests/callbackMachine.quickTools.test.tsx's fixture: one dormant
// entry in every bucket (offstage npc, unrevealed linked secret, stalled
// plot, unused planned scene) so every group can be exercised.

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
const COLD_SCENE = scene({ id: 'scene-cold', title: 'The Cold Cellar' });

const ADVENTURE = {
  id: 'adv-1',
  title: 'Salt & Ruin',
  hook: '',
  theme: '',
  level: 1,
  scenes: [LIVE_SCENE, COLD_SCENE],
};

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
    sessionLogs: [
      {
        id: 's1',
        title: 'Session s1',
        status: 'completed',
        sessionDate: '2026-01-01',
        plannedSceneIds: [],
        prepNotes: '',
        relatedPlotIds: [],
        runningNotes: '',
        structuredNotes: [{ id: 'n1', timestamp: '2026-01-01T20:00:00.000Z', content: 'Serah bargained.', type: 'npc-appearance', taggedEntityIds: ['npc-serah'] }],
        encounterLog: [],
        recap: '',
        notableEvents: '',
        looseEnds: '',
      },
      {
        id: 's2',
        title: 'Session s2',
        status: 'active',
        sessionDate: '2026-02-01',
        plannedSceneIds: ['scene-live'],
        prepNotes: '',
        relatedPlotIds: [],
        runningNotes: '',
        structuredNotes: [],
        encounterLog: [],
        recap: '',
        notableEvents: '',
        looseEnds: '',
      },
    ],
    playerCharacters: [],
    plots: [{ id: 'plot-hollow', title: 'The Hollow Crown', description: '', status: 'active', relatedEntityIds: [] }],
    notes: [],
    secrets: [
      {
        id: 'sec-key',
        title: 'The Ashen Key',
        content: 'The clerk keeps it.',
        category: 'secret',
        isRevealed: false,
        createdAt: '2026-01-01',
        linkedEntityIds: ['npc-here'],
      },
    ],
    activeSessionId: 's2',
    activeSceneId: 'scene-live',
    ...over,
  } as unknown as Campaign;
}

function renderShelf(over: { campaign?: Campaign; activeScene?: Scene | null; isMockMode?: boolean } = {}) {
  const campaign = over.campaign ?? makeCampaign();
  return render(
    <DormantShelf
      campaign={campaign}
      activeScene={over.activeScene === undefined ? LIVE_SCENE : over.activeScene}
      activeSceneNpcs={[{ id: 'npc-here', name: 'Doryn' }]}
      isMockMode={over.isMockMode ?? true}
    />,
    { wrapper: ToastProvider },
  );
}

const toggle = () => screen.getByRole('button', { name: /browse dormant material/i });
const spendButtons = () => screen.getAllByRole('button', { name: /spend this/i });

const COMPLICATION = 'The toll clerk looks up and it is Serah Vane, in a borrowed coat.';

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
  h.recordPartyLearned.mockReturnValue(true);
  h.getActiveCampaign.mockReturnValue(makeCampaign());
  h.generateCallbackComplication.mockResolvedValue(COMPLICATION);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// --- 1. collapsed by default -------------------------------------------------

describe('collapsed by default', () => {
  it('shows the toggle but nothing else until expanded', () => {
    renderShelf();
    expect(toggle()).toBeTruthy();
    expect(screen.queryByRole('button', { name: /spend this/i })).toBeNull();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });
});

// --- 1b. each Spend this names its piece -------------------------------------

describe('each Spend this names its piece', () => {
  it('no two Spend buttons share an accessible name, and each carries the piece label', () => {
    renderShelf();
    fireEvent.click(toggle());
    const names = spendButtons().map(b => b.getAttribute('aria-label'));
    expect(names.length).toBeGreaterThan(1);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^Spend this: .+/);
  });
});

// --- 2. expanding lists every bucket -----------------------------------------

describe('expanding lists every non-empty bucket', () => {
  it('shows offstage cast, unrevealed secrets, stalled threads, and unused scenes', () => {
    renderShelf();
    fireEvent.click(toggle());

    expect(screen.getByText('Offstage cast')).toBeTruthy();
    expect(screen.getByText('Leads not yet learned')).toBeTruthy();
    expect(screen.getByText('Stalled threads')).toBeTruthy();
    expect(screen.getByText('Unused scenes')).toBeTruthy();

    expect(screen.getByText('Serah Vane')).toBeTruthy();
    expect(screen.getByText('The Ashen Key')).toBeTruthy();
    expect(screen.getByText('The Hollow Crown')).toBeTruthy();
    expect(screen.getByText('The Cold Cellar')).toBeTruthy();

    expect(spendButtons().length).toBe(4);
  });

  it('collapses again on a second toggle click', () => {
    renderShelf();
    fireEvent.click(toggle());
    expect(screen.getByText('Serah Vane')).toBeTruthy();
    fireEvent.click(toggle());
    expect(screen.queryByText('Serah Vane')).toBeNull();
  });
});

// --- 3. Spend this calls the exact facade with exactly one piece -------------

describe('Spend this reuses the Callback facade, bypassing the sampler', () => {
  it('calls generateCallbackComplication with a material array of exactly the clicked piece', async () => {
    renderShelf();
    fireEvent.click(toggle());

    const npcRow = screen.getByText('Serah Vane').closest('li') as HTMLElement;
    fireEvent.click(within(npcRow).getByRole('button', { name: /spend this/i }));

    await screen.findByText(COMPLICATION);
    expect(h.generateCallbackComplication).toHaveBeenCalledTimes(1);
    const [request, isMockMode] = h.generateCallbackComplication.mock.calls[0];
    expect(request.material).toHaveLength(1);
    expect(request.material[0]).toMatchObject({ kind: 'npc', id: 'npc-serah', label: 'Serah Vane' });
    expect(isMockMode).toBe(true);
  });

  it('spends the plot bucket just as well as the npc bucket', async () => {
    renderShelf();
    fireEvent.click(toggle());

    const plotRow = screen.getByText('The Hollow Crown').closest('li') as HTMLElement;
    fireEvent.click(within(plotRow).getByRole('button', { name: /spend this/i }));

    await screen.findByText(COMPLICATION);
    const [request] = h.generateCallbackComplication.mock.calls[0];
    expect(request.material).toEqual([expect.objectContaining({ kind: 'plot', id: 'plot-hollow' })]);
  });

  it('builds the campaign context with the coach variant', async () => {
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(spendButtons()[0]);
    await screen.findByText(COMPLICATION);

    const options = h.buildCampaignContext.mock.calls[0][0] as Record<string, unknown>;
    expect(options.variant).toBe('coach');
  });
});

// --- 4. one press, one request ------------------------------------------------

describe('one press is one request', () => {
  it('ignores a second Spend-this click while one is in flight', async () => {
    const gate = deferred<string>();
    h.generateCallbackComplication.mockReturnValue(gate.promise);
    renderShelf();
    fireEvent.click(toggle());

    const buttons = spendButtons();
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    expect(h.generateCallbackComplication).toHaveBeenCalledTimes(1);

    gate.resolve(COMPLICATION);
    await screen.findByText(COMPLICATION);
  });
});

// --- 4b. Cancel ---------------------------------------------------------------

describe('Cancel gives up on a slow piece', () => {
  const cancelButton = () =>
    within(screen.getByRole('group', { name: 'Dormant material' })).getByRole('button', { name: 'Cancel' });

  it('stops the call, drops a late answer and lets the GM spend another piece', async () => {
    const slow = deferred<string>();
    h.generateCallbackComplication.mockReturnValueOnce(slow.promise);
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(spendButtons()[0]);
    const signal = h.generateCallbackComplication.mock.calls[0][2] as AbortSignal;
    expect(signal.aborted).toBe(false);

    fireEvent.click(cancelButton());
    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: /^cancel/i })).toBeNull();
    for (const button of spendButtons()) expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(spendButtons()[0]);

    // The next press runs at once, and the cancelled answer never lands over it.
    const next = deferred<string>();
    h.generateCallbackComplication.mockReturnValueOnce(next.promise);
    fireEvent.click(spendButtons()[1]);
    expect(h.generateCallbackComplication).toHaveBeenCalledTimes(2);
    await act(async () => slow.resolve('A complication nobody waited for.'));
    expect(screen.queryByText('A complication nobody waited for.')).toBeNull();
    fireEvent.click(spendButtons()[0]);
    expect(h.generateCallbackComplication).toHaveBeenCalledTimes(2);
    await act(async () => next.resolve(COMPLICATION));
    expect(screen.getByText(COMPLICATION)).toBeTruthy();
    expect(h.addAutoEvent).not.toHaveBeenCalled();
  });

  it('brings back the complication the new piece was replacing, still marked as logged', async () => {
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(spendButtons()[0]);
    await screen.findByText(COMPLICATION);
    fireEvent.click(screen.getByRole('button', { name: /use it/i }));
    await screen.findByText(/logged/i);

    const slow = deferred<string>();
    h.generateCallbackComplication.mockReturnValueOnce(slow.promise);
    fireEvent.click(spendButtons()[1]);
    expect(screen.queryByText(COMPLICATION)).toBeNull();
    fireEvent.click(cancelButton());

    expect(screen.getByText(COMPLICATION)).toBeTruthy();
    expect(screen.getByText(/logged/i)).toBeTruthy();
    await act(async () => slow.reject(new Error('aborted')));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(h.addAutoEvent).toHaveBeenCalledTimes(1);
  });

  it('takes two presses in one tick as one request', async () => {
    renderShelf();
    fireEvent.click(toggle());
    const [first, second] = spendButtons();
    await act(async () => {
      first.click();
      second.click();
    });
    expect(h.generateCallbackComplication).toHaveBeenCalledTimes(1);
  });

  it('does not bring an old error back', async () => {
    h.generateCallbackComplication.mockRejectedValueOnce(new Error('504 gateway timeout'));
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(spendButtons()[0]);
    await screen.findByRole('alert');

    h.generateCallbackComplication.mockReturnValueOnce(deferred<string>().promise);
    fireEvent.click(spendButtons()[0]);
    fireEvent.click(cancelButton());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays in reach when the GM closes the shelf while waiting', () => {
    h.generateCallbackComplication.mockReturnValueOnce(deferred<string>().promise);
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(spendButtons()[0]);
    fireEvent.click(toggle());

    fireEvent.click(cancelButton());
    const signal = h.generateCallbackComplication.mock.calls[0][2] as AbortSignal;
    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('stays in reach when the piece leaves the shelf while the GM waits', () => {
    h.generateCallbackComplication.mockReturnValueOnce(deferred<string>().promise);
    const props = { activeScene: LIVE_SCENE, activeSceneNpcs: [], isMockMode: true };
    const { rerender } = render(<DormantShelf campaign={makeCampaign()} {...props} />, { wrapper: ToastProvider });
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Serah Vane' }));

    rerender(<DormantShelf campaign={makeCampaign()} presentNpcIds={['npc-serah']} {...props} />);
    expect(screen.queryByRole('button', { name: 'Spend this: Serah Vane' })).toBeNull();
    fireEvent.click(cancelButton());
    for (const button of spendButtons()) expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(toggle());
  });

  it('gives the focus back to the piece that was pressed, though another was spent before', async () => {
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Serah Vane' }));
    await screen.findByText(COMPLICATION);
    h.generateCallbackComplication.mockReturnValueOnce(deferred<string>().promise);
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: The Hollow Crown' }));
    fireEvent.click(cancelButton());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Spend this: The Hollow Crown' }));
  });
});

// --- 5. Use It -----------------------------------------------------------------

describe('Use It logs the complication, once', () => {
  it('writes a coach-used entry and confirms only once it lands', async () => {
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(spendButtons()[0]);
    await screen.findByText(COMPLICATION);

    fireEvent.click(screen.getByRole('button', { name: /use it/i }));
    await waitFor(() => expect(h.addAutoEvent).toHaveBeenCalledTimes(1));
    expect(h.addAutoEvent.mock.calls[0][0]).toBe('coach-used');
    expect(String(h.addAutoEvent.mock.calls[0][1])).toContain(COMPLICATION);
    expect(await screen.findByText(/logged/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /use it/i }));
    expect(h.addAutoEvent).toHaveBeenCalledTimes(1);
  });

  it('says so when the line could not be logged, and can be used again', async () => {
    h.addAutoEvent.mockReturnValueOnce(false);
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: The Ashen Key' }));
    fireEvent.click(await screen.findByRole('button', { name: /use it/i }));
    expect(await screen.findByText(/couldn't add this complication/i)).toBeTruthy();
    expect(screen.queryByText(/logged/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /party learned this/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /use it/i }));
    expect(await screen.findByText(/logged/i)).toBeTruthy();
  });

  it('records a spent lead as learned in the session that used it', async () => {
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: The Ashen Key' }));
    fireEvent.click(await screen.findByRole('button', { name: /use it/i }));
    fireEvent.click(await screen.findByRole('button', { name: /party learned this/i }));
    expect(h.recordPartyLearned.mock.calls).toEqual([['sec-key', 's2']]);
    expect(((await screen.findByRole('button', { name: /recorded as learned/i })) as HTMLButtonElement).disabled).toBe(true);
  });

  it('offers no learning for a piece that is not a lead', async () => {
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Serah Vane' }));
    fireEvent.click(await screen.findByRole('button', { name: /use it/i }));
    expect(await screen.findByText(/logged/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /party learned this/i })).toBeNull();
  });
});

// --- 6. failure ------------------------------------------------------------------

describe('a failed generation says so and writes nothing', () => {
  it('shows an alert and never calls addAutoEvent', async () => {
    h.generateCallbackComplication.mockRejectedValue(new Error('504 gateway timeout'));
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(spendButtons()[0]);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(h.addAutoEvent).not.toHaveBeenCalled();
  });

  it('keeps the last complication in its own row when the next piece fails', async () => {
    renderShelf();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Serah Vane' }));
    await screen.findByText(COMPLICATION);
    h.generateCallbackComplication.mockRejectedValueOnce(new Error('504 gateway timeout'));
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: The Hollow Crown' }));
    const problem = await screen.findByRole('alert');
    expect(problem.closest('li')?.textContent).toContain('The Hollow Crown');
    expect(screen.getByText(COMPLICATION).closest('li')?.textContent).toContain('Serah Vane');
  });
});

// --- 7. the answer opens where it was asked for ----------------------------------

describe('the answer opens in the row that was spent', () => {
  const rowOf = (label: string) => screen.getByText(label).closest('li') as HTMLElement;
  const spendSerah = () => {
    fireEvent.click(toggle());
    fireEvent.click(within(rowOf('Serah Vane')).getByRole('button', { name: /spend this/i }));
  };

  it('holds the complication and its Use It', async () => {
    renderShelf();
    spendSerah();
    expect(await within(rowOf('Serah Vane')).findByText(COMPLICATION)).toBeTruthy();
    expect(within(rowOf('Serah Vane')).getByRole('button', { name: /use it/i })).toBeTruthy();
    expect(within(rowOf('The Hollow Crown')).queryByText(COMPLICATION)).toBeNull();
  });

  it('holds the alert when generation fails', async () => {
    h.generateCallbackComplication.mockRejectedValue(new Error('504 gateway timeout'));
    renderShelf();
    spendSerah();
    expect(await within(rowOf('Serah Vane')).findByRole('alert')).toBeTruthy();
  });

  it('keeps the row and its complication when the piece is no longer dormant, until another is spent', async () => {
    const { rerender } = renderShelf();
    spendSerah();
    await screen.findByText(COMPLICATION);
    const order = () => spendButtons().map(button => button.getAttribute('aria-label'));
    const before = order();
    rerender(
      <DormantShelf campaign={makeCampaign()} activeScene={LIVE_SCENE} activeSceneNpcs={[]} presentNpcIds={['npc-serah']} isMockMode />,
    );
    expect(order()).toEqual(before);
    fireEvent.click(within(rowOf('Serah Vane')).getByRole('button', { name: /use it/i }));
    expect(String(h.addAutoEvent.mock.calls[0][1])).toContain(COMPLICATION);
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: The Hollow Crown' }));
    expect(await within(rowOf('The Hollow Crown')).findByText(COMPLICATION)).toBeTruthy();
    expect(screen.queryByText('Serah Vane')).toBeNull();
  });
});

describe('the card in a row can be closed', () => {
  const spendSerah = async () => {
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Serah Vane' }));
    await screen.findByText(COMPLICATION);
  };
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close the complication from Serah Vane' }));

  it('leaves the row, with the focus on its Spend this', async () => {
    renderShelf();
    await spendSerah();
    close();
    expect(screen.queryByText(COMPLICATION)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Spend this: Serah Vane' }));
  });

  it('gives the focus to the shelf when the row goes with it', async () => {
    const { rerender } = renderShelf();
    await spendSerah();
    rerender(
      <DormantShelf campaign={makeCampaign()} activeScene={LIVE_SCENE} activeSceneNpcs={[]} presentNpcIds={['npc-serah']} isMockMode />,
    );
    close();
    expect(screen.queryByText('Serah Vane')).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });
});

// --- 8. the people no session has used --------------------------------------------

describe('people the GM wrote and never staged', () => {
  const NAMES = ['Ansa', 'Bertil', 'Cass', 'Dorte', 'Egil', 'Frode', 'Gerd'];
  const cast = [
    { id: 'npc-serah', name: 'Serah Vane' },
    { id: 'npc-here', name: 'Doryn' },
    ...[...NAMES].reverse().map(name => ({ id: name.toLowerCase(), name })),
  ];
  const session = { ...makeCampaign().sessionLogs[0] };
  /** Whom "Spend this" can be pressed for under the heading, in the order they stand. */
  const unstaged = () => within(screen.getByText('Not yet on stage').parentElement!)
    .getAllByRole('button', { name: /spend this/i }).map(button => button.getAttribute('aria-label')!.replace('Spend this: ', ''));

  it('are listed last, and spending one sends exactly that person', async () => {
    renderShelf({ campaign: makeCampaign({ npcs: cast.slice(-1).concat(cast[0], cast[1]) }) });
    fireEvent.click(toggle());
    expect(unstaged()).toEqual(['Ansa']);
    expect(spendButtons().at(-1)?.getAttribute('aria-label')).toBe('Spend this: Ansa');

    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Ansa' }));
    await screen.findByText(COMPLICATION);
    expect(h.generateCallbackComplication.mock.calls[0][0].material)
      .toEqual([expect.objectContaining({ kind: 'npc', id: 'ansa', label: 'Ansa' })]);
  });

  it('show five first, then everyone after one press, with the focus on the first one it added', () => {
    renderShelf({ campaign: makeCampaign({ npcs: cast }) });
    fireEvent.click(toggle());
    expect(unstaged()).toEqual(NAMES.slice(0, 5));

    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(unstaged()).toEqual(NAMES);
    expect(screen.queryByRole('button', { name: /show all/i })).toBeNull();
    expect(document.activeElement?.textContent).toContain('Frode');
  });

  it('keep the complication in its place when the person walks on stage', async () => {
    const campaign = makeCampaign({ npcs: cast });
    const props = { campaign, activeScene: LIVE_SCENE, activeSceneNpcs: [], isMockMode: true };
    const { rerender } = render(<DormantShelf {...props} />, { wrapper: ToastProvider });
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Bertil' }));
    await screen.findByText(COMPLICATION);
    rerender(<DormantShelf {...props} presentNpcIds={['bertil']} />);
    expect(unstaged().slice(0, 2)).toEqual(['Ansa', 'Bertil']);
    expect(screen.getByText(COMPLICATION).closest('li')?.textContent).toContain('Bertil');
  });

  it('are neither here now, nor in a fight that ended, nor a creature record', () => {
    const fight = { id: 'f1', combatants: [{ id: 'c1', name: 'Cass', type: 'npc', npcId: 'cass', hp: 0, maxHp: 9 }] };
    renderShelf({ campaign: makeCampaign({
      npcs: [...cast.slice(0, 2), ...cast.slice(-4), { id: 'reaver', name: 'Reaver', kind: 'creature' }],
      sessionLogs: [{ ...session, encounterLog: [fight] }],
      adventures: [{ ...ADVENTURE, scenes: [{ ...LIVE_SCENE, npcIds: ['npc-here', 'dorte'] }] }],
    }) });
    fireEvent.click(toggle());
    expect(unstaged()).toEqual(['Ansa', 'Bertil']);
  });

  it('say on their row that they are not alive, and can still be spent', async () => {
    const lives = { ansa: 'dead', bertil: 'alive' } as Record<string, string>;
    renderShelf({ campaign: makeCampaign({ npcs: [...cast.slice(0, 2), ...cast.slice(-3)].map(npc => ({ ...npc, lifeStatus: lives[npc.id] })) }) });
    fireEvent.click(toggle());
    const row = (name: string) => screen.getByRole('button', { name: `Spend this: ${name}` }).closest('li')!;
    expect(row('Ansa').textContent).toContain('Recorded dead');
    expect(row('Bertil').textContent).not.toMatch(/recorded/i);
    expect(row('Cass').textContent).not.toMatch(/recorded/i);

    fireEvent.click(screen.getByRole('button', { name: 'Spend this: Ansa' }));
    await screen.findByText(COMPLICATION);
    expect(h.generateCallbackComplication.mock.calls[0][0].material[0]).toMatchObject({ id: 'ansa' });
  });

  it('are enough for a shelf of their own', () => {
    renderShelf({ campaign: makeCampaign({ npcs: cast, plots: [], secrets: [], adventures: [], sessionLogs: [] }), activeScene: null });
    fireEvent.click(toggle());
    expect(screen.queryByRole('status')).toBeNull();
    expect(unstaged()).toHaveLength(5);
  });
});

// --- 9. empty shelf ----------------------------------------------------------------

describe('an empty shelf says so once expanded', () => {
  it('shows an invitational message and no Spend-this buttons', () => {
    const bare = makeCampaign({ npcs: [], plots: [], secrets: [], adventures: [], activeSceneId: undefined });
    renderShelf({ campaign: bare, activeScene: null });
    fireEvent.click(toggle());

    expect(screen.getByRole('status').textContent?.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /spend this/i })).toBeNull();
  });
});
