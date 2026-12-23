/** The leads linked to a record, for the record's own page. */
import type { Campaign } from '@/types/index';
import { readPartyKnowledge } from '@/utils/partyKnowledge';
import { secretScope } from '@/utils/secretLinks';

/** A lead linked to a record, and whether the party has learned it. */
export interface LeadTie {
  id: string;
  title: string;
  learned: boolean;
}

/** The leads linked to a record, in the book's order. Learned or not comes from `readPartyKnowledge` alone. */
export function leadsNaming(campaign: Campaign | undefined, recordId: string, recordType: string): LeadTie[] {
  if (!campaign) return [];
  const { learned } = readPartyKnowledge(campaign);
  const scope = secretScope(campaign);
  const keys = scope.refs(recordId, recordType);
  return (campaign.secrets ?? [])
    .filter(item => scope.selected(item.id).some(ref => keys.includes(ref)))
    .map((item) => ({ id: item.id, title: item.title || 'an untitled lead', learned: learned.has(item.id) }));
}
