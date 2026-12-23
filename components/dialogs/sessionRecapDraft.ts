import type { generateSessionRecap } from '../../services/aiService';
import type { SessionLog } from '../../types/index';

type GeneratedRecap = Awaited<ReturnType<typeof generateSessionRecap>>;

/** The words the end-session wizard saves, with what it needs to tell the GM's from the AI's. */
export interface RecapDraft {
  recap: string;
  looseEnds: string;
  playerRecap: string;
  /** The last reply's loose ends, listed as suggestions. */
  suggested: string[];
  /** The lines the last reply added to `looseEnds`. */
  added: string[];
  /** The GM has edited the player recap here, so a reply no longer replaces it. */
  playerRecapEdited: boolean;
}

/** The additions the text does not hold yet, by trimmed line and once each; blank ones are dropped. */
function missingLines(text: string, additions: string[]): string[] {
  const held = new Set(text.split('\n').map((line) => line.trim()));
  const missing: string[] = [];
  for (const line of additions.map((addition) => addition.trim())) {
    if (!line || held.has(line)) continue;
    held.add(line);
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

/**
 * The draft with a new reply in it. The GM may have typed on another step while it was written: their loose ends stay,
 * with the reply's after them, and a player recap they edited stays as it is. An earlier reply's own lines are replaced.
 */
export function withGeneratedRecap(draft: RecapDraft, reply: GeneratedRecap): RecapDraft {
  const earlier = new Set(draft.added);
  const own = draft.looseEnds.split('\n').filter((line) => !earlier.has(line.trim())).join('\n');
  const generated = reply.looseEnds.flatMap((end) => end.split('\n'));
  const keepsPlayerRecap = draft.playerRecapEdited && draft.playerRecap.trim() !== '';
  return {
    recap: reply.recap,
    looseEnds: appendLooseEnds(own, generated),
    playerRecap: keepsPlayerRecap ? draft.playerRecap : reply.playerFacingRecap,
    suggested: reply.looseEnds,
    added: missingLines(own, generated),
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
