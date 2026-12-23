import {
  PAGE_MOODS,
  PAGE_WEATHERS,
  PLACE_PLATE_DRAWINGS,
  type Location,
  type PageAtmosphere,
  type PageMood,
  type PageWeather,
  type PlacePlateDrawing,
} from '@/types/index';

/** One value of a closed list, or undefined: an import can hold anything here. */
function readOneOf<T extends string>(list: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' ? list.find((entry) => entry === value.trim().toLowerCase()) : undefined;
}

export const readPageMood = (value: unknown): PageMood | undefined => readOneOf(PAGE_MOODS, value);
export const readPageWeather = (value: unknown): PageWeather | undefined => readOneOf(PAGE_WEATHERS, value);
export const readPlacePlateDrawing = (value: unknown): PlacePlateDrawing | undefined => readOneOf(PLACE_PLATE_DRAWINGS, value);

export function readPageAtmosphere(record: PageAtmosphere): PageAtmosphere {
  return {
    pageMood: readPageMood(record.pageMood),
    pageWeather: readPageWeather(record.pageWeather),
    plateDrawing: readPlacePlateDrawing(record.plateDrawing),
  };
}

/** A place's own look, with each unset part taken from the nearest place above it that has one. */
export function placeAtmosphere(place: Location, allLocations: Location[]): PageAtmosphere {
  const found = readPageAtmosphere(place);
  // Imported data can hold a ring of parents, so the walk remembers where it has been.
  const visited = new Set([place.id]);
  let parentId = place.parentLocationId;
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = allLocations.find((other) => other.id === parentId);
    if (!parent) break;
    const above = readPageAtmosphere(parent);
    found.pageMood ??= above.pageMood;
    found.pageWeather ??= above.pageWeather;
    found.plateDrawing ??= above.plateDrawing;
    parentId = parent.parentLocationId;
  }
  return found;
}
