/**
 * Drafted zones on their way into a place: which are new, which fill in a zone the GM has, and the place's zones once
 * the ticked ones are kept. Nothing here saves.
 */
import type { ZoneDraft } from '@/services/aiService';
import type { Zone } from '@/types/index';
import { newId } from '@/utils/newId';
import { listOf } from '@/utils/stageEvents';
import { cleanTags, placeZones, wayWordsTyped, withWay, withWayWords, type PlaceZone } from '@/utils/placeZones';

/** A draft with the id it is kept under, and its ways by the ids of the zones they lead to. */
export interface DraftedZone extends ZoneDraft {
  /** The GM's own zone when it has the draft's name, else a new one. */
  id: string;
}

/** A zone's name as two are compared: in any case, with no leading "the" or "a". */
const nameKey = (label: string): string =>
  label.toLowerCase().split(/\s+/).filter(Boolean).join(' ').replace(/^(?:the|an?) (?=.)/, '');

/** The AI's drafts as they came, and the zone each name meant then: one of the GM's, or the id a new one is to have. */
export interface ZoneDraftBatch {
  drafts: readonly ZoneDraft[];
  ids: ReadonlyMap<string, string>;
}

/** The place's zones by name; a name that two have is the first one's. */
const zonesByName = (zones: readonly Zone[]): Map<string, string> =>
  new Map(placeZones({ zones }).reverse().map(({ label, id }) => [nameKey(label), id]));

/** The drafts with an id for each zone they would make, and the names of the GM's zones as the AI read them. */
export function draftBatch(drafts: readonly ZoneDraft[], zones: readonly Zone[]): ZoneDraftBatch {
  return { drafts, ids: new Map([...drafts.map(({ label }) => [nameKey(label), newId()] as const), ...zonesByName(zones)]) };
}

/**
 * The drafts, tied by name to the place's zones as they are now: the GM may name one by hand while the drafts wait. A
 * zone the GM renames stays the one the draft meant. A name drafted twice counts once, a way to nowhere goes, and so
 * does a draft that would add nothing to the GM's own zone.
 */
export function draftedZones({ drafts, ids }: ZoneDraftBatch, zones: readonly Zone[]): DraftedZone[] {
  const named = zonesByName(zones);
  const zoneOf = (label: string) => named.get(nameKey(label)) ?? ids.get(nameKey(label));
  const drafted = new Map<string, DraftedZone>();
  for (const draft of drafts) {
    const id = zoneOf(draft.label)!;
    const ways = draft.ways.flatMap(way => {
      const to = zoneOf(way.to);
      return to && to !== id ? [{ ...way, to }] : [];
    });
    if (!drafted.has(id)) drafted.set(id, { ...draft, id, ways });
  }
  const found = [...drafted.values()];
  const kept = JSON.stringify(withDrafts(zones, found));
  return found.reduce((rest, draft) => {
    const others = rest.filter(other => other !== draft);
    return JSON.stringify(withDrafts(zones, others)) === kept ? others : rest;
  }, found);
}

/** One of the GM's zones, with the tags and the ground of a draft where theirs are blank. */
function filledIn(zone: Zone, draft: DraftedZone | undefined): Zone {
  if (!draft) return zone;
  return {
    ...zone,
    ...(cleanTags(zone.tags).length === 0 && draft.tags.length > 0 && { tags: draft.tags }),
    ...(!zone.ground?.trim() && draft.ground && { ground: draft.ground }),
  };
}

const newZone = ({ id, label, tags, ground }: DraftedZone): Zone =>
  ({ id, label, tags, adjacent: [], seen: false, ...(ground && { ground }) });

const leadsTo = (zone: Zone | undefined, to: string): boolean => listOf(zone?.adjacent).includes(to);
const wordsTo = (zone: Zone | undefined, to: string): string => (zone ? wayWordsTyped(zone, to).trim() : '');

/** The zone with a draft's words for a way out of it, where it has the way and no words for it yet. */
const withDraftWords = (zone: Zone, to: string, words: string): Zone =>
  (words && leadsTo(zone, to) && !wordsTo(zone, to) ? withWayWords(zone, to, words) : zone);

/** The zones with one drafted way. Between two of the GM's own (`mine`) that they joined, only the words can be new. */
function withDraftedWay(rows: Zone[], mine: ReadonlyMap<string, Zone>, id: string, { to, words, oneWay }: ZoneDraft['ways'][number]): Zone[] {
  const [near, far] = [mine.get(id), mine.get(to)];
  const joins = leadsTo(near, to) || leadsTo(far, id) ? (zone: Zone) => zone : withWay;
  const said = wordsTo(near, to) || wordsTo(far, id);
  return rows.map(row => {
    if (row.id === to && !oneWay) return joins(row, id);
    return row.id === id ? withDraftWords(joins(row, to), to, said ? '' : words) : row;
  });
}

/**
 * The place's zones with these drafts kept: the new ones after the GM's own, and the GM's blank boxes filled in. What
 * the GM wrote stays. So does how they joined two of their own zones: a drop is not made a way back up.
 */
export function withDrafts(zones: readonly Zone[], kept: readonly DraftedZone[]): Zone[] {
  const mine = new Map(zones.map(zone => [zone.id, zone]));
  const rows = [
    ...zones.map(zone => filledIn(zone, kept.find(({ id }) => id === zone.id))),
    ...kept.filter(({ id }) => !mine.has(id)).map(newZone),
  ];
  const here = new Set(rows.map(({ id }) => id));
  const ways = kept.flatMap(({ id, ways: out }) => out.filter(({ to }) => here.has(to)).map(way => ({ id, way })));
  return ways.reduce((now, { id, way }) => withDraftedWay(now, mine, id, way), rows);
}

/** What keeping a draft adds, beside the other ticked ones: a new zone whole, and of the GM's own only what was blank. */
export function draftAdds(zones: readonly Zone[], draft: DraftedZone, ticked: readonly DraftedZone[]): PlaceZone | undefined {
  const after = withDrafts(zones, ticked.includes(draft) ? ticked : [...ticked, draft]);
  const zone = placeZones({ zones: after }).find(({ id }) => id === draft.id);
  const was = placeZones({ zones }).find(({ id }) => id === draft.id);
  if (!zone || !was) return zone;
  const saidBefore = new Map(was.leadsTo.map(({ to, words, theirs }) => [to, words || theirs]));
  return {
    ...zone,
    tags: was.tags.length > 0 ? [] : zone.tags,
    ground: was.ground ? '' : zone.ground,
    leadsTo: zone.leadsTo.filter(({ to, words, theirs }) => (saidBefore.get(to) ?? null) !== (words || theirs)),
    reachedFrom: zone.reachedFrom.filter(({ from, words }) => !was.reachedFrom.some(way => way.from === from && way.words === words)),
  };
}
