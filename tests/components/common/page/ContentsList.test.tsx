// @vitest-environment jsdom
/**
 * The contents list (components/common/page/ContentsList.tsx): a book's contents as plain
 * words. It is a named navigation; the page being read is marked for a screen reader, and
 * an entry lists its own pages while one of them is being read.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ContentsList, type ContentsEntry } from '@/components/common/page';

afterEach(cleanup);

const ENTRIES: ContentsEntry[] = [
  { id: 'tonight', label: "Tonight's Table" },
  {
    id: 'people',
    label: 'People',
    entries: [
      { id: 'npc:ilsa', label: 'Ilsa Marren' },
      { id: 'npc:bram', label: 'Bram Holt' },
    ],
  },
  { id: 'places', label: 'Places', entries: [{ id: 'loc:quay', label: 'The Gull Quay' }] },
];

describe('ContentsList', () => {
  it('is a navigation named "Contents", one button an entry', () => {
    render(<ContentsList entries={ENTRIES} currentId="tonight" onSelect={() => {}} />);
    const nav = screen.getByRole('navigation', { name: 'Contents' });
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual([
      "Tonight's Table",
      'People',
      'Places',
    ]);
  });

  it('marks the page being read, in the rubric', () => {
    render(<ContentsList entries={ENTRIES} currentId="tonight" onSelect={() => {}} />);
    const current = screen.getByRole('button', { name: "Tonight's Table" });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(current.className).toContain('rw-accent');
    expect(screen.getByRole('button', { name: 'People' }).hasAttribute('aria-current')).toBe(false);
  });

  it('lists an entry\'s pages while one of them is being read, and marks both', () => {
    render(<ContentsList entries={ENTRIES} currentId="npc:ilsa" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: 'People' }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('button', { name: 'Ilsa Marren' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Bram Holt' }).hasAttribute('aria-current')).toBe(false);
    // Only the entry that holds the page being read is opened.
    expect(screen.queryByRole('button', { name: 'The Gull Quay' })).toBeNull();
  });

  it('keeps an entry\'s pages closed while the entry itself is the page being read', () => {
    render(<ContentsList entries={ENTRIES} currentId="people" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: 'People' }).getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('button', { name: 'Ilsa Marren' })).toBeNull();
  });

  it('says which entry was chosen', () => {
    const onSelect = vi.fn();
    render(<ContentsList entries={ENTRIES} currentId="npc:ilsa" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bram Holt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Places' }));
    expect(onSelect.mock.calls).toEqual([['npc:bram'], ['places']]);
  });

  it('takes another heading, which is also its name', () => {
    render(<ContentsList label="In this world" entries={ENTRIES} onSelect={() => {}} />);
    expect(screen.getByRole('navigation', { name: 'In this world' })).toBeTruthy();
    expect(screen.getByText('In this world').getAttribute('aria-hidden')).toBe('true');
  });
});
