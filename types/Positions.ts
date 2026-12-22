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
  /** Ids of neighbouring zones in the same list. */
  adjacent: string[];
  /** Whether the party has seen it. */
  seen: boolean;
}
