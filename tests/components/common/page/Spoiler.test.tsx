// @vitest-environment jsdom
/**
 * The spoiler (components/common/page/Spoiler.tsx), the owner's pick UI-13: GM-only words
 * are covered and plainly marked as secret until the GM opens them. While covered the words
 * are not in the page at all, so no glance, select-all or search reads them; nothing opens
 * on hover; a real button opens and covers them.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Spoiler } from '@/components/common/page';

afterEach(cleanup);

const SECRET = 'She let the lamp fail so the Tide Runners could land a cargo.';

function renderSpoiler(props: Partial<React.ComponentProps<typeof Spoiler>> = {}) {
  return render(
    <Spoiler lead="What she hides." {...props}>
      {SECRET}
    </Spoiler>
  );
}

describe('Spoiler', () => {
  it('starts covered: marked as secret, its lead-in in view, and the words not in the page at all', () => {
    const { container } = renderSpoiler();
    const secret = screen.getByRole('group', { name: 'Secret, for the GM alone' });
    expect(within(secret).getByText('Secret, for the GM alone')).toBeTruthy();
    expect(within(secret).getByText('What she hides.')).toBeTruthy();
    expect(container.innerHTML).not.toContain('lamp fail');
    expect(secret.getAttribute('data-spoiler')).toBe('covered');
  });

  it('covers with plain bars of ink that say nothing of the words under them', () => {
    const { container: short } = renderSpoiler();
    const { container: long } = render(<Spoiler lead="What she hides.">{SECRET.repeat(6)}</Spoiler>);
    const bars = (root: HTMLElement) => [...root.querySelectorAll('[aria-hidden="true"]')].map((bar) => bar.outerHTML);
    // The bar that ends the lead-in's line, and the row that holds the second bar.
    expect(bars(short)).toHaveLength(2);
    expect(bars(short).join('')).toContain('bg-rw-ink');
    // The same bars whatever is hidden: their lengths give nothing away.
    expect(bars(long)).toEqual(bars(short));
    // Forced colours keep the redaction bars visible.
    for (const bar of short.querySelectorAll('[data-spoiler-bar]')) {
      expect(bar.className.split(/\s+/)).toEqual(expect.arrayContaining(['bg-rw-ink', 'forced-color-adjust-none', 'forced-colors:bg-[CanvasText]']));
    }
  });

  it('opens with a real button that says what it will show, and keeps its place', () => {
    renderSpoiler();
    const open = screen.getByRole('button', { name: 'Open it: What she hides.' });
    expect(open.tagName).toBe('BUTTON');
    expect(open.textContent).toBe('Open it');
    expect(open.getAttribute('aria-expanded')).toBe('false');
    open.focus();
    fireEvent.click(open);
    expect(screen.getByText(SECRET)).toBeTruthy();
    const cover = screen.getByRole('button', { name: 'Cover it again: What she hides.' });
    expect(cover).toBe(open);
    expect(cover.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(cover);
    expect(document.getElementById(cover.getAttribute('aria-controls') ?? '')?.textContent).toBe(`What she hides. ${SECRET}`);
    // Open, it is still marked as secret, and the words sit on the picture-ground colour.
    expect(screen.getByRole('group', { name: 'Secret, for the GM alone' }).getAttribute('data-spoiler')).toBe('open');
    expect(screen.getByText(SECRET).className).toContain('bg-rw-plate');
  });

  it('covers again with the same button, and the words leave the page', () => {
    const { container } = renderSpoiler();
    fireEvent.click(screen.getByRole('button', { name: /^Open it/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Cover it again/ }));
    expect(container.innerHTML).not.toContain('lamp fail');
    expect(screen.getByRole('button', { name: /^Open it/ }).getAttribute('aria-expanded')).toBe('false');
  });

  it('shows nothing on hover or focus alone', () => {
    const { container } = renderSpoiler();
    const cover = container.querySelector('[data-spoiler]') as HTMLElement;
    fireEvent.mouseEnter(cover);
    fireEvent.mouseOver(cover);
    fireEvent.pointerMove(cover);
    screen.getByRole('button', { name: /^Open it/ }).focus();
    expect(container.innerHTML).not.toContain('lamp fail');
  });

  it('covers itself again when it is handed another record\'s secret', () => {
    const { container, rerender } = renderSpoiler({ resetOn: 'npc-ilsa' });
    fireEvent.click(screen.getByRole('button', { name: /^Open it/ }));
    expect(container.innerHTML).toContain('lamp fail');
    rerender(
      <Spoiler lead="What he hides." resetOn="npc-vesk">
        Vesk pays the harbourmistress.
      </Spoiler>
    );
    expect(container.innerHTML).not.toContain('Vesk pays');
    expect(screen.getByRole('button', { name: 'Open it: What he hides.' })).toBeTruthy();
  });

  it('can start open where the GM has asked for that, and take other words for its mark', () => {
    renderSpoiler({ defaultOpen: true, label: 'Secret, until the party learns it' });
    expect(screen.getByText(SECRET)).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Secret, until the party learns it' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Cover it again/ })).toBeTruthy();
  });
});
