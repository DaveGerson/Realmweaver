// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EntityAliasesField } from '../../../components/editors/EntityAliasesField';
import { getCampaignLinkCandidates } from '../../../components/common/LinkedText';
import { linkFactionMentions, autoLinkScenes } from '../../../services/linking/autoLinker';
import { documentSearchText } from '../../../utils/documentSearch';
import type { Campaign } from '../../../types';

afterEach(cleanup);

describe('EntityAliasesField', () => {
  it('adds aliases via Enter or comma, deduplicates against primary name, and commits undefined when emptied', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <EntityAliasesField
        entityId="npc-1"
        primaryName="Master Seneschal Brand"
        aliases={undefined}
        onChange={onChange}
      />,
    );

    const input = screen.getByRole('textbox', { name: /new alias/i });
    fireEvent.change(input, { target: { value: 'Brand' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['Brand']);

    rerender(
      <EntityAliasesField
        entityId="npc-1"
        primaryName="Master Seneschal Brand"
        aliases={['Brand']}
        onChange={onChange}
      />,
    );

    // Duplicate against primaryName or existing alias is ignored; second distinct alias commits.
    const updatedInput = screen.getByRole('textbox', { name: /new alias/i });
    fireEvent.change(updatedInput, {
      target: { value: 'master seneschal brand, brand, The Seneschal' },
    });
    fireEvent.keyDown(updatedInput, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['Brand', 'The Seneschal']);

    // Removing the only alias commits undefined (never []).
    rerender(
      <EntityAliasesField
        entityId="npc-1"
        primaryName="Master Seneschal Brand"
        aliases={['Brand']}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /remove alias: brand/i }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('caps standing aliases at 5 and hides the add input when full', () => {
    render(
      <EntityAliasesField
        entityId="npc-1"
        primaryName="Master Seneschal Brand"
        aliases={['One', 'Two', 'Three', 'Four', 'Five']}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole('textbox', { name: /new alias/i })).toBeNull();
  });
});

describe('Campaign linkers and search honour entity aliases', () => {
  it('getCampaignLinkCandidates forwards aliases for NPCs, locations, factions, items, and articles', () => {
    const campaign = {
      id: 'c-1',
      title: 'Test',
      setting: '',
      npcs: [{ id: 'n1', name: 'Master Seneschal Brand', aliases: ['Brand'], description: '', traits: '', backstory: '', motivations: '', secrets: '', stats: '', exampleQuote: '', knowsPlayerHistory: [], relationships: [], history: [] }],
      locations: [{ id: 'l1', name: 'The Drowned Bell Tower', aliases: ['Old Belfry'], description: '', secrets: '', subLocationIds: [], history: [] }],
      factions: [{ id: 'f1', name: 'The Lantern Guild', aliases: ['Harbour Pilots'], description: '', goals: '', memberIds: [] }],
      items: [{ id: 'i1', name: 'The Tide-Key', aliases: ['Sea-Key'], description: '', rarity: 'rare', properties: '' }],
      articles: [{ id: 'a1', title: 'The Drowning of Old Vellmoor', aliases: ['Great Flood'], category: 'history', content: '', subArticleIds: [] }],
      adventures: [],
      plots: [],
      notes: [],
      sessionLogs: [],
      playerCharacters: [],
    } as unknown as Campaign;

    const cands = getCampaignLinkCandidates(campaign);
    expect(cands.find((c) => c.id === 'n1')?.aliases).toEqual(['Brand']);
    expect(cands.find((c) => c.id === 'l1')?.aliases).toEqual(['Old Belfry']);
    expect(cands.find((c) => c.id === 'f1')?.aliases).toEqual(['Harbour Pilots']);
    expect(cands.find((c) => c.id === 'i1')?.aliases).toEqual(['Sea-Key']);
    expect(cands.find((c) => c.id === 'a1')?.aliases).toEqual(['Great Flood']);

    expect(documentSearchText('npc', campaign.npcs[0])).toContain('Brand');
    expect(documentSearchText('article', campaign.articles[0])).toContain('Great Flood');
  });

  it('autoLinkScenes and linkFactionMentions keep 0.9 default silent-mutation guard and link aliases at 0.85', () => {
    const scenes = [
      {
        id: 's1',
        readAloudText: 'Old Belfry looms above the pier while Brand waits with a lantern.',
        gmNotes: '',
        npcIds: [] as string[],
        locationId: undefined as string | undefined,
      },
    ];
    // Default minConfidence (0.9) requires full-name certainty; aliases score 0.85.
    expect(
      autoLinkScenes(
        scenes,
        [{ id: 'n1', name: 'Master Seneschal Brand', aliases: ['Brand'] }],
        [{ id: 'l1', name: 'The Drowned Bell Tower', aliases: ['Old Belfry'] }],
      ),
    ).toEqual({ scenesUpdated: 0, npcsAdded: 0, locationsSet: 0 });

    const res = autoLinkScenes(
      scenes,
      [{ id: 'n1', name: 'Master Seneschal Brand', aliases: ['Brand'] }],
      [{ id: 'l1', name: 'The Drowned Bell Tower', aliases: ['Old Belfry'] }],
      0.85,
    );
    expect(res).toEqual({ scenesUpdated: 1, npcsAdded: 1, locationsSet: 1 });
    expect(scenes[0].npcIds).toEqual(['n1']);
    expect(scenes[0].locationId).toBe('l1');

    const npcs = [{ id: 'n2', name: 'Orrin', description: 'Sworn to the Harbour Pilots since youth.', backstory: '' }];
    const factions = [{ id: 'f1', name: 'The Lantern Guild', aliases: ['Harbour Pilots'], memberIds: [] as string[] }];
    const facRes = linkFactionMentions(npcs, factions, 0.85);
    expect(facRes).toEqual({ npcsUpdated: 1 });
    expect(factions[0].memberIds).toEqual([]);
    expect(npcs[0]).toMatchObject({ mentionedEntityIds: ['f1'] });
  });
});
