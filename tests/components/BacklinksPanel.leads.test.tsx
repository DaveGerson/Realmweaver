// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Campaign } from '@/types/index';

const h = vi.hoisted(() => ({ state: { campaigns: [] as unknown[], activeCampaignId: 'keep' } }));
vi.mock('@/services/campaignService', () => ({ campaignService: { subscribe: () => () => {}, getState: () => h.state } }));
const { BacklinksPanel } = await import('@/components/common/BacklinksPanel');

const lead = (id: string, title: string, linked: string) => ({
  id, title, content: 'Words', category: 'clue', createdAt: '2026-10-01', linkedEntityIds: [linked],
});
h.state.campaigns = [{
  id: 'keep', title: 'The Keep', npcs: [{ id: 'mara', name: 'Mara', relationships: [] }, { id: 'oren', name: 'Oren', relationships: [] }], locations: [], factions: [], items: [],
  adventures: [], articles: [], plots: [], notes: [], sessionLogs: [], playerCharacters: [],
  secrets: [lead('key', 'Hidden key', 'mara'), lead('bell', 'Cracked bell', 'oren')],
} as unknown as Campaign];

afterEach(cleanup);

describe('Leads on a record’s own page', () => {
  it('counts the leads that name it, and covers an unlearned title until the GM asks', () => {
    render(<BacklinksPanel entityId="mara" entityType="npc" />);
    expect(screen.queryByText('No other entities reference this one.')).toBeNull();
    expect(screen.queryByText('Hidden key')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 the party has not learned' }));
    expect(screen.getByText('Hidden key')).toBeTruthy();
    expect(screen.queryByText('Cracked bell')).toBeNull();
  });

  it('covers them again on the next record', () => {
    const { rerender } = render(<BacklinksPanel entityId="mara" entityType="npc" />);
    fireEvent.click(screen.getByRole('button', { name: /^Show 1/ }));
    rerender(<BacklinksPanel entityId="oren" entityType="npc" />);
    expect(screen.queryByText('Cracked bell')).toBeNull();
  });
});
