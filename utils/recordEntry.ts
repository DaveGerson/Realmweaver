/**
 * The one shape check for the record fields that only an import, a template or an older save can bring
 * in. `migrateCampaignsData` and `importTemplateData` run every record through it. Readers past those
 * points trust the types.
 *
 * Each `*Fields` function answers every field it checks, `undefined` when absent or malformed. It does
 * not resolve ids: callers remap the id-bearing ones (`holderId`, `lair.of`, `encounter.locationId`,
 * `storyProfile.ties[].localEntityId`).
 */
import type {
  Article, EncounterPlan, Faction, Item, ItemHolderKind, ItemMechanics5e, Location, MechanicalBuild, NPC, NPCLifeStatus, PlacePicture, PlayerCharacter, Scene, SessionLog, StoryProfile, TableRunMetadata, WayWords, Zone,
} from '../types/index';
import { readPins } from './pins';

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `fields` without its `undefined` keys, so an absent field stays absent. */
function present<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value : undefined);

const object = <T>(value: unknown): T | undefined => (isObject(value) ? (value as T) : undefined);

function oneOf<T extends string>(allowed: readonly T[], value: unknown): T | undefined {
  return allowed.find(option => option === value);
}

/** Trimmed, non-blank strings without repeats, or `undefined` when there are none. */
function names(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const kept = [...new Set(value.filter((v): v is string => typeof v === 'string').map(v => v.trim()).filter(Boolean))];
  return kept.length > 0 ? kept : undefined;
}

function zones(value: unknown): Zone[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const kept = value.filter(isObject).filter(z => text(z.id)).map(z => ({
    ...z,
    id: z.id as string,
    label: text(z.label) ?? (z.id as string),
    tags: names(z.tags) ?? [],
    adjacent: names(z.adjacent) ?? [],
    seen: z.seen === true,
    ground: text(z.ground),
    ways: Array.isArray(z.ways) ? z.ways.filter((way): way is WayWords => isObject(way) && !!text(way.to) && !!text(way.words)) : undefined,
  })).map(zone => present(zone) as Zone);
  return kept.length > 0 ? kept : undefined;
}

function encounterPlan(value: unknown): EncounterPlan | undefined {
  return isObject(value) && value.format === 'rw.encounter-plan/1' && Array.isArray(value.groups)
    ? (value as unknown as EncounterPlan)
    : undefined;
}

const LIFE_STATUSES: readonly NPCLifeStatus[] = ['alive', 'dead', 'undead', 'missing'];
const HOLDER_KINDS: readonly ItemHolderKind[] = ['playerCharacter', 'npc', 'location'];

/** A campaign's table details, or `undefined` when they are not the shape the readers expect. */
export function tableRunField(value: unknown): TableRunMetadata | undefined {
  if (!isObject(value)) return undefined;
  const { scheduleLabel, divergedFromModule, divergenceNote, ...rest } = value;
  return {
    ...rest,
    mode: value.mode === 'ai-dm' ? 'ai-dm' : 'human',
    ...present({ scheduleLabel: text(scheduleLabel), divergedFromModule: divergedFromModule === true || undefined, divergenceNote: text(divergenceNote) }),
  };
}

export const npcFields = (raw: Raw): Partial<NPC> => ({
  aliases: names(raw.aliases),
  statBlock: object<Raw>(raw.statBlock),
  kind: oneOf(['creature'], raw.kind),
  lifeStatus: oneOf(LIFE_STATUSES, raw.lifeStatus),
  portraitUrl: text(raw.portraitUrl),
  tags: names(raw.tags),
});

/** A picture the AI DM app kept is not on this computer, but its row stays, so the campaign can go back with it. */
function pictures(value: unknown): PlacePicture[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const kept = value.filter(isObject).filter(row => text(row.id) && text(row.url)).map(row => {
    const pins = readPins(row.pins);
    return present({ ...row, pins: pins.length > 0 ? pins : undefined }) as unknown as PlacePicture;
  });
  return kept.length > 0 ? kept : undefined;
}

export const locationFields = (raw: Raw): Partial<Location> => {
  const lair = isObject(raw.lair) ? present({ of: text(raw.lair.of), regionalEffects: text(raw.lair.regionalEffects) }) : {};
  return {
    aliases: names(raw.aliases),
    zones: zones(raw.zones),
    pictures: pictures(raw.pictures),
    lair: Object.keys(lair).length > 0 ? lair : undefined,
    tags: names(raw.tags),
  };
};

export const factionFields = (raw: Raw): Partial<Faction> => ({
  aliases: names(raw.aliases),
  crestUrl: text(raw.crestUrl),
  tags: names(raw.tags),
});

export const articleFields = (raw: Raw): Partial<Article> => ({ aliases: names(raw.aliases) });

export const itemFields = (raw: Raw): Partial<Item> => {
  const holderId = text(raw.holderId);
  return {
    aliases: names(raw.aliases),
    attunementBy: text(raw.attunementBy),
    holderId,
    holderKind: holderId ? oneOf(HOLDER_KINDS, raw.holderKind) : undefined,
    hidden: text(raw.hidden),
    mechanics: object<ItemMechanics5e>(raw.mechanics),
    tags: names(raw.tags),
  };
};

export const sceneFields = (raw: Raw): Partial<Scene> => ({
  encounter: encounterPlan(raw.encounter),
  tags: names(raw.tags),
});

export const sessionLogFields = (raw: Raw): Partial<SessionLog> => ({
  episodeNumber: typeof raw.episodeNumber === 'number' ? raw.episodeNumber : undefined,
  episodeTitle: text(raw.episodeTitle),
  checkpointId: text(raw.checkpointId),
  storyBreakAt: text(raw.storyBreakAt),
});

export const playerCharacterFields = (raw: Raw): Partial<PlayerCharacter> => ({
  characterCoreId: text(raw.characterCoreId),
  portraitUrl: text(raw.portraitUrl),
  storyProfile: isObject(raw.storyProfile)
    ? { ...raw.storyProfile, ties: Array.isArray(raw.storyProfile.ties) ? raw.storyProfile.ties.filter(isObject) : [] } as unknown as StoryProfile
    : undefined,
  mechanicalBuild: object<MechanicalBuild>(raw.mechanicalBuild),
  nativeSheets: object<NonNullable<PlayerCharacter['nativeSheets']>>(raw.nativeSheets),
});

const FIELDS = {
  npcs: npcFields,
  locations: locationFields,
  factions: factionFields,
  articles: articleFields,
  items: itemFields,
  scenes: sceneFields,
  sessionLogs: sessionLogFields,
  playerCharacters: playerCharacterFields,
} as const;

/** `record` with its checked fields replaced by their clean values and malformed ones removed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function cleanRecord(collection: keyof typeof FIELDS, record: any): any {
  const clean = FIELDS[collection](record);
  return Object.keys(clean).some(key => key in record) ? present({ ...record, ...clean }) : record;
}
