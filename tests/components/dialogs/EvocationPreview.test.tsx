// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EvocationWizard } from '@/components/dialogs/EvocationWizard';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { campaignService } from '@/services/campaignService';
import { createDefaultFaction, createDefaultItem, createDefaultLocation, createDefaultNpc, createDefaultPlayerCharacter } from '@/utils/entityUtils';
import { TEST_TIMEOUT, WAIT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const campaign = () => campaignService.getActiveCampaign()!;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const checkbox = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
const add = 'Add Selected to Campaign';
const mara = { ...createDefaultNpc(), name: 'Mara' };
const cave = { ...createDefaultLocation(), name: 'Cave', lair: { of: 'Mara', regionalEffects: 'Red rain' } };

beforeEach(() => { campaignService.createCampaign('Tide', 'A coast lit by two suns.'); });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  campaignService.deleteCampaign(campaign().id);
});

async function generate(records: object, source = campaign()) {
  const result = JSON.stringify(records);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ result })));
  const onClose = vi.fn();
  const onAdd = vi.fn(campaignService.batchAddToCampaign);
  render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <EvocationWizard campaign={source} onClose={onClose} onAddToCampaign={onAdd} isMockMode={false} />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Theme' }), { target: { value: 'The red caves' } });
  click('Generate');
  await screen.findByRole('button', { name: add }, WAIT);
  return { onAdd, onClose };
}

function addHistory(summary: string) {
  click('Add Event');
  fireEvent.change(screen.getByRole('textbox', { name: 'What happened?' }), { target: { value: summary } });
  click('Save');
  expect(screen.getByText(summary)).toBeTruthy();
}

describe('Evocation draft editors', () => {
  it.each(['close', 'add'])('keeps history local until a decision to %s', async decision => {
    const personWrite = vi.spyOn(campaignService, 'updateNpc');
    const placeWrite = vi.spyOn(campaignService, 'updateLocation');
    const original = campaign();
    const { onAdd, onClose } = await generate({ npcs: [mara], locations: [cave] });
    click('Edit Mara');
    tab('Connections');
    addHistory('Found a key');
    click('Done');
    click('Edit Cave');
    tab('History');
    addHistory('Collapsed');
    click('Delete event: Collapsed');
    addHistory('Flooded');
    click('Done');
    expect(checkbox('Cave is the lair of Mara').checked).toBe(false);
    expect(personWrite).not.toHaveBeenCalled();
    expect(placeWrite).not.toHaveBeenCalled();
    expect(campaign()).toBe(original);
    if (decision === 'close') {
      click('Close Wizard');
      await act(async () => click('Discard'));
      expect(onClose).toHaveBeenCalledOnce();
      expect(onAdd).not.toHaveBeenCalled();
      expect(campaign()).toBe(original);
      return;
    }
    click(add);
    expect(campaign().npcs[0].history.map(h => h.summary)).toEqual(['Found a key']);
    expect(campaign().locations[0].history.map(h => h.summary)).toEqual(['Flooded']);
    expect(campaign().locations[0].lair).toEqual({ regionalEffects: 'Red rain' });
  });

  it.each([true, false])('keeps an approved lair owner only with its record (selected %s)', async selected => {
    await generate({ npcs: [mara], locations: [cave] });
    fireEvent.click(checkbox('Cave is the lair of Mara'));
    if (!selected) {
      fireEvent.click(checkbox('Mara'));
      expect(checkbox('Cave is the lair of a record outside your selection').disabled).toBe(true);
    }
    click(add);
    expect(campaign().locations[0].lair).toEqual({
      of: selected ? campaign().npcs[0].id : undefined, regionalEffects: 'Red rain',
    });
  });

  it('keeps separate approval for an NPC and a player character sharing an imported ID', async () => {
    const player = createDefaultPlayerCharacter();
    player.characterSocial.characterName = 'Mara';
    const source = { ...campaign(), npcs: [{ ...mara, id: 'same' }], playerCharacters: [{ ...player, id: 'same' }] };
    const item = { ...createDefaultItem(), name: 'Compass', holderId: 'same', holderKind: 'npc' };
    const { onAdd } = await generate({ items: [item] }, source);
    expect(checkbox('Compass is held by Mara — NPC').checked).toBe(false);
    click('Edit Compass');
    fireEvent.change(screen.getByRole('combobox', { name: /Starting Holder/ }), { target: { value: 'playerCharacter:same' } });
    click('Done');
    expect(checkbox('Compass is held by Mara — player character').checked).toBe(true);
    click(add);
    expect(onAdd.mock.calls[0][0].items[0]).toMatchObject({ holderId: 'same', holderKind: 'playerCharacter' });
  });

  it('shows only approved members and children after reassigning both in preview', async () => {
    await generate({
      npcs: [{ ...mara, factionId: 'Watch' }],
      factions: ['Watch', 'Guild'].map(name => ({ ...createDefaultFaction(), name })),
      locations: [{ ...cave, parentLocationId: 'Cliff' },
        ...['Cliff', 'Forest'].map(name => ({ ...createDefaultLocation(), name }))],
    });
    click('Edit Watch');
    tab('Members');
    expect(screen.getByText(/No members assigned/)).toBeTruthy();
    click('Done');
    fireEvent.click(checkbox('Mara belongs to Watch'));
    fireEvent.click(checkbox('Cave is inside Cliff'));
    click('Edit Mara');
    const guild = screen.getByRole('option', { name: 'Guild' }) as HTMLOptionElement;
    fireEvent.change(screen.getByRole('combobox', { name: 'Faction' }), { target: { value: guild.value } });
    click('Done');
    click('Edit Cave');
    tab('Connections');
    const forest = screen.getByRole('option', { name: 'Forest' }) as HTMLOptionElement;
    fireEvent.change(forest.closest('select')!, { target: { value: forest.value } });
    click('Done');
    click('Edit Watch');
    tab('Members');
    expect(screen.getByText(/No members assigned/)).toBeTruthy();
    click('Done');
    click('Edit Guild');
    tab('Members');
    expect(within(screen.getByRole('tabpanel')).getByText('Mara', { ignore: 'option' })).toBeTruthy();
    click('Done');
    click('Edit Cliff');
    tab('Connections');
    expect(screen.getByText(/No sub-locations assigned/)).toBeTruthy();
    click('Done');
    click('Edit Forest');
    tab('Connections');
    expect(within(screen.getByRole('tabpanel')).getByRole('listitem').textContent).toContain('Cave');
    click('Done');
    click(add);
    const { npcs, factions, locations } = campaign();
    expect(factions.map(f => f.memberIds)).toEqual([[], [npcs[0].id]]);
    expect(locations.map(l => l.subLocationIds)).toEqual([[], [], [locations[0].id]]);
    expect(locations[0].lair?.of).toBeUndefined();
  });
});
