import { campaignService } from '../../../services/campaignService';
import type { Campaign, SessionLogEntry, SessionLogEntryType } from '../../../types/index';
import { buildCanonDraft, type CanonEntityKind } from '../../../utils/canonCapture';
import { newId } from '../../../utils/newId';
import { listOf } from '../../../utils/stageEvents';

/** A line the page writes itself. It is never `manual`, or it would be offered "Make this canon" again. */
const autoEntry = (type: SessionLogEntryType, content: string, id: string): SessionLogEntry =>
  ({ id: newId(), timestamp: new Date().toISOString(), content, taggedEntityIds: [id], type, isImportant: false });

/** Creates the record a log line describes. Gives its id and the line that says so, tied to it. */
export function createFrom(content: string, kind: CanonEntityKind, name: string): { id: string; entry: SessionLogEntry } {
  const made = (id: string, label: string, type: SessionLogEntryType = 'entity-created') =>
    ({ id, entry: autoEntry(type, `${label} created: ${name}`, id) });
  switch (kind) {
    case 'npc': return made(campaignService.createNpc({ ...buildCanonDraft('npc', content), name }), 'NPC', 'npc-created');
    case 'location': return made(campaignService.createLocation({ ...buildCanonDraft('location', content), name }), 'Location');
    case 'item': return made(campaignService.createItem({ ...buildCanonDraft('item', content), name }), 'Item');
    default: return made(campaignService.createNote({ ...buildCanonDraft('note', content), title: name }), 'Note');
  }
}

/**
 * The record a log line was made into, while it exists. The line is tagged with it, and so is the "created" line
 * written after it. A line that only names a record comes after that one.
 */
export function madeFrom(campaign: Campaign, entries: SessionLogEntry[], line: SessionLogEntry) {
  const tagged = listOf(line.taggedEntityIds);
  if (tagged.length === 0) return undefined;
  const created = new Set(entries.slice(entries.indexOf(line) + 1)
    .filter(({ type }) => type === 'npc-created' || type === 'entity-created')
    .flatMap(entry => listOf(entry.taggedEntityIds)));
  const records: { kind: CanonEntityKind; id: string; name: string }[] = [
    ...campaign.npcs.map(({ id, name }) => ({ kind: 'npc' as const, id, name })),
    ...campaign.locations.map(({ id, name }) => ({ kind: 'location' as const, id, name })),
    ...campaign.items.map(({ id, name }) => ({ kind: 'item' as const, id, name })),
    ...campaign.notes.map(({ id, title }) => ({ kind: 'note' as const, id, name: title })),
  ];
  return records.find(({ id }) => created.has(id) && tagged.includes(id));
}

/**
 * Makes a log line canon. The line and the entries added after it are tagged with the new record; an NPC the party met
 * gets the same appearance entry as one confirmed when a session ends.
 */
export function makeCanon(entries: SessionLogEntry[], line: SessionLogEntry, kind: CanonEntityKind, name: string, met: boolean): SessionLogEntry[] {
  const { id, entry } = createFrom(line.content, kind, name);
  return [
    ...entries.map((other) => other.id === line.id ? { ...other, taggedEntityIds: [...(other.taggedEntityIds ?? []), id] } : other),
    entry,
    ...(met && kind === 'npc' ? [autoEntry('npc-appearance', `${name} appeared during this session.`, id)] : []),
  ];
}
