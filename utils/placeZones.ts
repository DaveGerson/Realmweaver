/**
 * A place's zones, which of them lead where, and the GM's words for each: the one reading of all three.
 *
 * A repeated name is numbered ("Ledge", "Ledge (2)"), so a way leads to one of them. A zone that nobody has named yet
 * is left out, with the ways to it.
 *
 * A way is written on the side it leaves from. The battlefield editor joins two zones on both sides, and a drop or a
 * door that opens one way is written from one side only. So may a way be in a place saved before the editor joined
 * both, so `back` says what is written, never that there is no way back.
 *
 * The GM's words for a way are kept on the side they were typed. Both ends read them: a way has its own `words` and
 * `theirs` from its other end, and the foot of a drop has them in `reachedFrom`. Words for a way that is not there are
 * nobody's.
 */
import type { WayWords, Zone } from '@/types/index';

/** A way out of a zone. */
export interface ZoneWay {
  /** The id of the zone it leads to. */
  to: string;
  /** That zone is written as leading back. */
  back: boolean;
  /** How far it is and what it takes, as the GM typed it on this side; empty when they did not. */
  words: string;
  /** What the GM typed on the other side, of the way back here. */
  theirs: string;
}

/** A zone that leads here and is not led back to, as the top of a drop is. */
export interface WayIn {
  from: string;
  words: string;
}

/** One named zone of a place. */
export interface PlaceZone {
  /** Its row in the place's list. */
  at: number;
  id: string;
  /** Its name, told apart from the place's other zones. */
  label: string;
  tags: string[];
  /** Its height, footing and cover, in the GM's words; empty for none. */
  ground: string;
  leadsTo: ZoneWay[];
  reachedFrom: WayIn[];
}

type Row = Record<string, unknown>;

/** Trimmed, non-blank tags, each once whatever its capitals. */
export function cleanTags(value: unknown): string[] {
  const tags = new Map<string, string>();
  for (const tag of rowsOf(value).map(oneLine)) if (tag && !tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  return [...tags.values()];
}

const rowsOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const oneLine = (value: unknown): string => (typeof value === 'string' ? value.split(/\s+/).join(' ').trim() : '');

/** The labels in their order, a repeated one with the next number that no label has. */
function toldApart(labels: string[]): string[] {
  const taken = new Set(labels.map(label => label.toLowerCase()));
  const met = new Set<string>();
  return labels.map(label => {
    let name = label;
    if (met.has(label.toLowerCase())) {
      for (let number = 2; taken.has(name.toLowerCase()); number += 1) name = `${label} (${number})`;
    }
    met.add(label.toLowerCase());
    taken.add(name.toLowerCase());
    return name;
  });
}

/** Each named zone's row by id, in the place's order; one id twice is the first that has it. */
function namedRows(zones: unknown): Map<string, { at: number; row: Row }> {
  const known = new Map<string, { at: number; row: Row }>();
  rowsOf(zones).forEach((value, at) => {
    if (typeof value !== 'object' || value === null) return;
    const row = value as Row;
    if (typeof row.id === 'string' && row.id.trim() && oneLine(row.label) && !known.has(row.id)) known.set(row.id, { at, row });
  });
  return known;
}

/** The rows of words a zone has, as they are written. */
const wordRows = (zone: { ways?: unknown }): WayWords[] => rowsOf(zone.ways).filter((value): value is WayWords => {
  const row = value as Partial<WayWords> | null;
  return typeof row?.to === 'string' && typeof row.words === 'string';
});

/** The GM's words for the ways out of a zone, by the zone each leads to; the first there are, where one is written twice. */
function wordsOf(row: Row): Map<string, string> {
  const said = new Map<string, string>();
  for (const { to, words } of wordRows(row)) if (oneLine(words) && !said.has(to)) said.set(to, oneLine(words));
  return said;
}

/** The place's named zones, in its order; a row that is not one is left out. */
export function placeZones(place: { zones?: unknown }): PlaceZone[] {
  const known = namedRows(place.zones);
  const rows = [...known];
  const labels = toldApart(rows.map(([, { row }]) => oneLine(row.label)));
  const ends = new Map(rows.map(([id, { row }]) => [
    id,
    [...new Set(rowsOf(row.adjacent))].filter((end): end is string => typeof end === 'string' && end !== id && known.has(end)),
  ]));
  const said = new Map(rows.map(([id, { row }]) => [id, wordsOf(row)]));
  const leads = (from: string, to: string) => ends.get(from)?.includes(to) ?? false;
  const words = (from: string, to: string) => (leads(from, to) ? said.get(from)?.get(to) ?? '' : '');
  return rows.map(([id, { at, row }], index) => ({
    at,
    id,
    label: labels[index],
    tags: cleanTags(row.tags),
    ground: oneLine(row.ground),
    leadsTo: (ends.get(id) ?? []).map(to => ({ to, back: leads(to, id), words: words(id, to), theirs: words(to, id) })),
    reachedFrom: rows.filter(([from]) => leads(from, id) && !leads(id, from)).map(([from]) => ({ from, words: words(from, id) })),
  }));
}

/** The words for a way as they stand in the box they are typed in. */
export const wayWordsTyped = (zone: Zone, to: string): string => wordRows(zone).find(row => row.to === to)?.words ?? '';

/** The zone with the GM's words for one of its ways. Blank words leave no row, and no key when it has no other. */
export function withWayWords(zone: Zone, to: string, words: string): Zone {
  const { ways, ...rest } = zone;
  const rows = wordRows({ ways });
  const at = rows.findIndex(row => row.to === to);
  const kept = rows.filter(row => row.to !== to);
  if (words.trim()) kept.splice(at < 0 ? kept.length : at, 0, { to, words });
  return { ...rest, ...(kept.length > 0 && { ways: kept }) };
}

/** The zone with a way to another. One it has already stays as it is. */
export function withWay(zone: Zone, to: string): Zone {
  const ends = rowsOf(zone.adjacent).filter((id): id is string => typeof id === 'string');
  return ends.includes(to) ? zone : { ...zone, adjacent: [...ends, to] };
}

/** The zone without its way to another, and without the words for it. */
export function withoutWay(zone: Zone, to: string): Zone {
  return { ...withWayWords(zone, to, ''), adjacent: rowsOf(zone.adjacent).filter((id): id is string => id !== to) };
}

/** The zones without one of them: no way to it is left, and no words for one. */
export const withoutZone = (zones: readonly Zone[], id: string): Zone[] =>
  zones.filter(zone => zone.id !== id).map(zone => withoutWay(zone, id));
