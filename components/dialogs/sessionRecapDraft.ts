import type { generateSessionRecap } from '../../services/aiService';
import type { SessionLog } from '../../types/index';
import { looseEndKey } from '../../utils/sessionFacts';

type GeneratedRecap = Awaited<ReturnType<typeof generateSessionRecap>>;

/** The words the end-session wizard saves, with what it needs to tell the GM's from the AI's. */
export interface RecapDraft {
  recap: string;
  looseEnds: string;
  playerRecap: string;
  /** The last reply's loose ends, one per line: offers, saved only when the GM adds them to `looseEnds`. */
  suggested: string[];
  /** The GM has edited the player recap here, so a reply no longer replaces it. */
  playerRecapEdited: boolean;
}

/** The additions the text does not hold yet, whatever their bullet or capitals, once each; blank ones are dropped. */
function missingLines(text: string, additions: string[]): string[] {
  const held = new Set(text.split('\n').map(looseEndKey));
  const missing: string[] = [];
  for (const line of additions.map((addition) => addition.trim())) {
    const key = looseEndKey(line);
    if (!key || held.has(key)) continue;
    held.add(key);
    missing.push(line);
  }
  return missing;
}

/** `text` with the lines it does not hold yet after it. A trailing newline is absorbed, not doubled. */
export function appendLooseEnds(text: string, additions: string[]): string {
  const missing = missingLines(text, additions);
  if (missing.length === 0) return text;
  const base = text.replace(/\n+$/, '');
  return [...(base ? [base] : []), ...missing].join('\n');
}

/** `text` without one line, whatever its bullet, spacing or capitals there. */
export function withoutLooseEnd(text: string, line: string): string {
  return text.split('\n').filter((own) => looseEndKey(own) !== looseEndKey(line)).join('\n');
}

/**
 * The draft with a new reply in it. The GM may have typed on another step while it was written: their loose ends stay
 * as they are, with the reply's offered beside them, and so does a player recap they edited.
 */
export function withGeneratedRecap(draft: RecapDraft, reply: GeneratedRecap): RecapDraft {
  const keepsPlayerRecap = draft.playerRecapEdited && draft.playerRecap.trim() !== '';
  return {
    recap: reply.recap,
    looseEnds: draft.looseEnds,
    playerRecap: keepsPlayerRecap ? draft.playerRecap : reply.playerFacingRecap,
    suggested: missingLines('', reply.looseEnds.flatMap((end) => end.split('\n'))),
    playerRecapEdited: keepsPlayerRecap,
  };
}

/** Whether the wrap-up holds words, typed or generated, that the session's log does not. */
export function hasUnsavedWords(log: SessionLog, draft: RecapDraft, looseEndBeingTyped: string): boolean {
  const differs = (saved: string | undefined, now: string) => (saved ?? '').trim() !== now.trim();
  return differs(log.recap, draft.recap)
    || differs(log.looseEnds, draft.looseEnds)
    || differs(log.playerRecap, draft.playerRecap)
    || looseEndBeingTyped.trim() !== '';
}
