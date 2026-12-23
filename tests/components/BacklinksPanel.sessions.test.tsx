// @vitest-environment jsdom
/**
 * SPEC: a record's Referenced By lists the sessions that named it, promises still open first, and
 * the notes that name it. Each opens from there.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Campaign } from '@/types/index';

const h = vi.hoisted(() => ({ state: { campaigns: [] as unknown[], activeCampaignId: 'keep' } }));
vi.mock('@/services/campaignService', () => ({ campaignService: {
  subscribe: () => () => {}, getState: () => h.state, getActiveCampaign: () => h.state.campaigns[0], isPinned: () => false,
} }));
const { BacklinksPanel } = await import('@/components/common/BacklinksPanel');

const night = (n: number, over: object) => ({
  id: `s${n}`, title: `Session ${n}`, status: 'completed', sessionDate: `2026-01-${String(n).padStart(2, '0')}`, relatedPlotIds: [], structuredNotes: [], ...over,
});
const promise = 'Return Ilsa Marren her tools by the new moon';
h.state.campaigns = [{
  id: 'keep', title: 'The Keep', npcs: [{ id: 'ilsa', name: 'Ilsa Marren', relationships: [] }], locations: [], factions: [], items: [],
  adventures: [], articles: [], plots: [], playerCharacters: [], secrets: [],
  notes: [{ id: 'n1', title: 'The locksmith', content: 'Ilsa Marren opened it.', tags: [] }, { id: 'n2', title: 'Rain', content: 'All week.', tags: [] }],
  sessionLogs: [night(1, { looseEnds: promise }), ...[2, 3, 4, 5, 6, 7].map((n) => night(n, { recap: 'Ilsa Marren sang.', looseEnds: promise }))],
} as unknown as Campaign];

afterEach(cleanup);

it('shows the promise first, however old, then the sessions and notes that name the person', () => {
  const go = vi.fn();
  render(<BacklinksPanel entityId="ilsa" entityType="npc" onNavigate={go} />);
  const [sessions, notes] = screen.getAllByRole('list');
  expect(within(sessions).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
    `Session 1(Still open: ${promise})`, 'Session 7(Mentioned in)', 'Session 6(Mentioned in)', 'Session 5(Mentioned in)', 'Session 4(Mentioned in)',
  ]);
  expect(notes.textContent).toBe('The locksmith(Mentioned in)');
  fireEvent.click(within(sessions).getByText('Session 1'));
  fireEvent.click(screen.getByRole('button', { name: 'View Session 1' }));
  expect(go).toHaveBeenCalledWith('session-log', 's1');
});

it('does not list a note on its own page', () => {
  render(<BacklinksPanel entityId="n1" entityType="note" />);
  expect(screen.queryByRole('list')).toBeNull();
});
