/** Which rows of a place's pictures are pictures. */
import { describe, expect, it } from 'vitest';
import cases from '../fixtures/place-pictures-cases.json';
import { placePictures } from '@/utils/placePictures';

describe('the pictures of a place', () => {
  it.each(cases.cases)('$name', ({ pictures, read }) => {
    const before = structuredClone(pictures);
    expect(placePictures({ pictures })).toEqual(read);
    expect(pictures).toEqual(before);
  });

  it('is none on a place saved before places had pictures', () => {
    expect(placePictures({})).toEqual([]);
  });
});
