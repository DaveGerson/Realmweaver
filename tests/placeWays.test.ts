/**
 * The roads that lead to a place from another (`utils/placeWays.ts`).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Location } from '@/types/index';
import { roadsIn } from '@/utils/placeWays';

const CASES = JSON.parse(readFileSync(
  fileURLToPath(new URL('./fixtures/place-zones-cases.json', import.meta.url)), 'utf8',
)) as { roadsIn: { why: string; place: string; places: Location[]; roads: [string, string[], boolean][] }[] };

describe('the roads that lead to a place', () => {
  it.each(CASES.roadsIn)('$why', ({ place, places, roads }) => {
    expect(roadsIn(place, places).map(road => [road.place.id, road.words, road.back])).toEqual(roads);
  });
});
