/**
 * The roads that lead to a place from another, read one way everywhere. (Which of a place's zones lead where is read
 * by `utils/placeZones.ts`.)
 *
 * A road between places is typed on one of them, so its other end hears of it here, with whether a road back is
 * written too.
 */
import type { Location } from '@/types/index';

/** The roads typed on another place that lead to this one. `back`: this place has a road of its own to that one. */
export interface RoadIn<P> {
  place: P;
  words: string[];
  back: boolean;
}

/** Which other places lead to this one, each once, with what the GM typed there. */
export function roadsIn<P extends Pick<Location, 'id' | 'connections'>>(placeId: string, places: P[]): RoadIn<P>[] {
  const from = (place: P) => (Array.isArray(place.connections) ? place.connections : []);
  const own = new Set(places.filter(place => place.id === placeId).flatMap(from).map(way => way.targetLocationId));
  return places.flatMap(place => {
    const here = from(place).filter(way => way.targetLocationId === placeId);
    if (here.length === 0 || place.id === placeId) return [];
    const words = here.map(way => way.description.trim()).filter(Boolean);
    return [{ place, words, back: own.has(place.id) }];
  });
}
