// @vitest-environment jsdom
/**
 * W8e — every box the NPC editor labels itself is named by that label (`<label htmlFor>` and the
 * box's `id`), so a screen reader, and a test, find the Description box by its label. Two editors
 * on one page (a draft preview beside the editor) never share an id.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign, NPC } from '../../types/index';
import { TEST_TIMEOUT } from '../helpers/waits';

// Each test renders the NPC editor: at load ~20 one took 3.7 s of CI's default 5 s a test, so the
// file's tests get a loaded machine's budget.
vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('../../services/aiService', () => ({
  generateEnhancedText: vi.fn(),
}));

const storeState = { campaigns: [], activeCampaignId: null, saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' };
vi.mock('../../services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
    updateNpc: vi.fn(),
    updateLocation: vi.fn(),
  },
}));

const { NpcEditor } = await import('../../components/editors/NpcEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');

const serah = {
  id: 'npc-1',
  name: 'Serah Vantt',
  description: 'Harbourmaster, salt-bleached coat.',
  traits: 'Counts on her fingers when lying.',
  motivations: 'Keep the harbour open.',
  secrets: 'She sold the lighthouse keys.',
  backstory: 'Born on the breakwater.',
  stats: '',
  exampleQuote: '',
  knowsPlayerHistory: [],
  relationships: [],
  history: [],
  mentionedEntityIds: [],
} as unknown as NPC;

const campaign = {
  id: 'camp-1', title: 'Ashfall',
  npcs: [serah], locations: [], factions: [], items: [], adventures: [],
  articles: [], sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
} as unknown as Campaign;

const editor = (npc: NPC = serah) => (
  <NpcEditor npc={npc} factions={[]} campaign={campaign} onUpdate={vi.fn()} onDelete={() => {}} isMockMode />
);

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('NpcEditor — each label names its box', () => {
  it('the Description box is found by its label', () => {
    render(<ConfirmDialogProvider>{editor()}</ConfirmDialogProvider>);
    const box = screen.getByLabelText('Description') as HTMLTextAreaElement;
    expect(box.tagName).toBe('TEXTAREA');
    expect(box.value).toBe('Harbourmaster, salt-bleached coat.');
    expect(screen.getByRole('combobox', { name: 'Description' })).toBe(box);
  });

  it('so are the name, the faction and the other boxes the editor labels', () => {
    render(<ConfirmDialogProvider>{editor()}</ConfirmDialogProvider>);
    expect((screen.getByLabelText('NPC Name') as HTMLInputElement).value).toBe('Serah Vantt');
    expect(screen.getByLabelText('Faction').tagName).toBe('SELECT');
    expect((screen.getByLabelText('Personality Traits') as HTMLTextAreaElement).value).toBe('Counts on her fingers when lying.');
    fireEvent.click(screen.getByRole('tab', { name: /personality/i }));
    expect((screen.getByLabelText('Motivations') as HTMLTextAreaElement).value).toBe('Keep the harbour open.');
    expect((screen.getByLabelText('Secrets') as HTMLTextAreaElement).value).toBe('She sold the lighthouse keys.');
    expect((screen.getByLabelText('Backstory') as HTMLTextAreaElement).value).toBe('Born on the breakwater.');
  });

  it('two editors on one page never share an id', () => {
    render(
      <ConfirmDialogProvider>
        {editor()}
        {editor({ ...serah, id: 'preview', description: 'A draft.' } as NPC)}
      </ConfirmDialogProvider>,
    );
    const boxes = screen.getAllByLabelText('Description') as HTMLTextAreaElement[];
    expect(boxes.map((box) => box.value)).toEqual(['Harbourmaster, salt-bleached coat.', 'A draft.']);
    expect(new Set(boxes.map((box) => box.id)).size).toBe(2);
  });
});
