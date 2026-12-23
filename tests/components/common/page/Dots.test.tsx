// @vitest-environment jsdom
/**
 * The row of dots (components/common/page/Dots.tsx): a small count as filled and hollow
 * dots. To a screen reader it is one image with the label the screen gives it.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Dots } from '@/components/common/page';

afterEach(cleanup);

const dots = (row: HTMLElement): string[] => [...row.children].map((dot) => dot.getAttribute('data-dot') ?? '');

describe('Dots', () => {
  it('is one image named by its spoken label', () => {
    render(<Dots filled={2} total={3} label="2 of 3 left" />);
    expect(screen.getByRole('img', { name: '2 of 3 left' })).toBeTruthy();
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('passes other attributes on to the row, and can be hidden where the words beside it say the count', () => {
    render(
      <p>
        Death saves: two failed.
        <Dots filled={2} total={3} label="2 of 3 failed" aria-hidden="true" data-saves="failed" />
      </p>
    );
    expect(screen.queryByRole('img')).toBeNull();
    const row = document.querySelector('[data-saves="failed"]') as HTMLElement;
    expect(row.getAttribute('aria-hidden')).toBe('true');
    expect(dots(row)).toEqual(['filled', 'filled', 'hollow']);
  });

  it('fills the first dots and leaves the rest hollow', () => {
    render(<Dots filled={2} total={6} label="2 of 6 on its clock" size="md" />);
    expect(dots(screen.getByRole('img'))).toEqual(['filled', 'filled', 'hollow', 'hollow', 'hollow', 'hollow']);
  });

  it('draws a filled dot in ink and a hollow one as an ink ring', () => {
    render(<Dots filled={1} total={2} label="1 of 2 left" />);
    const [filled, hollow] = [...screen.getByRole('img').children];
    expect(filled.className).toContain('bg-rw-ink');
    expect(hollow.className).toContain('border-rw-ink');
    expect(hollow.className).not.toContain('bg-rw-ink');
  });

  it('keeps a filled dot filled when a forced palette repaints every ground, and a hollow one a ring', () => {
    // A Windows contrast theme paints every ground as the page's: a filled dot that is only a
    // ground would vanish, and "2 of 3" would read as three rings.
    render(<Dots filled={2} total={3} label="2 of 3 left" />);
    const [first, second, third] = [...screen.getByRole('img').children].map((dot) => dot.className.split(/\s+/));
    for (const filled of [first, second]) {
      expect(filled).toContain('forced-color-adjust-none');
      expect(filled).toContain('forced-colors:bg-[CanvasText]');
    }
    expect(third).not.toContain('forced-colors:bg-[CanvasText]');
    expect(third).toContain('border');
  });

  it('past a dozen writes the count in figures, still one image with its label', () => {
    render(<Dots filled={14} total={20} label="14 of 20 left" />);
    const row = screen.getByRole('img', { name: '14 of 20 left' });
    expect(row.textContent).toBe('14 of 20');
    expect(row.children).toHaveLength(0);
    cleanup();
    render(<Dots filled={3} total={12} label="3 of 12 left" />);
    expect(screen.getByRole('img', { name: '3 of 12 left' }).children).toHaveLength(12);
  });

  it.each([
    [5, 3, ['filled', 'filled', 'filled']],
    [-1, 2, ['hollow', 'hollow']],
    [1, 0, []],
    [Number.NaN, 2, ['hollow', 'hollow']],
    [1.9, 2.9, ['filled', 'hollow']],
  ])('never draws more filled dots than there are, or a broken count (%s of %s)', (filled, total, expected) => {
    render(<Dots filled={filled} total={total} label="count" />);
    expect(dots(screen.getByRole('img'))).toEqual(expected);
  });
});
