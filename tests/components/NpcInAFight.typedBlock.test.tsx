// @vitest-environment jsdom
/**
 * tests/components/NpcInAFight.typedBlock.test.tsx — main's illustrated person page meets the fight's typed stat
 * block (the fight port, step 3).
 *
 * The illustrated page reads a record's stat block as sentences under "In a fight." (`components/editors/npc/
 * NpcInAFight.tsx`). The builder now stores the typed `rw.stat-block-5e/1` block, whose armor
 * class and hit points are objects (`{value, text}`, `{average, formula}`), so the page reads a typed block through the
 * twin reader (`utils/statBlock5e/readStatBlock`): its numbers, its legendary and lair actions. An untyped blob reads
 * as it always did, and a creature record is not called a person.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Campaign, NPC } from '../../types/index';
import type { StatBlock5e } from '../../types/StatBlock5e';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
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
    inDocument: <R,>(_docId: string, write: () => R): R => write(),
  },
}));

const { NpcEditor } = await import('../../components/editors/NpcEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');
const { ToastProvider } = await import('../../hooks/useToast');

/** An invented warden of the old sluice, as the builder stores it now. */
const WARDEN: StatBlock5e = {
  format: 'rw.stat-block-5e/1',
  name: 'Warden of the Sluice',
  size: 'large',
  creatureType: 'undead',
  alignment: 'neutral evil',
  cr: '7',
  ac: { value: 16, text: 'barnacled plate' },
  hp: { average: 110, formula: '13d10+39' },
  speed: { walk: 30, swim: 40 },
  abilities: { str: 19, dex: 10, con: 16, int: 11, wis: 14, cha: 15 },
  saves: { con: 6 },
  actions: [{ name: 'Sluice Hook', text: 'Melee Attack Roll: +7, reach 10 ft. Hit: 13 (2d8 + 4) Piercing damage.' }],
  legendary: { uses: 3, actions: [{ name: 'Undertow', text: 'One creature within 10 feet is pulled 10 feet.', cost: 1 }] },
  lair: { regionalEffects: 'Fog thickens on the fen.', lairActions: [{ name: 'Rising Water', text: 'The sluice floods.' }] },
};

const campaign = {
  id: 'camp-hollowmere',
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

function record(statBlock: unknown, extra: Partial<NPC> = {}): NPC {
  return {
    id: 'npc-warden',
    name: 'Warden of the Sluice',
    description: 'A drowned guard in barnacled plate.',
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
    statBlock,
    ...extra,
  } as unknown as NPC;
}

function show(npc: NPC) {
  return render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <NpcEditor npc={npc} factions={[]} campaign={campaign} onUpdate={vi.fn()} onDelete={() => {}} isMockMode />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  setLayoutViewport('illustrated');
});

afterEach(() => {
  cleanup();
  restoreViewport();
  vi.restoreAllMocks();
});

describe("the illustrated person page reads the fight's typed stat block", () => {
  it('says its armor class, hit points and speed, and lists its actions, legendary actions and lair actions', () => {
    show(record(structuredClone(WARDEN)));
    const block = screen.getByRole('group', { name: '5.5e stat block' });
    const text = block.textContent ?? '';
    expect(text).toContain('Large undead, neutral evil.');
    expect(text).toMatch(/armour class 16 \(barnacled plate\)/i);
    expect(text).toContain('110 hit points (13d10+39)');
    expect(text).toContain('speed 30 ft., swim 40 ft.');
    expect(text).toContain('challenge 7');
    expect(text).toContain('Strength 19 (+4),');
    expect(text).toContain('Constitution 16 (+3, save +6)');
    for (const feature of [...WARDEN.actions!, ...WARDEN.legendary!.actions, ...WARDEN.lair!.lairActions!]) {
      expect(text).toContain(feature.name);
      expect(text).toContain(feature.text);
    }
    expect(within(block).getByText(/^Legendary actions$/i)).toBeTruthy();
    expect(within(block).getByText(/^Lair actions$/i)).toBeTruthy();
  });

  it('an untyped blob reads as it did before the typed block', () => {
    show(
      record({
        name: 'Warden of the Sluice',
        size: 'Large',
        creatureType: 'Undead',
        ac: 16,
        hp: 110,
        hitDice: '13d10 + 39',
        speed: '30 ft.',
        cr: '7',
        actions: [{ name: 'Sluice Hook', description: '+7 to hit, reach 10 ft.' }],
      }),
    );
    const block = screen.getByRole('group', { name: '5.5e stat block' });
    expect(within(block).getByText('Large Undead. Armour class 16, 110 hit points (13d10 + 39), speed 30 ft., challenge 7.')).toBeTruthy();
  });

  it('a creature record is a creature on its page, not a person', () => {
    const { rerender } = show(record(structuredClone(WARDEN), { kind: 'creature' }));
    expect(screen.getByText('A creature')).toBeTruthy();
    expect(screen.queryByText('A person')).toBeNull();
    rerender(
      <ToastProvider>
        <ConfirmDialogProvider>
          <NpcEditor npc={record(structuredClone(WARDEN))} factions={[]} campaign={campaign} onUpdate={vi.fn()} onDelete={() => {}} isMockMode />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
    expect(screen.getByText('A person')).toBeTruthy();
  });
});
