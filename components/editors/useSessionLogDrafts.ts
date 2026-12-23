import { useEffect, useRef } from 'react';
import type React from 'react';
import type { Campaign, SessionLog, SessionLogEntry } from '../../types/index';
import { analyzeSessionNotes, generateSessionRecap } from '../../services/aiService';
import { campaignService } from '../../services/campaignService';
import { useAiRequest } from '../../hooks/useAiRequest';
import { useToast } from '../../hooks/useToast';
import { inPlaceOf, useDraftUndo } from '../common/useDraftUndo';
import { newId } from '../../utils/newId';
import { formatRecapNotes } from '../../utils/recapNotes';
import { sessionPlotIds } from '../../utils/sessionPlots';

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

/**
 * What End Session sends for the GM's recap, read from this log, with the Scratchpad always in the notes. The player
 * recap is not asked for: this button saves at once, and that text needs the GM's check first.
 */
function gmRecapRequest(campaign: Campaign, form: SessionLog) {
  const plotIds = sessionPlotIds(form, campaign.plots);
  return {
    notes: [form.runningNotes, formatRecapNotes(form.structuredNotes || [])].filter((part) => part?.trim()).join('\n\n') || 'No notes recorded.',
    plots: campaign.plots
      .filter((plot) => plotIds.includes(plot.id))
      .map((plot) => `- ${plot.title}: ${plot.description || 'No description'}`)
      .join('\n'),
  };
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

  // A file being read can outlast the page; its form is then older than the store.
  const isPageOpenRef = useRef(true);
  useEffect(() => {
    isPageOpenRef.current = true;
    return () => { isPageOpenRef.current = false; };
  }, []);

  /** Files a draft in the log it was asked for, and in the form when that log is shown (answered). */
  function keep(docId: string, logId: string, changesTo: (current: SessionLog | undefined) => Partial<SessionLog>): boolean {
    const shown = isPageOpenRef.current && shownLogIdRef.current === logId;
    const changes = campaignService.inDocument(docId, () => {
      const stored = campaignService.getActiveCampaign()?.sessionLogs.find((candidate) => candidate.id === logId);
      const made = changesTo(shown ? formDataRef.current : stored);
      onUpdate(logId, made);
      return made;
    });
    if (shown) setFormData((prev) => ({ ...prev, ...changes }));
    return shown;
  }

  // Kept for this session, so the GM finds their recap again when they come back to it.
  const { noteDraft, putMineBack } = useDraftUndo(
    (change) => { keep(campaign.id, log.id, (current) => ({ recap: change(current?.recap ?? '') })); },
    JSON.stringify([campaign.id, log.id]),
  );

  /** Files the recap's draft, in place of the recap it was asked for, or below what the GM wrote meanwhile. */
  function keepRecapDraft(docId: string, logId: string, before: string, draft: string) {
    let held = '';
    let recap = '';
    keep(docId, logId, (current) => {
      held = current?.recap ?? '';
      recap = inPlaceOf(before, held, draft);
      return { recap };
    });
    if (recap === draft) noteDraft(held, draft);
  }

  async function draftRecap() {
    const docId = campaign.id;
    const logId = log.id;
    const recapBefore = formDataRef.current.recap;
    const { notes, plots } = gmRecapRequest(campaign, formDataRef.current);
    // This button saves at once, so it keeps only the GM's recap: the player recap needs the GM's check first.
    const outcome = await recap.run(async (signal) => {
      const reply = await generateSessionRecap(notes, plots, campaignContext, isMockMode, signal);
      if (!reply.recap?.trim()) throw new Error('The reply held no recap.');
      return reply.recap;
    });
    if (outcome.status === 'success') keepRecapDraft(docId, logId, recapBefore, outcome.data);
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
    keep,
    recap: { isLoading: recap.isLoading, start: draftRecap, cancel: cancelRecap, putMineBack },
    analysis: { isLoading: analysis.isLoading, start: analyzeNotes, cancel: cancelAnalysis },
  };
}
