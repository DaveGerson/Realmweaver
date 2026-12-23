// @vitest-environment jsdom
/**
 * The break line (components/common/page/BreakLine.tsx): a few words centred between two
 * hairlines. It is a separator named by its words, so "Round one" is announced once.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { BreakLine } from '@/components/common/page';

afterEach(cleanup);

describe('BreakLine', () => {
  it('is a separator named by its words, which are also shown', () => {
    render(<BreakLine label="Round one" />);
    const line = screen.getByRole('separator', { name: 'Round one' });
    expect(line.textContent).toBe('Round one');
  });

  it('draws a hairline either side of the words, hidden from a screen reader', () => {
    render(<BreakLine label="The next morning" />);
    const line = screen.getByRole('separator');
    const [before, words, after] = [...line.children];
    expect(before.getAttribute('aria-hidden')).toBe('true');
    expect(after.getAttribute('aria-hidden')).toBe('true');
    // A rule is a border, not a ground: a forced palette (a Windows contrast theme) repaints
    // every ground as the page's and would lose it, and keeps a border.
    for (const rule of [before, after]) {
      expect(rule.className.split(/\s+/)).toEqual(expect.arrayContaining(['border-t', 'border-rw-rule']));
      expect(rule.className).not.toMatch(/(^|\s)bg-/);
    }
    expect(words.className).toContain('text-rw-rubric');
  });

  it('names the place a new scene opens in, however long: the words wrap and the rules keep some length', () => {
    const place = 'The Old Lighthouse on the Grey Coast, below the lamp room';
    render(<BreakLine label={place} />);
    const line = screen.getByRole('separator', { name: place });
    const [before, words, after] = [...line.children];
    expect(words.textContent).toBe(place);
    expect(words.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-w-0', 'text-center']));
    expect(words.className).not.toContain('whitespace-nowrap');
    expect(before.className).toContain('min-w-6');
    expect(after.className).toContain('min-w-6');
    // Plain rules: no ornament, nothing but the two hairlines and the words.
    expect(line.children).toHaveLength(3);
    expect(line.querySelector('svg, img')).toBeNull();
  });
});
