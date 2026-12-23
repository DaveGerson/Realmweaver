// @vitest-environment jsdom
/**
 * The initial in a circle (components/common/page/Initial.tsx): decoration beside a name.
 * A screen reader hears the name, which the screen writes next to it, and never the letter.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Initial } from '@/components/common/page';

afterEach(cleanup);

describe('Initial', () => {
  it.each([
    ['Hadrek Ambermoor', 'H'],
    ['The Gull Quay', 'G'],
    ['zombie', 'Z'],
    ['', '?'],
  ])('shows the first letter worth showing of "%s": %s', (name, letter) => {
    const { container } = render(<Initial name={name} />);
    expect(container.textContent).toBe(letter);
  });

  it('shows the letter it is told to, when the name\'s first letter is not the one', () => {
    const { container } = render(<Initial name="Old Pell" letter="P" />);
    expect(container.textContent).toBe('P');
  });

  it('is hidden from a screen reader, so the name beside it is read once', () => {
    render(
      <p>
        <Initial name="Bram Holt" /> Bram Holt, the lamp-keeper
      </p>
    );
    expect(screen.queryByText('B')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('paragraph').textContent).toContain('Bram Holt, the lamp-keeper');
  });

  it('passes other attributes on (a test hook, a title) and stays hidden from a screen reader', () => {
    const { container } = render(<Initial name="Hadrek Ambermoor" tone="rubric" data-whose="you" title="Hadrek Ambermoor" />);
    const ring = container.firstElementChild as HTMLElement;
    expect(ring.getAttribute('data-whose')).toBe('you');
    expect(ring.getAttribute('title')).toBe('Hadrek Ambermoor');
    expect(ring.getAttribute('aria-hidden')).toBe('true');
  });

  it('takes its colour from the page: ink, soft ink or the rubric', () => {
    const { container } = render(
      <>
        <Initial name="A" tone="ink" />
        <Initial name="B" tone="soft" />
        <Initial name="C" tone="rubric" />
      </>
    );
    const classes = [...container.children].map((el) => el.className);
    expect(classes[0]).toContain('text-rw-ink');
    expect(classes[1]).toContain('text-rw-soft');
    expect(classes[2]).toContain('text-rw-rubric');
  });
});
