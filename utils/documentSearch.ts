/**
 * Canonical text fields used by Cmd+K for records in the open document.
 * Display subtitles are deliberately separate: they are short previews, never the search index.
 */
export type DocumentSearchKind =
  | 'npc' | 'location' | 'faction' | 'item' | 'adventure' | 'article'
  | 'session-log' | 'plot' | 'player-character' | 'scene' | 'zone' | 'note' | 'secret';

type FieldPath = string;

export const DOCUMENT_SEARCH_FIELDS: Readonly<Record<DocumentSearchKind, readonly FieldPath[]>> = {
  npc: [
    'name', 'aliases.*', 'description', 'traits', 'backstory', 'motivations', 'secrets', 'stats', 'exampleQuote', 'voiceNotes',
    'knowsPlayerHistory.*.details', 'relationships.*.relationType', 'relationships.*.description', 'history.*.summary',
  ],
  location: [
    'name', 'aliases.*', 'description', 'secrets', 'aspects.*', 'loot.*.description', 'connections.*.description',
    'pointsOfInterest.*.name', 'pointsOfInterest.*.description',
    'pointsOfInterest.*.investigationChecks.*.description', 'pointsOfInterest.*.investigationChecks.*.outcome',
    'pointsOfInterest.*.interactions.*.description', 'pointsOfInterest.*.interactions.*.outcome',
    'pictures.*.caption', 'pictures.*.pins.*.label', 'pictures.*.pins.*.playerLabel', 'history.*.summary',
  ],
  faction: ['name', 'aliases.*', 'description', 'goals', 'alignment', 'resources', 'influence'],
  item: ['name', 'aliases.*', 'description', 'rarity', 'properties', 'itemType', 'weight', 'value'],
  adventure: ['title', 'level', 'hook', 'theme'],
  article: ['title', 'aliases.*', 'category', 'content'],
  'session-log': [
    'title', 'status', 'sessionDate', 'prepNotes', 'runningNotes', 'recap', 'notableEvents', 'looseEnds', 'playerRecap',
    'structuredNotes.*.content', 'structuredNotes.*.tags.*', 'stage.place', 'stage.focus',
    'beats.*.title', 'beats.*.notes', 'encounterLog.*.combatants.*.name', 'encounterLog.*.combatants.*.notes',
    'encounterLog.*.combatants.*.conditions.*.name', 'diceRolls.*.formula', 'diceRolls.*.note',
  ],
  plot: ['title', 'description', 'status', 'ifIgnored'],
  'player-character': [
    'playerName', 'playerFlags.*', 'characterSocial.characterName', 'characterSocial.background',
    'characterSocial.species', 'characterSocial.personality', 'characterSocial.appearance',
    'characterSocial.backstory', 'characterSocial.ideals', 'characterSocial.bonds', 'characterSocial.flaws',
    'characterStatistics.classes.charClass', 'characterStatistics.classes.subclass',
    'characterStatistics.attributes.*', 'characterStatistics.skills.*',
    'characterStatistics.actions.*', 'characterStatistics.specialActions.*',
  ],
  scene: [
    'title', 'type', 'status', 'readAloudText', 'gmNotes', 'rewards',
    'skillChecks.*.skill', 'skillChecks.*.description',
  ],
  // A place's zone, found as itself (`utils/placeZones.ts`), so its place is not also a result. The words for a way
  // find the zone they were typed at.
  zone: ['label', 'tags.*', 'ground', 'leadsTo.*.words'],
  note: ['title', 'content', 'tags.*'],
  // A lead as `readSecrets` reads it, so one from an older import is found by its words too.
  secret: ['title', 'content', 'notes', 'category'],
};

function valuesAtPath(value: unknown, path: string[]): string[] {
  if (path.length === 0) {
    if (typeof value === 'string' || typeof value === 'number') return [String(value)];
    return [];
  }
  const [part, ...rest] = path;
  if (part === '*') {
    if (Array.isArray(value)) return value.flatMap((entry) => valuesAtPath(entry, rest));
    if (typeof value === 'object' && value !== null) {
      return Object.values(value).flatMap((entry) => valuesAtPath(entry, rest));
    }
    return [];
  }
  if (typeof value !== 'object' || value === null) return [];
  return valuesAtPath((value as Record<string, unknown>)[part], rest);
}

/** What the screen calls a field a match can come from. A field left out shows its words alone. */
const FIELD_LABELS: Readonly<Record<FieldPath, string>> = {
  'aliases.*': 'Also known as',
  description: 'Description',
  secrets: 'Secrets',
  motivations: 'Wants',
  backstory: 'Backstory',
  'characterSocial.backstory': 'Backstory',
  traits: 'Traits',
  voiceNotes: 'Voice',
  exampleQuote: 'Voice',
  'relationships.*.relationType': 'Ties',
  'relationships.*.description': 'Ties',
  'knowsPlayerHistory.*.details': 'Knows about the party',
  'history.*.summary': 'History',
  'pointsOfInterest.*.name': 'Point of interest',
  'pointsOfInterest.*.description': 'Point of interest',
  'pointsOfInterest.*.investigationChecks.*.description': 'Point of interest',
  'pointsOfInterest.*.investigationChecks.*.outcome': 'Point of interest',
  'pointsOfInterest.*.interactions.*.description': 'Point of interest',
  'pointsOfInterest.*.interactions.*.outcome': 'Point of interest',
  'zones.*.label': 'Zone',
  'zones.*.tags.*': 'Zone',
  'pictures.*.pins.*.label': 'Pin on a picture',
  'pictures.*.pins.*.playerLabel': 'Pin on a picture',
  goals: 'Goals',
  properties: 'Properties',
  hook: 'Hook',
  content: 'Text',
  'structuredNotes.*.content': 'Log entry',
  prepNotes: 'Prep notes',
  runningNotes: 'Running notes',
  recap: 'Recap',
  playerRecap: 'Player recap',
  notableEvents: 'Notable events',
  looseEnds: 'Loose ends',
  'beats.*.title': 'Beat',
  'beats.*.notes': 'Beat',
  gmNotes: 'GM notes',
  notes: 'GM notes',
  readAloudText: 'Read aloud',
  'skillChecks.*.skill': 'Skill check',
  'skillChecks.*.description': 'Skill check',
  rewards: 'Rewards',
  ifIgnored: 'If ignored',
  'tags.*': 'Tag',
  'structuredNotes.*.tags.*': 'Tag',
};

const onOneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The words of some fields of a record, on one line. */
export function searchTextAt(paths: readonly FieldPath[], record: unknown): string {
  return onOneLine(paths.flatMap((path) => valuesAtPath(record, path.split('.'))).join(' '));
}

/** All searchable record text, with full prose retained even when the result subtitle is clipped. */
export function documentSearchText(kind: DocumentSearchKind, record: unknown): string {
  return searchTextAt(DOCUMENT_SEARCH_FIELDS[kind], record);
}

/** How many letters a matched line shows, and how many of them stand before the match, so a narrow row still shows it. */
const LINE_LENGTH = 90;
const LEAD_IN = 20;

/** The stretch of a text that holds the letters from `at`, cut at word ends. A text half a line long stands whole. */
function stretchRound(text: string, at: number, length: number): string {
  if (text.length <= LINE_LENGTH / 2) return text;
  const lead = at - LEAD_IN;
  const nextWord = lead > 0 ? text.indexOf(' ', lead - 1) + 1 : 0;
  const start = nextWord > at ? lead : nextWord;
  const full = Math.max(start + LINE_LENGTH, at + length);
  const lastSpace = text.lastIndexOf(' ', full);
  const cut = lastSpace >= at + length ? lastSpace : full;
  const end = full >= text.length ? text.length : cut;
  const shown = text.slice(start, end);
  return `${start > 0 ? '…' : ''}${end < text.length ? `${shown.replace(/[\s,.;:—-]+$/, '')}…` : shown}`;
}

/** The first field of a record that holds the words typed. */
export interface MatchedLine {
  /** The field's name on screen, when it has one. */
  label?: string;
  /** The words round the match. */
  text: string;
  /** The field's text as the GM wrote it. */
  whole: string;
}

/** Whether every log entry with these words was taken back. */
function isTakenBack(record: unknown, words: string): boolean {
  const entries = (record as { structuredNotes?: { type?: string; content?: string }[] }).structuredNotes ?? [];
  return entries.filter((entry) => entry?.content === words).every((entry) => entry.type === 'discovery-withdrawn');
}

function labelOf(path: FieldPath, record: unknown, whole: string): string | undefined {
  const label = FIELD_LABELS[path];
  return path === 'structuredNotes.*.content' && isTakenBack(record, whole) ? `${label}, taken back` : label;
}

/** The first of some fields that holds the words typed, in the fields' order. Nothing when the words span two fields. */
export function matchedLineAt(paths: readonly FieldPath[], record: unknown, query: string): MatchedLine | undefined {
  const typed = query.trim().toLowerCase();
  if (!typed) return undefined;
  for (const path of paths) {
    for (const whole of valuesAtPath(record, path.split('.'))) {
      const flat = onOneLine(whole);
      const at = flat.toLowerCase().indexOf(typed);
      if (at >= 0) return { label: labelOf(path, record, whole), text: stretchRound(flat, at, typed.length), whole };
    }
  }
  return undefined;
}

/** Why a record is among the results: the first searched field that holds the words typed. */
export function matchedLine(kind: DocumentSearchKind, record: unknown, query: string): MatchedLine | undefined {
  return matchedLineAt(DOCUMENT_SEARCH_FIELDS[kind], record, query);
}
