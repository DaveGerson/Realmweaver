// @vitest-environment jsdom
import React from 'react';
import type { NPC, Faction } from '@/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { EvocationWizard } from '@/components/dialogs/EvocationWizard';
import { createCampaignStore } from '@/services/campaignService';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { createDefaultAdventure, createDefaultNpc, createDefaultPlayerCharacter, createDefaultScene } from '@/utils/entityUtils';
import { makeTestStore } from '../../helpers/testStoreFactory';
import { TEST_TIMEOUT, WAIT } from '../../helpers/waits';

// A finished link edit flushes any pending text, then writes the chosen ID.
// Keep both updates in one browser event, as the real record editor does.
vi.mock('@/components/editors/NpcEditor', () => ({
  NpcEditor: ({ npc, factions, onUpdate }: {
    npc: NPC; factions: Faction[]; onUpdate: (id: string, changes: Partial<NPC>) => void;
  }) => (
    <button onClick={() => {
      onUpdate(npc.id, { name: 'Ivo Renamed' });
      onUpdate(npc.id, { factionId: factions[0].id, relationships: [
        { id: 'unfinished', targetId: '', relationType: 'Rival', description: 'Stole the key' },
      ] });
    }}>Name and join</button>
  ),
}));

vi.setConfig({ testTimeout: TEST_TIMEOUT });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('world generation with related records', () => {
  it('requires consent for a provider-suggested holder in Detailed mode', async () => {
    const { service, campaign } = makeTestStore(createCampaignStore);
    const holderId = service.createNpc({ ...createDefaultNpc(), name: 'Mara' });
    const result = JSON.stringify({ name: 'Cloak', holderId, holderKind: 'npc' });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ result })));
    render(<EvocationWizard campaign={campaign()} onClose={vi.fn()} isMockMode={false}
      onAddToCampaign={data => service.batchAddToCampaign(data)} />, { wrapper: ConfirmDialogProvider });
    fireEvent.click(screen.getByRole('button', { name: /Detailed/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Items' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }));
    fireEvent.change(screen.getByPlaceholderText('Prompt for new Item...'), { target: { value: 'A cloak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const box = await screen.findByRole('checkbox', { name: 'Cloak is held by Mara — NPC' }, WAIT);
    expect((box as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Add Selected to Campaign/ }));
    expect(campaign().items[0].holderId).toBeUndefined();
  });

  it.each([false, true])('keeps the same PC references with or without editing a draft cast (edited %s)', async edit => {
    const { service, campaign } = makeTestStore(createCampaignStore);
    const character = createDefaultPlayerCharacter();
    character.characterSocial.characterName = 'Nalani';
    const pcId = service.createPlayerCharacter(character);
    const generated = {
      npcs: [{ ...createDefaultNpc(), name: 'The herald' }],
      adventures: [{ ...createDefaultAdventure(), title: 'Petition', scenes: [{
        ...createDefaultScene(), title: 'Letter', npcIds: [pcId, 'Nalani'], locationId: pcId,
        mentionedEntityIds: ['Nalani', pcId],
      }] }],
    };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ result: JSON.stringify(generated) })));
    render(<ConfirmDialogProvider>
      <EvocationWizard campaign={campaign()} onClose={vi.fn()} isMockMode={false}
        onAddToCampaign={data => service.batchAddToCampaign(data)} />
    </ConfirmDialogProvider>);
    fireEvent.change(screen.getByRole('textbox', { name: 'Theme' }), { target: { value: 'A royal pardon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const add = await screen.findByRole('button', { name: /Add Selected to Campaign/ }, WAIT);
    if (edit) {
      fireEvent.click(screen.getByRole('button', { name: 'Edit Petition' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Scenes' }));
      fireEvent.click(screen.getByRole('button', { name: /Scene links.*Letter.*Nalani/ }));
      const pc = screen.getByRole('combobox', { name: /Nalani.*Player character/ });
      expect(pc).toHaveProperty('value', 'mention');
      expect(within(pc).getAllByRole('option').map(o => o.textContent)).toEqual(['No link', 'Mention only']);
      fireEvent.change(screen.getByRole('combobox', { name: /The herald/ }), { target: { value: 'cast' } });
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    }
    fireEvent.click(add);
    const saved = campaign().adventures[0].scenes[0];
    expect(saved.mentionedEntityIds).toEqual([pcId]);
    expect(saved.npcIds).toEqual(edit ? [campaign().npcs[0].id] : []);
    expect(saved.locationId).toBeUndefined();
  });

  it.each(['theme', 'document'])('offers links from a %s for approval and saves the selected meanings', async mode => {
    const { service, campaign } = makeTestStore(createCampaignStore);
    const generated = {
      npcs: [
        { name: 'Mara', factionId: 'The Watch', relationships: [
          { targetId: 'Ivo', relationType: 'Ally', description: 'Sent the letter' },
        ] },
        { name: 'Ivo', factionId: 'missing' },
      ],
      factions: [{ name: 'The Watch', leaderId: 'Ivo', headquartersLocationId: 'Tower' }],
      locations: [
        { name: 'Tower', parentLocationId: 'Wall', controllingFactionId: 'The Watch',
          connections: [{ targetLocationId: 'Wall', description: 'Along the parapet' }] },
        { name: 'Wall' },
      ],
      items: [{ name: 'Cloak', holderId: 'Ivo', holderKind: 'npc' }],
    };
    vi.stubGlobal('fetch', vi.fn(async (_url, init: RequestInit) => {
      // The CLI provider sends the schema as text inside the system prompt.
      const { systemPrompt } = JSON.parse(String(init.body)) as { systemPrompt: string };
      const text = systemPrompt.slice(systemPrompt.indexOf('conforms to this schema:') + 24, systemPrompt.indexOf('Do not wrap it in markdown'));
      const schema = JSON.parse(text);
      // Simulate a structured provider that only returns requested properties.
      const result = Object.fromEntries(Object.entries(generated).map(([collection, records]) => {
        const fields = schema.properties[collection].items.properties;
        return [collection, records.map(row => Object.fromEntries(Object.entries(row).filter(([k]) => k in fields)))];
      }));
      return Response.json({ result: JSON.stringify(result) });
    }));
    render(<EvocationWizard campaign={campaign()} onClose={vi.fn()} isMockMode={false}
      onAddToCampaign={data => service.batchAddToCampaign(data)} />, { wrapper: ConfirmDialogProvider });
    if (mode === 'document') fireEvent.click(screen.getByRole('button', { name: 'Your text' }));
    fireEvent.change(screen.getByRole('textbox', { name: mode === 'theme' ? 'Theme' : 'Your text' }),
      { target: { value: 'The Watch guards the border.' } });
    fireEvent.click(screen.getByRole('button', { name: mode === 'document' ? 'Read my text' : 'Generate' }));
    const add = await screen.findByRole('button', { name: /Add Selected to Campaign/ }, WAIT);
    expect(screen.getByText(/Check the faction for Ivo/)).toBeTruthy();
    const link = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
    expect(link(/Mara belongs to The Watch/).checked).toBe(false);
    for (const label of [/Mara.*Ally.*Ivo/, /is led by Ivo/, /headquarters at Tower/, /Tower is inside Wall/,
      /route to Wall/, /Cloak is held by Ivo/]) fireEvent.click(link(label));
    if (mode === 'document') {
      fireEvent.click(screen.getByRole('button', { name: 'Edit Ivo' }));
      fireEvent.click(screen.getByRole('button', { name: 'Name and join' }));
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(screen.getByText(/Choose a target for “Stole the key” in Ivo Renamed/)).toBeTruthy();
      expect(link(/Ivo Renamed belongs to The Watch/).checked).toBe(true);
      expect(link(/Mara.*Ally.*Ivo Renamed/).checked).toBe(true);
    } else {
      fireEvent.click(link(/^Ivo$/));
      expect(link(/Cloak.*outside your selection/).disabled).toBe(true);
      fireEvent.click(link(/^Ivo$/));
    }
    fireEvent.click(add);
    const { npcs: [mara, ivo], locations: [tower, wall], factions: [watch], items: [cloak] } = campaign();
    expect(mara.relationships[0]).toMatchObject({ targetId: ivo.id, description: 'Sent the letter' });
    expect(watch).toMatchObject({ leaderId: ivo.id, headquartersLocationId: tower.id });
    expect(watch.memberIds).toEqual(mode === 'document' ? [ivo.id] : []);
    if (mode === 'document') expect(ivo.name).toBe('Ivo Renamed');
    expect(mara.factionId).toBeUndefined();
    expect(tower.controllingFactionId).toBeUndefined();
    expect(wall.subLocationIds).toEqual([tower.id]);
    expect(tower.connections?.[0].targetLocationId).toBe(wall.id);
    expect(cloak).toMatchObject({ holderId: ivo.id, holderKind: 'npc' });
  });
});
