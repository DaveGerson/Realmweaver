// @vitest-environment jsdom
/**
 * SPEC — components/views/SessionRunner.tsx wiring for unstructured play
 * (docs/design/unstructured-play.md)
 *
 * The runner derives everything the panels need from the session's Stage as
 * well as the active scene, and routes every table action to the store
 * method that owns it. Rendered against a mocked store so each assertion is
 * about the wiring; store behaviour is pinned in unstructured.stage.store.
 *
 *  1. A freeform session (no adventure, no scenes) opens on the Stage: no
 *     "No active scene" copy, the invitation instead, and the Quick Tools and
 *     running log all present.
 *  2. Stage actions route to the store: place → setStageLocation, cast →
 *     addNpcToStage / removeNpcFromStage, focus → setStageFocus, beat play →
 *     setStageFocus with the beat's title.
 *  3. Scene-menu actions route to the store: pick a scene → enterScene, Done →
 *     leaveScene({complete:true}), Set Aside → leaveScene({complete:false}),
 *     shelf → addPlannedScene, put back → removePlannedScene.
 *  4. Tonight's list resolves scenes across adventures; the active scene's
 *     foreign adventure is labelled.
 *  5. Everyone present (scene cast ∪ Stage cast) gets an NPC card, and the
 *     Stage's place wins over the scene's.
 *  6. A plot clock tick routes to tickPlotClock.
 *  7. What the GM reads comes in the order they need it: a scene's own words before the Stage and
 *     last session folded at the end; with no scene, the Stage and then last session.
 */

import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';
import type { Campaign, SessionLog } from '../types/index';
import { ToastProvider } from '../hooks/useToast';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { createDefaultScene, createDefaultSession } from '../utils/entityUtils';
import { sessionDateWords } from '../utils/sessionDates';
import { composeStrongStartPrepNotes } from '../utils/strongStartFormat';
import { TEST_TIMEOUT } from './helpers/waits';

// Each test renders the Session Runner: on a loaded machine two passed CI's default 5 s a test (6.1
// s and 5.4 s at load ~20).
vi.setConfig({ testTimeout: TEST_TIMEOUT });

const h = vi.hoisted(() => ({
    store: {
        setSessionStartedAt: vi.fn(),
        updateEncounter: vi.fn(),
        addAutoEvent: vi.fn(() => true),
        addSessionRunnerNote: vi.fn(),
        addDiceRollToSession: vi.fn(),
        updatePlotProgression: vi.fn(),
        enterScene: vi.fn(),
        leaveScene: vi.fn(),
        advanceScene: vi.fn(),
        addPlannedScene: vi.fn(() => true),
        removePlannedScene: vi.fn(),
        setStageLocation: vi.fn(),
        addNpcToStage: vi.fn(() => true),
    bringIntoScene: vi.fn(),
        removeNpcFromStage: vi.fn(),
        setStageFocus: vi.fn(),
        tickPlotClock: vi.fn(),
        createLocation: vi.fn(() => 'loc-new'),
        addBeat: vi.fn(),
        toggleBeatComplete: vi.fn(),
        deleteBeat: vi.fn(),
        updateNpc: vi.fn(),
        createNpc: vi.fn(),
        updateScene: vi.fn(),
    updateSessionLog: vi.fn(),
        recordPartyLearned: vi.fn(() => true),
        getActiveCampaign: vi.fn(),
        subscribe: () => () => {},
        getState: () => ({ campaigns: [], activeCampaignId: null, appStatus: 'editing', saveStatus: 'idle', lastSavedAt: null }),
    },
}));

vi.mock('@/services/campaignService', () => ({ campaignService: h.store }));

const { SessionRunner } = await import('../components/views/SessionRunner');

const npc = (id: string, name: string) => ({
    id, name, description: '', traits: '', backstory: '', motivations: '', secrets: '', stats: '',
    exampleQuote: '', knowsPlayerHistory: [], relationships: [], history: [],
});

const tavern = { id: 'loc-1', name: 'The Gull and Gallows', description: 'A crooked tavern on stilts.', secrets: '', subLocationIds: [], history: [] };
const causeway = { id: 'loc-2', name: 'The Causeway', description: 'A drowned road.', secrets: '', subLocationIds: [], history: [] };

const arrival = { ...createDefaultScene(), id: 's-a1', title: 'Arrival at the Gull', status: 'in-progress' as const, npcIds: ['npc-2'], locationId: 'loc-1' };
const bell = { ...createDefaultScene(), id: 's-a2', title: 'The Chapel Bell', status: 'planned' as const };
const ambush = { ...createDefaultScene(), id: 's-b1', title: 'Ambush on the Causeway', status: 'planned' as const, npcIds: ['npc-1'], locationId: 'loc-2' };

const makeCampaign = (over: Partial<Campaign> = {}): Campaign => ({
    id: 'camp-1', title: 'Ashfall', setting: 'A dying empire', settingType: 'custom', dmStyle: 'power',
    featureOverrides: { 'combat-tracker': true, 'secrets-tracker': true },
    npcs: [npc('npc-1', 'Serah Vane'), npc('npc-2', 'Gundren Mott'), npc('npc-3', 'Old Pell')],
    locations: [tavern, causeway],
    factions: [], items: [],
    adventures: [
        { id: 'adv-a', title: 'Tides of Ash', level: 3, hook: '', theme: '', scenes: [arrival, bell] },
        { id: 'adv-b', title: 'Side Roads', level: 3, hook: '', theme: '', scenes: [ambush] },
    ],
    articles: [], sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
    ...over,
} as unknown as Campaign);

const makeSession = (over: Partial<SessionLog> = {}): SessionLog => ({
    ...createDefaultSession(),
    id: 'log-1', title: 'Session 1', status: 'active', startedAt: new Date().toISOString(),
    ...over,
} as SessionLog);

const renderRunner = (campaign: Campaign, sessionLog: SessionLog) =>
    render(
        <ToastProvider>
            <ConfirmDialogProvider>
                <SessionRunner campaign={campaign} sessionLog={sessionLog} isMockMode onEndSession={() => {}} onOpenCoach={() => {}} />
            </ConfirmDialogProvider>
        </ToastProvider>
    );

beforeEach(() => {
    Object.values(h.store).forEach(fn => { if (typeof fn === 'function' && 'mockClear' in fn) (fn as ReturnType<typeof vi.fn>).mockClear(); });
});
afterEach(cleanup);

describe('1. A freeform session opens on the Stage', () => {
    it('shows the invitation, never the old empty state, with tools and the log around it', () => {
        const campaign = makeCampaign({ activeSessionId: 'log-1' });
        renderRunner(campaign, makeSession());
        expect(screen.queryByText(/No active scene/)).toBeNull();
        expect(screen.getByText(/Set the stage: where is the party/)).toBeTruthy();
        expect(screen.getByRole('button', { name: /Complicate This/ })).toBeTruthy();
        expect(screen.getByRole('heading', { name: /Running Log/i })).toBeTruthy();
        expect(screen.getByText('No scenes planned')).toBeTruthy();
    });
});

describe('2. Stage actions route to the store', () => {
    it('place, cast, focus and beat play', () => {
        const campaign = makeCampaign({ activeSessionId: 'log-1' });
        const session = makeSession({
            stage: { npcIds: ['npc-1'] },
            beats: [{ id: 'b1', title: 'The barkeep names a price', isCompleted: false }],
        });
        renderRunner(campaign, session);

        fireEvent.click(screen.getByRole('button', { name: 'Set the place' }));
        fireEvent.click(screen.getByRole('button', { name: 'The Causeway' }));
        expect(h.store.setStageLocation).toHaveBeenCalledWith('loc-2', undefined);

        fireEvent.click(screen.getByRole('button', { name: /Add someone/ }));
        const list = screen.getByLabelText('Search NPCs').parentElement as HTMLElement;
        fireEvent.click(within(list).getByRole('button', { name: /Old Pell/ }));
        expect(h.store.addNpcToStage).toHaveBeenCalledWith('npc-3');

        fireEvent.click(screen.getByRole('button', { name: 'Take Serah Vane off stage' }));
        expect(h.store.removeNpcFromStage).toHaveBeenCalledWith('npc-1');

        const focus = screen.getByLabelText("What's happening right now");
        fireEvent.change(focus, { target: { value: 'A knife comes out' } });
        fireEvent.blur(focus);
        expect(h.store.setStageFocus).toHaveBeenCalledWith('A knife comes out');

        fireEvent.click(screen.getByRole('button', { name: 'Play beat: The barkeep names a price' }));
        expect(h.store.setStageFocus).toHaveBeenLastCalledWith('The barkeep names a price');
    });

  it.each([['with no scene open', {}], ['with a scene open', { activeSceneId: 's-a1' }]])('a name nobody has becomes a person on stage, %s', (_when, over) => {
    h.store.createNpc.mockReturnValue('npc-new');
    renderRunner(makeCampaign({ activeSessionId: 'log-1', ...over }), makeSession({ adventureId: 'adv-a', plannedSceneIds: ['s-a1'] }));
    fireEvent.click(screen.getByRole('button', { name: /Add someone/ }));
    const search = screen.getByLabelText('Search NPCs');
    fireEvent.change(search, { target: { value: 'Marta' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(h.store.createNpc).toHaveBeenCalledTimes(1);
    const made = h.store.createNpc.mock.calls[0][0] as Record<string, unknown>;
    expect(made).toMatchObject({ name: 'Marta', description: '' });
    expect(made).not.toHaveProperty('id');
    expect(h.store.bringIntoScene.mock.calls).toEqual([['npc-new']]);
  });

  it('saving a freeform place creates a location and points the Stage at it, without the moment in its description', () => {
        const campaign = makeCampaign({ activeSessionId: 'log-1' });
        renderRunner(campaign, makeSession({ stage: { npcIds: [], place: 'a nameless roadside shrine', focus: 'Rain' } }));
        fireEvent.click(screen.getByRole('button', { name: /Save as a location/ }));
    expect(h.store.createLocation).toHaveBeenCalledWith(expect.objectContaining({ name: 'a nameless roadside shrine', description: '' }));
    expect((screen.getByLabelText("What's happening right now") as HTMLInputElement).value).toBe('Rain');
        expect(h.store.setStageLocation).toHaveBeenCalledWith('loc-new');
    });
});

describe('3. Scene-menu actions route to the store', () => {
    it('enter, Done, Set Aside, shelf and put back', () => {
        const campaign = makeCampaign({ activeSessionId: 'log-1', activeSceneId: 's-a1' });
        const session = makeSession({ adventureId: 'adv-a', plannedSceneIds: ['s-a1', 's-a2'] });
        renderRunner(campaign, session);

        // Exact name: the put-back control's label also contains the title.
        fireEvent.click(screen.getByRole('button', { name: 'The Chapel Bell' }));
        expect(h.store.enterScene).toHaveBeenCalledWith('s-a2');

        fireEvent.click(screen.getByRole('button', { name: /^Done$/ }));
        expect(h.store.leaveScene).toHaveBeenCalledWith({ complete: true });
        fireEvent.click(screen.getByRole('button', { name: /Set Aside/ }));
        expect(h.store.leaveScene).toHaveBeenCalledWith({ complete: false });
        fireEvent.click(screen.getByRole('button', { name: /Next Scene/ }));
        expect(h.store.advanceScene).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: /Pull a scene from the shelf/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Add "Ambush on the Causeway" to tonight' }));
        expect(h.store.addPlannedScene).toHaveBeenCalledWith('s-b1');

        fireEvent.click(screen.getByRole('button', { name: 'Put "The Chapel Bell" back on the shelf' }));
        expect(h.store.removePlannedScene).toHaveBeenCalledWith('s-a2');
    });
});

describe('4 & 5. Cross-adventure resolution and the present set', () => {
    it('resolves a borrowed active scene, labels its adventure, unions the casts and lets the Stage place win', () => {
        const campaign = makeCampaign({ activeSessionId: 'log-1', activeSceneId: 's-b1' });
        const session = makeSession({ adventureId: 'adv-a', plannedSceneIds: ['s-a1', 's-b1'], stage: { npcIds: ['npc-3'], locationId: 'loc-1' } });
        renderRunner(campaign, session);

        expect(screen.getByRole('heading', { name: 'Ambush on the Causeway' })).toBeTruthy();
        expect(screen.getByTitle("Pulled from another adventure's shelf").textContent).toBe('Side Roads');
        // Cast: Serah from the scene, Old Pell from the Stage.
        expect(screen.getByRole('button', { name: 'Log a line for Serah Vane' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Log a line for Old Pell' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Log a line for Gundren Mott' })).toBeNull();
        // Place: the Stage's tavern, not the scene's causeway.
        expect(screen.getByText('A crooked tavern on stilts.')).toBeTruthy();
        expect(screen.queryByText('A drowned road.')).toBeNull();
        // The last scene in tonight's list has no "Next Scene".
        expect(screen.queryByRole('button', { name: /Next Scene/ })).toBeNull();
    });
});

describe('A prepared session: each scene shows its own people', () => {
  const night = (over: Partial<SessionLog> = {}) => makeSession({
    plannedSceneIds: ['s-a1', 's-b1'], plannedNpcIds: ['npc-2', 'npc-1', 'npc-3'], plannedLocationIds: ['loc-1', 'loc-2'], ...over,
  });
  const onStage = () => makeCampaign({ activeSessionId: 'log-1', activeSceneId: 's-a1' });

  it('shows the scene\'s cast, and offers the planned people who are in no scene first', () => {
    renderRunner(onStage(), night());
    expect(screen.getByRole('button', { name: 'Log a line for Gundren Mott' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Log a line for Serah Vane' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Log a line for Old Pell' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Add someone/ }));
    const expected = screen.getByRole('list', { name: 'Expected tonight' });
    expect(within(expected).getAllByRole('button')).toHaveLength(1);
    expect(within(expected).getByRole('button', { name: /Old Pell/ })).toBeTruthy();
  });

  it('keeps someone taken out in prep out of the scene, one click away', () => {
    renderRunner(onStage(), night({ plannedNpcIds: ['npc-1'], plannedLocationIds: ['loc-2'] }));
    expect(screen.queryByRole('button', { name: 'Log a line for Gundren Mott' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Log a line for Serah Vane' })).toBeNull();
    expect(screen.queryByText('A crooked tavern on stilts.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Add someone/ }));
    // Prep took him out, so nothing may call him expected; he still comes before everyone else.
    expect(screen.queryByRole('list', { name: 'Expected tonight' })).toBeNull();
    const [first] = within(screen.getByLabelText('Search NPCs').parentElement as HTMLElement).getAllByRole('list');
    expect(within(first).getAllByRole('button').map(b => b.textContent)).toEqual([expect.stringContaining('Gundren Mott')]);
  });

  it('offers only the people in the scene when a fight starts, and seats none of them unasked', () => {
    renderRunner({ ...onStage(), activeEncounter: { id: 'enc-1', round: 1, turnIndex: 0, combatants: [] } }, night());
    fireEvent.click(screen.getAllByRole('button', { name: /combat tracker/i })[0]);
    expect(h.store.updateEncounter).toHaveBeenCalledTimes(1);
    const [encounter] = h.store.updateEncounter.mock.calls[0] as [{ combatants: { name: string }[] }];
    expect(encounter.combatants).toEqual([]);
    const offered = within(screen.getByRole('group', { name: 'On stage' })).getAllByRole('button');
    expect(offered.map(chip => chip.textContent)).toEqual(['+ Gundren Mott']);
  });
});

describe('A Guided GM at the table', () => {
  const guided = (featureOverrides: Record<string, boolean>) =>
    renderRunner(makeCampaign({ activeSessionId: 'log-1', dmStyle: 'guided', featureOverrides }), makeSession());

  it('has the Combat Tracker and Leads & Lore to hand', () => {
    guided({});
    expect(screen.getAllByRole('button', { name: /combat tracker/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /leads & lore/i }).length).toBeGreaterThan(0);
  });

  it('does not see a tool they switched off by hand', () => {
    guided({ 'combat-tracker': false });
    expect(screen.queryByRole('button', { name: /combat tracker/i })).toBeNull();
  });
});

const isBefore = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('Last session', () => {
  const RECAP = 'They rowed home in the fog.';
  const LOOSE_ENDS = 'Who cut the mooring?';
  const past = (id: string, sessionDate: string, recap: string, looseEnds = '') =>
    ({ ...createDefaultSession(), id, title: id, status: 'completed', sessionDate, recap, looseEnds }) as SessionLog;
  const written = past('written', '2026-01-01', RECAP, LOOSE_ENDS);
  const lastSession = () => screen.getByRole('region', { name: /previously/i });
  const theStage = () => screen.getByRole('region', { name: 'On stage' });

  it('shows the last recap that was written, past a newer session that ended with nothing', () => {
    renderRunner(makeCampaign({ activeSessionId: 'log-1', sessionLogs: [written, past('blank', '2026-02-01', '')] }), makeSession());
    expect(within(lastSession()).getByText(RECAP)).toBeTruthy();
    // Once, not again in the scene list.
    expect(screen.getAllByText(RECAP)).toHaveLength(1);
  });

  it('is folded after the scene and opens in place, word for word', () => {
    renderRunner(makeCampaign({ activeSessionId: 'log-1', activeSceneId: 's-a1', sessionLogs: [written] }), makeSession());
    expect(isBefore(screen.getByRole('button', { name: 'Log a line for Gundren Mott' }), lastSession())).toBe(true);
    expect(within(lastSession()).queryByText(RECAP)).toBeNull();
    expect(within(lastSession()).queryByText(LOOSE_ENDS)).toBeNull();

    const fold = within(lastSession()).getByRole('button', { expanded: false });
    fireEvent.click(fold);
    expect(within(lastSession()).getByText(RECAP)).toBeTruthy();
    expect(within(lastSession()).getByText(LOOSE_ENDS)).toBeTruthy();
    fireEvent.click(within(lastSession()).getByRole('button', { expanded: true }));
    expect(within(lastSession()).queryByText(RECAP)).toBeNull();
  });

  it('follows the Stage when no scene is on, with its loose ends to improvise from', () => {
    renderRunner(makeCampaign({ activeSessionId: 'log-1', sessionLogs: [written] }), makeSession({ stage: { npcIds: ['npc-1'] } }));
    expect(isBefore(theStage(), lastSession())).toBe(true);
    expect(isBefore(lastSession(), screen.getByRole('button', { name: 'Log a line for Serah Vane' }))).toBe(true);
    expect(within(lastSession()).getByText(LOOSE_ENDS)).toBeTruthy();
    expect(within(lastSession()).getByRole('button', { expanded: false })).toBeTruthy();
  });

  it('says which session first wrote a line it still carries, as Tonight’s Table does', () => {
    const first = past('The first night', '2025-12-25', 'They met.', 'Who cut the mooring?');
    const carried = past('written', '2026-01-01', RECAP, 'Who cut the mooring?\nPay the ferryman');
    renderRunner(makeCampaign({ activeSessionId: 'log-1', sessionLogs: [first, carried] }), makeSession());
    const lines = within(lastSession()).getAllByRole('listitem').map((line) => line.textContent);
    expect(lines).toEqual(['Who cut the mooring? (since The first night)', 'Pay the ferryman']);
  });

  it('names the day it was played, and unfolds in the words Tonight’s Table uses', () => {
    renderRunner(makeCampaign({ activeSessionId: 'log-1', sessionLogs: [written] }), makeSession());
    expect(within(lastSession()).getByText(`written · ${sessionDateWords('2026-01-01')}`)).toBeTruthy();
    fireEvent.click(within(lastSession()).getByRole('button', { name: /Read the whole recap/ }));
    fireEvent.click(within(lastSession()).getByRole('button', { name: /Show less/ }));
    expect(within(lastSession()).getByRole('button', { name: /Read the whole recap/ })).toBeTruthy();
  });

  it('says nothing when nothing was written', () => {
    renderRunner(makeCampaign({ activeSessionId: 'log-1' }), makeSession());
    expect(screen.queryByRole('region', { name: /previously/i })).toBeNull();
  });
});

describe('A scene on stage', () => {
  it('opens on its own words: read-aloud, then GM notes, then the Stage, its place and its people', () => {
    const spoken = { ...arrival, readAloudText: 'Rain sheets off the awning.', gmNotes: 'Gundren is stalling.' };
    const campaign = makeCampaign({ activeSessionId: 'log-1', activeSceneId: 's-a1' });
    renderRunner({ ...campaign, adventures: [{ ...campaign.adventures[0], scenes: [spoken, bell] }] }, makeSession());
    const inOrder = [
      screen.getByRole('heading', { name: 'Arrival at the Gull' }),
      screen.getByText('Rain sheets off the awning.'),
      screen.getByText('Gundren is stalling.'),
      screen.getByRole('region', { name: 'On stage' }),
      screen.getByText('A crooked tavern on stilts.'),
      screen.getByRole('button', { name: 'Log a line for Gundren Mott' }),
    ];
    inOrder.slice(1).forEach((element, i) => expect(isBefore(inOrder[i], element)).toBe(true));
  });
});

describe('The strong start on a phone or tablet', () => {
  const OPENING = 'The bell in the drowned chapel starts ringing by itself.';
  const entries = (count: number): SessionLog['structuredNotes'] =>
    Array.from({ length: count }, (_, i) => ({ id: `entry-${i}`, content: `Entry ${i}`, timestamp: new Date().toISOString(), taggedEntityIds: [] }));
  const live = (count: number, prepNotes = composeStrongStartPrepNotes(OPENING, 'Angus rolls his r.')) => {
    const session = makeSession({ prepNotes, structuredNotes: entries(count) });
    const campaign = makeCampaign({ activeSessionId: 'log-1', activeSceneId: 's-a1' });
    const { rerender } = renderRunner(campaign, session);
    return (next: number) => rerender(
      <ToastProvider>
        <ConfirmDialogProvider>
          <SessionRunner campaign={campaign} sessionLog={{ ...session, structuredNotes: entries(next) }} isMockMode onEndSession={() => {}} />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
  };
  const fold = () => screen.getByRole('button', { name: /strong start/i });

  it('is open above everything else as the session starts, and stays as the GM leaves it', () => {
    const play = live(1);
    expect(fold().getAttribute('aria-expanded')).toBe('true');
    // Once in the Active column, once in the scene list.
    expect(screen.getAllByText(OPENING)).toHaveLength(2);
    expect(isBefore(fold(), screen.getByRole('heading', { name: 'Arrival at the Gull' }))).toBe(true);
    play(5);
    expect(fold().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(fold());
    expect(screen.getAllByText(OPENING)).toHaveLength(1);
  });

  it('is folded once the session is under way, one press from every word', () => {
    live(5);
    expect(fold().getAttribute('aria-expanded')).toBe('false');
    expect(screen.getAllByText(OPENING)).toHaveLength(1);
    fireEvent.click(fold());
    expect(screen.getAllByText(OPENING)).toHaveLength(2);
  });

  it('is not there when prep wrote none', () => {
    live(1, 'Angus rolls his r.');
    expect(screen.queryByRole('button', { name: /strong start/i })).toBeNull();
  });
});

// What `bringIntoScene` does to the scene, the Stage and tonight's list: tests/components/SessionRunner.madeUp.test.tsx.
it('an extra promoted in the middle of a scene is brought into it, once', async () => {
  h.store.createNpc.mockReturnValueOnce('npc-new');
  renderRunner(
    makeCampaign({ activeSessionId: 'log-1', activeSceneId: 's-a1' }),
    makeSession({ adventureId: 'adv-a', plannedSceneIds: ['s-a1'] }),
  );
  fireEvent.click(screen.getByRole('button', { name: /^extras$/i }));
  fireEvent.click(screen.getByRole('button', { name: /generate extras/i }));
  fireEvent.click((await screen.findAllByRole('button', { name: /promote to npc/i }))[0]);
  expect(h.store.bringIntoScene.mock.calls).toEqual([['npc-new', false]]);
});

describe('6. Plot clocks in Quick Tools', () => {
    it('ticks through the store and reads the count', () => {
        const campaign = makeCampaign({
            activeSessionId: 'log-1',
            plots: [{ id: 'p-1', title: 'The Tide Cult', description: '', status: 'active', relatedEntityIds: [], clock: { segments: 4, filled: 1 }, ifIgnored: 'The chapel floods.' }],
        });
        renderRunner(campaign, makeSession({ relatedPlotIds: ['p-1'] }));
        expect(screen.getByRole('img', { name: 'The Tide Cult: clock 1 of 4' })).toBeTruthy();
        expect(screen.getByText('The chapel floods.')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Tick the clock for The Tide Cult' }));
        expect(h.store.tickPlotClock).toHaveBeenCalledWith('p-1');
    });
});


describe('The tools on a phone or tablet', () => {
  it('are all in the Tools tab, with no second menu of some of them', () => {
    renderRunner(makeCampaign(), makeSession());
    expect(screen.queryByRole('button', { name: /quick tools/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tools' }));
    for (const name of [/dm coach/i, /dice roller/i, /combat tracker/i, /leads & lore/i]) {
      expect(screen.getAllByRole('button', { name }).length).toBeGreaterThan(0);
    }
  });

});
