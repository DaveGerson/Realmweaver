/**
 * A place's pictures (a view of it, a region map, a zone map): the one reading of them.
 *
 * A row counts when it has an id and a link to a picture in this app (`safePortraitUrl`); an id given twice is the
 * first row that has it. A kind this version does not know reads as a view, and the row keeps its own word. Its pins
 * are read by `utils/pins.ts`.
 */
import type { Location, PinTarget, PlacePicture } from '@/types/index';
import { readPins } from './pins';
import { safePortraitUrl } from './portraitUrl';

/** What the GM is told each kind of picture is. */
export const PICTURE_KIND_WORDS: Readonly<Record<PlacePicture['kind'], string>> = {
  view: 'A view of the place',
  'region-map': 'A region map',
  'zone-map': 'A zone map',
};

/** Each kind, in the order a GM chooses from. */
export const PLACE_PICTURE_KINDS: ReadonlyArray<PlacePicture['kind']> = ['view', 'region-map', 'zone-map'];

const asPicture = (value: unknown): PlacePicture | null => {
  if (typeof value !== 'object' || value === null) return null;
  const row = value as Record<string, unknown>;
  const url = safePortraitUrl(row.url);
  if (typeof row.id !== 'string' || !row.id.trim() || !url) return null;
  const kind = PLACE_PICTURE_KINDS.find((known) => known === row.kind) ?? 'view';
  const caption = typeof row.caption === 'string' ? row.caption.trim() : '';
  const pins = readPins(row.pins);
  return { id: row.id, kind, url, ...(caption ? { caption } : {}), ...(pins.length > 0 ? { pins } : {}) };
};

/** The place's pictures in its order; a row that is not one is left out. */
export function placePictures(place: { pictures?: unknown }): PlacePicture[] {
  const known = new Map<string, PlacePicture>();
  for (const value of Array.isArray(place.pictures) ? place.pictures : []) {
    const picture = asPicture(value);
    if (picture && !known.has(picture.id)) known.set(picture.id, picture);
  }
  return [...known.values()];
}

/**
 * The pictures a record is shown on, each with the place it is a picture of, in the book's order: a pin there marks the
 * record. The place's own pictures are left out, since a place is on its own map without saying so.
 */
export function picturesShowing(places: readonly Location[], target: PinTarget): { place: Location; picture: PlacePicture }[] {
  return places.flatMap((place) => (target.type === 'location' && place.id === target.id ? [] : placePictures(place)
    .filter(({ pins = [] }) => pins.some((pin) => pin.target?.type === target.type && pin.target.id === target.id))
    .map((picture) => ({ place, picture }))));
}

/** Whether the place has this picture already, by its id or by its link. */
export function hasPicture(place: { pictures?: unknown }, row: unknown): boolean {
  const picture = asPicture(row);
  return picture !== null && placePictures(place).some((held) => held.id === picture.id || held.url === picture.url);
}

/** The place's `pictures` with one more at the end. What it lists already stays as it is saved. */
export function withPicture(place: { pictures?: unknown }, row: unknown): unknown[] {
  return [...(Array.isArray(place.pictures) ? place.pictures : []), row];
}
