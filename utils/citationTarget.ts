import type { CampaignNotesCitation } from '@/services/ai/notesCopilot';
import type { Note, SessionLog } from '@/types/index';
import { sessionDateWords } from '@/utils/sessionDates';

/** A day as an answer may write it: as it is stored, or in the words the question's records gave it. */
const dayOf = (stored: string | undefined) => {
  const written = stored?.trim();
  return written ? sessionDateWords(written) ?? written : '';
};

/** The label is the session's title, alone or with what the entry was after it: "Session 14: The Reedmaze (discovery)". */
const cites = (title: string | undefined, label: string) => {
  const name = title?.trim();
  return !!name && (label === name || label.startsWith(`${name} (`));
};

/**
 * The note or session an answer from the campaign's notes cites. A citation holds words, not an id, so it is only
 * the one record those words fit; null when none does, or when several do.
 */
export function citationTarget(
  citation: CampaignNotesCitation,
  sessionLogs: readonly SessionLog[],
  notes: readonly Note[],
): { type: 'note' | 'session-log'; id: string } | null {
  const label = citation.label.trim();
  const isNote = citation.source === 'campaign-note';
  const day = dayOf(citation.sessionDate);
  const [found, ...others] = isNote
    ? notes.filter(note => note.title?.trim() === label)
    : sessionLogs.filter(log => cites(log.title, label) && (!day || dayOf(log.sessionDate) === day));
  if (!found || others.length > 0) return null;
  return { type: isNote ? 'note' : 'session-log', id: found.id };
}
