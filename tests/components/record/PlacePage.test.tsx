// @vitest-environment jsdom
/**
 * A place's page (`components/editors/LocationEditor.tsx`, the illustrated page). What it must do:
 *   1. read as a page: the name, the line above it, each point of interest as a paragraph
 *      that starts with its name, with what is tried there and the number to notice it as
 *      smaller lines; fields with nothing in them as faint questions in their places;
 *   2. lose nothing: every field the form had (its four tabs) is a line that can be changed,
 *      and the change reaches the store under the same key;
 *   3. keep the GM-only text out of the page until "Open it";
 *   4. say only facts in "Ties and threads" (a learned lead by name, through `readSecrets`);
 *   5. keep "Add a person here" (the form's "Generate NPC at this location") and the loot's
 *      "draw a point of interest from it";
 *   6. as a preview: no heading of its own, no Delete, no person added to a place that is
 *      not saved.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Campaign, Faction, Location } from '../../../types/index';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
import { TEST_TIMEOUT, WAIT } from '../../helpers/waits';
import { closeLine, lineBox, openLine, openSecret } from '../../helpers/recordPage';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const ai = vi.hoisted(() => ({
  generateNpc: vi.fn(),
  generatePoiFromLoot: vi.fn(),
  generateLocationAspects: vi.fn(),
}));
vi.mock('../../../services/aiService', () => ({
  generateEnhancedText: vi.fn(),
  generateNpc: (...args: unknown[]) => ai.generateNpc(...args),
  generatePoiFromLoot: (...args: unknown[]) => ai.generatePoiFromLoot(...args),
  generateLocationAspects: (...args: unknown[]) => ai.generateLocationAspects(...args),
}));

const store = vi.hoisted(() => ({
  state: { campaigns: [] as unknown[], activeCampaignId: 'saltmere' as string | null, saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' },
  createNpc: vi.fn(),
}));
vi.mock('../../../services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => store.state,
    getActiveCampaign: () => undefined,
    inDocument: (_doc: string, write: () => unknown) => write(),
    createNpc: (...args: unknown[]) => store.createNpc(...args),
  },
}));

const { LocationEditor } = await import('../../../components/editors/LocationEditor');
const { ConfirmDialogProvider } = await import('../../../hooks/useConfirmDialog');

const SECRET = 'The oil store was opened with a key, not forced.';

const wardens: Faction = { id: 'fac-wardens', name: 'The Lamp Wardens', description: '', goals: '', memberIds: [], headquartersLocationId: 'loc-lighthouse' };

const town: Location = {
  id: 'loc-saltmere', name: 'Saltmere', description: 'A fishing town.', secrets: '', subLocationIds: ['loc-lighthouse'], history: [],
  connections: [{ id: 'conn-in', targetLocationId: 'loc-lighthouse', description: 'The headland path.' }],
};
const cellar: Location = { id: 'loc-cellar', name: 'The Lighthouse Cellar', description: '', secrets: '', subLocationIds: [], history: [], parentLocationId: 'loc-lighthouse' };
const marsh: Location = { id: 'loc-marsh', name: 'The Reed Marsh', description: '', secrets: '', subLocationIds: [], history: [] };

const lighthouse: Location = {
  id: 'loc-lighthouse',
  name: 'The Old Lighthouse',
  description: 'A white tower on the headland.',
  secrets: SECRET,
  loot: [{ id: 'loot-1', description: 'A brass key.', pointOfInterestId: 'poi-lamp' }],
  parentLocationId: 'loc-saltmere',
  subLocationIds: ['loc-cellar'],
  connections: [{ id: 'conn-1', targetLocationId: 'loc-marsh', description: 'A causeway through the reeds.' }],
  pointsOfInterest: [
    {
      id: 'poi-lamp', name: 'The lamp room', passivePerceptionDC: 12, description: 'Brass gears and a cold wick.',
      investigationChecks: [{ id: 'chk-1', description: 'DC 13 Investigation', outcome: 'The oil is watered.' }],
      interactions: [{ id: 'act-1', description: 'Lighting the wick', outcome: 'It sputters and hisses.' }],
    },
  ],
  controllingFactionId: 'fac-wardens',
  history: [],
  aspects: ['Salt on the lips.'],
};

function campaignWith(): Campaign {
  return {
    id: 'saltmere', title: 'The Lanterns of Saltmere',
    npcs: [], locations: [town, lighthouse, cellar, marsh], factions: [wardens], items: [], adventures: [], articles: [],
    sessionLogs: [{
      id: 'session-1', title: 'Session 1', status: 'completed', sessionDate: '2026-09-20', plannedNpcIds: [], plannedSceneIds: [], plannedLocationIds: [], relatedPlotIds: [],
      structuredNotes: [{ id: 'd-1', timestamp: '2026-09-20T20:00:00.000Z', type: 'discovery', content: 'Party learned: The oil was watered', taggedEntityIds: ['secret-oil'] }],
    }],
    playerCharacters: [],
    plots: [{ id: 'plot-lamp', title: 'The Dark Lamp', description: '', status: 'active', relatedEntityIds: ['loc-lighthouse'] }],
    notes: [],
    secrets: [
      { id: 'secret-oil', title: 'The oil was watered', content: '', category: 'clue', linkedEntityIds: ['loc-lighthouse'], createdAt: '2026-09-19T10:00:00.000Z' },
      { id: 'secret-key', title: 'Who holds the second key', content: '', category: 'clue', linkedEntityIds: ['loc-lighthouse'], createdAt: '2026-09-19T10:00:00.000Z' },
    ],
  } as unknown as Campaign;
}

type OnUpdate = (id: string, changes: Partial<Location>) => void;

function renderPage(over: Partial<React.ComponentProps<typeof LocationEditor>> = {}) {
  const onUpdate = vi.fn<OnUpdate>();
  const onDelete = vi.fn();
  const campaign = campaignWith();
  const props = {
    location: lighthouse, allLocations: campaign.locations, allFactions: campaign.factions, campaign, onUpdate, onDelete, isMockMode: true,
    ...over,
  };
  const view = render(
    <ConfirmDialogProvider>
      <LocationEditor {...props} />
    </ConfirmDialogProvider>,
  );
  return { ...view, onUpdate, onDelete };
}

const lastWrite = (onUpdate: ReturnType<typeof vi.fn<OnUpdate>>, key: keyof Location) =>
  onUpdate.mock.calls.map((call) => call[1]).filter((changes) => key in changes).pop()?.[key];

beforeEach(() => {
  setLayoutViewport('illustrated');
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  restoreViewport();
});

describe("a place's page reads like a page", () => {
  it('opens with the name and the line above it; a point of interest is a paragraph with smaller lines', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'The Old Lighthouse' })).toBeTruthy();
    expect(screen.getByText('A place in Saltmere')).toBeTruthy();
    expect(lineBox('Description').textContent).toBe('A white tower on the headland.');
    expect(lineBox('The senses').textContent).toBe('The senses. Salt on the lips.');
    expect(lineBox('Point of interest: The lamp room').textContent).toBe('The lamp room. Brass gears and a cold wick.');
    expect(lineBox('Something to try at The lamp room: Lighting the wick').textContent).toBe('Lighting the wick: It sputters and hisses.');
    expect(lineBox('Something to find out at The lamp room: DC 13 Investigation').textContent).toBe('DC 13 Investigation: The oil is watered.');
    expect(screen.getByText('Noticed at a passive Perception of 12.')).toBeTruthy();
    expect(screen.getByText(/A brass key\./).textContent).toBe('A brass key. (at the lamp room)');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('a place with nothing in a field shows a faint question where that field belongs', () => {
    renderPage({ location: { ...lighthouse, aspects: undefined, loot: [], connections: [], pointsOfInterest: [], parentLocationId: undefined, controllingFactionId: undefined, secrets: '' }, allLocations: [lighthouse, marsh] });
    expect(screen.getByText('A place')).toBeTruthy();
    for (const question of [
      'Any other names?', 'What do the senses catch?', 'What is worth a closer look?', 'What can be found?', 'What does it hide?',
      'Ways on from here?', 'What has happened here so far?', 'Part of a larger place?', 'Who keeps it?',
    ]) {
      expect(screen.getByRole('button', { name: question }), question).toBeTruthy();
    }
  });
});

describe("a place's page loses nothing", () => {
  it('the name and the description open as fields and save under their keys', () => {
    const { onUpdate } = renderPage();
    const name = openLine('Name') as HTMLInputElement;
    expect(name.value).toBe('The Old Lighthouse');
    fireEvent.change(name, { target: { value: 'The Grey Tower' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(lastWrite(onUpdate, 'name')).toBe('The Grey Tower');
    const description = openLine('Description') as HTMLTextAreaElement;
    expect(description.getAttribute('role')).toBe('combobox');
    fireEvent.change(description, { target: { value: 'A grey tower.' } });
    closeLine('Description');
    expect(lastWrite(onUpdate, 'description')).toBe('A grey tower.');
  });

  it('where it sits and who keeps it are choices in the ties; a place inside it cannot hold it', () => {
    const { onUpdate } = renderPage();
    const part = openLine('Part of') as HTMLSelectElement;
    // Not itself, and not the cellar that sits inside it.
    expect(Array.from(part.options).map((option) => option.textContent)).toEqual(['None', 'Saltmere', 'The Reed Marsh']);
    fireEvent.change(part, { target: { value: '' } });
    expect(onUpdate).toHaveBeenLastCalledWith('loc-lighthouse', { parentLocationId: undefined });
    const keeper = openLine('Kept by') as HTMLSelectElement;
    fireEvent.change(keeper, { target: { value: '' } });
    expect(onUpdate).toHaveBeenLastCalledWith('loc-lighthouse', { controllingFactionId: undefined });
  });

  it('a point of interest: its name, what is noticed, the number, what is tried and found out', () => {
    const { onUpdate } = renderPage();
    openLine('Point of interest: The lamp room');
    fireEvent.change(screen.getByLabelText('What is it called?'), { target: { value: 'The lantern gallery' } });
    fireEvent.change(screen.getByLabelText('What is noticed there? (to read aloud)'), { target: { value: 'Cold brass.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    let points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect([points[0].name, points[0].description]).toEqual(['The lantern gallery', 'Cold brass.']);

    const noticed = openLine('Noticed at The lantern gallery: a passive Perception of 12') as HTMLInputElement;
    expect(noticed.type).toBe('number');
    fireEvent.change(noticed, { target: { value: '15' } });
    fireEvent.keyDown(noticed, { key: 'Enter' });
    points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points[0].passivePerceptionDC).toBe(15);

    openLine('Something to try at The lantern gallery: Lighting the wick');
    fireEvent.change(screen.getByLabelText('What happens?'), { target: { value: 'It catches at once.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points[0].interactions).toEqual([{ id: 'act-1', description: 'Lighting the wick', outcome: 'It catches at once.' }]);

    // Adding to a point is offered where the point is open; the new line opens at once.
    openLine('Point of interest: The lantern gallery');
    fireEvent.click(screen.getByRole('button', { name: 'Add something to find out' }));
    fireEvent.change(screen.getByLabelText('What check, or what closer look?'), { target: { value: 'DC 10 Arcana' } });
    fireEvent.change(screen.getByLabelText('What does it find?'), { target: { value: 'Old wards.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points[0].investigationChecks.map((check) => [check.description, check.outcome])).toEqual([
      ['DC 13 Investigation', 'The oil is watered.'],
      ['DC 10 Arcana', 'Old wards.'],
    ]);

    openLine('Something to find out at The lantern gallery: DC 13 Investigation');
    fireEvent.click(screen.getByRole('button', { name: 'Remove: DC 13 Investigation' }));
    points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points[0].investigationChecks.map((check) => check.description)).toEqual(['DC 10 Arcana']);
  });

  // Two backspaces left 10, so the box could never be emptied to type anew.
  it('the passive Perception box can stand empty while a new number is typed; left empty, it is 10', () => {
    const { onUpdate } = renderPage();
    const noticed = openLine('Noticed at The lamp room: a passive Perception of 12') as HTMLInputElement;
    fireEvent.change(noticed, { target: { value: '' } });
    expect(noticed.value).toBe('');
    expect(lastWrite(onUpdate, 'pointsOfInterest')).toBeUndefined();
    fireEvent.change(noticed, { target: { value: '1' } });
    fireEvent.change(noticed, { target: { value: '18' } });
    expect(noticed.value).toBe('18');
    fireEvent.keyDown(noticed, { key: 'Enter' });
    let points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points[0].passivePerceptionDC).toBe(18);

    const again = openLine('Noticed at The lamp room: a passive Perception of 18') as HTMLInputElement;
    fireEvent.change(again, { target: { value: '' } });
    fireEvent.keyDown(again, { key: 'Enter' });
    points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points[0].passivePerceptionDC).toBe(10);
    expect(screen.getByText('Noticed at a passive Perception of 10.')).toBeTruthy();
  });

  it('a new point of interest opens at once, and one left with nothing in it is not kept', () => {
    const { onUpdate } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Add a point of interest' }));
    expect(screen.getByLabelText('What is it called?')).toBe(document.activeElement);
    // Its placeholder says what to do; it is no name a place could have.
    const placeholder = (screen.getByLabelText('What is it called?') as HTMLInputElement).placeholder;
    expect(placeholder).toBe('Give it a name');
    expect(lighthouse.pointsOfInterest?.map((point) => point.name)).not.toContain(placeholder);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((lastWrite(onUpdate, 'pointsOfInterest') as unknown[]).length).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Add a point of interest' }));
    fireEvent.change(screen.getByLabelText('What is it called?'), { target: { value: 'The oil store' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    const points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points.map((point) => [point.name, point.passivePerceptionDC])).toEqual([['The lamp room', 12], ['The oil store', 10]]);
  });

  it('what can be found: changed, moved to another spot, removed, added', () => {
    const { onUpdate } = renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'A brass key on a cord.' } });
    const where = screen.getByLabelText('Where is it found?') as HTMLSelectElement;
    expect(Array.from(where.options).map((option) => option.textContent)).toEqual(['Anywhere in the place', 'The lamp room']);
    fireEvent.change(where, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(lastWrite(onUpdate, 'loot')).toEqual([{ id: 'loot-1', description: 'A brass key on a cord.', pointOfInterestId: undefined }]);

    fireEvent.click(screen.getByRole('button', { name: 'Add something to find' }));
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'Three flasks of oil.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((lastWrite(onUpdate, 'loot') as NonNullable<Location['loot']>).map((item) => item.description)).toEqual(['A brass key on a cord.', 'Three flasks of oil.']);

    openLine('Something to find: A brass key on a cord.');
    fireEvent.click(screen.getByRole('button', { name: 'Remove what can be found: A brass key on a cord.' }));
    expect((lastWrite(onUpdate, 'loot') as NonNullable<Location['loot']>).map((item) => item.description)).toEqual(['Three flasks of oil.']);
  });

  it('the AI draws a point of interest from a thing to find, and the thing is found there', async () => {
    ai.generatePoiFromLoot.mockResolvedValue({ name: 'The key hook', passivePerceptionDC: 14, description: 'A bent nail.', investigationChecks: [], interactions: [] });
    const { onUpdate } = renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.click(screen.getByRole('button', { name: 'Draw a point of interest from A brass key.' }));
    await waitFor(() => expect(lastWrite(onUpdate, 'pointsOfInterest')).toBeTruthy(), WAIT);
    expect(ai.generatePoiFromLoot).toHaveBeenCalledWith('A brass key.', undefined, true, expect.any(AbortSignal));
    const points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points.map((point) => point.name)).toEqual(['The lamp room', 'The key hook']);
    expect((lastWrite(onUpdate, 'loot') as NonNullable<Location['loot']>)[0].pointOfInterestId).toBe(points[1].id);
  });

  // The drawn point was written over the lists as they were when the
  // GM pressed, so a point renamed while the AI worked was put back, and an answer that came
  // after the page had gone was still written.
  it('a point renamed while the AI draws is kept when the drawn point lands', async () => {
    let answer: (value: unknown) => void = () => {};
    ai.generatePoiFromLoot.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { onUpdate } = renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.click(screen.getByRole('button', { name: 'Draw a point of interest from A brass key.' }));
    openLine('Point of interest: The lamp room');
    fireEvent.change(screen.getByLabelText('What is it called?'), { target: { value: 'The lantern gallery' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    answer({ name: 'The key hook', passivePerceptionDC: 14, description: 'A bent nail.', investigationChecks: [], interactions: [] });
    await waitFor(() => expect((lastWrite(onUpdate, 'pointsOfInterest') as unknown[]).length).toBe(2), WAIT);
    const points = lastWrite(onUpdate, 'pointsOfInterest') as NonNullable<Location['pointsOfInterest']>;
    expect(points.map((point) => point.name)).toEqual(['The lantern gallery', 'The key hook']);
  });

  it('an answer that arrives after the page has gone writes nothing', async () => {
    let answer: (value: unknown) => void = () => {};
    ai.generatePoiFromLoot.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { onUpdate, unmount } = renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.click(screen.getByRole('button', { name: 'Draw a point of interest from A brass key.' }));
    unmount();
    onUpdate.mockClear();
    answer({ name: 'The key hook', passivePerceptionDC: 14, description: 'A bent nail.', investigationChecks: [], interactions: [] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  // A game copy keeps its campaign's record ids: the same place on the page in another document
  // must not take an answer asked in the first.
  it('an answer that arrives once another document is open writes nothing, even for the same place id', async () => {
    let answer: (value: unknown) => void = () => {};
    ai.generatePoiFromLoot.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { onUpdate } = renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.click(screen.getByRole('button', { name: 'Draw a point of interest from A brass key.' }));
    store.state.activeCampaignId = 'saltmere-game';
    try {
      onUpdate.mockClear();
      answer({ name: 'The key hook', passivePerceptionDC: 14, description: 'A bent nail.', investigationChecks: [], interactions: [] });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(onUpdate).not.toHaveBeenCalled();
      expect(screen.queryByRole('status')).toBeNull();
    } finally {
      store.state.activeCampaignId = 'saltmere';
    }
  });

  it('while the AI draws, a Cancel calls it off: its signal aborts and nothing is written', async () => {
    let asked: AbortSignal | undefined;
    let answer: (value: unknown) => void = () => {};
    ai.generatePoiFromLoot.mockImplementation((...args: unknown[]) => {
      asked = args[3] as AbortSignal;
      return new Promise((resolve) => (answer = resolve));
    });
    const { onUpdate } = renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.click(screen.getByRole('button', { name: 'Draw a point of interest from A brass key.' }));
    const status = await screen.findByRole('status', {}, WAIT);
    expect(status.textContent).toContain('The AI is drawing a point of interest.');
    fireEvent.click(within(status).getByRole('button', { name: 'Cancel' }));
    expect(asked?.aborted).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
    onUpdate.mockClear();
    answer({ name: 'The key hook', passivePerceptionDC: 14, description: 'A bent nail.', investigationChecks: [], interactions: [] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('while the AI draws, removing the thing calls it off: no point is added for it', async () => {
    let answer: (value: unknown) => void = () => {};
    ai.generatePoiFromLoot.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const { onUpdate } = renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.click(screen.getByRole('button', { name: 'Draw a point of interest from A brass key.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove what can be found: A brass key.' }));
    expect(screen.queryByRole('status')).toBeNull();
    answer({ name: 'The key hook', passivePerceptionDC: 14, description: 'A bent nail.', investigationChecks: [], interactions: [] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(lastWrite(onUpdate, 'loot')).toEqual([]);
    expect(lastWrite(onUpdate, 'pointsOfInterest')).toBeUndefined();
  });

  it('The senses: Cancel aborts signal, and stale suggestion from another place, document, or unmount writes nothing', async () => {
    let asked: AbortSignal | undefined;
    let answer: (value: string[]) => void = () => {};
    ai.generateLocationAspects.mockImplementation((...args: unknown[]) => {
      asked = args[3] as AbortSignal;
      return new Promise<string[]>((resolve) => (answer = resolve));
    });
    const { onUpdate, rerender, unmount } = renderPage();
    openLine('The senses');
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to suggest some' }));
    expect(asked).toBeInstanceOf(AbortSignal);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(asked?.aborted).toBe(true);
    answer(['Late cancel aspect.']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onUpdate).not.toHaveBeenCalled();

    // Switching document drops late suggestion even for same place id
    ai.generateLocationAspects.mockImplementation(
      () => new Promise<string[]>((resolve) => (answer = resolve)),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to suggest some' }));
    store.state.activeCampaignId = 'saltmere-game';
    try {
      answer(['Cross-doc aspect.']);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(onUpdate).not.toHaveBeenCalled();
    } finally {
      store.state.activeCampaignId = 'saltmere';
    }

    // Switching place or unmounting aborts and drops late suggestion
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to suggest some' }));
    rerender(
      <ConfirmDialogProvider>
        <LocationEditor location={marsh} allLocations={campaignWith().locations} allFactions={campaignWith().factions} campaign={campaignWith()} onUpdate={onUpdate} onDelete={vi.fn()} isMockMode />
      </ConfirmDialogProvider>,
    );
    answer(['Wrong place aspect.']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onUpdate).not.toHaveBeenCalled();

    openLine('The senses');
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to suggest some' }));
    unmount();
    answer(['Unmounted aspect.']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('a failed drawing is said on the page', async () => {
    ai.generatePoiFromLoot.mockRejectedValue(new Error('proxy 500'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPage();
    openLine('Something to find: A brass key.');
    fireEvent.click(screen.getByRole('button', { name: 'Draw a point of interest from A brass key.' }));
    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toMatch(/failed to generate point of interest/i);
  });

  it('ways on: a sentence each, changed in place; the places that lead here are read, not changed', () => {
    const { onUpdate } = renderPage();
    const ways = screen.getByRole('region', { name: 'Ways on from here' });
    expect(lineBox('Way on: to the Reed Marsh').textContent).toBe('To the Reed Marsh: A causeway through the reeds.');
    expect(within(ways).getByText(/^Reached from/).textContent).toBe('Reached from Saltmere: The headland path.');
    openLine('Way on: to the Reed Marsh');
    const leads = screen.getByLabelText('Where does it lead?') as HTMLSelectElement;
    expect(Array.from(leads.options).map((option) => option.textContent)).toEqual(['No place chosen yet', 'Saltmere', 'The Lighthouse Cellar', 'The Reed Marsh']);
    fireEvent.change(leads, { target: { value: 'loc-cellar' } });
    fireEvent.change(screen.getByLabelText('What is the way like?'), { target: { value: 'A trapdoor.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(lastWrite(onUpdate, 'connections')).toEqual([{ id: 'conn-1', targetLocationId: 'loc-cellar', description: 'A trapdoor.' }]);
    openLine('Way on: to the Lighthouse Cellar');
    fireEvent.click(screen.getByRole('button', { name: 'Remove the way on to the Lighthouse Cellar' }));
    expect(lastWrite(onUpdate, 'connections')).toEqual([]);
  });

  // Escape used to throw a row's typing away.
  it('Escape on a changed way on keeps it; "Put it back" restores it', () => {
    const { onUpdate } = renderPage();
    openLine('Way on: to the Reed Marsh');
    const like = screen.getByLabelText('What is the way like?');
    fireEvent.change(like, { target: { value: 'Over the dunes.' } });
    fireEvent.keyDown(like, { key: 'Escape' });
    expect(lineBox('Way on: to the Reed Marsh').textContent).toBe('To the Reed Marsh: Over the dunes.');
    expect(lastWrite(onUpdate, 'connections')).toEqual([{ id: 'conn-1', targetLocationId: 'loc-marsh', description: 'Over the dunes.' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Put it back: Way on: to the Reed Marsh' }));
    expect(lineBox('Way on: to the Reed Marsh').textContent).toBe('To the Reed Marsh: A causeway through the reeds.');
    expect(lastWrite(onUpdate, 'connections')).toEqual(lighthouse.connections);
  });

  it('a new way on typed in and left with Escape is kept; "Put it back" takes it away again', () => {
    const { onUpdate } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Add a way on' }));
    const like = screen.getByLabelText('What is the way like?');
    fireEvent.change(like, { target: { value: 'A rope ladder.' } });
    fireEvent.keyDown(like, { key: 'Escape' });
    expect((lastWrite(onUpdate, 'connections') as unknown[]).length).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: /^Put it back: Way on/ }));
    expect(lastWrite(onUpdate, 'connections')).toEqual(lighthouse.connections);
  });

  // The review's item 3: the row went, and focus with it, to the bare page.
  it('"Put it back" that takes a new row away puts the reader on the list\'s "add"', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Add a way on' }));
    const like = screen.getByLabelText('What is the way like?');
    fireEvent.change(like, { target: { value: 'A rope ladder.' } });
    fireEvent.keyDown(like, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /^Put it back: Way on/ }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a way on' })), WAIT);
  });

  it('a way on emptied and so taken away is offered back in the foot', () => {
    const { onUpdate } = renderPage();
    openLine('Way on: to the Reed Marsh');
    fireEvent.change(screen.getByLabelText('Where does it lead?'), { target: { value: '' } });
    const like = screen.getByLabelText('What is the way like?');
    fireEvent.change(like, { target: { value: '' } });
    fireEvent.keyDown(like, { key: 'Escape' });
    expect(lastWrite(onUpdate, 'connections')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Put back the line you emptied' }));
    expect(lastWrite(onUpdate, 'connections')).toEqual(lighthouse.connections);
    expect(screen.queryByRole('button', { name: 'Put back the line you emptied' })).toBeNull();
  });

  it('Delete asks first, then deletes', async () => {
    const { onDelete } = renderPage();
    const del = screen.getByRole('button', { name: 'Delete Location' });
    expect(del.textContent).toBe('Delete');
    fireEvent.click(del);
    const dialog = await screen.findByRole('dialog', {}, WAIT);
    expect(dialog.textContent).toContain('Are you sure you want to delete The Old Lighthouse?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('loc-lighthouse'), WAIT);
  });
});

describe('the GM-only passage and the ties', () => {
  it('the secret is covered until "Open it", then a line like any other', () => {
    const { container, onUpdate } = renderPage();
    expect(container.innerHTML).not.toContain('opened with a key');
    openSecret();
    expect(screen.getByText(SECRET)).toBeTruthy();
    const field = openLine('What it hides') as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: 'A second key exists.' } });
    closeLine('What it hides');
    expect(lastWrite(onUpdate, 'secrets')).toBe('A second key exists.');
  });

  it('says where it sits, what it holds, who keeps it, and names only the lead the party learned', () => {
    const { container } = renderPage();
    const ties = screen.getByRole('region', { name: 'Ties and threads' });
    const text = ties.textContent ?? '';
    expect(text).toContain('Part of Saltmere.');
    expect(text).toContain('Holds the Lighthouse Cellar.');
    expect(text).toContain('Kept by the Lamp Wardens.');
    expect(text).toContain('Headquarters of the Lamp Wardens.');
    expect(text).toContain('In the plot The Dark Lamp, the lead The oil was watered and a lead the party has not learned');
    expect(container.innerHTML).not.toContain('Who holds the second key');
  });
});

// "Holds…" once read only the parent's own list, so a child that names this
// place as its parent (old or imported data where the list does not hold it) went missing.
describe('"Holds…"', () => {
  it('also finds a place by its parent link, and names each place once', () => {
    const gallery: Location = { id: 'loc-gallery', name: 'The Lamp Gallery', description: '', secrets: '', subLocationIds: [], history: [], parentLocationId: 'loc-lighthouse' };
    renderPage({ allLocations: [town, lighthouse, cellar, marsh, gallery] });
    const ties = screen.getByRole('region', { name: 'Ties and threads' });
    // The cellar is in the list and names it as parent; the gallery only names it.
    expect(within(ties).getByText(/^Holds/).textContent).toBe('Holds the Lighthouse Cellar and the Lamp Gallery.');
  });
});

describe('"Add a person here"', () => {
  it('sends the words the GM is shown, with the place as context, and says who was made', async () => {
    ai.generateNpc.mockResolvedValue({ name: 'Mira of the Bell Tower', description: '' });
    renderPage({ campaignContext: 'Setting: a grey coast' });
    fireEvent.click(screen.getByRole('button', { name: 'Add a person here' }));
    const group = screen.getByRole('group', { name: 'Add a person here' });
    const words = within(group).getByRole('textbox') as HTMLTextAreaElement;
    expect(words).toBe(document.activeElement);
    expect(words.value).toMatch(/^Generate an NPC who frequents the selected location\./);
    fireEvent.click(within(group).getByRole('button', { name: 'Add them' }));
    expect((await screen.findByRole('status', {}, WAIT)).textContent).toBe('Created Mira of the Bell Tower — find them in the NPCs dashboard.');
    expect(ai.generateNpc).toHaveBeenCalledWith(
      words.value,
      true,
      'Setting: a grey coast\nCurrent Location: The Old Lighthouse — A white tower on the headland.',
      undefined,
    );
    expect(store.createNpc).toHaveBeenCalledWith(expect.objectContaining({ name: 'Mira of the Bell Tower', factionId: undefined, relationships: [], history: [] }));
  });

  it('"Never mind" sends nothing and gives focus back to the link', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Add a person here' }));
    fireEvent.click(screen.getByRole('button', { name: 'Never mind' }));
    expect(ai.generateNpc).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add a person here' })).toBe(document.activeElement);
  });
});

// The person page's foot had the AI's door, the place page's did not.
describe('the AI\'s door in the foot', () => {
  it('"Ask the AI to rework it" asks which line, opens it and its steer line', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to rework it' }));
    const which = screen.getByRole('group', { name: 'Which line should the AI rework?' });
    expect(within(which).getAllByRole('button').map((button) => button.textContent)).toEqual(['Its description', 'What it hides', 'Never mind']);
    fireEvent.click(within(which).getByRole('button', { name: 'Its description' }));
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toBe(lighthouse.description);
    expect(screen.getByRole('group', { name: 'Rework with the AI: Description' })).toBeTruthy();
    expect(screen.getByLabelText('Anything to steer it? (optional)')).toBe(document.activeElement);
  });

  it('asked for the secret, it opens the secret with its steer line', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to rework it' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Which line should the AI rework?' })).getByRole('button', { name: 'What it hides' }));
    expect((screen.getByRole('combobox', { name: 'What it hides' }) as HTMLTextAreaElement).value).toBe(SECRET);
    expect(screen.getByRole('group', { name: 'Rework with the AI: What it hides' })).toBeTruthy();
  });

  it('a preview has the door too (rework needs no saved place)', () => {
    renderPage({ isPreview: true });
    expect(screen.getByRole('button', { name: 'Ask the AI to rework it' })).toBeTruthy();
  });
});

describe('as the preview of a draft', () => {
  it('has no heading of its own, no Delete, and no person added to a place that is not saved', () => {
    renderPage({ isPreview: true });
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'The Old Lighthouse' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete Location' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a person here' })).toBeNull();
    expect(screen.getByText('Save this location before generating NPCs here.')).toBeTruthy();
    expect(screen.queryByText(/^In the plot/)).toBeNull();
    expect((openLine('Name') as HTMLInputElement).value).toBe('The Old Lighthouse');
  });
});
