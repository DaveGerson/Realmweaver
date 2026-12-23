// @vitest-environment jsdom
/**
 * tests/components/SceneEditor.encounter.test.tsx — a scene's prepared encounter.
 *
 * The Module Runner and the Tactical DM prepare a fight once: the scene holds its `EncounterPlan`
 * (`rw.encounter-plan/1`), and the combat tracker loads it in one click. The scene editor shows and edits the plan:
 * its title and stakes, its groups, its phases in plain words and its twists. It is GM-only as a whole.
 *
 * Names these tests rely on:
 *
 * - `SceneEditor` gets a tab named "Encounter" holding the plan.
 * - Labelled controls (a `<label htmlFor>` or `aria-label`; case does not matter): `Encounter title`, `Stakes`; per phase
 *   `Phase title`, `Trigger`, `Changes` and `Cue`. An `Add phase` button adds a phase.
 *   A group's stat block and ids show as text or in a box.
 * - Typed text commits through `useDebouncedFieldCommit` as `onUpdate(scene.id, { encounter })`, the whole plan, so a
 *   write runs inside `campaignService.inDocument` and a pending edit is flushed to the scene it was typed on.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign, EncounterPlan, Location, NPC, Scene } from '../../types/index';
import { TEST_TIMEOUT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('../../services/aiService', () => ({
  generateNpc: vi.fn(),
  generateEnhancedText: vi.fn(),
}));

const DOC = 'camp-hollowmere';
const documents = vi.hoisted(() => ({ open: [] as string[] }));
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

const { SceneEditor } = await import('../../components/editors/SceneEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');

// the field this package adds to a Scene (a type error until it exists).
const typedPlan: Scene['encounter'] = undefined;
void typedPlan;

type PreparedScene = Scene & { encounter?: EncounterPlan };

const MASK_OFF = {
  id: 'mask-off',
  title: 'The mask comes off',
  trigger: 'when the Warden is bloodied',
  changes: 'The Warden becomes npc.drowned-warden (The Drowned Warden) at 60 hp. The flood clock goes to 3.',
  cue: 'The mask splits along the old crack.',
};
const PLAN: EncounterPlan = {
  format: 'rw.encounter-plan/1',
  title: 'The rope bridge over the old sluice',
  stakes: 'Take the bridge before the sluice gates give.',
  scene: 'Two marsh reavers and their Captain hold the rope bridge; the Warden watches from the altar steps.',
  locationId: 'loc-old-sluice',
  groups: [
    {
      template: 'npc.marsh-reaver',
      count: 2,
      side: 'enemies',
      faction: 'sluice reavers',
      tacticalRole: 'mook',
      ids: ['reaver-1', 'reaver-2'],
    },
    {
      template: 'npc.reaver-captain',
      side: 'enemies',
      faction: 'sluice reavers',
      tacticalRole: 'lieutenant',
      ids: ['captain'],
    },
    {
      template: 'npc.the-warden',
      side: 'enemies',
      faction: 'the drowned',
      tacticalRole: 'boss',
      ids: ['warden'],
    },
  ],
  objectives: [{ id: 'bridge', label: 'Take the rope bridge', faction: 'party' }],
  hazards: [{ id: 'flood', label: 'The sluice gates give', segments: 4, effectHint: 'At 4 the water takes the cave mouth.' }],
  phases: [MASK_OFF],
  twists: ["The Captain will trade the sluice key for his men's lives."],
  lairOf: 'warden',
};

function scene(id: string, title: string, encounter?: EncounterPlan): PreparedScene {
  return {
    id,
    title,
    type: 'combat',
    status: 'planned',
    readAloudText: 'A rope bridge sways over the old sluice.',
    gmNotes: '',
    skillChecks: [],
    rewards: '',
    locationId: 'loc-old-sluice',
    npcIds: [],
    ...(encounter ? { encounter: structuredClone(encounter) } : {}),
  } as PreparedScene;
}

const BRIDGE = () => scene('scene-bridge', 'The bridge over the old sluice', PLAN);
const CAUSEWAY_PLAN: EncounterPlan = {
  format: 'rw.encounter-plan/1',
  title: 'The toll gate on the causeway',
  groups: [{ template: 'npc.marsh-reaver', side: 'enemies', ids: ['reaver-9'] }],
};
const CAUSEWAY = () => scene('scene-causeway', 'The causeway', CAUSEWAY_PLAN);
const FERRY = () => scene('scene-ferry', 'At the Ferry Landing');

const campaign = {
  id: DOC,
  title: 'Hollowmere',
  npcs: [],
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

type OnUpdate = (id: string, updates: Partial<PreparedScene>) => void;

function writes() {
  const inside: string[] = [];
  const onUpdate = vi.fn<OnUpdate>(() => {
    inside.push(documents.open[documents.open.length - 1] ?? '(none)');
  });
  return { onUpdate, inside };
}

function editorFor(current: PreparedScene, onUpdate: OnUpdate) {
  return (
    <ConfirmDialogProvider>
      <SceneEditor
        scene={current}
        allNpcs={[] as NPC[]}
        allLocations={[] as Location[]}
        campaign={campaign}
        onUpdate={onUpdate as (id: string, updates: Partial<Scene>) => void}
        onDelete={() => {}}
        isMockMode={false}
      />
    </ConfirmDialogProvider>
  );
}

function openEncounter(): void {
  const tab = screen.queryByRole('tab', { name: /^encounter( plan)?$/i });
  expect(tab, 'the scene editor has no "Encounter" tab').not.toBeNull();
  if (tab && tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab);
}

function show(current: PreparedScene, onUpdate: OnUpdate) {
  const view = render(editorFor(current, onUpdate));
  openEncounter();
  return {
    ...view,
    again: (next: PreparedScene) => {
      view.rerender(editorFor(next, onUpdate));
      openEncounter();
    },
  };
}

function box(label: RegExp, index = 0): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  const found = screen.getAllByLabelText(label) as Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>;
  expect(found.length, `no control labelled ${label}`).toBeGreaterThan(index);
  return found[index];
}

function type(target: HTMLElement, value: string): void {
  fireEvent.change(target, { target: { value } });
}

/** Everything the editor shows: its text and the value of every box. */
function seen(): string {
  const values = Array.from(document.body.querySelectorAll('input, textarea, select')).map((el) => (el as HTMLInputElement).value);
  return [document.body.textContent ?? '', ...values].join('\n');
}

function lastPlan(onUpdate: ReturnType<typeof writes>['onUpdate'], id: string): EncounterPlan {
  const found = onUpdate.mock.calls.filter(([written, updates]) => written === id && 'encounter' in updates);
  expect(found.length, `no { encounter } was written for ${id}`).toBeGreaterThan(0);
  return found[found.length - 1][1].encounter as EncounterPlan;
}

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('SceneEditor: a scene’s prepared encounter', () => {
  it('shows the plan: its title, groups, phase and twist', () => {
    const { onUpdate } = writes();
    show(BRIDGE(), onUpdate);
    expect(box(/^encounter title$/i).value).toBe(PLAN.title);
    expect(box(/^stakes$/i).value).toBe(PLAN.stakes);
    const text = seen();
    for (const template of ['npc.marsh-reaver', 'npc.reaver-captain', 'npc.the-warden']) expect(text).toContain(template);
    expect(box(/^phase title$/i).value).toBe(MASK_OFF.title);
    expect(box(/^trigger$/i).value).toBe(MASK_OFF.trigger);
    expect(box(/^changes$/i).value).toBe(MASK_OFF.changes);
    expect(box(/^cue$/i).value).toBe(MASK_OFF.cue);
    expect(text).toContain("The Captain will trade the sluice key for his men's lives.");
    expect(onUpdate, 'showing the plan wrote to the scene').not.toHaveBeenCalled();
  });

  it('edits the plan through useDebouncedFieldCommit, inside the document, and keeps every other field', () => {
    vi.useFakeTimers();
    const { onUpdate, inside } = writes();
    show(BRIDGE(), onUpdate);
    type(box(/^encounter title$/i), 'The bridge in the fog');
    type(box(/^trigger$/i), 'when the Warden is first wounded');
    expect(onUpdate.mock.calls.some(([, u]) => 'encounter' in u), 'a keystroke wrote at once').toBe(false);
    act(() => void vi.advanceTimersByTime(1000));
    expect(lastPlan(onUpdate, 'scene-bridge')).toEqual({
      ...PLAN,
      title: 'The bridge in the fog',
      phases: [{ ...MASK_OFF, trigger: 'when the Warden is first wounded' }],
    });
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.every((doc) => doc === DOC), `writes ran inside ${JSON.stringify(inside)}`).toBe(true);
  });

  it('adds a phase in plain words, with an id of its own and no status', () => {
    vi.useFakeTimers();
    const { onUpdate } = writes();
    show(BRIDGE(), onUpdate);
    fireEvent.click(screen.getByRole('button', { name: /add phase/i }));
    type(box(/^phase title$/i, 1), 'The gates give');
    type(box(/^trigger$/i, 1), 'when the flood clock fills');
    type(box(/^changes$/i, 1), 'The water takes the cave mouth; everyone there is swept off the bank.');
    act(() => void vi.advanceTimersByTime(1000));
    const phases = lastPlan(onUpdate, 'scene-bridge').phases ?? [];
    expect(phases[0]).toEqual(MASK_OFF);
    expect(phases[1]).toMatchObject({
      title: 'The gates give',
      trigger: 'when the flood clock fills',
      changes: 'The water takes the cave mouth; everyone there is swept off the bank.',
    });
    expect(phases[1].id).toMatch(/^[a-z0-9-]{1,80}$/);
    expect(phases[1].id).not.toBe(MASK_OFF.id);
    expect(phases[1]).not.toHaveProperty('status');
  });

  it('flushes a pending plan edit to the scene it was typed on when the editor moves to another', () => {
    vi.useFakeTimers();
    const { onUpdate, inside } = writes();
    const { again } = show(BRIDGE(), onUpdate);
    type(box(/^stakes$/i), 'Hold the bridge until dawn.');
    const before = onUpdate.mock.calls.length;
    again(CAUSEWAY());
    const flushed = onUpdate.mock.calls.slice(before).filter(([, updates]) => 'encounter' in updates);
    expect(flushed.length, 'moving to another scene did not flush the pending plan edit').toBe(1);
    expect(flushed[0][0]).toBe('scene-bridge');
    expect((flushed[0][1].encounter as EncounterPlan).stakes).toBe('Hold the bridge until dawn.');
    expect(inside[inside.length - 1]).toBe(DOC);
    expect(box(/^encounter title$/i).value).toBe(CAUSEWAY_PLAN.title);
    act(() => void vi.advanceTimersByTime(1000));
    expect(onUpdate.mock.calls.some(([id, updates]) => id === 'scene-causeway' && 'encounter' in updates)).toBe(false);
  });

  it('keeps a new line begun in the twists box, so a second twist can be typed', () => {
    vi.useFakeTimers();
    const { onUpdate } = writes();
    show(BRIDGE(), onUpdate);
    const twists = box(/^twists/i);
    const first = PLAN.twists![0];
    type(twists, `${first}\n`);
    expect(twists.value, 'the new line just begun was dropped from the box').toBe(`${first}\n`);
    type(twists, `${first}\nThe Warden remembers the party's grandmother.`);
    act(() => void vi.advanceTimersByTime(1000));
    expect(lastPlan(onUpdate, 'scene-bridge').twists).toEqual([first, "The Warden remembers the party's grandmother."]);
  });

  it('a scene without a plan is never given one by being shown', () => {
    vi.useFakeTimers();
    const { onUpdate } = writes();
    const { again, unmount } = show(FERRY(), onUpdate);
    again(scene('scene-quay', 'On the quay'));
    act(() => void vi.advanceTimersByTime(1000));
    unmount();
    expect(onUpdate.mock.calls.some(([, updates]) => 'encounter' in updates), 'a plan was written to a scene that had none').toBe(
      false,
    );
  });
});
