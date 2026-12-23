// @vitest-environment jsdom
/**
 * The picture frame (components/common/page/Plate.tsx): a framed picture with its caption.
 * With no picture it draws a placeholder, which is an image with a spoken description; a
 * real picture, when there is one, takes its place.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Plate, type PlateDrawing } from '@/components/common/page';

afterEach(cleanup);

const PLACES: Array<[PlateDrawing, RegExp]> = [
  ['harbour', /^Placeholder plate: a harbour wall with lit lamps under a moon/],
  ['cellar', /^Placeholder plate: barrels under a stone arch/],
  ['lighthouse', /^Placeholder plate: a lighthouse on a headland/],
  ['beehive', /^Placeholder plate: a straw beehive on a bench/],
];

describe('Plate', () => {
  it.each(PLACES)('draws the %s placeholder as one image that says what it shows', (drawing, name) => {
    render(<Plate drawing={drawing} />);
    const image = screen.getByRole('img', { name });
    expect(image.tagName.toLowerCase()).toBe('svg');
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('draws a person as their initial in an oval, and says which letter', () => {
    render(<Plate drawing="portrait" initial="I" />);
    const image = screen.getByRole('img', { name: 'Placeholder portrait: the letter I in an oval frame' });
    expect(image.querySelector('text')?.textContent).toBe('I');
    expect(image.querySelectorAll('ellipse')).toHaveLength(2);
  });

  it('is a figure whose caption is the italic line under the frame', () => {
    render(<Plate drawing="harbour" caption="Placeholder plate from a default set: harbour, night" />);
    const figure = screen.getByRole('figure');
    expect(figure.querySelector('figcaption')?.textContent).toBe('Placeholder plate from a default set: harbour, night');
  });

  it('takes other words for what the drawing shows', () => {
    render(<Plate drawing="cellar" label="The lighthouse cellar, one candle lit" />);
    expect(screen.getByRole('img', { name: 'The lighthouse cellar, one candle lit' })).toBeTruthy();
  });

  it('shows a real picture in place of the drawing, with its own description', () => {
    render(<Plate drawing="harbour" image={{ src: '/pictures/quay.png', alt: 'The Gull Quay at night' }} />);
    const image = screen.getByRole('img', { name: 'The Gull Quay at night' });
    expect(image.tagName).toBe('IMG');
    expect(image.getAttribute('src')).toBe('/pictures/quay.png');
    expect(document.querySelector('svg')).toBeNull();
  });

  it('as a band it is the picture alone: no frame, no caption, cut to a strip', () => {
    render(<Plate drawing="harbour" shape="band" caption="not shown on a band" />);
    expect(screen.queryByRole('figure')).toBeNull();
    expect(screen.queryByText('not shown on a band')).toBeNull();
    const image = screen.getByRole('img', { name: /harbour wall/ });
    expect(image.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice');
    expect(image.getAttribute('viewBox')).toBe('0 20 408 136');
  });

  // On a phone the band cut the top and bottom off the oval and the letter.
  it('as a band, a portrait shows the whole oval and the whole letter at any width', () => {
    render(<Plate drawing="portrait" initial="I" shape="band" />);
    const image = screen.getByRole('img', { name: 'Placeholder portrait: the letter I in an oval frame' });
    // Never cut ("slice"): the whole drawing is fitted ("meet") into the strip.
    expect(image.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
    const [, , , height] = (image.getAttribute('viewBox') ?? '').split(' ').map(Number);
    for (const oval of Array.from(image.querySelectorAll('ellipse'))) {
      const cy = Number(oval.getAttribute('cy'));
      const ry = Number(oval.getAttribute('ry'));
      expect(cy - ry).toBeGreaterThanOrEqual(0);
      expect(cy + ry).toBeLessThanOrEqual(height);
    }
    const letter = image.querySelector('text')!;
    expect(letter.textContent).toBe('I');
    // The letter's baseline, and its cap height (about 0.7 of its size) above it, stay in the oval.
    const baseline = Number(letter.getAttribute('y'));
    const size = Number(letter.getAttribute('font-size'));
    expect(baseline).toBeLessThanOrEqual(height);
    expect(baseline - 0.7 * size).toBeGreaterThanOrEqual(0);
  });

  it('draws with the page\'s colours only, so the drawing follows the mood', () => {
    render(
      <>
        <Plate drawing="harbour" />
        <Plate drawing="cellar" />
        <Plate drawing="lighthouse" />
        <Plate drawing="beehive" />
        <Plate drawing="portrait" initial="B" />
      </>
    );
    const shapes = [...document.querySelectorAll('svg *')];
    expect(shapes.length).toBeGreaterThan(40);
    for (const shape of shapes) {
      expect(shape.getAttribute('fill')).toBeNull();
      expect(shape.getAttribute('stroke')).toBeNull();
      expect(shape.getAttribute('style')).toBeNull();
      expect(shape.getAttribute('class')).toMatch(/(fill|stroke)-rw-(ink|plate)/);
    }
  });
});
