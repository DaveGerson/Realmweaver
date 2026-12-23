// @vitest-environment jsdom
/**
 * tests/components/NpcDashboard.bestiary.test.tsx — creature records and the bestiary
 * (`NPC.kind?: "creature"`).
 *
 * An unnamed monster is setting content: an NPC record marked `kind: "creature"`, kept once and reused in every fight
 * (the Digital-First DM's reaver captain at the sluice). The NPC dashboard's bestiary filter lists those records only;
 * one opens in the NPC editor on its stat tab, where its block is.
 *
 * Names these tests rely on: the filter is a control whose accessible name is "Bestiary" (a tab,
 * a button, a radio or a checkbox; case does not matter). Turned off (the same control again, when it is a toggle, or
 * a control named "All"), every NPC is listed. Only `kind === "creature"` is a creature record. A creature record
 * opens on the "Stats & Combat" tab; a named NPC still opens on "Identity".
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign, NPC } from '../../types/index';
import type { StatBlock5e } from '../../types/StatBlock5e';
import { TEST_TIMEOUT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('../../services/aiService', () => ({
  generateEnhancedText: vi.fn(),
}));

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
    updateNpc: vi.fn(),
    updateLocation: vi.fn(),
    inDocument: <R,>(_docId: string, write: () => R): R => write(),
  },
}));

const { NpcDashboard } = await import('../../components/dashboards/NpcDashboard');
const { NpcEditor } = await import('../../components/editors/NpcEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');
const { ToastProvider } = await import('../../hooks/useToast');

// a record says it is a creature (`types/NPC.ts`). `npm run typecheck` checks this line; it does nothing
// at run time.
const creatureKind: NPC['kind'] = 'creature';

const Providers: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ToastProvider>
    <ConfirmDialogProvider>{children}</ConfirmDialogProvider>
  </ToastProvider>
);

/** Reaver Captain, and the marsh reavers who follow him (invented, the sluice fight). */
const CAPTAIN_BLOCK: StatBlock5e = {
  format: 'rw.stat-block-5e/1',
  name: 'Reaver Captain',
  size: 'medium',
  creatureType: 'humanoid',
  cr: '3',
  ac: { value: 15, text: 'studded leather, shield' },
  hp: { average: 52, formula: '8d8+16' },
  speed: { walk: 30 },
  actions: [{ name: 'Longsword', text: 'Melee Attack Roll: +4, reach 5 ft. Hit: 6 (1d8 + 2) Slashing damage.' }],
  source: { kind: 'authored' },
};
const REAVER_BLOCK: StatBlock5e = {
  format: 'rw.stat-block-5e/1',
  name: 'Marsh Reaver',
  cr: '1/2',
  ac: { value: 13 },
  hp: { average: 16 },
  actions: [{ name: 'Scimitar', text: 'Melee Attack Roll: +4, reach 5 ft. Hit: 4 (1d6 + 1) Slashing damage.' }],
  source: { kind: 'authored' },
};

function record(id: string, name: string, extra: Record<string, unknown> = {}): NPC {
  return {
    id,
    name,
    description: `${name}, of the fen town.`,
    traits: '',
    backstory: '',
    motivations: '',
    secrets: '',
    stats: '',
    exampleQuote: '',
    knowsPlayerHistory: [],
    relationships: [],
    history: [],
    mentionedEntityIds: [],
    ...extra,
  } as unknown as NPC;
}

const ILSA = record('npc-ilsa', 'Ilsa Marren');
const BRAM = record('npc-bram', 'Bram Holt', { statBlock: REAVER_BLOCK }); // a named NPC with a block: no creature
const ODD = record('npc-odd', 'The Odd One', { kind: 'Creature' }); // not the enum value: no creature record
const CAPTAIN = record('npc-reaver-captain', 'Reaver Captain', { kind: creatureKind, statBlock: CAPTAIN_BLOCK });
const REAVER = record('npc-marsh-reaver', 'Marsh Reaver', { kind: 'creature', statBlock: REAVER_BLOCK });

const campaign = {
  id: 'camp-hollowmere',
  title: 'Hollowmere',
  npcs: [ILSA, BRAM, ODD, CAPTAIN, REAVER],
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

/** The names on the dashboard's cards, in order. */
function cardNames(): string[] {
  return Array.from(document.querySelectorAll('button h3')).map((h) => (h.textContent ?? '').trim());
}

/** The bestiary filter, whatever control it is. */
function bestiary(): HTMLElement {
  for (const role of ['tab', 'button', 'radio', 'checkbox'] as const) {
    const found = screen.queryAllByRole(role, { name: /^bestiary\b/i });
    if (found.length === 1) return found[0];
  }
  throw new Error('missing: the NPC dashboard has no control named "Bestiary"');
}

/** The filter turned off: the same control when it is a toggle, else a control named "All". */
function everyone(): void {
  const filter = bestiary();
  const toggle =
    filter.getAttribute('role') === 'checkbox' ||
    (filter as HTMLInputElement).type === 'checkbox' ||
    filter.hasAttribute('aria-pressed');
  if (toggle) {
    fireEvent.click(filter);
    return;
  }
  for (const role of ['tab', 'button', 'radio'] as const) {
    const all = screen.queryAllByRole(role, { name: /^all\b/i });
    if (all.length === 1) {
      fireEvent.click(all[0]);
      return;
    }
  }
  throw new Error('the bestiary filter is no toggle and there is no "All" beside it');
}

function dashboard(npcs: NPC[], onSelectNpc: (id: string) => void = () => {}) {
  return render(<NpcDashboard npcs={npcs} onNpcCreated={() => {}} onSelectNpc={onSelectNpc} isMockMode />, {
    wrapper: Providers,
  });
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  (Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the NPC dashboard’s bestiary', () => {
  it('the bestiary filter lists creature records only', () => {
    dashboard([ILSA, BRAM, ODD, CAPTAIN, REAVER]);
    expect(cardNames()).toEqual(['Ilsa Marren', 'Bram Holt', 'The Odd One', 'Reaver Captain', 'Marsh Reaver']);
    fireEvent.click(bestiary());
    expect(cardNames()).toEqual(['Reaver Captain', 'Marsh Reaver']);
    // The search still narrows it.
    fireEvent.change(screen.getByLabelText('Search NPCs'), { target: { value: 'captain' } });
    expect(cardNames()).toEqual(['Reaver Captain']);
    fireEvent.change(screen.getByLabelText('Search NPCs'), { target: { value: '' } });
    everyone();
    expect(cardNames()).toEqual(['Ilsa Marren', 'Bram Holt', 'The Odd One', 'Reaver Captain', 'Marsh Reaver']);
  });

  it('lists every creature record however many named NPCs come before them', () => {
    // The grid renders 60 cards at a time (useIncrementalList): the filter reads every record, not the window.
    const crowd = Array.from({ length: 120 }, (_, i) => record(`npc-fen-${i}`, `Fen Villager ${String(i).padStart(3, '0')}`));
    dashboard([...crowd, CAPTAIN, REAVER]);
    fireEvent.click(bestiary());
    expect(cardNames()).toEqual(['Reaver Captain', 'Marsh Reaver']);
  });

  it('a creature record opens in the NPC editor with its stat tab', () => {
    const onSelectNpc = vi.fn();
    dashboard([ILSA, CAPTAIN, REAVER], onSelectNpc);
    fireEvent.click(bestiary());
    fireEvent.click(screen.getByRole('button', { name: /Reaver Captain/ }));
    expect(onSelectNpc).toHaveBeenCalledWith('npc-reaver-captain');
    cleanup();

    const editor = (npc: NPC) => (
      <NpcEditor npc={npc} factions={[]} campaign={campaign} onUpdate={vi.fn()} onDelete={() => {}} isMockMode />
    );
    const { rerender } = render(editor(CAPTAIN), { wrapper: Providers });
    const statsTab = () => screen.getByRole('tab', { name: /stats/i });
    const identityTab = () => screen.getByRole('tab', { name: /identity/i });
    expect(statsTab().getAttribute('aria-selected'), 'a creature record opened on another tab').toBe('true');
    // Its block is there at once: the stat block editor, with the record's numbers.
    expect((screen.getByLabelText(/^(ac|armor class)$/i) as HTMLInputElement).value).toBe('15');
    expect((screen.getByLabelText(/^(hp|hit points)$/i) as HTMLInputElement).value).toBe('52');

    // The same mounted editor moves to a named NPC (Identity, as today) and back to a creature (its stat tab).
    rerender(editor(ILSA));
    expect(identityTab().getAttribute('aria-selected')).toBe('true');
    rerender(editor(REAVER));
    expect(statsTab().getAttribute('aria-selected')).toBe('true');
    expect((screen.getByLabelText(/^(hp|hit points)$/i) as HTMLInputElement).value).toBe('16');
  });
});
