// @vitest-environment jsdom
/**
 * The page scope (components/common/page/Page.tsx): the element every illustrated-page
 * screen sits in. It carries the class the stylesheet scopes on, passes the viewer's
 * light/dark choice as `data-light` (`"light"` or `"dark"` ONLY, never a mood name),
 * passes the mood's name as `data-mood`, and marks `data-still` when asked.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Page, type PageLight } from '@/components/common/page';
import { readPageMoods } from '../../../helpers/pageMoods';

afterEach(cleanup);

describe('Page', () => {
  it('is the rw-page scope and shows what it is given', () => {
    render(
      <Page data-testid="page">
        <p>The fog rolls in.</p>
      </Page>
    );
    const page = screen.getByTestId('page');
    expect(page.classList.contains('rw-page')).toBe(true);
    expect(page.textContent).toBe('The fog rolls in.');
  });

  it('names no light or mood of its own: with no props it leaves the choice to the stylesheet', () => {
    render(<Page data-testid="page">x</Page>);
    const page = screen.getByTestId('page');
    expect(page.hasAttribute('data-light')).toBe(false);
    expect(page.hasAttribute('data-mood')).toBe(false);
    expect(page.hasAttribute('data-still')).toBe(false);
  });

  it.each(readPageMoods().map((set) => [set.name, set.light as PageLight, set.mood as string] as const))(
    'passes "%s" on as data-light="%s" and data-mood="%s"',
    (_name, light, mood) => {
      render(
        <Page light={light} mood={mood} data-testid="page">
          x
        </Page>
      );
      const page = screen.getByTestId('page');
      expect(page.getAttribute('data-light')).toBe(light);
      expect(page.getAttribute('data-mood')).toBe(mood);
    }
  );

  it('never writes a mood name into data-light even if handed an untyped string', () => {
    render(
      <Page light={'candle' as unknown as PageLight} mood="candle" data-testid="page">
        x
      </Page>
    );
    const page = screen.getByTestId('page');
    expect(page.hasAttribute('data-light')).toBe(false);
    expect(page.getAttribute('data-mood')).toBe('candle');
  });

  it('passes on a mood it has never heard of via data-mood, so adding one needs no change here', () => {
    render(
      <Page light="dark" mood="a-mood-added-tomorrow" still data-testid="page">
        x
      </Page>
    );
    const page = screen.getByTestId('page');
    expect(page.getAttribute('data-light')).toBe('dark');
    expect(page.getAttribute('data-mood')).toBe('a-mood-added-tomorrow');
    expect(page.getAttribute('data-still')).toBe('');
  });

  it('keeps the scope class beside the screen\'s own layout classes, and hands on a ref', () => {
    const ref = React.createRef<HTMLDivElement>();
    render(
      <Page ref={ref} className="grid min-h-dvh" aria-label="The table">
        x
      </Page>
    );
    expect(ref.current?.className).toBe('rw-page grid min-h-dvh');
    expect(ref.current?.getAttribute('aria-label')).toBe('The table');
  });
});
