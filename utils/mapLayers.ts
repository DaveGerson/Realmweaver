/**
 * What a GM can lay over a place's region map: who holds each place on it, the ways between them, whose lair one is,
 * and where the party has been.
 *
 * Nothing here is kept. Each fact is read from the records by the reader the rest of the app has for it: the ties a
 * place has (`worldEdges`), its `lair.of`, and the sessions that had the place in play (`inPlay`). So a layer says what
 * the records say now, and the map's own pins say only where a place lies.
 */
import type { Campaign, Location, PicturePin, PinTarget, PlacePicture } from '@/types/index';
import { pinName } from './pins';
import { placePictures } from './placePictures';
import { inPlay } from './sessionFacts';
import { getPlayedSessionsInOrder } from './storyDerivations';
import { plannedSessionLabel } from './strongStartFormat';
import { worldEdges, type WorldEdge } from './worldGraph';

/** The layers, in the order the GM reads them. */
export const MAP_LAYERS = [
  { id: 'holders', label: 'Who holds each place' },
  { id: 'ways', label: 'Ways between places' },
  { id: 'lairs', label: 'Lairs' },
  { id: 'visits', label: 'Where the party has been' },
] as const;
/** One of the layers, by its id. */
export type MapLayer = (typeof MAP_LAYERS)[number]['id'];

/** What the records say of one place. */
export interface PlaceFacts {
  /** The faction that holds it. */
  holder?: { id: string; name: string };
  /** The places its own ways lead to, and those that have a way here it does not write back. */
  waysTo: string[];
  reachedFrom: string[];
  /** Who has its lair here. */
  lairOf?: string;
  /** The sessions the party was there in, oldest first. */
  visits: string[];
}

/** A pin with its number, what it is called and what the records say of the place it marks. */
export interface MapMark {
  pin: PicturePin;
  /** The number on the map and in the list, as on the place's page. */
  number: number;
  name: string;
  /** For a pin that marks a place. */
  facts?: PlaceFacts;
}

/** A map with what can be laid over it. The lines join marks, each place at its first one. */
export interface LayeredMap {
  marks: MapMark[];
  /** The ways with both ends on the map, each once. */
  ways: [MapMark, MapMark][];
  /** The places on the map the party went to, in order. */
  path: MapMark[];
}

/** A region map and the place it is kept on. */
export interface RegionMap {
  place: Location;
  picture: PlacePicture;
}

/** Every region map the GM keeps, in the book's order. */
export const regionMaps = (places: readonly Location[]): RegionMap[] =>
  places.flatMap((place) => placePictures(place).filter(({ kind }) => kind === 'region-map').map((picture) => ({ place, picture })));

/** The places the party went to, in order, each with the session that says so. */
function visited(campaign: Campaign): { id: string; session: string }[] {
  return getPlayedSessionsInOrder(campaign).flatMap((session) =>
    inPlay(session).filter(({ kind }) => kind === 'location').map(({ id }) => ({ id, session: plannedSessionLabel(session) })));
}

type Stop = ReturnType<typeof visited>[number];

/** What the records say of any place. */
function factsOf(campaign: Campaign, ties: readonly WorldEdge[], stops: readonly Stop[]): (id: string) => PlaceFacts {
  const ways = ties.filter(({ type, source, target }) => type === 'connected_to' && source !== target);
  const nameOf = (records: readonly { id: string; name: string }[], id: string | undefined) => records.find((record) => record.id === id)?.name;
  const places = (ids: string[]) => ids.flatMap((id) => nameOf(campaign.locations, id) ?? []);
  return (id) => {
    const held = ties.find(({ type, source }) => type === 'controlled_by' && source === id);
    const out = ways.filter(({ source }) => source === id).map(({ target }) => target);
    const back = ways.filter(({ source, target }) => target === id && !out.includes(source)).map(({ source }) => source);
    return {
      holder: held && { id: held.target, name: nameOf(campaign.factions, held.target) ?? '' },
      waysTo: places(out),
      reachedFrom: places(back),
      lairOf: nameOf(campaign.npcs, campaign.locations.find((place) => place.id === id)?.lair?.of),
      visits: [...new Set(stops.filter((stop) => stop.id === id).map(({ session }) => session))],
    };
  };
}

/** `nameOf` gives the name of what a pin marks, and nothing for a record or zone that is gone. */
export function layeredMap(picture: PlacePicture, campaign: Campaign, nameOf: (target: PinTarget) => string | undefined): LayeredMap {
  const ties = worldEdges(campaign);
  const stops = visited(campaign);
  const facts = factsOf(campaign, ties, stops);
  const marks = (picture.pins ?? []).map((pin, index): MapMark => {
    const name = pinName(pin, nameOf) ?? (pin.label || 'Unnamed pin');
    const place = pin.target?.type === 'location' && nameOf(pin.target) !== undefined ? pin.target.id : undefined;
    return { pin, number: index + 1, name, ...(place && { facts: facts(place) }) };
  });
  const markOf = (id: string) => marks.find(({ pin, facts: there }) => there && pin.target?.id === id);
  const joined = new Map<string, [MapMark, MapMark]>();
  for (const { type, source, target } of ties) {
    const [from, to] = [markOf(source), markOf(target)];
    if (type === 'connected_to' && from && to && from !== to) joined.set([from.number, to.number].sort().join('-'), [from, to]);
  }
  const path = stops.flatMap(({ id }) => markOf(id) ?? []).filter((mark, at, all) => mark !== all[at - 1]);
  return { marks, ways: [...joined.values()], path };
}
