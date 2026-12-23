import { AGES, FIELDS, initialNativeSheet, isNativeSystem, KID_DICE, type NativeSheet, type Score } from './fields';

export { initialNativeSheet, isNativeSystem, nativeSystemName, type NativeSheet, type NativeSystem } from './fields';

const isRecord = (data: unknown): data is Record<string, unknown> =>
  !!data && typeof data === 'object' && !Array.isArray(data);
const isText = (value: unknown): value is string => typeof value === 'string';
const isList = (data: unknown): data is string[] => Array.isArray(data) && data.every(isText);

function scoreErrors(fields: Record<string, Score>, raw: unknown): string[] {
  if (!isRecord(raw)) return ['This sheet is missing a set of scores.'];
  const errors: string[] = [];
  if (Object.keys(raw).some(key => !Object.hasOwn(fields, key))) errors.push('This sheet contains an unknown score.');
  for (const [key, field] of Object.entries(fields)) {
    const n = raw[key];
    const max = field.ceiling ? raw[field.ceiling] : field.max;
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || typeof max !== 'number' || n < field.min || n > max) {
      errors.push('Check the value of ' + field.label + '.');
    }
  }
  return errors;
}

function detailErrors(sheet: Record<string, unknown>, system: NativeSheet['system']): string[] {
  const { details, stats } = sheet;
  const allowed = FIELDS[system].details;
  if (!isRecord(details) || !Object.entries(details).every(([k, v]) => Object.hasOwn(allowed, k) && isText(v))) {
    return ['Check the character details for this system.'];
  }
  if (system !== 'kids-on-bikes') return [];
  if (!AGES.some(age => age === details.age)) return ['Choose an age group.'];
  if (isRecord(stats) && !KID_DICE.every(die => Object.values(stats).includes(die))) {
    return ['Assign each of the six dice once.'];
  }
  return [];
}

/** Keep invalid or newer data intact for recovery by refusing a partial read. */
export function nativeSheetErrors(value: unknown): string[] {
  if (!isRecord(value) || value.format !== 'rw.native-sheet/1' || !isNativeSystem(value.system)) {
    return ['Choose a supported RealmWeaver character sheet.'];
  }
  const fields = FIELDS[value.system];
  const errors = [
    ...scoreErrors(fields.stats, value.stats),
    ...scoreErrors(fields.tracks, value.tracks),
    ...detailErrors(value, value.system),
  ];
  if (!isList(value.abilities) || !isList(value.gear) || !isText(value.notes)) {
    errors.push('Check the abilities, gear and notes.');
  }
  const shape = initialNativeSheet(value.system);
  if (Object.keys(value).some(key => !Object.hasOwn(shape, key))) {
    errors.push('The sheet contains unsupported fields.');
  }
  return errors;
}

/** Return an independent typed copy, or null if editing would discard data. */
export function readNativeSheet(value: unknown): NativeSheet | null {
  if (nativeSheetErrors(value).length) return null;
  const sheet = value as NativeSheet;
  return {
    format: sheet.format, system: sheet.system,
    stats: { ...sheet.stats }, tracks: { ...sheet.tracks },
    details: { ...initialNativeSheet(sheet.system).details, ...sheet.details },
    abilities: [...sheet.abilities], gear: [...sheet.gear], notes: sheet.notes,
  };
}

const TRAITS = ['personality', 'bonds', 'ideals', 'appearance', 'flaws', 'species', 'origin', 'allies', 'notes', 'details'] as const;

/** Portable, player-authored descriptions only. Relationship records stay in the campaign. */
export type NativeTraits = Partial<Record<typeof TRAITS[number], string>>;

function readTraits(raw: unknown): NativeTraits | undefined {
  if (raw === undefined) return;
  if (!isRecord(raw)) throw new Error('Check the character traits.');
  const traits: NativeTraits = {};
  for (const key of TRAITS) {
    if (raw[key] === undefined) continue;
    if (!isText(raw[key])) throw new Error('Check the character traits.');
    traits[key] = raw[key];
  }
  return traits;
}

interface PortableCharacter {
  name: string;
  playerName?: string;
  background?: string;
  story?: string;
  traits?: NativeTraits;
  sheet: NativeSheet;
}

type CharacterFile = Required<Omit<PortableCharacter, 'traits'>> & { traits?: NativeTraits };

function portableFields(raw: Record<string, unknown>): CharacterFile {
  if (!isText(raw.name) || !raw.name.trim()) throw new Error('Give the character a name.');
  const { playerName = '', background = '', story = '' } = raw;
  if (!isText(playerName) || !isText(background) || !isText(story)) {
    throw new Error('Check the player name, background and story.');
  }
  const sheet = readNativeSheet(raw.sheet);
  if (!sheet) throw new Error(nativeSheetErrors(raw.sheet).join(' '));
  const traits = readTraits(raw.traits);
  return { name: raw.name, playerName, background, story, sheet, ...(traits && { traits }) };
}

/** A portable file carries a single named sheet and explicitly supplied story text. */
export function exportNativeCharacter(character: PortableCharacter): string {
  return JSON.stringify({ format: 'rw.native-character/1', ...portableFields({ ...character }) }, null, 2);
}

/** Load a named, versioned file locally. Unrecognized formats cannot overwrite a sheet. */
export function importNativeCharacter(text: string): CharacterFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid JSON file.');
  }
  if (!isRecord(raw) || raw.format !== 'rw.native-character/1') {
    throw new Error('Choose a RealmWeaver character JSON export.');
  }
  return portableFields(raw);
}
