// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Campaign, Item } from '../../../types/index';
import { ConfirmDialogProvider } from '../../../hooks/useConfirmDialog';
import { ItemEditor } from '../../../components/editors/ItemEditor';
import { computeBacklinks } from '../../../utils/backlinkUtils';
import { checkContinuity } from '../../../services/continuityChecker';
import { TEST_TIMEOUT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

afterEach(() => {
  cleanup();
});

const makeCampaignFixture = (overrides: Partial<Campaign> = {}): Campaign =>
  ({
    id: 'camp-items-stage4',
    title: 'Ember Test',
    npcs: [
      {
        id: 'npc-mara',
        name: 'Mara Vale',
        description: 'Keeper',
        traits: '',
        motivations: '',
        secrets: '',
        backstory: '',
        stats: '',
        exampleQuote: '',
        knowsPlayerHistory: [],
        relationships: [],
        history: [],
        mentionedEntityIds: [],
      },
    ],
    locations: [
      {
        id: 'loc-harbor',
        name: 'Saltmere Harbor',
        description: 'Foggy docks',
        secrets: '',
        subLocationIds: [],
        history: [],
        mentionedEntityIds: [],
        pointsOfInterest: [],
        loot: [],
      },
    ],
    factions: [],
    items: [],
    adventures: [],
    articles: [],
    sessionLogs: [],
    playerCharacters: [
      {
        id: 'pc-ash',
        characterSocial: {
          characterName: 'Ash Vale',
          pronouns: 'she/her',
          race: 'Human',
          classAndLevel: 'Wizard 5',
          background: 'Sage',
          appearance: '',
          personality: '',
          backstory: '',
          secrets: '',
        },
        characterStatistics: { str: 10, dex: 14, con: 12, int: 18, wis: 12, cha: 10, skills: {} },
      },
    ],
    plots: [],
    notes: [],
    secrets: [],
    ...overrides,
  }) as unknown as Campaign;

const makeBaseItem = (overrides: Partial<Item> = {}): Item => ({
  id: 'item-staff',
  name: 'Staff of Ember Dawn',
  description: 'Charred ashwood capped in amber glass.',
  rarity: 'rare',
  itemType: 'wondrous',
  attunement: false,
  properties: '',
  ...overrides,
});

describe('Custom Magic Items Stage 4 — ItemEditor, AI Fill & Links', () => {
  it('fills mechanics from rules text in Mock Mode and edits every Stage 4 field', async () => {
    const campaign = makeCampaignFixture();
    const onUpdate = vi.fn<(id: string, updates: Partial<Item>) => void>();
    const initialItem = makeBaseItem({
      properties:
        'Requires attunement by a spellcaster. 7 charges, regains 1d6+1 expended charges daily at dawn. You can cast Fireball (spell save DC 15, +7 spell attack).',
    });

    const { unmount } = render(
      <ConfirmDialogProvider>
        <ItemEditor
          item={initialItem}
          campaign={campaign}
          onUpdate={onUpdate}
          onDelete={vi.fn()}
          isMockMode={true}
        />
      </ConfirmDialogProvider>,
    );

    const fillBtn = screen.getByRole('button', { name: /Fill mechanics from rules text/i });
    fireEvent.click(fillBtn);

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(
        'item-staff',
        expect.objectContaining({
          attunement: true,
          attunementBy: 'by a spellcaster',
          mechanics: expect.objectContaining({
            format: 'rw.item-5e/1',
            chargesMax: 7,
            recharge: 'dawn',
            rechargeAmount: '1d6+1',
            spellDc: 15,
            spellAttack: 7,
            grantedSpells: ['Fireball'],
          }),
        }),
      );
    });

    // Assign holder (PC) and edit hidden curse ("What it hides")
    const holderSelect = screen.getByLabelText(/Starting Holder \/ Location/i) as HTMLSelectElement;
    fireEvent.change(holderSelect, { target: { value: 'playerCharacter:pc-ash' } });
    expect(onUpdate).toHaveBeenLastCalledWith('item-staff', {
      holderId: 'pc-ash',
      holderKind: 'playerCharacter',
    });

    const hiddenArea = screen.getByLabelText(/What it hides/i) as HTMLTextAreaElement;
    fireEvent.change(hiddenArea, {
      target: { value: 'Curse of Ember-Rot: bearer loses 1d6 max HP on a nat 1.' },
    });
    fireEvent.blur(hiddenArea);
    expect(onUpdate).toHaveBeenLastCalledWith('item-staff', {
      hidden: 'Curse of Ember-Rot: bearer loses 1d6 max HP on a nat 1.',
    });

    // Edit structured numeric fields, setsAbility, and special ability
    fireEvent.change(screen.getByLabelText('Damage Bonus'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Save Bonus'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Set STR score'), { target: { value: '19' } });

    fireEvent.click(screen.getByRole('button', { name: /Add Ability/i }));
    fireEvent.change(screen.getByLabelText('Ability 1 name'), { target: { value: 'Cinder Flare' } });
    fireEvent.change(screen.getByLabelText('Ability 1 rules'), {
      target: { value: 'Sheds 20 ft of warm light.' },
    });

    unmount();

    const mergedMechanicsCall = onUpdate.mock.calls.find(
      ([, patch]) =>
        patch.mechanics?.damageBonus === 2 &&
        patch.mechanics?.saveBonus === 1 &&
        patch.mechanics?.setsAbility?.str === 19 &&
        patch.mechanics?.abilities?.[0]?.name === 'Cinder Flare',
    );
    expect(mergedMechanicsCall).toBeTruthy();
  });

  it('surfaces holder backlinks and flags dangling holderId in continuityChecker', () => {
    const campaign = makeCampaignFixture({
      items: [
        makeBaseItem({ id: 'item-1', holderId: 'pc-ash', holderKind: 'playerCharacter' }),
        makeBaseItem({ id: 'item-2', holderId: 'npc-mara', holderKind: 'npc' }),
        makeBaseItem({ id: 'item-3', holderId: 'loc-harbor', holderKind: 'location' }),
        makeBaseItem({ id: 'item-4', holderId: 'missing-id', holderKind: 'npc' }),
      ],
    });

    expect(computeBacklinks('pc-ash', 'player-character', campaign).item?.[0]?.relationshipLabel).toBe('Carries');
    expect(computeBacklinks('npc-mara', 'npc', campaign).item?.[0]?.relationshipLabel).toBe('Carries');
    expect(computeBacklinks('loc-harbor', 'location', campaign).item?.[0]?.relationshipLabel).toBe('Contains');

    const issues = checkContinuity(campaign);
    expect(issues.some(i => i.ruleId === 'broken-ref' && i.entityIds.includes('item-4'))).toBe(true);
    expect(issues.some(i => i.ruleId === 'broken-ref' && i.entityIds.includes('item-1'))).toBe(false);
  });
});
