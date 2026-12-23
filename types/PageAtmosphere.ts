/** How a person's or place's page looks on a phone or tablet. Every value is the GM's own choice, and optional. */
export const PAGE_MOODS = [
  'paper',
  'candle',
  'noir',
  'forest',
  'water',
  'frost',
  'ember',
  'arcane',
  'stone',
  'storm',
  'dust',
  'court',
] as const;

export type PageMood = (typeof PAGE_MOODS)[number];

export const PAGE_WEATHERS = ['rain', 'snow', 'leaves', 'embers', 'mist', 'dust', 'motes', 'bubbles'] as const;

export type PageWeather = (typeof PAGE_WEATHERS)[number];

/** The ink drawings a place without a picture can show. */
export const PLACE_PLATE_DRAWINGS = ['harbour', 'cellar', 'lighthouse', 'beehive'] as const;

export type PlacePlateDrawing = (typeof PLACE_PLATE_DRAWINGS)[number];

export interface PageAtmosphere {
  /** The page's colours. A place without one takes its parent place's. */
  pageMood?: PageMood;
  pageWeather?: PageWeather;
  plateDrawing?: PlacePlateDrawing;
}
