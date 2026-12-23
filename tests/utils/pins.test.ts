/** Which rows are pins on a picture, and what each is called. */
import { describe, expect, it } from 'vitest';
import cases from '../fixtures/pins-cases.json';
import type { PinTarget, PlacePicture } from '@/types/index';
import { pinName, readPins, withoutPinsTo } from '@/utils/pins';

describe('the pins on a picture', () => {
  it.each(cases.cases)('$name', ({ rows, names, read, called }) => {
    const before = structuredClone(rows);
    const nameOf = ({ type, id }: PinTarget) => names.find((known) => known.type === type && known.id === id)?.name;
    const pins = readPins(rows);
    expect(pins).toEqual(read);
    expect(pins.map((pin) => pinName(pin, nameOf) ?? null)).toEqual(called);
    expect(rows).toEqual(before);
  });
});

describe('the pictures without the pins to something gone', () => {
  const url = '/api/pictures/coast.webp';
  const pin = (id: string, target?: PinTarget) => ({ id, label: '', x: 1, y: 1, playersMaySee: false, ...(target && { target }) });
  const town: PinTarget = { type: 'location', id: 'town' };
  const coast: PlacePicture = { id: 'coast', kind: 'region-map', url, pins: [pin('a', town), pin('b', { type: 'zone', id: 'town' }), pin('c')] };
  const inland: PlacePicture = { id: 'inland', kind: 'region-map', url, pins: [pin('d', town)] };
  const view: PlacePicture = { id: 'view', kind: 'view', url };

  it('leave a zone of the same id alone, and leave no empty list', () => {
    const left = withoutPinsTo([coast, inland, view], 'town');
    expect(left.map((picture) => picture.pins?.map(({ id }) => id))).toEqual([['b', 'c'], undefined, undefined]);
    expect(left[2]).toBe(view);
    expect(withoutPinsTo([coast], 'town', 'zone')[0].pins?.map(({ id }) => id)).toEqual(['a', 'c']);
  });

  it('are the very same when nothing marked it', () => {
    const pictures = [coast, view];
    expect(withoutPinsTo(pictures, 'elsewhere')).toBe(pictures);
  });
});
