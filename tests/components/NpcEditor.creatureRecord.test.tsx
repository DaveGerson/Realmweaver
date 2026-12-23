// @vitest-environment jsdom
/**
 * tests/components/NpcEditor.creatureRecord.test.tsx — a GM marks an NPC record as a creature record 
 * (`NPC.kind?: "creature"`).
 *
 * A GM can keep an unnamed monster as setting content: a record marked as a creature, listed
 * by the Bestiary. The stat tab holds a "Creature
 * record" switch. It writes `kind: "creature"` (or clears it) on the record, keeps the GM on the stat tab either way,
 * and the Bestiary then lists the record.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign, NPC } from '../../types/index';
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

const Providers: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ToastProvider>
    <ConfirmDialogProvider>{children}</ConfirmDialogProvider>
  </ToastProvider>
);

function record(id: string, name: string, extra: Record<string, unknown> = {}): NPC {
  return {
    id,
    name,
    description: `${name}, of the fen.`,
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

/** An unnamed monster the GM made as an NPC record (invented: the sluice fight). */
const HAG = record('npc-sluice-hag', 'Sluice Hag', {
  statBlock: {
    format: 'rw.stat-block-5e/1',
    name: 'Sluice Hag',
    ac: { value: 14 },
    hp: { average: 39 },
    source: { kind: 'authored' },
  },
});
const ILSA = record('npc-ilsa', 'Ilsa Marren');

const campaign = { id: 'camp-hollowmere', title: 'Hollowmere', npcs: [ILSA, HAG] } as unknown as Campaign;

const statsTab = () => screen.getByRole('tab', { name: /stats/i });
const creatureSwitch = () => screen.getByRole('switch', { name: /^creature record$/i });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  (Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('marking a creature record', () => {
  it('the stat tab marks and unmarks a record as a creature, and the GM stays on the tab', () => {
    const onUpdate = vi.fn();
    const editor = (npc: NPC) => (
      <NpcEditor npc={npc} factions={[]} campaign={campaign} onUpdate={onUpdate} onDelete={() => {}} isMockMode />
    );
    const { rerender } = render(editor(HAG), { wrapper: Providers });
    fireEvent.click(statsTab());
    expect(creatureSwitch().getAttribute('aria-checked')).toBe('false');

    fireEvent.click(creatureSwitch());
    expect(onUpdate).toHaveBeenLastCalledWith('npc-sluice-hag', { kind: 'creature' });
    // The store answers with the marked record: the same tab stays open and the switch shows the mark.
    const marked = { ...HAG, kind: 'creature' as const };
    rerender(editor(marked));
    expect(statsTab().getAttribute('aria-selected'), 'marking the record moved the GM off the stat tab').toBe('true');
    expect(creatureSwitch().getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText(/^(ac|armor class)$/i) as HTMLInputElement).value).toBe('14');

    fireEvent.click(creatureSwitch());
    expect(onUpdate).toHaveBeenLastCalledWith('npc-sluice-hag', { kind: undefined });
    rerender(editor({ ...HAG }));
    expect(statsTab().getAttribute('aria-selected'), 'unmarking the record moved the GM off the stat tab').toBe('true');
    expect(creatureSwitch().getAttribute('aria-checked')).toBe('false');
    // Only the mark was written: the block was never rewritten by the switch.
    expect(onUpdate.mock.calls.every(([, updates]) => Object.keys(updates).join() === 'kind')).toBe(true);
  });

  it('a marked record is listed by the Bestiary, and an empty Bestiary says where the mark is', () => {
    const { rerender } = render(
      <NpcDashboard npcs={[ILSA, HAG]} onNpcCreated={() => {}} onSelectNpc={() => {}} isMockMode />,
      { wrapper: Providers },
    );
    fireEvent.click(screen.getByRole('button', { name: /^bestiary\b/i }));
    expect(screen.getByText(/Turn on “Creature record” on an NPC’s Stats & Combat tab/)).toBeTruthy();

    rerender(
      <NpcDashboard
        npcs={[ILSA, { ...HAG, kind: 'creature' }]}
        onNpcCreated={() => {}}
        onSelectNpc={() => {}}
        isMockMode
      />,
    );
    const names = Array.from(document.querySelectorAll('button h3')).map((h) => (h.textContent ?? '').trim());
    expect(names).toEqual(['Sluice Hag']);
  });
});
