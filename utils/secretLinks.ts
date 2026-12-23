import type { Campaign } from '../types/Campaign';
import type { Secret } from '../types/Secret';

type Links = Pick<Secret, 'linkedEntityIds' | 'linkedEntityRefs'>;
type OracleLinks = { npcId?: string; locationId?: string };

/** A record the secret picker offers. */
export type SecretTarget = { type: 'npc' | 'location' | 'faction' | 'plot' | 'item'; id: string };

/** The same collection-qualified reference used by the NPC reader. */
export const secretRef = ({ type, id }: SecretTarget): string => `rec:${type}s/${id}`;

/** Display details for an exact picker entry. */
export interface NamedSecretTarget extends SecretTarget {
  name: string;
  /** Other names it is found by. */
  aliases?: string[];
}

/** A record's aliases, when it has any. An import can hold anything here. */
function otherNames(aliases: unknown): { aliases?: string[] } {
  const names = Array.isArray(aliases) ? aliases.filter((alias): alias is string => typeof alias === 'string') : [];
  return names.length ? { aliases: names } : {};
}

/** Use the same five collections for the picker and for resolving old, untyped links. */
export function secretTargets(campaign: Campaign): NamedSecretTarget[] {
  const targets: NamedSecretTarget[] = [];
  const add = (type: SecretTarget['type'], rows: { id: string; name?: string; title?: string; aliases?: string[] }[] | undefined) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (typeof row?.id !== 'string' || !row.id) continue;
      const name = type === 'plot' ? row.title : row.name;
      targets.push({ type, id: row.id, name: typeof name === 'string' ? name : '', ...otherNames(row.aliases) });
    }
  };
  add('npc', campaign.npcs);
  add('location', campaign.locations);
  add('faction', campaign.factions);
  add('plot', campaign.plots);
  add('item', campaign.items);
  return targets;
}

// Preserve other imported kinds too. A non-NPC reference still restricts an
// otherwise bare link, even when the record it named has since disappeared.
const prefix = /^rec:[^/]*\//;
/** Extract an id without splitting ids that contain slashes. */
export const secretLinkId = (link: string): string => link.replace(prefix, '');

// JS trims BOM, Python trims NEL and U+001C–1F. An import with
// disputed padding must neither grant a link nor revive its bare ID.
const disputed = '\u001c\u001d\u001e\u001f\u0085\ufeff';
const padding = `[\\s${disputed}]`;
const disputedEdge = new RegExp(`^${padding}*[${disputed}]|[${disputed}]${padding}*$`, 'u');
const trimEdges = new RegExp(`^${padding}+|${padding}+$`, 'gu');

// Compare the owner ID for remapping, but retain disputed spelling on
// disk. Copying a record or editing a different link cannot claim it.
const linkKey = (value: string): string => value.replace(trimEdges, '');

function text(value: unknown): string {
  if (typeof value !== 'string') return '';
  return disputedEdge.test(value) ? value : value.trim();
}

function strings(values?: string[]): string[] {
  return Array.isArray(values) ? values.map(text).filter(Boolean) : [];
}

/** A qualifier can narrow a bare link, never create one. Older inline rec: links stand alone. */
export function activeSecretRefs(links: Links): string[] {
  // A damaged ID cannot keep a qualifier alive for the next clean edit.
  const ids = strings(links.linkedEntityIds).filter(id => !disputedEdge.test(id));
  return strings(links.linkedEntityRefs).filter(ref => {
    const key = linkKey(ref);
    return prefix.test(key) && ids.includes(secretLinkId(key));
  });
}

// `npcId` and `locationId` on an imported lead are independent links. Expose them to the GM as such, so
// choosing a location can never hide a retained, explicit NPC link.
function oracleRefs(links: OracleLinks): string[] {
  const fields = [links.npcId, links.locationId];
  return fields.flatMap((raw, index) => {
    if (typeof raw !== 'string' || !raw.trim()) return [];
    const type = index === 0 ? 'npc' : 'location';
    const id = raw.trim();
    if (!id.startsWith('rec:')) return [secretRef({ type, id })];
    return id.startsWith(`rec:${type}s/`) && secretLinkId(id) ? [id] : [];
  });
}

function checkedLinks(links: Links & OracleLinks) {
  const blocked = new Set<string>();
  const check = (value: unknown): string => {
    if (typeof value !== 'string') return '';
    if (!disputedEdge.test(value)) return value.trim();
    blocked.add(secretLinkId(linkKey(value)));
    return '';
  };
  const list = (values?: string[]) => Array.isArray(values) ? values.map(check).filter(Boolean) : [];
  const ids = list(links.linkedEntityIds);
  const refs = list(links.linkedEntityRefs);
  const npcId = check(links.npcId);
  const locationId = check(links.locationId);
  for (const ref of refs) if (prefix.test(ref)) blocked.delete(secretLinkId(ref));
  return { linkedEntityIds: ids.filter(id => !blocked.has(id)), linkedEntityRefs: refs, npcId, locationId };
}

/** Preserve the order of bare links. If an old save has a collision, let the GM choose. */
export function resolveSecretLinks<T extends SecretTarget>(raw: Links & OracleLinks, entities: T[] | ReadonlyMap<string, T[]>) {
  const links = checkedLinks(raw);
  const ids = links.linkedEntityIds;
  const explicit = [...oracleRefs(links), ...ids.filter(id => prefix.test(id))];
  const refs = [...activeSecretRefs(links), ...explicit];
  const matches = Array.isArray(entities)
    ? (id: string) => entities.filter(e => e.id === id)
    : (id: string) => entities.get(id) ?? [];
  const selected = new Set<string>();
  const ambiguous: { id: string; choices: T[] }[] = [];
  for (const id of new Set(ids)) {
    const typed = refs.filter(ref => secretLinkId(ref) === id);
    if (typed.length) {
      typed.forEach(ref => selected.add(ref));
      continue;
    }
    if (prefix.test(id)) {
      selected.add(id);
      continue;
    }
    const choices = matches(id);
    if (choices.length > 1) ambiguous.push({ id, choices });
    else selected.add(choices.length ? secretRef(choices[0]) : id);
  }
  // Add those stand-alone fields after the stored list. Inline links
  // have already been placed in that list's original order.
  for (const ref of explicit) selected.add(ref);
  return { selected, ambiguous };
}

/** Session tags can name records outside the picker. */
function countOtherTags(campaign: Campaign): Map<string, number> {
  const counts = new Map<string, number>();
  for (const rows of [campaign.articles, campaign.adventures, campaign.sessionLogs,
    campaign.playerCharacters, campaign.notes, campaign.secrets]) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (row?.id) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Per-read ownership lookup for prep. The first row for an id wins.
 */
export function secretScope(campaign: Campaign) {
  const byId = new Map<string, NamedSecretTarget[]>();
  const byRef = new Map<string, NamedSecretTarget>();
  for (const entity of secretTargets(campaign)) {
    const ref = secretRef(entity);
    if (byRef.has(ref)) continue;
    byRef.set(ref, entity);
    const choices = byId.get(entity.id) ?? [];
    choices.push(entity);
    byId.set(entity.id, choices);
  }
  const raw = new Map<string, Secret>();
  if (Array.isArray(campaign.secrets)) {
    for (const secret of campaign.secrets) {
      if (typeof secret?.id === 'string' && !raw.has(secret.id)) raw.set(secret.id, secret);
    }
  }
  const selected = (secretId: string): string[] => {
    const row = raw.get(secretId);
    return row ? [...resolveSecretLinks(row, byId).selected] : [];
  };

  // A typed roster entry can match an older bare link to a missing record.
  // A bare note or focus, however, cannot choose between colliding records.
  function refs(id: unknown, type?: string): string[] {
    if (typeof id !== 'string' || !id) return [];
    const choices = byId.get(id);
    if (!type) {
      if (!choices) return [id];
      return choices.length === 1 ? [secretRef(choices[0])] : [];
    }
    const ref = `rec:${type}s/${id}`;
    return !choices && !id.startsWith('rec:') ? [ref, id] : [ref];
  }
  // Build the wider index only for untyped session tags.
  let otherTags: Map<string, number> | undefined;
  function tagRefs(id: string): string[] {
    otherTags ??= countOtherTags(campaign);
    const others = otherTags.get(id) ?? 0;
    return others > 1 || (others && byId.has(id)) ? [] : refs(id);
  }
  return { selected, refs, tagRefs, byRef, raw };
}

/** Per-read indexes shared by the table and continuity prompts. */
export type SecretScope = ReturnType<typeof secretScope>;

/** Update only the chosen link. Two selections may share one compatibility id. */
export function toggleSecretLink(links: Links & OracleLinks, entity: SecretTarget, remove: boolean): Required<Links> & OracleLinks {
  const ref = secretRef(entity);
  const ids = strings(links.linkedEntityIds);
  const refs = activeSecretRefs(links);
  if (!remove) {
    return {
      linkedEntityIds: ids.includes(entity.id) ? ids : [...ids, entity.id],
      linkedEntityRefs: [...refs, ref],
    };
  }
  const kept = refs.filter(other => other !== ref);
  const stillLinked = kept.some(other => secretLinkId(other) === entity.id);
  return {
    ...(oracleRefs(links).includes(ref) ? { [entity.type + 'Id']: undefined } : {}),
    linkedEntityIds: ids.filter(id => id !== ref && (id !== entity.id || stillLinked)),
    linkedEntityRefs: kept,
  };
}
