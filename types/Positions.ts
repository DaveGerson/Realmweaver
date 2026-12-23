// types/Positions.ts

/**
 * A place inside a fight. Authored on a Location (`Location.zones`) and carried by an Encounter.
 * `id` names the zone within its own list, never a campaign record.
 */
export interface Zone {
  /** 1 to 40 characters of `a-z`, `0-9` and `-`. */
  id: string;
  label: string;
  /** GM-only. */
  tags: string[];
  /** The ids of the zones this one leads to. A way only one side has, as a drop is, has no way back written. */
  adjacent: string[];
  /** Whether the party has seen it. */
  seen: boolean;
  /** Its height, footing and cover, in the GM's words: "up 15 ft, slick". GM-only, and never in a fight's note. */
  ground?: string;
  /** How far the zones it leads to are, in the GM's words. GM-only, and never in a fight's note. */
  ways?: WayWords[];
}

/**
 * The GM's words for a way out of a zone: "about 40 ft, a running jump". They are kept on the side they were typed, and
 * its other end reads them there (`utils/placeZones.ts`). `adjacent` still says whether there is a way at all.
 */
export interface WayWords {
  /** The id of the zone it leads to. */
  to: string;
  words: string;
}
