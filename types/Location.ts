import type { PageAtmosphere } from './PageAtmosphere';

// types/Location.ts
import type { HistoryEntry } from './common';
import type { Zone } from './Positions';

/**
 * A road typed on the place it leaves from. The other place hears of it too (`roadsIn` in `utils/placeWays.ts`), but a
 * road back is written only when that place has one of its own.
 */
export interface LocationConnection {
  id: string;
  targetLocationId: string;
  description: string;
}

export interface PoiInteraction {
  id:string;
  description: string; // e.g., "On a DC 15 Arcana check", "If a player pulls the left lever"
  outcome: string; // e.g., "Players notice this is the work of a powerful necromancer", "An alarm goes off"
}

export interface PointOfInterest {
  id: string;
  name: string;
  passivePerceptionDC: number;
  description: string; // Read-aloud text if passive perception is met
  investigationChecks: PoiInteraction[];
  interactions: PoiInteraction[];
}

export interface LootItem {
  id: string;
  description: string;
  pointOfInterestId?: string;
}

/** What a pin marks: a record, or one of the zones of the place whose picture it is on. */
export interface PinTarget {
  type: 'npc' | 'location' | 'faction' | 'item' | 'zone';
  id: string;
}

/**
 * A pin on a picture: where something lies on it. `utils/pins.ts` is the one reading of it. The AI DM app also keeps
 * what players may see of a pin; both fields stay with the pin so a campaign can move between the two apps.
 */
export interface PicturePin {
  id: string;
  /** What the GM calls it. Empty while it goes by its target's own name. */
  label: string;
  /** How far from the left and from the top, in percent, so the pin holds its spot at any size. */
  x: number;
  y: number;
  target?: PinTarget;
  /** What a player reads instead of the GM's name for it. */
  playerLabel?: string;
  /** False until the GM says so. */
  playersMaySee: boolean;
}

/**
 * A picture of a place: a link to its file on this computer (`services/pictureClient.ts`), never its bytes.
 */
export interface PlacePicture {
  id: string;
  /** What it shows: the place itself, the land it lies in, or the zones inside it. */
  kind: 'view' | 'region-map' | 'zone-map';
  url: string;
  caption?: string;
  /** What the GM marked on it. Absent when there is none; an empty list is stored as `undefined`, never `[]`. */
  pins?: PicturePin[];
}

export interface Location extends PageAtmosphere {
  id: string;
  name: string;
  /** Other names this record goes by. Matched in prose like `name`. Non-id-bearing; `undefined` when empty. */
  aliases?: string[];
  description: string;
  secrets: string;
  loot?: LootItem[];
  parentLocationId?: string;
  subLocationIds: string[];
  connections?: LocationConnection[];
  pointsOfInterest?: PointOfInterest[];
  controllingFactionId?: string; // The faction that controls or influences this area
  history: HistoryEntry[];
  mentionedEntityIds?: string[]; // IDs of entities referenced via @-mentions in text fields
  /**
   * Sly Flourish's "develop fantastic locations" step (Lazy DM step 5):
   * 2-3 short, sensory one-liners lighter than the full `description` — a
   * GM can read one aloud or paraphrase it without consulting a paragraph.
   * Optional, non-id-bearing; absent on every save that predates this field
   * and on any location the GM never bothered to add them to — read as
   * `?? []` everywhere. An empty list is stored as `undefined`, never `[]`.
   */
  aspects?: string[];
  /**
   * The place's battlefield: the zones a fight here is fought across, each a label, tags, the zones it leads to and
   * the GM's words for its ground and those ways (`utils/placeZones.ts` reads them). `undefined` when empty.
   */
  zones?: Zone[];
  /**
   * The place's pictures, a view of it and maps, in the GM's order (`utils/placePictures.ts` reads them).
   * `undefined` when empty.
   */
  pictures?: PlacePicture[];
  /**
   * Whose lair this is, and its regional effects (GM-only). `of` is ID-BEARING: an NPC, creature
   * records included. Deleting that NPC clears `of` and keeps the effects.
   */
  lair?: { of?: string; regionalEffects?: string };
  /** GM organisational tags. Non-id-bearing; `undefined` when empty. */
  tags?: string[];
}
