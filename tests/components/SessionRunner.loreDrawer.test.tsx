// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Campaign, SessionLog } from '../../types/index';
import { ToastProvider } from '../../hooks/useToast';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { createDefaultScene, createDefaultSession } from '../../utils/entityUtils';
import { STAT_BLOCK_FORMAT } from '../../utils/statBlock5e/readStatBlock';
import { TEST_TIMEOUT } from '../helpers/waits';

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
    recordPartyLearned: vi.fn(() => true),
    getActiveCampaign: vi.fn(),
    subscribe: () => () => {},
    getState: () => ({
      campaigns: [],
      activeCampaignId: null,
      appStatus: 'editing',
      saveStatus: 'idle',
      lastSavedAt: null,
    }),
  },
}));

vi.mock('@/services/campaignService', () => ({ campaignService: h.store }));

const { SessionRunner } = await import('../../components/views/SessionRunner');

const makeCampaign = (over: Partial<Campaign> = {}): Campaign => ({
  id: 'camp-1',
  title: 'Ashfall',
  setting: 'A dying maritime empire',
  settingType: 'custom',
  dmStyle: 'power',
  featureOverrides: { 'combat-tracker': true, 'secrets-tracker': true },
  npcs: [
    {
      id: 'npc-1',
      name: 'Mara Ledgerkeeper',
      description: 'Guards the brass harbor ledger.',
      traits: 'watchful',
      backstory: '',
      motivations: 'Keep the harbor records intact.',
      secrets: '',
      stats: '',
      exampleQuote: '',
      knowsPlayerHistory: [],
      relationships: [],
      history: [],
    },
  ],
  locations: [
    {
      id: 'loc-1',
      name: 'The Brass Harbor',
      description: 'Lantern-lit piers above the ash tide.',
      secrets: '',
      subLocationIds: [],
      history: [],
    },
  ],
  factions: [
    {
      id: 'fac-1',
      name: 'Harbor Guild',
      description: 'Controls customs and Pilot boats.',
      goals: 'Keep the sea lanes open.',
      resources: '',
      secrets: '',
      history: [],
    },
  ],
  items: [],
  adventures: [
    {
      id: 'adv-1',
      title: 'Tides of Ash',
      level: 3,
      hook: '',
      theme: '',
      scenes: [
        {
          ...createDefaultScene(),
          id: 'scene-1',
          title: 'Arrival at the Pier',
          status: 'in-progress' as const,
          npcIds: ['npc-1'],
          locationId: 'loc-1',
        },
      ],
    },
  ],
  articles: [
    {
      id: 'art-1',
      title: 'Charter of the Brass Ledger',
      category: 'lore',
      content: 'Every vessel entering Ashfall must sign the brass ledger before midnight.',
      subArticleIds: [],
    },
  ],
  sessionLogs: [],
  playerCharacters: [],
  plots: [],
  notes: [],
  secrets: [],
  ...over,
} as unknown as Campaign);

const makeSession = (over: Partial<SessionLog> = {}): SessionLog => ({
  ...createDefaultSession(),
  id: 'log-1',
  title: 'Session 1',
  status: 'active',
  startedAt: new Date().toISOString(),
  ...over,
} as SessionLog);

beforeEach(() => {
  Object.values(h.store).forEach(fn => {
    if (typeof fn === 'function' && 'mockClear' in fn) {
      (fn as ReturnType<typeof vi.fn>).mockClear();
    }
  });
});

afterEach(cleanup);

describe('SessionRunner in-place lore drawer', () => {
  it('opens Look up lore, searches campaign lore, and closes while preserving unfinished stage and session notes', () => {
    const campaign = makeCampaign({ activeSessionId: 'log-1', activeSceneId: 'scene-1' });
    const session = makeSession({ adventureId: 'adv-1', plannedSceneIds: ['scene-1'] });

    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <SessionRunner
            campaign={campaign}
            sessionLog={session}
            isMockMode
            onEndSession={() => {}}
            onOpenCoach={() => {}}
          />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );

    const stageFocusInput = screen.getByLabelText("What's happening right now") as HTMLInputElement;
    fireEvent.change(stageFocusInput, { target: { value: 'Unfinished stage note: Mara checks the seal' } });
    expect(stageFocusInput.value).toBe('Unfinished stage note: Mara checks the seal');

    const sessionNoteInput = screen.getByLabelText('Session note input') as HTMLInputElement;
    fireEvent.change(sessionNoteInput, { target: { value: 'Draft running log note before lore lookup' } });
    expect(sessionNoteInput.value).toBe('Draft running log note before lore lookup');

    fireEvent.click(screen.getByRole('button', { name: /look up lore/i }));

    const dialog = screen.getByRole('dialog', { name: 'Look up lore' });
    expect(dialog).toBeTruthy();

    const searchInput = within(dialog).getByLabelText('Search campaign lore');
    fireEvent.change(searchInput, { target: { value: 'Charter' } });
    expect(within(dialog).getByText('Charter of the Brass Ledger')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: /close lore lookup/i }));
    expect(screen.queryByRole('dialog', { name: 'Look up lore' })).toBeNull();

    expect((screen.getByLabelText("What's happening right now") as HTMLInputElement).value).toBe(
      'Unfinished stage note: Mara checks the seal',
    );
    expect((screen.getByLabelText('Session note input') as HTMLInputElement).value).toBe(
      'Draft running log note before lore lookup',
    );
  });

  it('wraps Quick tools menu ArrowUp to the last item even before focus enters a menuitem', () => {
    const campaign = makeCampaign({ activeSessionId: 'log-1', activeSceneId: 'scene-1' });
    const session = makeSession({ adventureId: 'adv-1', plannedSceneIds: ['scene-1'] });

    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <SessionRunner
            campaign={campaign}
            sessionLog={session}
            isMockMode
            onEndSession={() => {}}
            onOpenCoach={() => {}}
          />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );

    const trigger = screen.getByRole('button', { name: 'Quick tools' });
    trigger.focus();
    fireEvent.click(trigger);

    const menu = screen.getByRole('menu', { name: 'Quick tools' });
    const items = within(menu).getAllByRole('menuitem');
    expect(items.length).toBeGreaterThan(2);

    // Before rAF focuses items[0], activeElement is still trigger (currentIdx === -1).
    trigger.focus();
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[items.length - 1]);

    // Wrapping forward from last item goes to items[0].
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
  });
});

describe('SessionRunner starting a fight', () => {
  it('gives each foe its stat block numbers and its own record, not 10 HP', () => {
    const base = makeCampaign();
    const campaign = makeCampaign({
      activeSessionId: 'log-1',
      npcs: [{
        ...base.npcs[0],
        kind: 'creature',
        statBlock: { format: STAT_BLOCK_FORMAT, name: 'Mara Ledgerkeeper', cr: '5', ac: { value: 17 }, hp: { average: 93 } },
      }],
    });
    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <SessionRunner
            campaign={campaign}
            sessionLog={makeSession({ stage: { npcIds: ['npc-1'] } })}
            isMockMode
            onEndSession={() => {}}
            onOpenCoach={() => {}}
          />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /combat/i })[0]);
    expect(h.store.updateEncounter).toHaveBeenCalledWith(expect.objectContaining({
      combatants: [expect.objectContaining({ npcId: 'npc-1', type: 'monster', hp: 93, maxHp: 93, ac: 17, cr: '5', notes: 'watchful' })],
    }));
  });
});
