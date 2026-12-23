import type { Campaign, SessionLog } from '../../types/index';
import { buildDiscoveryEntry, buildOutsideSessionLog } from '../../utils/partyKnowledge';

/** An "Outside a session" log recording that the party learned these Secrets. */
export function learnedLog(...secretIds: string[]): SessionLog {
  return {
    ...buildOutsideSessionLog(),
    structuredNotes: secretIds.map(id => buildDiscoveryEntry({ id, title: id })),
  };
}

/** `campaign` with these Secrets learned by the party. Adds no playable session. */
export function withLearned(campaign: Campaign, ...secretIds: string[]): Campaign {
  return { ...campaign, sessionLogs: [...(campaign.sessionLogs ?? []), learnedLog(...secretIds)] };
}
