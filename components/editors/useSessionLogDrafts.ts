import { useEffect } from 'react';
import type React from 'react';
import type { Campaign, SessionLog, SessionLogEntry } from '../../types/index';
import { analyzeSessionNotes, generateEnhancedText } from '../../services/aiService';
import { campaignService } from '../../services/campaignService';
import { useAiRequest } from '../../hooks/useAiRequest';
import { useToast } from '../../hooks/useToast';
import { newId } from '../../utils/newId';

interface SessionLogDraftsOptions {
  campaign: Campaign;
  log: SessionLog;
  isMockMode: boolean;
  onUpdate: (id: string, changes: Partial<SessionLog>) => void;
  /** The records a note can be tagged with. */
  tags: { id: string; name: string }[];
  /** The editor's newest form, which may hold words not saved yet. */
  formDataRef: React.RefObject<SessionLog>;
  shownLogIdRef: React.RefObject<string>;
  setFormData: React.Dispatch<React.SetStateAction<SessionLog>>;
  /** The analysed notes are in the log's entries, and that log is still shown. */
  onEntriesAdded: () => void;
}

type FoundEntries = Awaited<ReturnType<typeof analyzeSessionNotes>>['entries'];

/** The analysis as the GM's own log entries, each tagged with the records it names. */
function entriesFromAnalysis(found: FoundEntries, tags: SessionLogDraftsOptions['tags']): SessionLogEntry[] {
  return found.map((entry) => {
    const names = entry.relatedEntityNames.map((name) => name.toLowerCase());
    const matched = names.map((name) => tags.find((tag) => tag.name.toLowerCase() === name)?.id).filter((id) => id !== undefined);
    return {
      id: newId(),
      timestamp: new Date().toISOString(),
      content: entry.content,
      taggedEntityIds: [...new Set(matched)],
      // The GM's own scratchpad, structured — their note, so the running
      // log offers "Make this canon" on it like any other manual note.
      type: 'manual',
    };
  });
}

/** The recap once its draft is in: words the GM typed meanwhile stay, with the draft below; an untouched recap is redrafted. */
function withRecapDraft(before: string, current: string | undefined, draft: string): string {
  if (!current?.trim() || current === before) return draft;
  return `${current.trimEnd()}\n\n${draft}`;
}

/**
 * The session log's AI drafts: a GM recap written from the notes, and the Scratchpad turned into log entries. Both are
 * cancelled when another log is shown, so a late draft never lands in the next log.
 */
export function useSessionLogDrafts(options: SessionLogDraftsOptions) {
  const { campaign, log, isMockMode, onUpdate, tags, formDataRef, shownLogIdRef, setFormData, onEntriesAdded } = options;
  const { addToast } = useToast();
  const recap = useAiRequest<string>();
  const analysis = useAiRequest<Awaited<ReturnType<typeof analyzeSessionNotes>>>();
  const cancelRecap = recap.cancel;
  const cancelAnalysis = analysis.cancel;
  const campaignContext = `Campaign: ${campaign.title}\nSetting: ${campaign.setting}`;

  useEffect(() => () => {
    cancelRecap();
    cancelAnalysis();
  }, [log.id, cancelRecap, cancelAnalysis]);

  /** Files a draft in the log it was asked for, and in the form when that log is shown (answered). */
  function keep(docId: string, logId: string, changesTo: (current: SessionLog | undefined) => Partial<SessionLog>): boolean {
    const shown = shownLogIdRef.current === logId;
    const changes = campaignService.inDocument(docId, () => {
      const stored = campaignService.getActiveCampaign()?.sessionLogs.find((candidate) => candidate.id === logId);
      const made = changesTo(shown ? formDataRef.current : stored);
      onUpdate(logId, made);
      return made;
    });
    if (shown) setFormData((prev) => ({ ...prev, ...changes }));
    return shown;
  }

  async function draftRecap() {
    const docId = campaign.id;
    const logId = log.id;
    const { runningNotes, structuredNotes, recap: recapBefore } = formDataRef.current;
    const notes = `${runningNotes}\n\n${(structuredNotes || []).map((note) => note.content).join('\n')}`;
    const prompt = `Based on the following rough notes taken during the session, write a cohesive narrative recap of the events:\n\n${notes}`;
    const outcome = await recap.run((signal) => generateEnhancedText(prompt, campaignContext, isMockMode, signal));
    if (outcome.status === 'success') keep(docId, logId, (current) => ({ recap: withRecapDraft(recapBefore, current?.recap, outcome.data) }));
    if (outcome.status === 'error') {
      console.error('Recap generation failed', outcome.error);
      addToast('Failed to generate recap. See console.', 'error');
    }
  }

  async function analyzeNotes() {
    const docId = campaign.id;
    const logId = log.id;
    const { runningNotes } = formDataRef.current;
    if (!runningNotes.trim()) return;
    const outcome = await analysis.run((signal) => analyzeSessionNotes(runningNotes, tags.map((tag) => tag.name), campaignContext, isMockMode, signal));
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      console.error('Analysis failed', outcome.error);
      addToast('Failed to analyze notes. See console.', 'error');
      return;
    }
    const entries = entriesFromAnalysis(outcome.data.entries, tags);
    if (entries.length === 0) return;
    // Merged against the LATEST entries, not the ones at click time: analysis takes seconds and the
    // Log Entries tab stays interactive, so entries added or removed meanwhile must not be clobbered.
    const shown = keep(docId, logId, (current) => ({ structuredNotes: [...(current?.structuredNotes || []), ...entries] }));
    if (shown) onEntriesAdded();
  }

  return {
    recap: { isLoading: recap.isLoading, start: draftRecap, cancel: cancelRecap },
    analysis: { isLoading: analysis.isLoading, start: analyzeNotes, cancel: cancelAnalysis },
  };
}
