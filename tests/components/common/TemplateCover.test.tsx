// @vitest-environment jsdom
/**
 * `TemplateCover`, the painted band on a template card: decorative and hidden from assistive tech.
 * A full cover wears the playstyle as a chip; a thumbnail has no room for one and draws none, so
 * the card beside it says the playstyle in its own words.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { TemplateCover } from '../../../components/common/TemplateCover';

afterEach(cleanup);

describe('TemplateCover', () => {
  it('a full cover wears the playstyle as a chip, hidden from assistive tech with the rest of it', () => {
    const { container } = render(<TemplateCover id="dungeon-crawl" title="The Deep Stair" playstyle="Delving" />);
    const cover = container.firstElementChild!;
    expect(cover.getAttribute('aria-hidden')).toBe('true');
    expect(cover.textContent).toBe('Delving');
  });

  it('a thumbnail draws no chip, even when given a playstyle', () => {
    const { container } = render(<TemplateCover id="dungeon-crawl" title="The Deep Stair" playstyle="Delving" thumbnail />);
    const cover = container.firstElementChild!;
    expect(cover.getAttribute('aria-hidden')).toBe('true');
    expect(cover.textContent).toBe('');
    expect(cover.querySelector('svg')).not.toBeNull();
  });
});
