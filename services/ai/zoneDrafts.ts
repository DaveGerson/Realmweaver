/**
 * Drafts the zones of a place from what its record already says. Nothing here saves: the battlefield editor shows the
 * drafts, and the GM keeps the ones they like (`components/editors/place/zoneDraftRows.ts`).
 */
import type { Location } from '../../types/index';
import { listOf } from '../../utils/stageEvents';
import { cleanTags, placeZones } from '../../utils/placeZones';
import { generateWithSchema } from './core';

/** A way out of a drafted zone. */
interface ZoneDraftWay {
  /** The name of the zone it leads to: another draft, or one the place has. */
  to: string;
  words: string;
  /** It cannot be taken back, as a drop cannot. */
  oneWay: boolean;
}

/**
 * One zone the AI drafts from what a place says, before the GM keeps it. Not a `types/` shape: nothing of it is saved
 * as it is, and zones go by name here, since only a kept one has an id.
 */
export interface ZoneDraft {
  label: string;
  tags: string[];
  ground: string;
  ways: ZoneDraftWay[];
  /** The place's own words it was drafted from; empty when the AI gave none. */
  takenFrom: string;
}

/** As many as a GM reads through at once, and half of what a fight keeps. */
const MAX_ZONE_DRAFTS = 6;

/** The room each box has in the battlefield editor. */
const ROOM = { label: 80, ground: 200, way: 120, takenFrom: 300 };

const zoneDraftSchema = {
  type: 'object',
  properties: {
    label: { type: 'string', description: 'What the table would call the zone on sight, such as "the rope bridge".' },
    tags: { type: 'array', items: { type: 'string' }, description: 'One to three short tags for the GM: chokepoint, high ground, cover, a drop.' },
    ground: { type: 'string', description: 'Its height, footing and cover in a few plain words, for the GM.' },
    ways: {
      type: 'array',
      description: 'The zones that can be reached straight from this one.',
      items: {
        type: 'object',
        properties: {
          to: { type: 'string', description: 'The name of the zone it leads to, exactly as written elsewhere.' },
          words: { type: 'string', description: 'How far it is and what it takes, such as "about 40 ft, a running jump".' },
          oneWay: { type: 'boolean', description: 'True only when there is no way back, as from the foot of a drop.' },
        },
        required: ['to'],
      },
    },
    takenFrom: { type: 'string', description: "The words of the place's record this zone comes from, copied exactly." },
  },
  required: ['label', 'takenFrom'],
};

const zoneDraftsSchema = {
  type: 'object',
  properties: {
    zones: { type: 'array', description: 'Up to six zones, fewer when the record says less, none when it says nothing.', items: zoneDraftSchema },
  },
  required: ['zones'],
};

const ZONE_DRAFTS_INSTRUCTIONS = `You are The Prep Architect, helping a GM set up a place for a D&D 5.5e fight or crawl. A zone is one area people move between there: a bridge, a loft, the floor behind an altar. Draft up to six zones from what the record of the place says below. The GM keeps the ones they like, so give each one on its own merits.

Draft only what the record names or plainly implies, and fewer than six when it says less. If it gives nothing to draft from, return an empty list. If something that happened there changed the place, draft it as it is now.

- **label:** What the table would call it on sight, in up to 80 characters. Players will hear it, so keep anything hidden out of the name and say it in \`ground\`.
- **tags:** One to three short tags for what it means in a fight. Only the GM sees them.
- **ground:** Its height, footing and cover, such as "up 15 ft, slick, half cover behind the crates", in up to 200 characters. Only the GM sees it.
- **ways:** The zones that can be reached straight from it, each by its name, with how far it is and what it takes in up to 120 characters. Write a way once, at either end. It leads both ways unless \`oneWay\` is true. Write it at both ends only when the two directions differ, as a drop and a climb do.
- **takenFrom:** The words of the record it comes from, copied exactly: a phrase or one short sentence.

Where the record gives no height or distance, a rough one that fits the place is welcome: the GM checks it before keeping it.

The record may list zones the GM already has. Lead ways to them by their names. Draft one of them again, under its exact name, only to fill in what it does not say yet.`;

const part = (label: string, words: string | undefined): string => (words?.trim() ? `${label}: ${words.trim()}` : '');

/** What happens at a point of interest: what is tried, and what comes of it. */
const steps = (rows: readonly { description: string; outcome: string }[] | undefined): string[] =>
  listOf(rows).map(({ description, outcome }) => [description, outcome].filter(Boolean).join(' -> '));

/** The zones the place has, each with what the GM wrote of it. */
function zonesHeld(place: Location): string[] {
  const zones = placeZones(place);
  const nameOf = (id: string) => zones.find(zone => zone.id === id)?.label ?? '';
  return zones.map(({ label, tags, ground, leadsTo }) => part('Zone the GM has', [
    label,
    part('tags', tags.join(', ')),
    part('ground', ground),
    part('leads to', leadsTo.map(({ to, words }) => (words ? `${nameOf(to)} (${words})` : nameOf(to))).join(', ')),
  ].filter(Boolean).join('; ')));
}

/** Everything the place's record says of what is there, a line for each part that has words. */
function placeSays(place: Location): string {
  return [
    part('Name', place.name),
    part('Description', place.description),
    part('The senses', listOf(place.aspects).join(' ')),
    ...listOf(place.pointsOfInterest).map(point => part('Point of interest', [
      point.name, point.description, ...steps(point.investigationChecks), ...steps(point.interactions),
    ].filter(Boolean).join('. '))),
    part('Hidden there', place.secrets),
    ...listOf(place.loot).map(({ description }) => part('To be found there', description)),
    ...listOf(place.connections).map(({ description }) => part('A way out of the place', description)),
    part('Around the lair', place.lair?.regionalEffects),
    ...listOf(place.history).map(({ summary }) => part('Happened there', summary)),
    ...zonesHeld(place),
  ].filter(Boolean).join('\n');
}

/** One line of at most `room` characters, ending at a word. */
function oneLine(value: unknown, room: number): string {
  const text = typeof value === 'string' ? value.split(/\s+/).join(' ').trim() : '';
  if (text.length <= room) return text;
  const end = text.lastIndexOf(' ', room);
  return text.slice(0, end > 0 ? end : room);
}

type Row = Record<string, unknown>;
const rowsOf = (value: unknown): Row[] =>
  (Array.isArray(value) ? value : []).filter((row): row is Row => typeof row === 'object' && row !== null);

/** The drafts in the model's answer, bare or under `zones`. A row without a name is dropped, and never throws. */
function readZoneDrafts(raw: unknown): ZoneDraft[] {
  const answer = Array.isArray(raw) ? raw : (raw as { zones?: unknown } | null | undefined)?.zones;
  return rowsOf(answer).map(row => ({
    label: oneLine(row.label, ROOM.label),
    tags: cleanTags(row.tags),
    ground: oneLine(row.ground, ROOM.ground),
    ways: rowsOf(row.ways)
      .map(way => ({ to: oneLine(way.to, ROOM.label), words: oneLine(way.words, ROOM.way), oneWay: way.oneWay === true }))
      .filter(({ to }) => to),
    takenFrom: oneLine(row.takenFrom, ROOM.takenFrom),
  })).filter(({ label }) => label).slice(0, MAX_ZONE_DRAFTS);
}

/**
 * Drafts up to six zones from what a place's record says, in one call. The GM types no prompt. A malformed answer is
 * an empty list; a failed call rejects.
 */
export const generateZoneDrafts = async (place: Location, campaignContext?: string, signal?: AbortSignal): Promise<ZoneDraft[]> => {
  const raw = await generateWithSchema(
    placeSays(place), zoneDraftsSchema, ZONE_DRAFTS_INSTRUCTIONS, {}, 'standard', campaignContext, signal,
  );
  return readZoneDrafts(raw);
};
