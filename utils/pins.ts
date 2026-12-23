/**
 * Pins on a picture, and what each is called: the one reading of both. A row counts when it has an id and a spot. A
 * spot past an edge is at the edge, where the GM can see it and move it.
 */
import type { PicturePin, PinTarget, PlacePicture } from '@/types/index';

type Row = Record<string, unknown>;

/** The kinds of record a pin can mark. A zone is a part of the place itself. */
export const PINNED_RECORDS = ['npc', 'location', 'faction', 'item'] as const;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const words = (value: unknown): string => (typeof value === 'string' ? value.split(/\s+/).join(' ').trim() : '');
const idOf = (value: unknown): string => (typeof value === 'string' && value.trim() ? value : '');
const spot = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : null;

function targetOf(value: unknown): PinTarget | undefined {
  if (!isRow(value)) return undefined;
  const id = idOf(value.id);
  const type = value.type === 'zone' ? value.type : PINNED_RECORDS.find((kind) => kind === value.type);
  return id && type ? { type, id } : undefined;
}

/** The pins in a list, in its order; one id twice is the first that has it. */
export function readPins(rows: unknown): PicturePin[] {
  const known = new Map<string, PicturePin>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isRow(row)) continue;
    const id = idOf(row.id);
    const [x, y] = [spot(row.x), spot(row.y)];
    if (!id || x === null || y === null || known.has(id)) continue;
    const target = targetOf(row.target);
    const playerLabel = words(row.playerLabel);
    known.set(id, {
      id, label: words(row.label), x, y,
      ...(target && { target }),
      ...(playerLabel && { playerLabel }),
      playersMaySee: row.playersMaySee === true,
    });
  }
  return [...known.values()];
}

/**
 * What a pin is called: the GM's name for it, else its target's own, so renaming a town renames its pin. `nameOf` gives
 * the name of a record or a zone, and nothing for one that isn't there. Nothing is the answer for a pin that marks
 * something gone, or that nobody has named: it says nothing to anyone but the GM who is placing it.
 */
export function pinName(pin: PicturePin, nameOf: (target: PinTarget) => string | undefined): string | undefined {
  const own = pin.target && nameOf(pin.target);
  if (pin.target && own === undefined) return undefined;
  return pin.label || words(own) || undefined;
}

/** A spot to save: on the picture, and to a tenth of a percent, which is finer than a finger and short to read. */
export function pinSpot(x: number, y: number): Pick<PicturePin, 'x' | 'y'> {
  const tenth = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
  return { x: tenth(x), y: tenth(y) };
}

const THIRDS = { x: ['left', '', 'right'], y: ['top', '', 'bottom'] } as const;

/** Where a pin lies, in words, for a reader who cannot see it: "top left", "right", "middle". */
export function pinWhere({ x, y }: Pick<PicturePin, 'x' | 'y'>): string {
  const third = (at: number) => Math.min(2, Math.floor((at * 3) / 100));
  return [THIRDS.y[third(y)], THIRDS.x[third(x)]].filter(Boolean).join(' ') || 'middle';
}

/**
 * The pictures without the pins that mark a deleted record, or a zone of the pictures' own place. The same list, and the same pictures, when none does, so a
 * record that held no such pin is not written.
 */
export function withoutPinsTo(pictures: PlacePicture[], id: string, kind: 'record' | 'zone' = 'record'): PlacePicture[] {
  const marks = (pin: PicturePin) => pin.target?.id === id && (pin.target.type === 'zone') === (kind === 'zone');
  if (!pictures.some((picture) => picture.pins?.some(marks))) return pictures;
  return pictures.map((picture) => {
    const left = picture.pins?.filter((pin) => !marks(pin));
    return left?.length === picture.pins?.length ? picture : { ...picture, pins: left?.length ? left : undefined };
  });
}

/** The pictures with each pinned record's id as `ids` now has it. A record it does not know keeps its id. */
export function withPinsMoved(pictures: readonly PlacePicture[], ids: ReadonlyMap<string, string>): PlacePicture[] {
  const moved = (pin: PicturePin): PicturePin => {
    const { target } = pin;
    if (!target || target.type === 'zone') return pin;
    return { ...pin, target: { ...target, id: ids.get(target.id) ?? target.id } };
  };
  return pictures.map((picture) => (picture.pins ? { ...picture, pins: picture.pins.map(moved) } : picture));
}
