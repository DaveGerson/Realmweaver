// @vitest-environment jsdom
/**
 * The running head (components/common/page/RunningHead.tsx): the book's name, where the
 * reader is, and the page's links as words. On a narrow page the links fold under "Menu":
 * one copy of each link in the document, shown or hidden by the head's own width.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RunningHead, TextButton } from '@/components/common/page';

afterEach(cleanup);

function renderHead(onSettings = vi.fn()) {
  render(
    <RunningHead title="The Lanterns of Saltmere" where="the third night" navLabel="Table">
      <TextButton>Notebook</TextButton>
      <TextButton onClick={onSettings}>Settings</TextButton>
    </RunningHead>
  );
  return onSettings;
}

describe('RunningHead', () => {
  it('is the page\'s banner, with the book\'s name and where the reader is', () => {
    renderHead();
    const head = screen.getByRole('banner');
    expect(within(head).getByText('The Lanterns of Saltmere')).toBeTruthy();
    expect(within(head).getByText('the third night')).toBeTruthy();
  });

  it('holds its links in one named navigation, each link once', () => {
    renderHead();
    const nav = screen.getByRole('navigation', { name: 'Table' });
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['Notebook', 'Settings']);
    expect(screen.getAllByRole('button', { name: 'Settings' })).toHaveLength(1);
  });

  it('folds the links under a Menu button that says whether it is open and what it opens', () => {
    renderHead();
    const menu = screen.getByRole('button', { name: 'Menu' });
    const nav = screen.getByRole('navigation', { name: 'Table' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(menu.getAttribute('aria-controls')).toBe(nav.id);
    expect(nav.classList.contains('hidden')).toBe(true);

    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(nav.classList.contains('hidden')).toBe(false);
    // Open, the links take a row of their own in the page's flow: no layer over the page, no ground of its own.
    expect(nav.className).toContain('basis-full');
    expect(screen.getByRole('banner').outerHTML).not.toMatch(/\b(absolute|fixed)\b|\bbg-rw-|\bz-\d/);
  });

  it('closes the open menu on Escape and puts focus back on Menu', () => {
    renderHead();
    const menu = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(menu);
    const settings = screen.getByRole('button', { name: 'Settings' });
    settings.focus();
    fireEvent.keyDown(settings, { key: 'Escape' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menu);
  });

  it('runs a link pressed in the open menu, then closes the menu', () => {
    const onSettings = renderHead();
    const menu = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });

  it('leaves Escape alone while the menu is closed', () => {
    renderHead();
    const settings = screen.getByRole('button', { name: 'Settings' });
    expect(fireEvent.keyDown(settings, { key: 'Escape' })).toBe(true);
  });

  it('draws no Menu and no navigation when it has no links', () => {
    render(<RunningHead title="RealmWeaver" navLabel="Library" />);
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
