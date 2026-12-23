/** The campaign's leads as the page's lists and lines read them, with who has learned each. */
import type { Campaign, Secret, SessionLog } from '../types/index';
import { readPartyKnowledge } from './partyKnowledge';

export interface SecretItem {
  id: string;
  title: string;
  content: string;
  category: Secret['category'];
  isVital: boolean;
  notes: string;
  /** The ids of the records it is linked to. */
  links: string[];
  /** The revelation a clue leads to. */
  pointsTo?: string;
}

export interface SecretView {
  items: SecretItem[];
  /** The ids the party has learned, in the campaign's order. */
  learned: string[];
  /** For each learned lead, where: "learned in Session 3; recorded outside a session". */
  provenance: Readonly<Record<string, string>>;
  /** Lead id → the characters who learned it on their own. Never implies the party knows. */
  heldBy: Readonly<Record<string, { characterId: string; where: string }[]>>;
}

export function readSecrets(campaign: Pick<Campaign, 'secrets' | 'sessionLogs' | 'playerCharacters'>): SecretView {
  const { learned, provenance, heldBy } = readPartyKnowledge(campaign);
  const items = (campaign.secrets ?? []).map(({ id, title, content, category, isVital, notes, linkedEntityIds, revealsSecretId }) => ({
    id, title: title ?? '', content: content ?? '', category, isVital: !!isVital,
    notes: notes ?? '', links: linkedEntityIds ?? [], pointsTo: revealsSecretId,
  }));
  return { items, learned: items.map(({ id }) => id).filter(id => learned.has(id)), provenance, heldBy };
}

/** Whether a session's log records the party, or one character alone, learning a lead. */
export function learnedInLog(log: SessionLog, secretId: string, characterId?: string): boolean {
  return (log.structuredNotes ?? []).some(({ type, taggedEntityIds = [] }) => (characterId
    ? type === 'discovery-alone' && taggedEntityIds.includes(characterId)
    : type === 'discovery') && taggedEntityIds.includes(secretId));
}
