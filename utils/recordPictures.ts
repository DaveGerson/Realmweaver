import type { Campaign } from '@/types/index';
import { placePictures } from './placePictures';
import { isKeptPicture } from './portraitUrl';

/** The records that have pictures. */
export type PicturedRecords = Partial<Pick<Campaign, 'playerCharacters' | 'npcs' | 'factions' | 'locations'>>;

/** Each picture link as its record holds it: a hero's portrait, a person's, a faction's crest and a place's pictures. */
export function pictureLinks({ playerCharacters = [], npcs = [], factions = [], locations = [] }: PicturedRecords): string[] {
  const links = [
    ...playerCharacters.map((hero) => hero.portraitUrl),
    ...npcs.map((npc) => npc.portraitUrl),
    ...factions.map((faction) => faction.crestUrl),
    ...locations.flatMap((place) => placePictures(place).map((picture) => picture.url)),
  ];
  return links.filter((link): link is string => !!link?.trim());
}

/** How many pictures an exported file leaves on this computer: it holds their links alone. Each counts once. */
export function countPicturesLeftBehind(records: PicturedRecords): number {
  return new Set(pictureLinks(records).filter(isKeptPicture)).size;
}
