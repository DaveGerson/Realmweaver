/**
 * Where a record is named in text that stores no links: the sessions' recaps, loose ends and log
 * lines, and the notes. It reads names with LinkedText's own reader and names (`linkSegmentsFor`),
 * so a text counts exactly when it would show a link to the record. A name several records share
 * is claimed by none of them. This is a reading of the words each time, never a stored tie.
 *
 * Links that records do store are `computeBacklinks` and `recordMentions` (`utils/backlinkUtils.ts`);
 * `everythingNaming` is both together, for a record's own page. Another kind of text joins by
 * reading its own words through `recordsNamedBy`. This file is in components/ because utils/ may
 * not import from services/.
 */
import { getCampaignLinkCandidates, linkSegmentsFor } from '@/components/common/LinkedText';
import type { EntityCandidate } from '@/services/linking/matchingEngine';
import type { Campaign, Note, SessionLog } from '@/types';
import { computeBacklinks, MENTIONED_IN, UNTITLED_NOTE, type BacklinkEntry, type GroupedBacklinks } from '@/utils/backlinkUtils';
import { looseEndThreads } from '@/utils/continuityThreads';
import { inPlay } from '@/utils/sessionFacts';
import { getPlayedSessionsInOrder } from '@/utils/storyDerivations';

const recordKey = (type: string, id: string): string => `${type}:${id}`;

let lastNames: EntityCandidate[] = [];

/** The player characters. No link opens one, but a name they share with a record is nobody's from the words alone. */
const partyNames = ({ playerCharacters }: Campaign): EntityCandidate[] => (playerCharacters ?? []).flatMap((pc) => {
  const name = pc.characterSocial?.characterName?.trim();
  return name ? [{ id: pc.id, name, type: 'player-character' }] : [];
});

/** The names a campaign's records answer to: the same list until one changes, so a text read once stays read while the GM types. */
function namesIn(campaign: Campaign): EntityCandidate[] {
  const names = [...getCampaignLinkCandidates(campaign), ...partyNames(campaign)];
  const same = names.length === lastNames.length && names.every(({ id, name, type, aliases }, at) => {
    const last = lastNames[at];
    return id === last.id && name === last.name && type === last.type && (aliases ?? []).join('\n') === (last.aliases ?? []).join('\n');
  });
  if (!same) lastNames = names;
  return lastNames;
}

/** The records a text names, as `type:id`. */
function recordsNamed(text: string, candidates: EntityCandidate[]): ReadonlySet<string> {
  return new Set(linkSegmentsFor(text, candidates).flatMap((segment) =>
    segment.kind === 'link' && segment.alternatives.length === 0 ? [recordKey(segment.entityType, segment.entityId)] : []));
}

const namedCache = new WeakMap<object, { candidates: EntityCandidate[]; named: ReadonlySet<string> }>();

/** `recordsNamed` over a saved record's text, kept until that record or the campaign's names change. */
function recordsNamedBy<T extends object>(owner: T, textOf: (owner: T) => string, candidates: EntityCandidate[]): ReadonlySet<string> {
  const cached = namedCache.get(owner);
  if (cached?.candidates === candidates) return cached.named;
  const named = recordsNamed(textOf(owner), candidates);
  namedCache.set(owner, { candidates, named });
  return named;
}

/** The log lines that still stand: learning that was taken back says nothing about a record. */
const standingLines = (session: SessionLog) => (session.structuredNotes ?? []).filter((line) => line.type !== 'discovery-withdrawn');

const sessionText = (session: SessionLog): string =>
  [session.recap, session.looseEnds, ...standingLines(session).map((line) => line.content)].filter(Boolean).join('\n');

/** How a session had a record in play, by the kind of record and the fact the session's record gives. */
const IN_PLAY_LABELS: Record<string, string> = {
  'npc:appeared': 'Met in', 'npc:fought': 'In a fight in', 'location:appeared': 'Visited in',
};

/**
 * The played sessions that name a record or have a log line tagged with it, newest first. The
 * labels say how: each loose end still open, what was in play, or else a mention.
 */
export function sessionsNaming(campaign: Campaign, recordId: string, recordType: string): BacklinkEntry[] {
  const candidates = namesIn(campaign);
  const key = recordKey(recordType, recordId);
  const openLines = looseEndThreads(campaign).filter((thread) => recordsNamed(thread.title, candidates).has(key));

  const waysIn = (session: SessionLog): Array<Pick<BacklinkEntry, 'relationshipLabel' | 'openLine'>> => {
    const open = openLines.filter((thread) => thread.entityId === session.id)
      .map(({ title }) => ({ relationshipLabel: `Still open: ${title}`, openLine: title }));
    const sights = inPlay(session).filter((sight) => sight.kind === recordType && sight.id === recordId)
      .flatMap((sight) => IN_PLAY_LABELS[`${sight.kind}:${sight.relation}`] ?? []);
    const said = [...open, ...[...new Set(sights)].map((relationshipLabel) => ({ relationshipLabel }))];
    if (said.length > 0) return said;
    const tagged = standingLines(session).some((line) => line.taggedEntityIds?.includes(recordId));
    return tagged || recordsNamedBy(session, sessionText, candidates).has(key) ? [{ relationshipLabel: MENTIONED_IN }] : [];
  };

  return getPlayedSessionsInOrder(campaign).reverse().flatMap((session) =>
    waysIn(session).map((way) => ({ id: session.id, name: session.title, entityType: 'session-log', ...way })),
  );
}

const noteText = (note: Note): string => [note.title, note.content].filter(Boolean).join('\n');

/** The notes whose words name a record, by title. */
export function notesNaming(campaign: Campaign, recordId: string, recordType: string): BacklinkEntry[] {
  const candidates = namesIn(campaign);
  const key = recordKey(recordType, recordId);
  return (campaign.notes ?? [])
    .filter((note) => note && recordsNamedBy(note, noteText, candidates).has(key))
    .map((note) => ({ id: note.id, name: note.title || UNTITLED_NOTE, entityType: 'note', relationshipLabel: MENTIONED_IN }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A group's stored ties with what its words add: open promises first, and no plain mention of a text already listed. */
function withReadings(stored: BacklinkEntry[], read: BacklinkEntry[]): BacklinkEntry[] {
  const listed = new Set(stored.map(({ id }) => id));
  const more = read.filter((entry) => !entry.openLine && !(entry.relationshipLabel === MENTIONED_IN && listed.has(entry.id)));
  return [...read.filter((entry) => entry.openLine), ...stored, ...more];
}

/**
 * Everything that points at a record, by kind, for its own page: the ties the campaign stores, and the
 * sessions and notes whose words name it. The sessions come first, a promise still open before the rest.
 */
export function everythingNaming(campaign: Campaign, recordId: string, recordType: string): GroupedBacklinks {
  const { 'session-log': sessions = [], note: notes = [], ...others } = computeBacklinks(recordId, recordType, campaign);
  const groups: GroupedBacklinks = {
    'session-log': withReadings(sessions, sessionsNaming(campaign, recordId, recordType)),
    ...others,
    note: withReadings(notes, notesNaming(campaign, recordId, recordType)),
  };
  return Object.fromEntries(Object.entries(groups).filter(([, entries]) => entries.length > 0));
}
