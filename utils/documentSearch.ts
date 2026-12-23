/**
 * Canonical text fields used by Cmd+K for records in the open document.
 * Display subtitles are deliberately separate: they are short previews, never the search index.
 */
export type DocumentSearchKind =
  | 'npc' | 'location' | 'faction' | 'item' | 'adventure' | 'article'
  | 'session-log' | 'plot' | 'player-character' | 'scene' | 'note';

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
    'history.*.summary',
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
  note: ['title', 'content', 'tags.*'],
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

/** All searchable record text, with full prose retained even when the result subtitle is clipped. */
export function documentSearchText(kind: DocumentSearchKind, record: unknown): string {
  const pieces = DOCUMENT_SEARCH_FIELDS[kind].flatMap((path) => valuesAtPath(record, path.split('.')));
  return pieces.join(' ').replace(/\s+/g, ' ').trim();
}
