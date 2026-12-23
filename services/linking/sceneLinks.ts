import { newId } from '../../utils/newId';
import type { AdventureForBatchAdd, Scene } from '../../types';

interface Named {
  id: string;
  name: string;
  aliases?: readonly string[];
  description?: string;
}
interface Titled { id: string; title: string; aliases?: readonly string[] }

/** The records available to a scene in one campaign or wizard draft. */
export interface SceneLinkRoster {
  npcs: readonly Named[];
  locations: readonly Named[];
  factions?: readonly Named[];
  items?: readonly Named[];
  plots?: readonly Titled[];
  articles?: readonly Titled[];
  adventures?: readonly Titled[];
  secrets?: readonly Titled[];
  playerCharacters?: readonly { id: string; characterSocial?: { characterName?: string } }[];
}

/** A GM reviews the same records the store can save. Keep sheet and secret text out of suggestions. */
export function sceneLinkRecords(roster: SceneLinkRoster) {
  const named = <T extends string>(type: T, records: readonly Named[] = []) =>
    records.map(({ id, name, aliases, description }) => ({
      id, name: typeof name === 'string' ? name : '', type, description,
      aliases: Array.isArray(aliases) ? aliases.filter(alias => typeof alias === 'string') : undefined,
    }));
  const titled = <T extends string>(type: T, records: readonly Titled[] = []) =>
    named(type, records.map(({ id, title, aliases }) => ({ id, name: title, aliases })));
  const characters = Array.isArray(roster.playerCharacters) ? roster.playerCharacters : [];
  const pcs = characters.flatMap(pc => {
    if (typeof pc?.id !== 'string' || !pc.id.trim()) return [];
    const name = pc.characterSocial?.characterName;
    return [{ id: pc.id, name }];
  });
  return [
    ...named('npc', roster.npcs), ...named('location', roster.locations),
    ...named('faction', roster.factions), ...named('item', roster.items),
    ...titled('plot', roster.plots), ...titled('article', roster.articles),
    ...titled('adventure', roster.adventures), ...titled('secret', roster.secrets),
    ...named('player-character', pcs),
  ];
}

/** A stored mention holds a bare ID. Never assign it to a guessed owner. */
export function sceneMentionTargets(
  roster: SceneLinkRoster | undefined, ids?: readonly string[],
): ReturnType<typeof sceneLinkRecords> {
  const wanted = new Set(ids);
  if (!roster || !wanted.size) return [];
  const matches = sceneLinkRecords(roster).filter(record => wanted.has(record.id));
  const counts = new Map<string, number>();
  for (const row of matches) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
  return matches.filter(record => counts.get(record.id) === 1);
}

type DraftScene = AdventureForBatchAdd['scenes'][number];

function recordNames(record: Named | Titled) {
  const aliases = Array.isArray(record.aliases) ? record.aliases : [];
  return ['name' in record ? record.name : record.title, ...aliases]
    .filter((label): label is string => typeof label === 'string' && !!label.trim())
    .map(label => label.trim().toLowerCase());
}

/**
 * One typed lookup per role. An ID of the wrong kind or a duplicate draft ID
 * must never fall back to a same-named record. Only exact, unique names and
 * aliases are accepted, never prose matches.
 */
export function recordLinkResolver(
  roster: SceneLinkRoster,
  draftIds?: ReadonlyMap<string, string | undefined>,
  onUnresolved?: (message: string) => void,
) {
  const mentions = sceneLinkRecords(roster);
  const pcs = mentions.filter(record => record.type === 'player-character');
  const knownIds = new Set(mentions.map(record => record.id));
  function lookup(records: readonly (Named | Titled)[]) {
    const ids = new Map<string, string | undefined>();
    const names = new Map<string, string | undefined>();
    for (const record of records) {
      ids.set(record.id, ids.has(record.id) ? undefined : record.id);
      for (const key of recordNames(record)) {
        const ambiguous = names.has(key) && names.get(key) !== record.id;
        names.set(key, ambiguous ? undefined : record.id);
      }
    }
    return (reference: unknown) => {
      if (typeof reference !== 'string') return;
      const value = reference.trim();
      if (knownIds.has(value)) return draftIds?.has(value) ? undefined : ids.get(value);
      const id = draftIds?.has(value) ? draftIds.get(value) : names.get(value.toLowerCase());
      return id && ids.get(id);
    };
  }
  const npc = lookup(roster.npcs);
  const place = lookup(roster.locations);
  const mention = lookup(mentions);
  function resolve(lookup: typeof npc, value: unknown, label: string, self?: string) {
    const id = lookup(value);
    if (id && id !== self) return id;
    if (value != null && value !== '') onUnresolved?.(label);
    return undefined;
  }
  function resolveMany(values: unknown, lookup: typeof npc, label: string, self?: string) {
    if (!Array.isArray(values)) return [];
    return [...new Set(values.map(value => resolve(lookup, value, label, self)).filter((id): id is string => !!id))];
  }
  function scene(scene: DraftScene): Omit<Scene, 'id'> {
    const npcIds = resolveMany(scene.npcIds, npc, `Check the cast in “${scene.title}”.`);
    const locationId = resolve(place, scene.locationId, `Check the location in “${scene.title}”.`);
    const mentionedEntityIds = resolveMany(scene.mentionedEntityIds, mention, `Check the mentions in “${scene.title}”.`)
      .filter(id => id !== locationId && !npcIds.includes(id));
    return {
      ...scene, status: scene.status ?? 'planned', skillChecks: scene.skillChecks ?? [],
      npcIds, locationId, mentionedEntityIds: mentionedEntityIds.length ? mentionedEntityIds : undefined,
    };
  }
  return { lookup, npc, place, mention, resolve, resolveMany, scene, pcs };
}

/** Validate explicit scene roles. Smart Link handles prose for GM review. */
export function sceneLinkResolver(roster: SceneLinkRoster, draftIds?: ReadonlyMap<string, string>) {
  return recordLinkResolver(roster, draftIds).scene;
}

/** Validate a standalone scene against its destination document. */
export function resolveSceneLinks(scene: DraftScene, roster: SceneLinkRoster): Omit<Scene, 'id'> {
  return sceneLinkResolver(roster)(scene);
}

/**
 * Keep planned and live scene pointers intact when RealmChat revises an imported
 * adventure. An omitted scene is never a deletion. Unknown IDs cannot replace
 * a local scene, and a new scene gets an app ID before the GM reviews it.
 */
export function reviseAdventureScenes(
  current: readonly Scene[],
  proposals: readonly (DraftScene & { id?: string })[],
  roster: SceneLinkRoster,
): Scene[] {
  const resolve = sceneLinkResolver(roster);
  const revised = [...current];
  const seen = new Set<string>();
  for (const proposal of proposals) {
    const matches = current.filter(s => proposal.id ? s.id === proposal.id : s.title === proposal.title);
    const prior = matches[0];
    if (matches.length > 1 || (proposal.id && !prior) || (prior && seen.has(prior.id))) continue;
    const next = {
      ...resolve({ ...prior, ...proposal }),
      id: prior?.id ?? newId(),
      status: prior?.status ?? 'planned',
      skillChecks: (proposal.skillChecks ?? prior?.skillChecks ?? []).map(check => ({
        ...check, id: check.id || newId(),
      })),
    };
    if (prior) {
      seen.add(prior.id);
      revised[current.indexOf(prior)] = next;
    } else {
      revised.push(next);
    }
  }
  return revised;
}
