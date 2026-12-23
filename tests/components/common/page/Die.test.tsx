// @vitest-environment jsdom
/**
 * The drawn die (components/common/page/Die.tsx), the owner's pick UI-06: a small die with
 * the number rolled on its face, in the page's ink. To a screen reader it is one image that
 * says which die and what it rolled.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Die } from '@/components/common/page';

afterEach(cleanup);

describe('Die', () => {
  it('is one image that says which die and what it rolled', () => {
    render(<Die rolled={15} />);
    const die = screen.getByRole('img', { name: 'A d20 that rolled 15' });
    expect(die.tagName.toLowerCase()).toBe('svg');
    expect(die.querySelector('text')?.textContent).toBe('15');
  });

  it('shows the number exactly as rolled, a 1 or a 20 alike', () => {
    render(
      <>
        <Die rolled={1} />
        <Die rolled={20} />
      </>
    );
    expect(screen.getByRole('img', { name: 'A d20 that rolled 1' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'A d20 that rolled 20' })).toBeTruthy();
  });

  const corners = (name: string) =>
    screen.getByRole('img', { name }).querySelector('polygon')?.getAttribute('points')?.split(' ').length;

  it.each([
    [4, 3, 'a triangle'],
    [6, 4, 'a square'],
    [8, 4, 'a diamond'],
    [10, 4, 'a kite'],
    [12, 5, 'a pentagon'],
    [20, 6, 'a hexagon'],
  ])('draws a d%s as one outline with %s corners (%s)', (sides, count) => {
    render(<Die rolled={3} sides={sides} />);
    expect(corners(`A d${sides} that rolled 3`)).toBe(count);
    expect(screen.getByRole('img').querySelectorAll('polygon')).toHaveLength(1);
  });

  it('tells the three four-cornered dice apart by their outlines', () => {
    render(
      <>
        <Die rolled={1} sides={6} />
        <Die rolled={1} sides={8} />
        <Die rolled={1} sides={10} />
      </>
    );
    const outlines = [6, 8, 10].map((sides) =>
      screen.getByRole('img', { name: `A d${sides} that rolled 1` }).querySelector('polygon')?.getAttribute('points')
    );
    expect(new Set(outlines).size).toBe(3);
  });

  it('draws a die it has no outline for as the d20, and still says which die it was', () => {
    render(<Die rolled={73} sides={100} />);
    expect(corners('A d100 that rolled 73')).toBe(6);
  });

  it('comes larger for the margin and smaller for a sentence', () => {
    render(
      <>
        <Die rolled={3} />
        <Die rolled={4} size="sm" />
      </>
    );
    expect(screen.getByRole('img', { name: 'A d20 that rolled 3' }).getAttribute('class')).toContain('size-[2.625rem]');
    expect(screen.getByRole('img', { name: 'A d20 that rolled 4' }).getAttribute('class')).toContain('size-[1.625rem]');
  });

  it('is drawn in the page\'s ink only', () => {
    render(<Die rolled={7} />);
    for (const shape of screen.getByRole('img').querySelectorAll('*')) {
      expect(shape.getAttribute('class')).toMatch(/(fill|stroke)-rw-ink/);
      expect(shape.getAttribute('style')).toBeNull();
    }
  });
});
