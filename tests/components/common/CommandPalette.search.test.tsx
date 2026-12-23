// @vitest-environment jsdom
/** What Ctrl+K answers with, and how a GM can tell the results apart. */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandPalette } from '@/components/common/CommandPalette';
import { createDefaultLocation, createDefaultNpc, createDefaultScene, createDefaultSession } from '@/utils/entityUtils';
import type { Adventure, SessionLog } from '@/types/index';

type PaletteProps = React.ComponentProps<typeof CommandPalette>;

const lists = {
  npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [], sessionLogs: [], plots: [], playerCharacters: [],
  notes: [], recentItems: [],
};

function open(over: Partial<PaletteProps> = {}) {
  const handlers = {
    onClose: vi.fn(), onSelectNpc: vi.fn(), onSelectLocation: vi.fn(), onSelectFaction: vi.fn(), onSelectItem: vi.fn(),
    onSelectAdventure: vi.fn(), onSelectArticle: vi.fn(), onSelectSessionLog: vi.fn(), onSelectPlot: vi.fn(),
    onSelectPlayerCharacter: vi.fn(), onSelectScene: vi.fn(), onSelectNote: vi.fn(), onNavigateTo: vi.fn(),
    onOpenCoach: vi.fn(),
  };
  render(<CommandPalette isOpen {...lists} {...handlers} {...over} />);
  return handlers;
}

/** The rows for these words, as their text. */
function find(words: string): string[] {
  fireEvent.change(screen.getByRole('combobox'), { target: { value: words } });
  return screen.queryAllByRole('option').map(row => row.textContent ?? '');
}

afterEach(cleanup);

const ilsa = {
  ...createDefaultNpc(), id: 'ilsa', name: 'Ilsa Marren', description: 'Runs the ferry and hums.',
  secrets: 'The week before the wreck she watered the oil.',
};

describe('why a result is in the list', () => {
  it('shows the line that matched and where it is from', () => {
    open({ npcs: [ilsa] });
    const [row] = find('watered');
    expect(row).toContain('Secrets: ');
    expect(row).toContain('watered the oil');
    expect(row).not.toContain('Runs the ferry');
  });

  it('keeps the usual opening line for a name, and for words that line already holds', () => {
    open({ npcs: [ilsa] });
    for (const words of ['Ilsa', 'ferry']) expect(find(words)[0]).toContain('Runs the ferry and hums.');
  });

  it('tells one session from another by its log entry, and a scene by its GM notes', () => {
    const session = {
      ...createDefaultSession(), id: 's2', title: 'Session 2', recap: 'The party arrived.',
      structuredNotes: [{ id: 'e', timestamp: '', type: 'manual', content: 'Party learned: The oil was watered', taggedEntityIds: [] }],
    } as SessionLog;
    const scene = { ...createDefaultScene(), id: 'sc', title: 'The Quay', gmNotes: 'A drip of watered oil on the step.' };
    open({ sessionLogs: [session], adventures: [{ id: 'a', title: 'Tides', scenes: [scene] } as unknown as Adventure] });
    const rows = find('watered');
    expect(rows.find(row => row.includes('Session 2'))).toContain('Log entry: Party learned: The oil was watered');
    expect(rows.find(row => row.includes('The Quay'))).toContain('GM notes: A drip of watered oil');
  });

  it('leaves a zone its place and tags', () => {
    open({ locations: [{ ...createDefaultLocation(), id: 'g', name: 'The Gorge', zones: [{ id: 'z', label: 'Bridge', tags: ['chokepoint'], adjacent: [], seen: false }] }] });
    expect(find('chokepoint')).toEqual([expect.stringContaining('The Gorge: chokepoint')]);
  });
});

describe('finding a page by the words a GM would use', () => {
  const labels = () => screen.queryAllByRole('option').map(row => row.textContent ?? '');

  it.each(['stat block', 'monster', 'Bestiary'])('answers "%s" with the Bestiary, and opens it on Enter', (words) => {
    const handlers = open();
    expect(find(words)[0]).toContain('Bestiary');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(handlers.onNavigateTo).toHaveBeenCalledExactlyOnceWith('bestiary');
  });

  it.each([
    ['lead', 'Leads & Lore'], ['clues', 'Leads & Lore'], ['notes', 'Campaign Notes'], ['clock', 'Plots & Arcs'], ['threads', 'Plots & Arcs'], ['plot threads', 'Plots & Arcs'],
    ['recap', 'Session Timeline'], ['recaps', 'Session Timeline'], ['session logs', 'Session Timeline'], ['logs', 'Session Timeline'], ['sessions', 'Session Timeline'],
    ['sheet', 'Party & Characters'], ['players', 'Party & Characters'], ['character sheets', 'Party & Characters'],
    ['monsters', 'Bestiary'], ['statblocks', 'Bestiary'], ['monster stat blocks', 'Bestiary'],
    ['settings', 'Setting Overview'], ['campaign settings', 'Setting Overview'], ['books', 'Lorebook'],
  ])('answers "%s" with %s, above a record that only mentions it', (words, page) => {
    open({ npcs: [{ ...ilsa, secrets: `Knows of ${words}.` }] });
    const found = find(words);
    expect(found.at(-1)).toContain('Ilsa Marren');
    expect(found.some(row => row.startsWith(page))).toBe(true);
  });

  it('puts a record named by such a word first', () => {
    open({ npcs: [{ ...ilsa, name: 'Threads of Fate' }] });
    expect(find('threads').map(row => row.slice(0, 5))).toEqual(['Threa', 'Plots']);
  });

  it('lists none of them before a word is typed', () => {
    open();
    expect(labels().some(row => /Bestiary|Leads & Lore|Campaign Notes|Lorebook|Session Timeline|Setting Overview/.test(row))).toBe(false);
  });

  it('comes before records that only mention the word, and after one named by it', () => {
    open({ npcs: [{ ...ilsa, description: 'Swears the monster took her brother.' }] });
    expect(find('monster').map(row => row.slice(0, 8))).toEqual(['Bestiary', 'Ilsa Mar']);
    cleanup();
    const hunter = { ...ilsa, id: 'hunter', name: 'The Monster Hunter' };
    const handlers = open({ npcs: [hunter] });
    find('monster');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(handlers.onSelectNpc).toHaveBeenCalledWith('hunter');
  });

  it('takes the arrow keys through the pages and then the records, in the order shown', () => {
    const handlers = open({ npcs: [{ ...ilsa, description: 'Swears the monster took her brother.' }] });
    find('monster');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    expect(screen.getAllByRole('option').map(row => row.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(handlers.onSelectNpc).toHaveBeenCalledWith('ilsa');
  });

});
