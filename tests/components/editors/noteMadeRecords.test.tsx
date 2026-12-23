// @vitest-environment jsdom
/** What a kept text became, read from the note and from the record: both ways, by name, and only what is still here. */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Campaign, Note } from '@/types/index';

const h = vi.hoisted(() => ({ state: { campaigns: [] as unknown[], activeCampaignId: 'keep', saveStatus: 'idle' } }));
vi.mock('@/services/campaignService', () => ({
  campaignService: { subscribe: () => () => {}, getState: () => h.state, getActiveCampaign: () => h.state.campaigns[0], isPinned: () => false },
}));
vi.mock('@/hooks/useConfirmDialog', () => ({ useConfirmDialog: () => ({ confirm: vi.fn() }) }));
const { NoteEditor } = await import('@/components/editors/NoteEditor');
const { BacklinksPanel } = await import('@/components/common/BacklinksPanel');

const note: Note = {
  id: 'n1', title: 'Saltmere, as written', content: 'Ilsa Marren keeps the archive.', tags: ['Source'],
  createdAt: '2026-05-03', lastModified: '2026-05-03', madeRecordIds: ['ilsa', 'quay', 'letters', 'gone'],
};
h.state.campaigns = [{
  id: 'keep', title: 'Saltmere',
  npcs: [{ id: 'ilsa', name: 'Ilsa Marren', relationships: [] }],
  locations: [{ id: 'quay', name: 'Gull Quay', subLocationIds: [] }],
  adventures: [{ id: 'letters', title: 'The Saltmere Letters', scenes: [] }],
  factions: [], items: [], articles: [], plots: [], notes: [note], sessionLogs: [], playerCharacters: [], secrets: [],
} as unknown as Campaign];

afterEach(cleanup);

const showNote = (shown: Note, onUpdate = vi.fn()) => {
  render(<NoteEditor note={shown} onUpdate={onUpdate} onDelete={vi.fn()} onNavigate={vi.fn()} isMockMode={false} />);
  return onUpdate;
};

describe('the records made from a kept text', () => {
  it('are named on the note, and one that is gone can be cleared', () => {
    const onUpdate = showNote(note);
    const list = screen.getByRole('region', { name: 'Made from this text' });
    for (const name of ['Ilsa Marren', 'Gull Quay', 'The Saltmere Letters']) expect(list.textContent).toContain(name);
    expect(list.textContent).toContain('1 more is no longer in this campaign.');
    fireEvent.click(screen.getByRole('button', { name: 'Clear the missing one' }));
    expect(onUpdate).toHaveBeenCalledWith('n1', { madeRecordIds: ['ilsa', 'quay', 'letters'] });
  });

  it('take no room on a note nothing was made from', () => {
    const { madeRecordIds: _none, ...plain } = note;
    void _none;
    showNote(plain);
    expect(screen.queryByRole('region', { name: 'Made from this text' })).toBeNull();
  });

  it('name the note on their own page', () => {
    render(<BacklinksPanel entityId="ilsa" entityType="npc" onNavigate={vi.fn()} />);
    expect(screen.getByText('Notes')).toBeTruthy();
    const link = screen.getByRole('button', { name: /Saltmere, as written/ });
    expect(link.closest('li')?.textContent).toContain('Made from this text');
    fireEvent.click(link);
    expect(document.body.textContent).toContain('Ilsa Marren keeps the archive');
  });
});
