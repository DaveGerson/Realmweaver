/**
 * What the live session's lore lookup looks through, and the order its answers stand in: a name the GM typed first,
 * then the words of a text. Whether the party knows a lead is `readSecrets`' answer. Nothing here judges what matters.
 */
import type { Campaign, Encounter, Location, SessionLog, SessionLogEntry } from '../types/index';
import { DOCUMENT_SEARCH_FIELDS, matchedLineAt, searchTextAt, type MatchedLine } from './documentSearch';
import type { QuickCardEntityType } from './entityDetailExtractors';
import { listOf } from './stageEvents';
import { placeZones } from './placeZones';
import { formatLogEntryTime } from './recapNotes';
import { namesOf } from './recordLabels';
import { readSecrets } from './secretAdapter';
import { sessionDateWords } from './sessionDates';
import { getPlayedSessionsInOrder } from './storyDerivations';

type RecordKind = Exclude<QuickCardEntityType, 'session-log'>;

/** One thing the lookup can answer with. */
export interface LoreEntry {
  key: string;
  /** What it is, in the lookup's own words. */
  kind: string;
  /** Of a lead, whether the party knows it. */
  state?: string;
  title: string;
  /** Every name it is found by, in lower case. A log line has none of its own. */
  names: string[];
  /** When a log line was written, and its tags. */
  when?: string;
  /** The texts a row shows. */
  about: string[];
  /** The record whose card it opens. */
  opens?: { type: QuickCardEntityType; id: string };
  searched: { record: unknown; paths: readonly string[]; text: string };
}

type Told = Pick<LoreEntry, 'kind' | 'title' | 'opens' | 'state' | 'when'> & {
  id: string;
  names?: string[];
  about: unknown[];
  record: unknown;
  paths: readonly string[];
};

const entry = ({ id, names, about, record, paths, ...shown }: Told): LoreEntry => ({
  ...shown,
  key: `${shown.kind}:${id}`,
  names: names ?? namesOf({ name: shown.title }),
  about: about.filter((text): text is string => typeof text === 'string' && text.trim() !== ''),
  searched: { record, paths, text: searchTextAt(paths, record).toLowerCase() },
});

type Searched = Pick<Told, 'record' | 'paths'>;

function recordEntry(
  type: RecordKind, kind: string, record: { id: string; aliases?: string[] }, name: string | undefined, about: unknown[],
  searched: Searched = { record, paths: DOCUMENT_SEARCH_FIELDS[type] },
): LoreEntry {
  const title = name || 'Untitled';
  return entry({ ...searched, id: record.id, kind, title, names: namesOf({ name: title, aliases: record.aliases }), about, opens: { type, id: record.id } });
}

/** A place, found by its named zones too: here a zone is no answer of its own. */
const placeEntry = (place: Location): LoreEntry => recordEntry('location', 'Location', place, place.name, [place.description], {
  record: { ...place, zones: placeZones(place) },
  paths: [...DOCUMENT_SEARCH_FIELDS.location, 'zones.*.label', 'zones.*.tags.*'],
});

/** The leads, and whether the party knows each: a lead only some of its characters hold is not the party's. */
function leadEntries(campaign: Campaign): LoreEntry[] {
  const { items, learned, heldBy } = readSecrets(campaign);
  const known = new Set(learned);
  return items.map((lead) => {
    const held = heldBy[lead.id]?.length ? 'only some characters know' : 'not yet learned';
    return entry({
      id: lead.id, kind: 'Lead', state: known.has(lead.id) ? 'party knows' : held, title: lead.title || 'Untitled lead',
      about: [lead.content], opens: { type: 'secret', id: lead.id }, record: lead, paths: DOCUMENT_SEARCH_FIELDS.secret,
    });
  });
}

/** Which of a session's answers each of its fields belongs to. One not named here is the session's own. */
const SESSION_ANSWERS: Partial<Record<string, string>> = {
  structuredNotes: 'Session note', encounterLog: 'Fight', stage: 'Stage', runningNotes: 'Session notes',
  recap: 'Recap', notableEvents: 'Recap', looseEnds: 'Recap', playerRecap: 'Recap', prepNotes: 'Prep notes', beats: 'Prep notes',
};

/** The fields of one answer, out of the list Ctrl+K reads, so what one search finds of a session the other does too. */
const sessionPaths = (kind: string): string[] =>
  DOCUMENT_SEARCH_FIELDS['session-log'].filter((path) => (SESSION_ANSWERS[path.split('.')[0]] ?? 'Session') === kind);

/** When a log line was written, with the day when no session gives it one, and its tags. */
function lineHeading({ timestamp, tags }: SessionLogEntry, session: SessionLog): string {
  const day = session.status === 'outside-session' ? ({ month: 'short', day: 'numeric' } as const) : {};
  return [formatLogEntryTime(timestamp, { ...day, hour: '2-digit', minute: '2-digit' }), ...listOf(tags)].join(' · ');
}

/** Who fought, then what was noted of each. */
function whoFought(fight: Encounter): string[] {
  const rows = listOf(fight.combatants);
  return [rows.map(({ name }) => name).join(', '), ...rows.filter(({ notes }) => notes?.trim()).map(({ name, notes }) => `${name}: ${notes}`)];
}

/** A session's log line by line, less what was taken back, then its fights, its Stage, its notes, what was written up, its plan and itself. */
function sessionEntries(session: SessionLog): LoreEntry[] {
  const answer = (kind: string, about: unknown[], over: Partial<Told> = {}): LoreEntry[] => {
    const told = entry({
      id: session.id, title: session.title || 'Untitled session', opens: { type: 'session-log', id: session.id }, record: session, ...over,
      kind, about, paths: sessionPaths(kind),
    });
    return told.searched.text ? [told] : [];
  };
  return [
    ...listOf(session.structuredNotes)
      .filter((line) => line?.content?.trim() && line.type !== 'discovery-withdrawn')
      .flatMap((line) => answer('Session note', [line.content], {
        id: `${session.id}/${line.id}`, names: [], when: lineHeading(line, session), record: { structuredNotes: [line] },
      })),
    ...listOf(session.encounterLog).filter(Boolean)
      .flatMap((fight) => answer('Fight', whoFought(fight), { id: `${session.id}/${fight.id}`, record: { encounterLog: [fight] } })),
    ...answer('Stage', [session.stage?.place, session.stage?.focus]),
    ...answer('Session notes', [session.runningNotes]),
    ...answer('Recap', [session.recap, session.notableEvents, session.looseEnds]),
    ...answer('Prep notes', [session.prepNotes]),
    ...answer('Session', [sessionDateWords(session.sessionDate)]),
  ];
}

/** Everything the lookup looks through, in the order equal answers stand. The newest session comes first, and what was not played last. */
export function loreEntries(campaign: Campaign): LoreEntry[] {
  const played = getPlayedSessionsInOrder(campaign).reverse();
  const sessions = [...played, ...(campaign.sessionLogs ?? []).filter((session) => !played.includes(session))];
  const adventures = campaign.adventures ?? [];
  return [
    ...(campaign.articles ?? []).map((article) => recordEntry('article', 'Lore Article', article, article.title, [article.content])),
    ...(campaign.factions ?? []).map((faction) => recordEntry('faction', 'Faction', faction, faction.name, [faction.description, faction.goals])),
    ...(campaign.npcs ?? []).map((npc) => recordEntry('npc', 'NPC', npc, npc.name, [npc.description, npc.motivations, npc.traits])),
    ...(campaign.locations ?? []).map(placeEntry),
    ...(campaign.items ?? []).map((item) => recordEntry('item', 'Item', item, item.name, [item.description, item.properties])),
    ...leadEntries(campaign),
    ...sessions.flatMap(sessionEntries),
    ...(campaign.plots ?? []).map((plot) => recordEntry('plot', 'Plot', plot, plot.title, [plot.description, plot.ifIgnored])),
    ...(campaign.notes ?? []).map((note) => recordEntry('note', 'Note', note, note.title, [note.content])),
    ...adventures.flatMap((adventure) => adventure.scenes ?? []).map((scene) => recordEntry('scene', 'Scene', scene, scene.title, [scene.readAloudText, scene.gmNotes])),
    ...adventures.map((adventure) => recordEntry('adventure', 'Adventure', adventure, adventure.title, [adventure.hook])),
    ...(campaign.playerCharacters ?? []).map((pc) =>
      recordEntry('player-character', 'Player character', pc, pc.characterSocial?.characterName, [pc.characterSocial?.backstory])),
  ];
}

const typed = (words: string): string => words.trim().toLowerCase();

/** Where an answer stands: the name typed, a name that holds it, a text that holds it, then a kind of thing. */
const STANDINGS: ((entry: LoreEntry, words: string) => boolean)[] = [
  ({ names }, words) => names.includes(words),
  ({ names }, words) => names.some((name) => name.includes(words)),
  ({ searched }, words) => searched.text.includes(words),
  ({ kind }, words) => kind.toLowerCase().includes(words),
];

/** The entries that hold the words typed, names first. */
export function lookUp(entries: readonly LoreEntry[], words: string): LoreEntry[] {
  const groups = STANDINGS.map((): LoreEntry[] => []);
  for (const each of entries) {
    const standing = STANDINGS.findIndex((holds) => holds(each, typed(words)));
    if (standing >= 0) groups[standing].push(each);
  }
  return groups.flat();
}

/** The line that brought an entry up, when what stands over its texts does not say why. */
export const lineOf = ({ title, when = '', searched }: LoreEntry, words: string): MatchedLine | undefined =>
  [title, when].some((heading) => heading.toLowerCase().includes(typed(words))) ? undefined : matchedLineAt(searched.paths, searched.record, words);
