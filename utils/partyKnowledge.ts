/**
 * What the party has learned of the campaign's Secrets.
 *
 * Knowledge is a record of play, not a flag on the Secret: a `discovery` entry in a Session Log says
 * the party learned the Secrets it tags, and a `discovery-alone` entry says one character did. Taking
 * it back removes the entry. This module is the one reader of those entries and holds the migration
 * from the `Secret.isRevealed` flags they replaced. `campaignService.recordPartyLearned` and
 * `takeBackDiscovery` are the writers.
 *
 * Learning a clue never marks the revelation it points at as learned.
 */
import type { Campaign, Secret, SessionLog, SessionLogEntry } from '../types/index';
import { createDefaultSession } from './entityUtils';

/** The title of the log that holds what was learned while no session was live. Found by status, never by title. */
export const OUTSIDE_SESSION_TITLE = 'Outside a session';

/**
 * Entry ids an AI-run session's write-back starts with. Taking one back keeps the entry as
 * `discovery-withdrawn`, so importing the same receipt again cannot revive it.
 */
export const WRITEBACK_ENTRY_PREFIX = 'wb-';

/** False only for the "Outside a session" log. Use it wherever logs are counted, numbered or listed as sessions. */
export const isPlayableSession = (log: Pick<SessionLog, 'status'>): boolean => log.status !== 'outside-session';

export interface PartyKnowledge {
  /** Ids of the Secrets the party has learned. */
  learned: ReadonlySet<string>;
  /** For each learned Secret, where: "learned in Session 3; recorded outside a session". */
  provenance: Readonly<Record<string, string>>;
  /** Secret id → the characters who learned it on their own, in party order. Never implies the party knows. */
  heldBy: Readonly<Record<string, { characterId: string; where: string }[]>>;
}

type KnowledgeSource = Pick<Campaign, 'secrets' | 'sessionLogs' | 'playerCharacters'>;

/** "in Session 1, Session 3" and "outside a session", whichever apply. */
function describeLogs(logs: SessionLog[]): { inSessions: string; outside: boolean } {
  const played = logs.filter(isPlayableSession);
  return {
    inSessions: played.length > 0 ? `in ${played.map(l => l.title.trim() || 'an untitled session').join(', ')}` : '',
    outside: played.length < logs.length,
  };
}

/** A `discovery-alone` entry names exactly one Secret and one player character, or it names nobody. */
function readSoloDiscovery(entry: SessionLogEntry, secretIds: Set<string>, pcIds: Set<string>) {
  const tags = entry.taggedEntityIds ?? [];
  const secretId = tags.find(id => secretIds.has(id));
  const characterId = tags.find(id => pcIds.has(id));
  return tags.length === 2 && secretId && characterId ? { secretId, characterId } : null;
}

export function readPartyKnowledge(campaign: KnowledgeSource): PartyKnowledge {
  const secretIds = new Set((campaign.secrets ?? []).map(s => s.id));
  const pcIds = new Set((campaign.playerCharacters ?? []).map(pc => pc.id));
  const partyLogs = new Map<string, Set<SessionLog>>();
  const soloLogs = new Map<string, Map<string, Set<SessionLog>>>();

  for (const log of campaign.sessionLogs ?? []) {
    for (const entry of log.structuredNotes ?? []) {
      if (entry.type === 'discovery') {
        for (const id of entry.taggedEntityIds ?? []) {
          if (!secretIds.has(id)) continue;
          partyLogs.set(id, (partyLogs.get(id) ?? new Set()).add(log));
        }
      } else if (entry.type === 'discovery-alone') {
        const solo = readSoloDiscovery(entry, secretIds, pcIds);
        if (!solo) continue;
        const holders = soloLogs.get(solo.secretId) ?? new Map<string, Set<SessionLog>>();
        holders.set(solo.characterId, (holders.get(solo.characterId) ?? new Set()).add(log));
        soloLogs.set(solo.secretId, holders);
      }
    }
  }

  const provenance: Record<string, string> = {};
  for (const [id, logs] of partyLogs) {
    const { inSessions, outside } = describeLogs([...logs]);
    provenance[id] = [inSessions && `learned ${inSessions}`, outside && 'recorded outside a session'].filter(Boolean).join('; ');
  }

  const heldBy: Record<string, { characterId: string; where: string }[]> = {};
  for (const [id, holders] of soloLogs) {
    heldBy[id] = [...pcIds].filter(pcId => holders.has(pcId)).map(characterId => {
      const { inSessions, outside } = describeLogs([...holders.get(characterId)!]);
      return { characterId, where: [inSessions, outside && 'outside a session'].filter(Boolean).join('; ') };
    });
  }

  return { learned: new Set(partyLogs.keys()), provenance, heldBy };
}

/** The Secrets the party has not learned, in the campaign's order. */
export function unlearnedSecrets(campaign: KnowledgeSource): Secret[] {
  const { learned } = readPartyKnowledge(campaign);
  return (campaign.secrets ?? []).filter(s => !learned.has(s.id));
}

/** The entry that records a discovery, by the party or (with `character`) by one character alone. */
export function buildDiscoveryEntry(
  secret: Pick<Secret, 'id' | 'title'>,
  character?: { id: string; name: string },
  timestamp: string = new Date().toISOString(),
): SessionLogEntry {
  const title = secret.title || 'an untitled lead';
  return {
    id: crypto.randomUUID(),
    timestamp,
    content: character ? `${character.name || 'A character'} learned: ${title}` : `Party learned: ${title}`,
    taggedEntityIds: character ? [secret.id, character.id] : [secret.id],
    type: character ? 'discovery-alone' : 'discovery',
    partyLearnedTitle: title,
    isImportant: false,
  };
}

/** The campaign's "Outside a session" log, before it has been stored. */
export function buildOutsideSessionLog(): SessionLog {
  return { ...createDefaultSession(), id: crypto.randomUUID(), title: OUTSIDE_SESSION_TITLE, status: 'outside-session', sessionDate: '' };
}

/** A Secret as saved before discovery entries existed. */
export type LegacySecret = Secret & { isRevealed?: unknown; revealedInSessionId?: unknown };

/** The first of `candidates` that is a real date, as an ISO string. */
function firstDate(...candidates: (string | undefined)[]): string {
  const found = candidates.find(c => c && !Number.isNaN(Date.parse(c)));
  return new Date(found ?? Date.now()).toISOString();
}

/**
 * Turns `Secret.isRevealed` / `revealedInSessionId` from older saves into `discovery` entries: in the
 * session the Secret named, or in the "Outside a session" log when it named none. Both fields are then
 * removed, so a discovery that is later taken back cannot return on the next load. A Secret that
 * already has a discovery entry, withdrawn ones included, gets no second one.
 *
 * Pure. Expects `structuredNotes` to be an array on every log.
 */
export function migrateRevealFlags(
  secrets: LegacySecret[],
  sessionLogs: SessionLog[],
): { secrets: Secret[]; sessionLogs: SessionLog[] } {
  if (!secrets.some(s => 'isRevealed' in s || 'revealedInSessionId' in s)) return { secrets, sessionLogs };

  const recorded = new Set(sessionLogs.flatMap(log => log.structuredNotes
    .filter(e => e.type === 'discovery' || e.type === 'discovery-withdrawn')
    .flatMap(e => e.taggedEntityIds ?? [])));

  const byLog = new Map<SessionLog, SessionLogEntry[]>();
  let outside = sessionLogs.find(log => !isPlayableSession(log));
  const isNewLog = !outside;
  const migrated = secrets.map(({ isRevealed, revealedInSessionId, ...secret }) => {
    if (isRevealed && !recorded.has(secret.id)) {
      const log = sessionLogs.find(l => l.id === revealedInSessionId) ?? (outside ??= buildOutsideSessionLog());
      const entry = buildDiscoveryEntry(secret, undefined, firstDate(log.sessionDate, secret.createdAt));
      byLog.set(log, [...(byLog.get(log) ?? []), entry]);
    }
    return secret;
  });

  const logs = isNewLog && outside ? [...sessionLogs, outside] : sessionLogs;
  return {
    secrets: migrated,
    sessionLogs: logs.map(log => {
      const entries = byLog.get(log);
      return entries ? { ...log, structuredNotes: [...log.structuredNotes, ...entries] } : log;
    }),
  };
}
