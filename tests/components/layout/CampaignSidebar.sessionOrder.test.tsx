// @vitest-environment jsdom
/**
 * Where the GM finds the "Outside a session" log.
 *
 * A "Party learned this" tap made while no session is live lands in one undated log (status
 * `'outside-session'`). The Session Timeline lists only planned and completed logs, and the
 * sidebar shows five logs before "View all logs...", so the sidebar lists that log first, then
 * the rest newest first with an undated log last. Before, the sort compared `new Date('')` as
 * NaN, which left an undated log's place unspecified.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CampaignSidebar, sidebarSessionOrder } from '../../../components/layout/CampaignSidebar';
import type { Campaign, SessionLog } from '../../../types/index';

afterEach(cleanup);

const log = (id: string, title: string, status: SessionLog['status'], sessionDate: string) =>
  ({ id, title, status, sessionDate, structuredNotes: [] } as unknown as SessionLog);

const sessionLogs: SessionLog[] = [
  log('s1', 'Session 1', 'completed', '2026-05-01T00:00:00.000Z'),
  log('s2', 'Session 2', 'completed', '2026-05-08T00:00:00.000Z'),
  log('undated', 'A draft with no date', 'planned', ''),
  log('s3', 'Session 3', 'completed', '2026-05-15T00:00:00.000Z'),
  log('s4', 'Session 4', 'completed', '2026-05-22T00:00:00.000Z'),
  log('s5', 'Session 5', 'completed', '2026-05-29T00:00:00.000Z'),
  log('outside', 'Outside a session', 'outside-session', ''),
  log('s6', 'Session 6', 'planned', '2026-06-05T00:00:00.000Z'),
];

const campaign = {
  id: 'camp-1',
  title: 'The Drowned Bell',
  setting: 'A world',
  settingType: 'custom',
  dmStyle: 'guided',
  featureOverrides: {},
  npcs: [], locations: [], factions: [], items: [], adventures: [],
  articles: [], sessionLogs, playerCharacters: [], plots: [], notes: [], secrets: [],
} as unknown as Campaign;

const emptyIds = {
  adventure: null, scene: null, npc: null, location: null, faction: null,
  item: null, article: null, sessionLog: null, playerCharacter: null, plot: null, note: null,
};

describe('the sidebar’s session list', () => {
  it('orders the "Outside a session" log first, then newest first, an undated log last', () => {
    expect(sidebarSessionOrder(sessionLogs).map(s => s.id)).toEqual([
      'outside', 's6', 's5', 's4', 's3', 's2', 's1', 'undated',
    ]);
  });

  it('shows the "Outside a session" log among the five it lists, before "View all logs..."', () => {
    render(
      <CampaignSidebar
        campaign={campaign}
        expandAllSections
        activeView="setting"
        onSelectView={() => {}}
        selectedIds={emptyIds}
        onSelect={() => {}}
        onShowGenerator={() => {}}
        onReorderScene={() => {}}
        onSetDmStyle={() => {}}
        onSetFeatureOverride={() => {}}
        onClearFeatureOverride={() => {}}
      />,
    );
    const shown = screen.getAllByTitle(/^(Session \d|Outside a session|A draft with no date)$/).map(b => b.getAttribute('title'));
    expect(shown).toEqual(['Outside a session', 'Session 6', 'Session 5', 'Session 4', 'Session 3']);
    expect(screen.getByRole('button', { name: 'View all logs...' })).toBeTruthy();
  });
});
