// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirstCampaignWizard } from '@/components/views/FirstCampaignWizard';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { generateStarterAdventure, generateStarterLocations, generateStarterNpcs } from '@/services/aiService';
import { campaignService } from '@/services/campaignService';
import { createDefaultLocation, createDefaultNpc, createDefaultScene } from '@/utils/entityUtils';
import { TEST_TIMEOUT, WAIT } from '@/tests/helpers/waits';
import { lastSignal } from '../../helpers/aiSignals';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
vi.mock('@/services/aiService', () => ({
  generateStarterNpcs: vi.fn(),
  generateStarterLocations: vi.fn(),
  generateStarterAdventure: vi.fn(),
}));

const setting = 'A dockside market trades in stolen memories.';
const adventure = { title: 'The toll', hook: 'Take the ferry.', level: 1, theme: 'Mystery' };
const dock = { ...createDefaultScene(), title: 'The crossing', readAloudText: 'Piper waits at the quay.' };
const campaign = () => campaignService.getActiveCampaign()!;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const save = () => fireEvent.click(button('Save All & Finish'));

async function review() {
  render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <FirstCampaignWizard worldSetting={setting} isMockMode onDismiss={vi.fn()} onComplete={vi.fn()} />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );
  for (let i = 0; i < 3; i++) {
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }, WAIT));
  }
  await screen.findByRole('button', { name: 'Save All & Finish' }, WAIT);
}

beforeEach(() => {
  campaignService.createCampaign('Low tide', setting);
  vi.mocked(generateStarterNpcs).mockResolvedValue([
    { ...createDefaultNpc(), name: 'Piper', description: 'A ferryman' },
    { ...createDefaultNpc(), name: 'Piper', description: 'A cook' },
    { ...createDefaultNpc(), name: 'Rena', aliases: ['Redcap'] },
  ]);
  vi.mocked(generateStarterLocations).mockResolvedValue([
    { ...createDefaultLocation(), name: 'Old Quay', aliases: ['The quay'] },
    { ...createDefaultLocation(), name: 'Tower' },
  ]);
  vi.mocked(generateStarterAdventure).mockImplementation(async (_, npcs, places) => ({
    ...adventure,
    scenes: [
      {
        ...dock,
        npcIds: [(npcs[1] as { id?: string }).id!, 'unknown'],
        locationId: 'The quay',
        mentionedEntityIds: ['Rena', (places[1] as { id?: string }).id!],
      },
      { ...dock, title: 'The letter', gmNotes: 'Redcap wrote this.', npcIds: ['Piper'] },
    ],
  }));
});

afterEach(() => {
  cleanup();
  for (const c of campaignService.getState().campaigns) campaignService.deleteCampaign(c.id);
  vi.clearAllMocks();
});

describe('first campaign scene links', () => {
  it('maps draft keys and unique aliases to the created records without requiring review', async () => {
    await review();
    const summary = button(/Scene links for The crossing/).textContent;
    expect(summary).toContain('At Old Quay');
    expect(summary).toContain('Cast · Piper #2');
    expect(summary).toContain('Mentions · Rena, Tower');
    save();
    const { npcs, locations, adventures, wizardDismissed } = campaign();
    expect(wizardDismissed).toBe(true);
    expect(adventures[0].scenes[0]).toMatchObject({
      npcIds: [npcs[1].id], locationId: locations[0].id,
      mentionedEntityIds: [npcs[2].id, locations[1].id],
    });
    expect(JSON.stringify(campaign())).not.toContain('_key');
    // Neither ambiguous names nor prose-only matches put someone in a scene.
    expect(adventures[0].scenes[1].npcIds).toEqual([]);
    expect(adventures[0].scenes[1].locationId).toBeUndefined();
    expect(adventures[0].scenes[1].mentionedEntityIds).toBeUndefined();
  });

  it('lets the GM disambiguate, move, remove and add mentions for one scene at a time', async () => {
    await review();
    fireEvent.click(button(/Scene links for The crossing/));
    expect(screen.getAllByText('Ambiguous name')).toHaveLength(2);
    const change = (name: RegExp, value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
    change(/A cook/, 'mention');
    change(/A ferryman/, 'cast');
    change(/Rena/, 'none');
    change(/Tower/, 'location');
    fireEvent.click(button(/Scene links for The crossing/));
    fireEvent.click(button(/Scene links for The letter/));
    expect(screen.getByRole('combobox', { name: /Rena.*Suggested/ })).toBeTruthy();
    change(/Rena/, 'mention');
    save();
    const { npcs, locations, adventures } = campaign();
    expect(adventures[0].scenes[0]).toMatchObject({
      npcIds: [npcs[0].id], locationId: locations[1].id, mentionedEntityIds: [npcs[1].id],
    });
    expect(adventures[0].scenes[1]).toMatchObject({
      npcIds: [], mentionedEntityIds: [npcs[2].id], gmNotes: 'Redcap wrote this.',
    });
  });

  it('retains renamed drafts and drops deleted or replaced keys when keeping an adventure', async () => {
    await review();
    fireEvent.click(button('Back'));
    fireEvent.click(button('Back'));
    fireEvent.change(screen.getAllByLabelText('NPC name')[1], { target: { value: 'Sable' } });
    fireEvent.click(button('Remove Rena'));
    fireEvent.click(button('Next'));
    fireEvent.click(button('Regenerate'));
    await screen.findByText('Key locations', {}, WAIT);
    fireEvent.click(button('Next'));
    fireEvent.click(button('Keep current'));
    await screen.findByRole('button', { name: 'Save All & Finish' }, WAIT);
    save();
    const { npcs, adventures } = campaign();
    const scene = adventures[0].scenes[0];
    expect(npcs[1].name).toBe('Sable');
    expect(scene.npcIds).toEqual([npcs[1].id]);
    expect(scene.locationId).toBeUndefined();
    expect(scene.mentionedEntityIds).toBeUndefined();
    expect(scene.readAloudText).toBe(dock.readAloudText);
  });

  it('saves prose without links when there is no roster', async () => {
    vi.mocked(generateStarterNpcs).mockResolvedValue([]);
    vi.mocked(generateStarterLocations).mockResolvedValue([]);
    vi.mocked(generateStarterAdventure).mockResolvedValue({ ...adventure, scenes: [dock] });
    await review();
    expect(screen.queryByRole('button', { name: /Scene links/ })).toBeNull();
    save();
    expect(campaign().adventures[0].scenes[0]).toMatchObject({ readAloudText: dock.readAloudText, npcIds: [] });
  });

  it('cannot save into or dismiss a campaign opened after setup started', async () => {
    await review();
    campaignService.createCampaign('Elsewhere', setting);
    save();
    expect(screen.getByText(/Reopen the campaign/)).toBeTruthy();
    for (const c of campaignService.getState().campaigns) {
      expect(c.npcs).toEqual([]);
      expect(c.locations).toEqual([]);
      expect(c.adventures).toEqual([]);
      expect(c.wizardDismissed).toBeFalsy();
    }
  });

  it('shows a visible Cancel button while generating starter NPCs and ignores a late response', async () => {
    let resolveNpcs!: (value: Array<Omit<ReturnType<typeof createDefaultNpc>, 'id' | 'factionId'>>) => void;
    vi.mocked(generateStarterNpcs).mockImplementationOnce(() => new Promise((resolve) => {
      resolveNpcs = resolve;
    }));

    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <FirstCampaignWizard worldSetting={setting} isMockMode onDismiss={vi.fn()} onComplete={vi.fn()} />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );

    fireEvent.click(button('Next'));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

    fireEvent.click(button('Cancel'));
    expect(lastSignal(generateStarterNpcs).aborted).toBe(true);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByText('Tell me about your world')).toBeTruthy();

    await act(async () => {
      resolveNpcs([{ ...createDefaultNpc(), name: 'Late Arrival', description: 'Should be ignored' }]);
    });

    expect(screen.getByText('Tell me about your world')).toBeTruthy();
    expect(screen.queryByDisplayValue('Late Arrival')).toBeNull();
  });

  it('cancelling a Regenerate request preserves edited NPC drafts when the late response resolves', async () => {
    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <FirstCampaignWizard worldSetting={setting} isMockMode onDismiss={vi.fn()} onComplete={vi.fn()} />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );

    fireEvent.click(button('Next'));
    await screen.findByText("Let's build your cast", {}, WAIT);

    const firstNameInput = screen.getAllByLabelText('NPC name')[0] as HTMLInputElement;
    fireEvent.change(firstNameInput, { target: { value: 'Captain Mara' } });

    let resolveRegen!: (value: Array<Omit<ReturnType<typeof createDefaultNpc>, 'id' | 'factionId'>>) => void;
    vi.mocked(generateStarterNpcs).mockImplementationOnce(() => new Promise((resolve) => {
      resolveRegen = resolve;
    }));

    fireEvent.click(button('Regenerate'));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

    fireEvent.click(button('Cancel'));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    await act(async () => {
      resolveRegen([{ ...createDefaultNpc(), name: 'Stale Replacement', description: 'Ignored' }]);
    });

    expect((screen.getAllByLabelText('NPC name')[0] as HTMLInputElement).value).toBe('Captain Mara');
    expect(screen.queryByDisplayValue('Stale Replacement')).toBeNull();
  });

  it.each([
    ['locations', generateStarterLocations, 'Next', "Let's build your cast"],
    ['regenerated people', generateStarterNpcs, 'Regenerate', "Let's build your cast"],
    ['the adventure', generateStarterAdventure, 'Next', 'Key locations'],
    ['regenerated locations', generateStarterLocations, 'Regenerate', 'Key locations'],
  ] as const)('Cancel stops the call for %s', async (_, generate, start, step) => {
    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <FirstCampaignWizard worldSetting={setting} isMockMode onDismiss={vi.fn()} onComplete={vi.fn()} />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
    fireEvent.click(button('Next'));
    await screen.findByText("Let's build your cast", {}, WAIT);
    if (step === 'Key locations') {
      fireEvent.click(button('Next'));
      await screen.findByText(step, {}, WAIT);
    }
    vi.mocked<(...args: never[]) => Promise<unknown>>(generate).mockImplementationOnce(() => new Promise(() => {}));
    fireEvent.click(button(start));
    expect(lastSignal(generate).aborted).toBe(false);
    fireEvent.click(button('Cancel'));
    expect(lastSignal(generate).aborted).toBe(true);
    expect(screen.getByText(step)).toBeTruthy();
  });

  it('keeps the new request loading state when a previously cancelled request resolves late', async () => {
    let resolveFirst!: (value: Array<Omit<ReturnType<typeof createDefaultNpc>, 'id' | 'factionId'>>) => void;
    let resolveSecond!: (value: Array<Omit<ReturnType<typeof createDefaultNpc>, 'id' | 'factionId'>>) => void;
    vi.mocked(generateStarterNpcs)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));

    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <FirstCampaignWizard worldSetting={setting} isMockMode onDismiss={vi.fn()} onComplete={vi.fn()} />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );

    fireEvent.click(button('Next'));
    fireEvent.click(button('Cancel'));
    fireEvent.click(button('Next'));
    expect(screen.getByRole('button', { name: 'Generating cast...' })).toBeTruthy();

    await act(async () => {
      resolveFirst([{ ...createDefaultNpc(), name: 'Stale NPC', description: 'Ignored' }]);
    });

    // The active second request keeps its loading label and Cancel button.
    expect(screen.getByRole('button', { name: 'Generating cast...' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

    await act(async () => {
      resolveSecond([{ ...createDefaultNpc(), name: 'Fresh NPC', description: 'Kept' }]);
    });

    expect(await screen.findByDisplayValue('Fresh NPC', {}, WAIT)).toBeTruthy();
  });

  it('starts from a published setting without asking the GM to describe it', async () => {
    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <FirstCampaignWizard
            worldSetting=""
            officialSetting="Forgotten Realms"
            campaignContext="Tone: grim"
            isMockMode
            onDismiss={vi.fn()}
            onComplete={vi.fn()}
          />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
    expect(screen.getByText(/Your campaign is set in Forgotten Realms/)).toBeTruthy();
    expect(screen.queryByText('Try a Demo World')).toBeNull();
    fireEvent.click(button('Next'));
    expect(vi.mocked(generateStarterNpcs)).toHaveBeenCalledWith(expect.stringContaining('Forgotten Realms'), true, 'Tone: grim', expect.any(AbortSignal));
    expect(await screen.findByDisplayValue('Rena', undefined, WAIT)).toBeTruthy();
  });

  it('keeps the world the GM describes here as the campaign’s setting', () => {
    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <FirstCampaignWizard worldSetting="" isMockMode onDismiss={vi.fn()} onComplete={vi.fn()} />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
    fireEvent.click(button('Next'));
    expect(vi.mocked(generateStarterNpcs)).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('World description'), { target: { value: 'Salt marshes where bells ring under the tide.' } });
    fireEvent.click(button('Next'));
    expect(campaign().setting).toBe('Salt marshes where bells ring under the tide.');
  });
});
