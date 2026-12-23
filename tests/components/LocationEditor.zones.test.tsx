// @vitest-environment jsdom
/**
 * tests/components/LocationEditor.zones.test.tsx — a place's battlefield.
 *
 * A GM prepares a fight's place once: a small table of zones (each a label, GM-only tags and the zones it is next to)
 * and whose lair the place is, with its regional effects. At the table the zones seed the first "who is where" note
 * and the lair gives its owner the extra legendary use. `Location.zones?: Zone[]` (the positions shape, `seen` false
 * until the narration shows a zone) and `Location.lair?: { of?: string (an NPC id), regionalEffects?: string }`.
 *
 * Names these tests rely on:
 *
 * - `LocationEditor` gets a tab named "Battlefield" (or "Zones") holding the zones table and the lair fields.
 * - Each zone row has a box labelled `Zone label` and one labelled `Zone tags` (comma-separated), and a button whose
 *   name holds "Remove zone"; an `Add zone` button adds a row. A `Lair of` select lists the campaign's NPCs by id
 *   (an empty choice for none) and a `Regional effects` box holds the lair's text.
 * - Typed text commits through `useDebouncedFieldCommit` as `onUpdate(location.id, { zones })` or `{ lair }`, so a
 *   write runs inside `campaignService.inDocument` and a pending edit is flushed to the place it was typed on.
 * - A place with no zones has none: removing the last zone writes `zones: undefined`, never `[]` (as `aspects`).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Campaign, Location, NPC } from '../../types/index';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
import { TEST_TIMEOUT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('../../services/aiService', () => ({
  generateNpc: vi.fn(),
  generatePoiFromLoot: vi.fn(),
  generateEnhancedText: vi.fn(),
  generateLocationAspects: vi.fn(),
}));

const DOC = 'camp-hollowmere';

/** The documents a write ran inside (`campaignService.inDocument`), innermost last. */
const documents = vi.hoisted(() => ({ open: [] as string[], seen: [] as string[] }));
const storeState = vi.hoisted(() => ({
  campaigns: [{ id: 'camp-hollowmere' }],
  activeCampaignId: 'camp-hollowmere',
  saveStatus: 'idle',
  lastSavedAt: null,
  appStatus: 'editing',
}));
vi.mock('../../services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
    createNpc: vi.fn(() => 'npc-generated'),
    inDocument<R>(docId: string, write: () => R): R {
      documents.open.push(docId);
      try {
        return write();
      } finally {
        documents.open.pop();
      }
    },
  },
}));

const { LocationEditor } = await import('../../components/editors/LocationEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');

// the fields this package adds to a Location (a type error until they exist).
const typedZones: Location['zones'] = [{ id: 'bridge', label: 'the rope bridge', tags: [], adjacent: [], seen: false }];
const typedLair: Location['lair'] = { of: 'npc-warden', regionalEffects: 'Fog thickens.' };
void typedZones;
void typedLair;

type Zone = NonNullable<Location['zones']>[number];
type Lair = { of?: string; regionalEffects?: string };
type Place = Location & { zones?: Zone[]; lair?: Lair };

const ZONES: Zone[] = [
  { id: 'bridge', label: 'the rope bridge', tags: ['chokepoint', 'long-drop'], adjacent: ['east', 'west'], seen: false },
  { id: 'east', label: 'the altar steps', tags: ['high-cover'], adjacent: ['bridge'], seen: true },
  { id: 'west', label: 'the cave mouth', tags: [], adjacent: ['bridge'], seen: false },
];

function place(id: string, name: string, more: Partial<Place> = {}): Place {
  return {
    id,
    name,
    description: `${name}, in the fen.`,
    secrets: '',
    subLocationIds: [],
    connections: [],
    pointsOfInterest: [],
    loot: [],
    history: [],
    ...more,
  } as Place;
}

const sluice = () => place('loc-old-sluice', 'The Old Sluice', {
  zones: structuredClone(ZONES),
  lair: { of: 'npc-warden', regionalEffects: 'Fog thickens on the fen within a mile of the sluice.' },
});
const ferry = () => place('loc-ferry-landing', 'The Ferry Landing', {
  zones: [{ id: 'jetty', label: 'the ferry jetty', tags: ['slick'], adjacent: [], seen: false }],
});
const mill = () => place('loc-mill', 'The Old Mill');

const npcs = [
  { id: 'npc-warden', name: 'The Warden', relationships: [], history: [] },
  { id: 'npc-osric', name: 'Osric Fane', relationships: [], history: [] },
] as unknown as NPC[];
const campaign = {
  id: DOC,
  title: 'Hollowmere',
  npcs,
  locations: [],
  factions: [],
  items: [],
  adventures: [],
  articles: [],
  sessionLogs: [],
  playerCharacters: [],
  plots: [],
  notes: [],
  secrets: [],
} as unknown as Campaign;

type OnUpdate = (id: string, updates: Partial<Place>) => void;

function writes() {
  const inside: string[] = [];
  const onUpdate = vi.fn<OnUpdate>(() => {
    inside.push(documents.open[documents.open.length - 1] ?? '(none)');
  });
  return { onUpdate, inside };
}

function editorFor(location: Place, onUpdate: OnUpdate) {
  return (
    <ConfirmDialogProvider>
      <LocationEditor
        location={location}
        allLocations={[sluice(), ferry(), mill()]}
        campaign={campaign}
        onUpdate={onUpdate as (id: string, updates: Partial<Location>) => void}
        onDelete={() => {}}
        isMockMode={false}
      />
    </ConfirmDialogProvider>
  );
}

function show(location: Place, onUpdate: OnUpdate) {
  const view = render(editorFor(location, onUpdate));
  openBattlefield();
  return {
    ...view,
    again: (next: Place) => {
      view.rerender(editorFor(next, onUpdate));
      openBattlefield();
    },
  };
}

function openBattlefield(): void {
  const tab = screen.queryByRole('tab', { name: /battlefield|zones/i });
  expect(tab, 'the location editor has no "Battlefield" tab').not.toBeNull();
  if (tab && tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab);
}

function boxes(label: RegExp): Array<HTMLInputElement | HTMLTextAreaElement> {
  return screen.queryAllByLabelText(label) as Array<HTMLInputElement | HTMLTextAreaElement>;
}

function type(box: HTMLElement, value: string): void {
  fireEvent.change(box, { target: { value } });
}

/** The last `{ zones }` (or `{ lair }`) written for `id`. */
function lastWritten<K extends 'zones' | 'lair'>(onUpdate: ReturnType<typeof writes>['onUpdate'], id: string, key: K): Place[K] {
  const found = onUpdate.mock.calls.filter(([written, updates]) => written === id && key in updates);
  expect(found.length, `no { ${key} } was written for ${id}`).toBeGreaterThan(0);
  return found[found.length - 1][1][key] as Place[K];
}

function wroteKey(onUpdate: ReturnType<typeof writes>['onUpdate'], key: string): boolean {
  return onUpdate.mock.calls.some(([, updates]) => key in updates);
}

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  restoreViewport();
});

describe('LocationEditor: which zones touch', () => {
  const room = (adjacent: string[] = []): Zone => ({ id: 'records', label: 'Records room', tags: [], adjacent, seen: false });
  const dock = (adjacent: string[] = []): Zone => ({ id: 'dock', label: 'Loading dock', tags: [], adjacent, seen: false });
  const nextTo = (label: string) => screen.getByRole('checkbox', { name: new RegExp(`^next to ${label}`, 'i') }) as HTMLInputElement;
  const words = (label: string) => nextTo(label).closest('label')?.textContent ?? '';

  /** The place on screen, its zones as they would be saved, and how often a change was written. */
  function openZones(zones: Zone[]) {
    vi.useFakeTimers();
    let saved = place('loc-warehouse', 'The Warehouse', { zones });
    const persist = vi.fn<OnUpdate>((_id, changes) => {
      saved = { ...saved, ...changes };
    });
    show(saved, persist);
    return { persist, saved: () => { act(() => void vi.advanceTimersByTime(1000)); return saved.zones; } };
  }

  it('joins both zones with one tick, in one write', () => {
    const { persist, saved } = openZones([room(), dock()]);
    fireEvent.click(nextTo('Loading dock'));
    expect(nextTo('Records room').checked).toBe(true);
    expect(saved()).toEqual([room(['dock']), dock(['records'])]);
    expect(persist).toHaveBeenCalledOnce();
  });

  it('takes one side away for a drop, says the other is one way, and joins them again without a double entry', () => {
    const { saved } = openZones([room(['dock']), dock(['records'])]);
    expect(document.body.textContent).not.toContain('(one way)');
    fireEvent.click(nextTo('Records room'));
    expect(nextTo('Loading dock').checked).toBe(true);
    expect(words('Loading dock')).toContain('(one way)');
    expect(words('Records room')).not.toContain('(one way)');
    expect(saved()).toEqual([room(['dock']), dock()]);
    fireEvent.click(nextTo('Records room'));
    expect(saved()).toEqual([room(['dock']), dock(['records'])]);
    fireEvent.click(nextTo('Records room'));
    fireEvent.click(nextTo('Loading dock'));
    expect(saved()).toEqual([room(), dock()]);
  });

  it('tells two zones of one name apart, as the DM and the search do, and writes no number', () => {
    const { saved } = openZones([room(), { ...dock(), id: 'near', label: 'Ledge' }, { ...dock(), id: 'far', label: 'Ledge' }]);
    fireEvent.click(within(screen.getByRole('group', { name: 'Records room' })).getByRole('checkbox', { name: 'Next to Ledge (2)' }));
    const far = screen.getByRole('group', { name: 'Ledge (2)' });
    expect((within(far).getByRole('checkbox', { name: 'Next to Records room' }) as HTMLInputElement).checked).toBe(true);
    expect(saved()?.map(({ id, label, adjacent }) => [id, label, adjacent])).toEqual([
      ['records', 'Records room', ['far']], ['near', 'Ledge', []], ['far', 'Ledge', ['records']],
    ]);
  });

  it('joins a zone that has no name yet', () => {
    const { saved } = openZones([room(), { ...dock(), label: '' }]);
    fireEvent.click(nextTo('an unnamed zone'));
    expect((within(screen.getByRole('group', { name: 'Unnamed zone' })).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    expect(saved()?.map(({ label, adjacent }) => [label, adjacent])).toEqual([['Records room', ['dock']], ['', ['records']]]);
  });

  it('opens a saved one-way pair as it is, and writes nothing', () => {
    const { persist, saved } = openZones([room(['dock']), dock()]);
    expect(words('Loading dock')).toContain('(one way)');
    expect(nextTo('Records room').checked).toBe(false);
    saved();
    expect(persist).not.toHaveBeenCalled();
  });
});

describe('LocationEditor: the GM’s words for a zone and its ways', () => {
  const loft: Zone = { id: 'loft', label: 'The loft', tags: [], adjacent: ['hall'], seen: false };
  const hall: Zone = { id: 'hall', label: 'The hall', tags: [], adjacent: ['loft'], seen: false };
  const drop = { to: 'hall', words: 'a 15 ft drop' };
  const at = (label: string) => within(screen.getByRole('group', { name: label }));
  const ground = (label: string) => at(label).getByLabelText('Height, footing and cover') as HTMLTextAreaElement;
  const way = (from: string, to: string) => at(from).getByLabelText(`To ${to}`) as HTMLInputElement;

  function openZones(zones: Zone[]) {
    vi.useFakeTimers();
    let saved = place('loc-barn', 'The Barn', { zones });
    const persist = vi.fn<OnUpdate>((_id, changes) => {
      saved = { ...saved, ...changes };
    });
    show(saved, persist);
    return { persist, saved: () => { act(() => void vi.advanceTimersByTime(1000)); return saved.zones; } };
  }

  it('keeps a drop on the side it was typed, reads it at the other end, and lets that end say its own', () => {
    const { saved } = openZones([loft, hall]);
    type(ground('The loft'), 'Up 15 ft, slick, half cover behind the crates');
    type(way('The loft', 'The hall'), 'a 15 ft drop');
    expect(at('The hall').getByText('From The loft: a 15 ft drop')).toBeTruthy();
    expect(way('The hall', 'The loft').value).toBe('');
    expect(saved()).toEqual([{ ...loft, ground: 'Up 15 ft, slick, half cover behind the crates', ways: [drop] }, hall]);

    type(way('The hall', 'The loft'), 'a 15 ft climb');
    expect(at('The hall').queryByText(/^From The loft/)).toBeNull();
    expect(saved()).toEqual([
      { ...loft, ground: 'Up 15 ft, slick, half cover behind the crates', ways: [drop] },
      { ...hall, ways: [{ to: 'loft', words: 'a 15 ft climb' }] },
    ]);
  });

  it('shows the foot of a one-way drop the words typed at its top', () => {
    openZones([{ ...loft, ways: [drop] }, { ...hall, adjacent: [] }]);
    expect(at('The hall').getByText('From The loft (one way): a 15 ft drop')).toBeTruthy();
    expect(at('The hall').queryByLabelText('To The loft')).toBeNull();
  });

  it('leaves no key behind when the words are cleared', () => {
    const { saved } = openZones([{ ...loft, ground: 'Slick', ways: [drop] }, hall]);
    type(ground('The loft'), '');
    type(way('The loft', 'The hall'), '');
    expect(saved()).toEqual([loft, hall]);
    expect(Object.keys(saved()?.[0] ?? {}).sort()).toEqual(Object.keys(loft).sort());
  });

  it('takes the words away with the way, and brings them back when it is ticked again', () => {
    const { saved } = openZones([{ ...loft, ways: [drop] }, hall]);
    const tick = () => at('The loft').getByRole('checkbox', { name: /next to the hall/i });
    fireEvent.click(tick());
    expect(saved()?.[0]).toEqual({ ...loft, adjacent: [] });
    fireEvent.click(tick());
    expect(saved()?.[0]).toEqual({ ...loft, ways: [drop] });
  });

  it('brings the words of both ends back when the two zones are joined again from the other side', () => {
    const climb = { to: 'loft', words: 'a 15 ft climb' };
    const { saved } = openZones([{ ...loft, ways: [drop] }, { ...hall, ways: [climb] }]);
    const tick = (from: string, to: RegExp) => fireEvent.click(at(from).getByRole('checkbox', { name: to }));
    tick('The loft', /next to the hall/i);
    tick('The hall', /next to the loft/i);
    expect(saved()).toEqual([{ ...loft, adjacent: [] }, { ...hall, adjacent: [] }]);
    tick('The hall', /next to the loft/i);
    expect(saved()).toEqual([{ ...loft, ways: [drop] }, { ...hall, ways: [climb] }]);

    type(way('The loft', 'The hall'), '');
    tick('The loft', /next to the hall/i);
    tick('The loft', /next to the hall/i);
    expect(saved(), 'words the GM cleared came back').toEqual([loft, { ...hall, ways: [climb] }]);
  });

  it('removes the words for the ways to a zone that is removed', () => {
    const { saved } = openZones([{ ...loft, ways: [drop] }, hall]);
    fireEvent.click(at('The hall').getByRole('button', { name: /remove zone/i }));
    expect(saved()).toEqual([{ ...loft, adjacent: [] }]);
  });

  it('opens a zone an import gave no tags, ways or words, and one whose ways are not a list', () => {
    const bare = { id: 'loft', label: 'The loft' } as Zone;
    const odd = { ...hall, adjacent: ['loft'], ways: 'a climb' } as unknown as Zone;
    const { persist, saved } = openZones([bare, odd]);
    expect(ground('The loft').value).toBe('');
    expect(way('The hall', 'The loft').value).toBe('');
    saved();
    expect(persist).not.toHaveBeenCalled();
    type(way('The hall', 'The loft'), 'a 15 ft climb');
    expect(saved()?.[1]).toEqual({ ...hall, ways: [{ to: 'loft', words: 'a 15 ft climb' }] });
  });

  it('says how many zones and tags a fight keeps, only for a place that has more', () => {
    const many = Array.from({ length: 13 }, (_, n): Zone => ({ id: `z${n}`, label: `Zone ${n + 1}`, tags: [], adjacent: [], seen: false }));
    openZones(many.slice(0, 12));
    expect(screen.queryByText(/a fight here keeps/i)).toBeNull();
    cleanup();
    const { saved } = openZones([{ ...many[0], tags: Array.from({ length: 9 }, (_, n) => `tag ${n}`) }, ...many.slice(1)]);
    expect(screen.getByText('A fight here keeps the first 12 zones.')).toBeTruthy();
    expect(at('Zone 1').getByText('A fight here keeps the first 8 tags.')).toBeTruthy();
    expect(saved()).toHaveLength(13);
  });
});

describe('LocationEditor: a place’s zones and lair (card 11, M1)', () => {
  it('edits the same stored battlefield on the illustrated page and the classic tab', () => {
    vi.useFakeTimers();
    setLayoutViewport('illustrated');
    let saved = sluice();
    const persist = vi.fn<OnUpdate>((id, changes) => {
      expect(id).toBe(saved.id);
      expect(documents.open.at(-1)).toBe(DOC);
      saved = { ...saved, ...changes };
    });
    const view = render(editorFor(saved, persist));
    const toggle = screen.getByRole('button', { name: 'Edit battlefield' });
    fireEvent.click(toggle);
    expect(boxes(/^zone label$/i).map(box => box.value)).toEqual(ZONES.map(zone => zone.label));
    expect((screen.getByLabelText('Lair of') as HTMLSelectElement).value).toBe('npc-warden');
    type(boxes(/^zone label$/i)[1], 'the flooded steps');
    fireEvent.change(screen.getByLabelText('Lair of'), { target: { value: 'npc-osric' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close battlefield' }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('textbox', { name: 'Zone label' })).toBeNull();
    act(() => void vi.advanceTimersByTime(1000));
    expect(saved.zones).toEqual([ZONES[0], { ...ZONES[1], label: 'the flooded steps' }, ZONES[2]]);
    expect(saved.lair).toEqual({ ...sluice().lair, of: 'npc-osric' });
    view.unmount();

    setLayoutViewport('classic');
    show(saved, persist);
    expect(boxes(/^zone label$/i)[1].value).toBe('the flooded steps');
    expect((screen.getByLabelText('Lair of') as HTMLSelectElement).value).toBe('npc-osric');
  });

  it('opens an older illustrated place without creating a battlefield or exposing another place’s editor', () => {
    setLayoutViewport('illustrated');
    const { onUpdate } = writes();
    const view = render(editorFor(mill(), onUpdate));
    fireEvent.click(screen.getByRole('button', { name: 'Edit battlefield' }));
    expect(screen.getByText('No zones defined for this place.')).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
    view.rerender(editorFor(ferry(), onUpdate));
    expect(screen.getByRole('button', { name: 'Edit battlefield' }).getAttribute('aria-expanded')).toBe('false');
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('shows a place’s zones, their tags and whose lair it is', () => {
    const { onUpdate } = writes();
    show(sluice(), onUpdate);
    expect(boxes(/^zone label$/i).map((box) => box.value)).toEqual(['the rope bridge', 'the altar steps', 'the cave mouth']);
    const tags = boxes(/^zone tags$/i).map((box) => box.value);
    expect(tags[0]).toMatch(/chokepoint,\s*long-drop/);
    expect(tags[1]).toBe('high-cover');
    expect((screen.getByLabelText(/^lair of$/i) as HTMLSelectElement).value).toBe('npc-warden');
    expect((screen.getByLabelText(/^regional effects$/i) as HTMLTextAreaElement).value).toBe(
      'Fog thickens on the fen within a mile of the sluice.',
    );
    expect(onUpdate, 'showing the battlefield wrote to the record').not.toHaveBeenCalled();
  });

  it('edits a zone’s label and tags through useDebouncedFieldCommit, inside the document, keeping the rest', () => {
    vi.useFakeTimers();
    const { onUpdate, inside } = writes();
    show(sluice(), onUpdate);
    type(boxes(/^zone label$/i)[0], 'the swaying rope bridge');
    type(boxes(/^zone tags$/i)[0], 'chokepoint, long-drop , slick');
    expect(wroteKey(onUpdate, 'zones'), 'a keystroke wrote at once: the commit is debounced').toBe(false);
    act(() => void vi.advanceTimersByTime(1000));
    const zones = lastWritten(onUpdate, 'loc-old-sluice', 'zones') ?? [];
    expect(zones).toEqual([
      { ...ZONES[0], label: 'the swaying rope bridge', tags: ['chokepoint', 'long-drop', 'slick'] },
      ZONES[1],
      ZONES[2],
    ]);
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.every((doc) => doc === DOC), `writes ran inside ${JSON.stringify(inside)}`).toBe(true);
  });

  it('flushes a pending zone edit to the place it was typed on when the editor moves to another', () => {
    vi.useFakeTimers();
    const { onUpdate, inside } = writes();
    const { again } = show(sluice(), onUpdate);
    type(boxes(/^zone label$/i)[2], 'the dark cave mouth');
    const before = onUpdate.mock.calls.length;
    again(ferry());
    const flushed = onUpdate.mock.calls.slice(before).filter(([, updates]) => 'zones' in updates);
    expect(flushed.length, 'moving to another place did not flush the pending zone edit').toBe(1);
    expect(flushed[0][0]).toBe('loc-old-sluice');
    expect((flushed[0][1].zones ?? [])[2]?.label).toBe('the dark cave mouth');
    expect(inside[inside.length - 1]).toBe(DOC);
    expect(boxes(/^zone label$/i).map((box) => box.value)).toEqual(['the ferry jetty']);
    act(() => void vi.advanceTimersByTime(1000));
    expect(onUpdate.mock.calls.some(([id, updates]) => id === 'loc-ferry-landing' && 'zones' in updates)).toBe(false);
  });

  it('adds a zone with a fresh id, unseen, and removing the last zone leaves the place without zones', () => {
    vi.useFakeTimers();
    const { onUpdate } = writes();
    const { again } = show(sluice(), onUpdate);
    fireEvent.click(screen.getByRole('button', { name: /add zone/i }));
    const labels = boxes(/^zone label$/i);
    expect(labels).toHaveLength(4);
    type(labels[3], 'the drowned sluice gate');
    act(() => void vi.advanceTimersByTime(1000));
    const zones = lastWritten(onUpdate, 'loc-old-sluice', 'zones') ?? [];
    expect(zones.slice(0, 3)).toEqual(ZONES);
    const added = zones[3];
    expect(added).toMatchObject({ label: 'the drowned sluice gate', tags: [], adjacent: [], seen: false });
    expect(added.id).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(ZONES.map((zone) => zone.id)).not.toContain(added.id);

    again(ferry());
    fireEvent.click(screen.getByRole('button', { name: /remove zone/i }));
    act(() => void vi.advanceTimersByTime(1000));
    const calls = onUpdate.mock.calls.filter(([id, updates]) => id === 'loc-ferry-landing' && 'zones' in updates);
    expect(calls.length, 'removing the last zone wrote nothing').toBeGreaterThan(0);
    expect(calls[calls.length - 1][1].zones, 'an empty zone list is stored as absent, never []').toBeUndefined();
  });

  it('sets whose lair the place is and its regional effects', () => {
    vi.useFakeTimers();
    const { onUpdate, inside } = writes();
    const { again } = show(mill(), onUpdate);
    const owner = screen.getByLabelText(/^lair of$/i) as HTMLSelectElement;
    const offered = Array.from(owner.options).map((option) => option.value);
    expect(offered).toEqual(expect.arrayContaining(['', 'npc-warden', 'npc-osric']));
    fireEvent.change(owner, { target: { value: 'npc-osric' } });
    act(() => void vi.advanceTimersByTime(1000));
    expect(lastWritten(onUpdate, 'loc-mill', 'lair')).toEqual({ of: 'npc-osric' });

    again(sluice());
    type(screen.getByLabelText(/^regional effects$/i), 'The reeds lean toward the bridge.');
    act(() => void vi.advanceTimersByTime(1000));
    expect(lastWritten(onUpdate, 'loc-old-sluice', 'lair')).toEqual({
      of: 'npc-warden',
      regionalEffects: 'The reeds lean toward the bridge.',
    });
    expect(inside.every((doc) => doc === DOC), `writes ran inside ${JSON.stringify(inside)}`).toBe(true);
  });

  it('an old place without zones or a lair is never rewritten by being shown', () => {
    vi.useFakeTimers();
    const { onUpdate } = writes();
    const { again, unmount } = show(mill(), onUpdate);
    expect(boxes(/^zone label$/i)).toHaveLength(0);
    expect((screen.getByLabelText(/^lair of$/i) as HTMLSelectElement).value).toBe('');
    again(place('loc-hollowmere', 'Hollowmere'));
    act(() => void vi.advanceTimersByTime(1000));
    unmount();
    expect(wroteKey(onUpdate, 'zones') || wroteKey(onUpdate, 'lair'), 'an old place was written zones or a lair').toBe(false);
  });
});
