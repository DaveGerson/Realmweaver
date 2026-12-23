// @vitest-environment jsdom
/**
 * Where a page names a lead, the name opens it: a record's own page, a scene's mentions, the Continuity Check, the
 * World Graph and a pinned row. A lead the party has not learned stays covered until the GM asks, link or not.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign } from '@/types/index';
import type * as CampaignServiceModule from '@/services/campaignService';

const AT = '2026-10-25T20:00:00.000Z';
const lead = (id: string, title: string, linkedEntityIds: string[] = []) => ({
  id, title, content: `${title}.`, notes: 'Ask Bram.', category: 'clue', isRevealed: false, linkedEntityIds, createdAt: AT,
});
const campaign = {
  id: 'saltmere', title: 'Saltmere', setting: '', settingType: 'custom',
  npcs: [{ id: 'ilsa', name: 'Ilsa Marren', relationships: [] }], locations: [], factions: [], items: [], adventures: [],
  articles: [], playerCharacters: [], plots: [], notes: [],
  sessionLogs: [{
    id: 's1', title: 'The Dark Lamp', status: 'completed', sessionDate: AT, plannedSceneIds: [], relatedPlotIds: [], encounterLog: [],
    structuredNotes: [{ id: 'e1', timestamp: AT, content: 'Party learned: The oil was watered', type: 'discovery', taggedEntityIds: ['oil'] }],
  }],
  secrets: [lead('oil', 'The oil was watered', ['ilsa']), lead('bell', 'The bell is cast from a drowned ship', ['ilsa']), lead('ferry', 'The ferry never came')],
} as unknown as Campaign;

const h = vi.hoisted(() => ({ state: { campaigns: [] as unknown[], activeCampaignId: 'saltmere' }, detail: vi.fn(), search: vi.fn() }));
vi.mock('@/services/campaignService', async (original) => ({
  ...await original<typeof CampaignServiceModule>(),
  campaignService: { subscribe: () => () => {}, getState: () => h.state, getActiveCampaign: () => h.state.campaigns[0], isPinned: () => false },
}));
h.state.campaigns = [campaign];

const { RecordThreads } = await import('@/components/editors/record/RecordTies');
const { ContinuityChecker } = await import('@/components/dialogs/ContinuityChecker');
const { resolvePinnedEntityName } = await import('@/components/layout/sidebar/sidebarUtils');
const { getExpandedDetails, lookupEntity } = await import('@/utils/entityDetailExtractors');
const { ConfirmDialogProvider } = await import('@/hooks/useConfirmDialog');

afterEach(cleanup);

const quickInfo = (name: string) => screen.queryByRole('button', { name: `Show quick info for ${name}` });

describe('a lead named on a page', () => {
  it('is a link in a record’s ties, and one not learned is not in the page until it is opened', () => {
    const onNavigate = vi.fn();
    const { container } = render(<RecordThreads campaign={campaign} recordId="ilsa" recordType="npc" onNavigate={onNavigate} />);
    expect(container.textContent).not.toContain('drowned ship');
    fireEvent.click(screen.getByRole('button', { name: /Open it/ }));
    expect(container.textContent).toContain('the lead The bell is cast from a drowned ship, which the party has not learned');

    fireEvent.click(quickInfo('The oil was watered')!);
    fireEvent.click(screen.getByRole('button', { name: 'View The oil was watered' }));
    expect(onNavigate).toHaveBeenLastCalledWith('secret', 'oil');
    fireEvent.click(quickInfo('The bell is cast from a drowned ship')!);
    fireEvent.click(screen.getByRole('button', { name: 'View The bell is cast from a drowned ship' }));
    expect(onNavigate).toHaveBeenLastCalledWith('secret', 'bell');
  });

  it('stays plain words on a page that cannot go anywhere', () => {
    const { container } = render(<RecordThreads campaign={campaign} recordId="ilsa" recordType="npc" />);
    expect(container.textContent).toContain('the lead The oil was watered');
    expect(quickInfo('The oil was watered')).toBeNull();
  });

  it('is a link on the Continuity Check’s note about it', async () => {
    const onNavigate = vi.fn();
    render(<ContinuityChecker campaign={campaign} onNavigate={onNavigate} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show quick info for The ferry never came' }));
    fireEvent.click(screen.getByRole('button', { name: 'View The ferry never came' }));
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith('secret', 'ferry');
  });
});

describe('a lead’s quick card', () => {
  const values = (id: string) => lookupEntity('secret', id, campaign)?.details.map(({ value }) => value);

  it('says what it says and who knows it', () => {
    expect(values('oil')).toEqual(['The party knows', 'The oil was watered.']);
    expect(values('bell')?.[0]).toBe('Not learned yet');
    expect(lookupEntity('secret', 'gone', campaign)).toBeNull();
  });

  it('offers no field to edit, so what the party knows is recorded on its own page', () => {
    const rows = getExpandedDetails('secret', 'oil', campaign) ?? [];
    expect(rows.map(({ value }) => value)).toEqual(['The party knows', 'The oil was watered.', 'Ask Bram.']);
    expect(rows.some(({ editable }) => editable)).toBe(false);
  });

  it('can be pinned: the row has its name, and is gone with the lead', () => {
    expect(resolvePinnedEntityName(campaign, 'secret', 'oil')).toBe('The oil was watered');
    expect(resolvePinnedEntityName(campaign, 'secret', 'gone')).toBeNull();
  });
});
