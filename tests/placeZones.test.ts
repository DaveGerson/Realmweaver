/**
 * A place's zones and which lead where (`utils/placeZones.ts`).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Zone } from '@/types/index';
import { placeZones, withoutZone, withWay, withWayWords } from '@/utils/placeZones';

interface Case {
  why: string;
  place: { zones?: unknown };
  zones: {
    at: number; id: string; label: string; tags: string[]; ground: string;
    leadsTo: [string, boolean, string, string][]; reachedFrom: [string, string][];
  }[];
}

const { zones: cases } = JSON.parse(readFileSync(
  fileURLToPath(new URL('./fixtures/place-zones-cases.json', import.meta.url)), 'utf8',
)) as { zones: Case[] };

describe('a place’s zones', () => {
  it.each(cases)('$why', ({ place, zones }) => {
    expect(placeZones(place).map(zone => ({
      ...zone,
      leadsTo: zone.leadsTo.map(({ to, back, words, theirs }) => [to, back, words, theirs]),
      reachedFrom: zone.reachedFrom.map(({ from, words }) => [from, words]),
    }))).toEqual(zones);
  });
});

describe('changing the words for a zone’s ways', () => {
  const zone = (id: string, adjacent: string[], ways?: Zone['ways']): Zone =>
    ({ id, label: id, tags: [], adjacent, seen: false, ...(ways && { ways }) });

  it('keeps the words of the other ways in their order, and leaves no key when the last are cleared', () => {
    const loft = zone('loft', ['hall', 'yard'], [{ to: 'hall', words: 'a drop' }, { to: 'yard', words: 'a jump' }]);
    expect(withWayWords(loft, 'hall', 'a 15 ft drop').ways).toEqual([{ to: 'hall', words: 'a 15 ft drop' }, { to: 'yard', words: 'a jump' }]);
    const one = withWayWords(loft, 'hall', '  ');
    expect(one.ways).toEqual([{ to: 'yard', words: 'a jump' }]);
    expect(withWayWords(one, 'yard', '')).toEqual(zone('loft', ['hall', 'yard']));
    expect('ways' in withWayWords(one, 'yard', '')).toBe(false);
  });

  it('joins a zone to another once, even one saved without its list', () => {
    expect(withWay(zone('loft', ['yard']), 'hall')).toEqual(zone('loft', ['yard', 'hall']));
    const joined = zone('loft', ['hall']);
    expect(withWay(joined, 'hall')).toBe(joined);
    expect(withWay({ ...joined, adjacent: undefined } as never, 'hall')).toEqual(joined);
  });

  it('takes a zone away with every way to it and the words for them', () => {
    const zones = [
      zone('loft', ['hall', 'yard'], [{ to: 'hall', words: 'a drop' }, { to: 'yard', words: 'a jump' }]),
      zone('hall', ['loft']),
      zone('yard', ['hall'], [{ to: 'hall', words: 'through the mud' }]),
    ];
    expect(withoutZone(zones, 'hall')).toEqual([zone('loft', ['yard'], [{ to: 'yard', words: 'a jump' }]), zone('yard', [])]);
  });
});
