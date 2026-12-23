// @vitest-environment jsdom
/**
 * SPEC: a Guided campaign's sidebar keeps the tools a new DM needs in their first fight and first
 * reveal, puts the advanced ones away, and always follows the GM's own switches.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CampaignSidebar } from '../../../components/layout/CampaignSidebar';
import type { Campaign } from '../../../types/index';

afterEach(cleanup);

const emptyIds = {
  adventure: null, scene: null, npc: null, location: null, faction: null,
  item: null, article: null, sessionLog: null, playerCharacter: null, plot: null, note: null,
};

function showSidebar(featureOverrides: Record<string, boolean> = {}) {
  const campaign = {
    id: 'camp-1', title: 'The Drowned Bell', setting: 'A world', settingType: 'custom', dmStyle: 'guided', featureOverrides,
    npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [], sessionLogs: [], playerCharacters: [],
    plots: [], notes: [], secrets: [],
  } as unknown as Campaign;
  render(
    <CampaignSidebar
      campaign={campaign} expandAllSections activeView="setting" onSelectView={() => {}} selectedIds={emptyIds} onSelect={() => {}}
      onShowGenerator={() => {}} onReorderScene={() => {}} onSetDmStyle={() => {}} onSetFeatureOverride={() => {}}
      onClearFeatureOverride={() => {}}
    />,
  );
}

const tool = (name: RegExp) => screen.queryByRole('button', { name });

describe('the sidebar of a Guided campaign', () => {
  it('offers the Combat Tracker and Leads & Lore, and puts the World Graph away', () => {
    showSidebar();
    expect(tool(/combat tracker/i)).toBeTruthy();
    expect(tool(/leads & lore/i)).toBeTruthy();
    expect(tool(/world graph/i)).toBeNull();
  });

  it('follows the switches a GM set by hand, either way', () => {
    showSidebar({ 'combat-tracker': false, 'relationship-graph': true });
    expect(tool(/combat tracker/i)).toBeNull();
    expect(tool(/world graph/i)).toBeTruthy();
  });
});
