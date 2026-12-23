/** Which pictures a campaign links to, and how many of them an exported file leaves behind. */
import { describe, expect, it } from 'vitest';
import { countPicturesLeftBehind, pictureLinks } from '@/utils/recordPictures';
import { faction, location, npc } from '../helpers/records';

const kept = (digit: string) => `/api/pictures/${digit.repeat(64)}.webp`;
const inFile = 'data:image/png;base64,AAAA';

describe('the pictures of a campaign', () => {
  const records = {
    npcs: [npc('ilsa', { portraitUrl: inFile }), npc('nobody')],
    factions: [faction('wardens', { crestUrl: kept('a') })],
    locations: [
      location('quay', { pictures: [{ id: 'p1', kind: 'view', url: kept('b') }, { id: 'p2', kind: 'region-map', url: kept('b') }] }),
      location('mill'),
    ],
  };

  it('are found on every kind of record that has them', () => {
    expect(pictureLinks(records)).toEqual([inFile, kept('a'), kept('b'), kept('b')]);
  });

  it('count once each when the file leaves them behind, and not when it holds them', () => {
    expect(countPicturesLeftBehind(records)).toBe(2);
  });
});
