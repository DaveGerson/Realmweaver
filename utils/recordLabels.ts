import type { Campaign } from '@/types/index';
import { readSecrets } from '@/utils/secretAdapter';

/** A record people call by name, with the other names it answers to. */
interface Named {
  name: string;
  aliases?: string[];
}

/** Every name a person, creature or place answers to, in lower case. */
export const namesOf = ({ name, aliases }: Named): string[] =>
  [name, ...(aliases ?? [])].map(each => each.trim().toLowerCase()).filter(Boolean);

/** Whether any of its names holds the words typed, whatever their case. With nothing typed, everyone does. */
export const answersTo = (record: Named, words: string): boolean => {
  const typed = words.trim().toLowerCase();
  return !typed || namesOf(record).some(name => name.includes(typed));
};

/** Show the same number for a repeated name in the roster and the link review. */
export function recordLabels(rows: readonly { id: string; name: string }[]) {
  const labels = new Map<string, string>();
  const count = new Map<string, number>();
  for (const row of rows) count.set(row.name, (count.get(row.name) ?? 0) + 1);
  const index = new Map<string, number>();
  for (const row of rows) {
    const i = (index.get(row.name) ?? 0) + 1;
    index.set(row.name, i);
    const name = row.name || 'Unnamed record';
    labels.set(row.id, count.get(row.name) === 1 ? name : `${name} #${i}`);
  }
  return labels;
}

/** A record as it is stored: most have a name, some a title. */
type StoredRecord = { id: string; name?: string; title?: string };

const RECORDS_OF: Record<string, (campaign: Campaign) => readonly StoredRecord[] | undefined> = {
  npc: campaign => campaign.npcs,
  location: campaign => campaign.locations,
  faction: campaign => campaign.factions,
  item: campaign => campaign.items,
  adventure: campaign => campaign.adventures,
  scene: campaign => campaign.adventures?.flatMap(adventure => adventure.scenes ?? []),
  article: campaign => campaign.articles,
  plot: campaign => campaign.plots,
  note: campaign => campaign.notes,
  secret: campaign => readSecrets(campaign).items,
  'session-log': campaign => campaign.sessionLogs,
  'player-character': campaign =>
    campaign.playerCharacters?.map(({ id, characterSocial }) => ({ id, name: characterSocial?.characterName })),
};

/** The current name of the record with this id: empty when it has none, null when the campaign has no such record. */
export function nameOfRecord(campaign: Campaign, type: string, id: string): string | null {
  const record = RECORDS_OF[type]?.(campaign)?.find(each => each.id === id);
  return record ? record.name || record.title || '' : null;
}
