
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import type { SessionLog, SessionLogEntry, SessionLogEntryType, Campaign, Scene } from '../../types';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useToast } from '@/hooks/useToast';
import { useAiRequest } from '@/hooks/useAiRequest';
import { Icons, SceneIcon } from '../common/Icons';
import { Button } from '../common/Button';
import { EntityHistoryManager } from '../common/EntityHistoryManager';
import { EntityLink } from '../common/EntityLink';
import { campaignService } from '../../services/campaignService';
import { AiTextarea, inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { generateEnhancedText, startAudioTranscription } from '../../services/aiService';
import { generateSessionPrepSheetMarkdown, exportSessionPrepSheet } from '../../services/importExportService';
import { twMerge } from 'tailwind-merge';
import type { AudioTranscriptionSession } from '../../services/aiService';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { CanonCapturePicker } from '../common/CanonCapturePicker';
import { buildCanonDraft } from '../../utils/canonCapture';
import type { CanonEntityKind } from '../../utils/canonCapture';
import { buildCampaignContext } from '../../services/contextBuilder';
import { resolveSceneById } from '../../utils/storyDerivations';
import { OUTSIDE_SESSION_TITLE } from '../../utils/partyKnowledge';
import { formatLogEntryTime } from '../../utils/recapNotes';
import { useSessionLogDrafts } from './useSessionLogDrafts';
import { newId } from '@/utils/newId';

interface SessionLogEditorProps {
  log: SessionLog;
  campaign: Campaign;
  onUpdate: (id: string, updatedData: Partial<SessionLog>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  onGoLive?: (sessionLogId: string) => void;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

// Audio Context & Processor Types for TypeScript
declare global {
  interface Window {
    webkitAudioContext: typeof AudioContext;
  }
}

/**
 * Converts a stored sessionDate (ISO string, or any value) into the
 * 'YYYY-MM-DD' shape <input type="date"> expects. Falls back to '' for
 * empty/garbage values instead of throwing (RangeError: Invalid time value),
 * so a log whose stored sessionDate is already corrupted can still render
 * and be repaired from the UI.
 */
function toDateInputValue(sessionDate: string): string {
  const d = new Date(sessionDate);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

/** One AI Scribe recording: the words not yet filed, and the log and document they belong to. */
interface ScribeTake {
  docId: string;
  logId: string;
  text: string;
}

/** A form label, matching AiTextarea's label row. */
const FIELD_LABEL_CLASSES = 'mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';

type SessionLogDrafts = ReturnType<typeof useSessionLogDrafts>;

function ScratchpadActions({ analysis, isTranscribing, hasNotes }: {
  analysis: SessionLogDrafts['analysis'];
  isTranscribing: boolean;
  hasNotes: boolean;
}) {
  return (
    <div className="mt-3 flex flex-shrink-0 flex-wrap items-center justify-end gap-3">
      {isTranscribing && <span className="mr-auto text-xs text-slate-400">Transcribing...</span>}
      {analysis.isLoading && <Button variant="ghost" size="sm" onClick={analysis.cancel}>Cancel</Button>}
      <Button onClick={analysis.start} variant="secondary" disabled={analysis.isLoading || !hasNotes}>
        <Icons.Sparkles className={twMerge('mr-2 h-4 w-4', analysis.isLoading && 'animate-ember text-amber-300')} />
        Process into Log
      </Button>
    </div>
  );
}

function RecapDrafting({ recap }: { recap: SessionLogDrafts['recap'] }) {
  if (!recap.isLoading) return null;
  return (
    <div className="flex items-center justify-between gap-2" role="status">
      <span className="flex items-center gap-1.5 text-xs text-slate-400">
        <Icons.Sparkles className="h-3.5 w-3.5 animate-ember text-amber-300" aria-hidden="true" />
        Drafting GM recap…
      </span>
      <Button variant="ghost" size="sm" onClick={recap.cancel}>Cancel</Button>
    </div>
  );
}

export const SessionLogEditor: React.FC<SessionLogEditorProps> = ({ log, campaign, onUpdate, onDelete, isMockMode, onGoLive, onNavigate }) => {
  const [formData, setFormData] = useState(log);
  // Latest rendered formData, for async handlers that must merge against
  // current state without doing side effects inside a setState updater
  // (updaters run during render and StrictMode double-invokes them).
  const formDataRef = useRef(formData);
  formDataRef.current = formData;
  const [activeTab, setActiveTab] = useState<'structured' | 'scratchpad' | 'prep-sheet'>('structured');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newNoteTags, setNewNoteTags] = useState<string[]>([]);
  const [hasCopiedPrepSheet, setHasCopiedPrepSheet] = useState(false);
  // The "Copied!" reset (2 s): one at a time, and gone with the editor, so nothing
  // updates it after it unmounts.
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (copiedTimerRef.current !== null) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    };
  }, []);
  // "Make this canon" (Monte Cook's improv-canon-capture posture): tracks
  // which structured note (if any) currently has its inline picker open.
  const [canonNoteId, setCanonNoteId] = useState<string | null>(null);
  const { confirm } = useConfirmDialog();
  const { addToast } = useToast();

  // Prep Notes "Generate" — abortable, and cancelled on a log switch so a
  // late draft can never land in the next log's notes.
  const prepNotesRequest = useAiRequest<string>();
  const cancelPrepNotes = prepNotesRequest.cancel;

  // The title is a heading-sized field that wraps instead of clipping: a
  // one-line textarea that grows to fit (Enter commits instead of breaking).
  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  const fitTitle = () => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fitTitle, [formData.title]);
  useEffect(() => {
    window.addEventListener('resize', fitTitle);
    return () => window.removeEventListener('resize', fitTitle);
  }, []);

  // Live API State
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');

  // Ref for the active audio transcription session returned by the service module.
  const audioSessionRef = useRef<AudioTranscriptionSession | null>(null);

  // What the running Scribe has heard and not yet filed, with the log and document it is
  // recording for. `keepTranscript` files it into that log from Stop, a log switch,
  // leaving the editor, a dropped connection and the tab going hidden.
  const scribeRef = useRef<ScribeTake | null>(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const shownLogIdRef = useRef(log.id);
  shownLogIdRef.current = log.id;

  /**
   * Files what `scribe` heard into its log's Scratchpad (`runningNotes`), in the document it
   * was recorded in. When that log is shown, the editor's copy is the newest (the GM may be
   * typing in the Scratchpad, not yet blurred, when the connection drops or a late word comes),
   * so the transcript goes after it; otherwise after the notes as the store holds them.
   */
  const keepTranscript = (scribe: ScribeTake | null) => {
    if (!scribe) return;
    const heard = scribe.text;
    scribe.text = '';
    if (scribeRef.current === scribe) setLiveTranscript('');
    if (!heard.trim()) return;
    const shown = !unmountedRef.current && scribe.logId === shownLogIdRef.current;
    const next = campaignService.inDocument(scribe.docId, () => {
      const stored = campaignService.getActiveCampaign()?.sessionLogs.find(l => l.id === scribe.logId);
      const before = shown ? formDataRef.current.runningNotes : (stored?.runningNotes ?? '');
      const notes = (before ? before + '\n\n' : '') + `[AI Scribe]: ${heard}`;
      onUpdateRef.current(scribe.logId, { runningNotes: notes });
      return notes;
    });
    if (shown) setFormData(prev => ({ ...prev, runningNotes: next }));
  };

  // The tab going hidden (it may never come back) files what was heard so far; the Scribe
  // keeps listening. A Scratchpad being typed in commits first (its blur), so the transcript
  // goes after the GM's own words whichever hide handler, this one or the store's, runs first;
  // the flush then writes both out.
  const scratchpadRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const onHide = () => {
      if (!scribeRef.current) return;
      if (document.activeElement === scratchpadRef.current) scratchpadRef.current?.blur();
      keepTranscript(scribeRef.current);
      campaignService.flushPendingSave();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onHide);
    };
    // keepTranscript reads only refs, the store and state setters.
  }, []);

  // Transcript file import state
  const [isImportingTranscript, setIsImportingTranscript] = useState(false);
  const transcriptFileInputRef = useRef<HTMLInputElement | null>(null);

  // Live transcript preview — auto-scrolls to the newest text as it streams in,
  // since the preview box is height-capped and has no auto-scroll otherwise.
  const transcriptPreviewRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = transcriptPreviewRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [liveTranscript]);

  const activePlots = campaign.plots.filter(p => p.status === 'active');

  // --- Prep Sheet (R3 — lazy-dm-lens.md) ---
  // A read-only, one-page compile of this session's prep. Assembled from the
  // committed `log` (not the live `formData`) — the same pattern
  // `PrepDocumentView` uses for the adventure-level precedent. Only offered
  // for a session that hasn't been run yet; a completed session's prep is
  // spent, so the tab (and any open sheet) falls back automatically.
  const showPrepSheetTab = formData.status === 'planned' || formData.status === 'active';
  const effectiveTab = activeTab === 'prep-sheet' && !showPrepSheetTab ? 'structured' : activeTab;
  const prepSheetMarkdown = useMemo(
    () => generateSessionPrepSheetMarkdown(log, campaign),
    [log, campaign],
  );

  const handleCopyPrepSheet = () => {
    // In a non-secure context `navigator.clipboard` is undefined entirely, so
    // calling `.writeText` would throw synchronously before any .then/.catch
    // runs — guard first (the PrepDocumentView precedent, finding #107).
    if (!navigator.clipboard?.writeText) {
      addToast('Could not copy to clipboard', 'error');
      return;
    }
    navigator.clipboard.writeText(prepSheetMarkdown).then(() => {
      if (unmountedRef.current) return;
      setHasCopiedPrepSheet(true);
      if (copiedTimerRef.current !== null) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        copiedTimerRef.current = null;
        setHasCopiedPrepSheet(false);
      }, 2000);
    }).catch(err => {
      console.error('Failed to copy prep sheet to clipboard', err);
      addToast('Could not copy to clipboard', 'error');
    });
  };

  const handleDownloadPrepSheet = () => {
    exportSessionPrepSheet(log, campaign);
  };

  // Tracks the last `log` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevLogRef = useRef(log);

  useEffect(() => {
    const prevLog = prevLogRef.current;
    if (prevLog !== log) {
      setFormData(prev => reconcileEntityFormData(prev, prevLog, log));
    }
    prevLogRef.current = log;
  }, [log]);

  // Per-entity state reset on log switch. This editor is not remounted when
  // the GM navigates between two logs (ViewRouter renders it with no key), so
  // without this the draft note, tab, and any running AI Scribe session
  // survive the switch — a half-typed entry would be filed against the wrong
  // session, and the mic would stay hot while its Stop button (gated on the
  // active log) is no longer rendered. Tears the scribe down exactly like the
  // unmount cleanup below. A no-op on first mount.
  useEffect(() => {
    setActiveTab('structured');
    setNewNoteContent('');
    setNewNoteTags([]);
    setCanonNoteId(null);
    cancelPrepNotes();
    // What the Scribe heard goes into the log it was recording, not lost with the switch.
    const scribe = scribeRef.current;
    scribeRef.current = null;
    keepTranscript(scribe);
    if (audioSessionRef.current) {
      audioSessionRef.current.stop().catch(e => {
        console.error('Error stopping audio session on log switch', e);
      });
      audioSessionRef.current = null;
    }
    setIsLiveConnected(false);
    setLiveTranscript('');
  }, [log.id, cancelPrepNotes]);

  // Clean up the audio transcription session on unmount, filing what it heard first.
  useEffect(() => {
    return () => {
      const scribe = scribeRef.current;
      scribeRef.current = null;
      keepTranscript(scribe);
      if (audioSessionRef.current) {
        audioSessionRef.current.stop().catch(e => {
          console.error('Error stopping audio session on unmount', e);
        });
      }
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };
  
  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (formData[e.target.name as keyof SessionLog] !== log[e.target.name as keyof SessionLog]) {
        onUpdate(log.id, { [e.target.name]: e.target.value });
    }
  };

  const handleSceneToggle = (sceneId: string) => {
      const current = formData.plannedSceneIds || [];
      const updated = current.includes(sceneId) 
        ? current.filter(id => id !== sceneId)
        : [...current, sceneId];
      setFormData(prev => ({...prev, plannedSceneIds: updated}));
      onUpdate(log.id, { plannedSceneIds: updated });
  }

  const handlePlotToggle = (plotId: string) => {
      const current = formData.relatedPlotIds || [];
      const updated = current.includes(plotId)
        ? current.filter(id => id !== plotId)
        : [...current, plotId];
      setFormData(prev => ({...prev, relatedPlotIds: updated}));
      onUpdate(log.id, { relatedPlotIds: updated });
  }

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Session Log', `Are you sure you want to delete the log "${log.title}"? This action cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(log.id);
    }
  }

  // Start stays in the editor, but shares the Runner's campaign lifecycle.
  // Check the current document again when clicked: props may lag another writer.
  const anotherSessionIsLive = campaign.sessionLogs.some(s => s.status === 'active' && s.id !== log.id);

  const handleStartSession = () => {
      if (anotherSessionIsLive) return;
      campaignService.inDocument(campaign.id, () => {
          const current = campaignService.getActiveCampaign();
          const target = current?.sessionLogs.find(s => s.id === log.id);
          if (target?.status !== 'planned' || current?.sessionLogs.some(s => s.status === 'active' && s.id !== log.id)) return;
          campaignService.goLive(log.id);
      });
  }

  const handleEndSession = async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const docId = campaign.id;
      const logId = log.id;

      // Ensure we stop recording if active before closing
      if (isLiveConnected) {
          await handleToggleLive();
      }

      const confirmed = await confirm('End Session', 'Are you sure you want to end the session? This will move it to the archive.', { variant: 'danger', confirmLabel: 'End Session' });
      if (confirmed) {
          campaignService.inDocument(docId, () => {
              const current = campaignService.getActiveCampaign();
              const target = current?.sessionLogs.find(s => s.id === logId);
              // A late confirmation belongs only to the session the GM chose.
              if (current?.activeSessionId !== logId || target?.status !== 'active') return;
              campaignService.endSession();
          });
      }
  }

  /**
   * Drafts prep notes from what this session already knows — its adventure,
   * planned scenes and plot arcs, plus the GM's own notes — and appends the
   * draft below whatever is already written (a strong-start block, which must
   * stay first, is never touched). Mock mode is routed by the facade.
   */
  const handleAiGeneratePrepNotes = async () => {
      const snapshot = formDataRef.current;
      const logId = log.id;
      const adventure = campaign.adventures.find(a => a.id === snapshot.adventureId);
      const plannedScenes = (snapshot.plannedSceneIds || [])
          .map(id => resolveSceneById(campaign, id)?.scene)
          .filter((scene): scene is Scene => !!scene);
      const plots = (snapshot.relatedPlotIds || [])
          .map(id => campaign.plots.find(p => p.id === id))
          .filter((plot): plot is NonNullable<typeof plot> => !!plot);
      const existingNotes = (snapshot.prepNotes || '').trim();

      const prompt = [
          `Draft concise prep notes for the GM's upcoming session "${snapshot.title || 'Untitled session'}".`,
          'Use short bullet points under a few plain headings: key plot points to hit, NPC motivations and voices, monster or opposition tactics, and secrets or clues that could be revealed. Keep it practical — something to glance at mid-game.',
          adventure
              ? `Adventure: ${adventure.title}${adventure.hook ? ` — ${adventure.hook}` : ''}`
              : 'This is a freeform session with no adventure linked.',
          plannedScenes.length > 0 ? `Planned scenes: ${plannedScenes.map(sc => sc.title).join('; ')}` : '',
          plots.length > 0 ? `Plot arcs in play: ${plots.map(p => p.title).join('; ')}` : '',
          existingNotes ? `The GM's notes so far (build on them; don't repeat them):\n${existingNotes}` : '',
      ].filter(Boolean).join('\n\n');
      const campaignContext = buildCampaignContext({
          variant: 'generation',
          campaign,
          activeSessionId: snapshot.status === 'active' ? logId : undefined,
      });

    const outcome = await prepNotesRequest.run(signal => generateEnhancedText(prompt, campaignContext, isMockMode, signal));
      if (outcome.status === 'cancelled') return;
      if (outcome.status === 'error') {
          console.error('Prep notes generation failed', outcome.error);
          addToast('Failed to draft prep notes. See console.', 'error');
          return;
      }
      const drafted = outcome.data.trim();
      if (!drafted) return;
      const current = formDataRef.current.prepNotes || '';
      const next = current.trim() ? `${current.replace(/\s+$/, '')}\n\n${drafted}` : drafted;
      setFormData(prev => ({ ...prev, prepNotes: next }));
      onUpdate(logId, { prepNotes: next });
  };

  // --- Live API Integration ---
  const handleToggleLive = async () => {
    if (isLiveConnected) {
      // Stop the session — the service module owns teardown of mic + audio context.
      const scribe = scribeRef.current;
      if (audioSessionRef.current) {
        await audioSessionRef.current.stop();
        audioSessionRef.current = null;
      }
      setIsLiveConnected(false);

      // File what it heard (words that came in while it stopped included) into running notes.
      if (scribeRef.current === scribe) scribeRef.current = null;
      keepTranscript(scribe);
      setLiveTranscript('');
      return;
    }

    // Start a new session via the service module. Its words belong to this log in this
    // document, whatever is open when they arrive.
    const scribe: ScribeTake = { docId: campaign.id, logId: log.id, text: '' };
    scribeRef.current = scribe;
    try {
      const session = await startAudioTranscription({
        gcpApiKey: campaign.gcpApiKey ?? '',
        isMockMode,
        onTranscript: (text) => {
          scribe.text += text;
          if (scribeRef.current === scribe) setLiveTranscript(scribe.text);
          else keepTranscript(scribe); // a late word, after the Scribe was let go
        },
        onConnected: () => setIsLiveConnected(true),
        onDisconnected: () => {
          // A session let go earlier must not mark a newer one as disconnected.
          if (scribeRef.current === scribe) setIsLiveConnected(false);
          keepTranscript(scribe);
        },
        onError: (err) => console.error('Gemini Live Error', err),
      });
      audioSessionRef.current = session;
    } catch (err) {
      console.error('Failed to start Live session', err);
      if (scribeRef.current === scribe) scribeRef.current = null;
      setIsLiveConnected(false);
      addToast(
        err instanceof Error && err.name === 'MicrophoneUnavailableError'
          ? 'AI Scribe needs the microphone, which the browser allows only on this computer or over https.'
          : 'Could not connect to AI service. Please check your GCP API key in Campaign Settings and try again.',
        'error',
      );
    }
  };

  // --- Transcript File Import ---
  const parseVtt = (content: string): string => {
    const lines = content.split('\n');
    const textLines: string[] = [];
    // VTT lines that are timestamps look like "00:00:01.000 --> 00:00:04.000"
    const timestampRe = /^\d{2}:\d{2}[\d:.]+\s+-->\s+\d{2}:\d{2}/;
    let skipNext = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === 'WEBVTT' || trimmed === '') {
        continue;
      }
      // Skip cue identifier lines (pure numeric or alphanumeric id before a timestamp block)
      if (timestampRe.test(trimmed)) {
        skipNext = false; // The next line(s) are cue text
        continue;
      }
      // Skip NOTE / STYLE / REGION blocks
      if (/^(NOTE|STYLE|REGION)\b/.test(trimmed)) {
        skipNext = true;
        continue;
      }
      if (skipNext) continue;
      textLines.push(trimmed);
    }
    return textLines.join(' ').trim();
  };

  const handleTranscriptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset the input so the same file can be re-imported if needed.
    e.target.value = '';

    setIsImportingTranscript(true);
    try {
      let text = '';

      if (file.name.endsWith('.docx')) {
        setIsImportingTranscript(false);
        addToast('DOCX files are not yet supported. Please export as .txt or .md and try again.', 'error');
        return;
      } else if (file.name.endsWith('.vtt')) {
        const raw = await file.text();
        text = parseVtt(raw);
      } else {
        // .txt
        text = await file.text();
      }

      if (!text.trim()) return;

      const prefix = formData.runningNotes ? formData.runningNotes + '\n\n' : '';
      const newNotes = prefix + `[Imported transcript — ${file.name}]:\n${text}`;
      setFormData(prev => ({ ...prev, runningNotes: newNotes }));
      onUpdate(log.id, { runningNotes: newNotes });
      // Switch to scratchpad so the user sees the imported content immediately.
      setActiveTab('scratchpad');
    } catch (err) {
      console.error('Transcript import failed', err);
      addToast('Failed to read the transcript file. See console for details.', 'error');
    } finally {
      setIsImportingTranscript(false);
    }
  };


  // --- Structured Note Handlers ---
  const handleAddNote = () => {
      if (!newNoteContent.trim()) return;
      const newEntry: SessionLogEntry = {
          id: newId(),
          timestamp: new Date().toISOString(),
          content: newNoteContent,
          taggedEntityIds: newNoteTags,
          // The GM's own note. Stamped 'manual' so the Session Runner's running
          // log (which offers "Make this canon" only on type 'manual') treats it
          // as one too; this editor still treats older untyped notes as manual.
          type: 'manual',
      };
      const updatedNotes = [...(formData.structuredNotes || []), newEntry];
      setFormData(prev => ({...prev, structuredNotes: updatedNotes}));
      onUpdate(log.id, { structuredNotes: updatedNotes });
      setNewNoteContent('');
      setNewNoteTags([]);
  };

  const toggleNoteTag = (entityId: string) => {
      setNewNoteTags(prev => prev.includes(entityId) ? prev.filter(id => id !== entityId) : [...prev, entityId]);
  }

  const removeNote = (noteId: string) => {
      const updatedNotes = (formData.structuredNotes || []).filter(n => n.id !== noteId);
      setFormData(prev => ({...prev, structuredNotes: updatedNotes}));
      onUpdate(log.id, { structuredNotes: updatedNotes });
      setCanonNoteId(prev => (prev === noteId ? null : prev));
  }

  /**
   * Monte Cook's "improv canon capture" — the post-hoc twin of RunningLog's
   * live "Make this canon": promotes a structured note into a real
   * NPC/Location/Item/Note when reviewing a session afterwards. No scene
   * linking and no Stage placement here (both are live-session-only
   * concepts), matching QuickNpcGenerator's own auto-log convention for the
   * write itself.
   */
  const handleMakeCanon = (noteContent: string, kind: CanonEntityKind, name: string) => {
      const trimmedName = name.trim();
      if (!trimmedName) return;

      // Promotion notes are AUTO entries (`npc-created` / `entity-created`),
      // never `manual` — a manual note is offered "Make this canon" again,
      // and a promotion record must not be re-promotable.
      let promotionType: SessionLogEntryType = 'entity-created';
      let promotionContent: string;
      if (kind === 'npc') {
          campaignService.createNpc({ ...buildCanonDraft('npc', noteContent), name: trimmedName });
          promotionType = 'npc-created';
          promotionContent = `NPC created: ${trimmedName}`;
      } else if (kind === 'location') {
          campaignService.createLocation({ ...buildCanonDraft('location', noteContent), name: trimmedName });
          promotionContent = `Location created: ${trimmedName}`;
      } else if (kind === 'item') {
          campaignService.createItem({ ...buildCanonDraft('item', noteContent), name: trimmedName });
          promotionContent = `Item created: ${trimmedName}`;
      } else {
          campaignService.createNote({ ...buildCanonDraft('note', noteContent), title: trimmedName });
          promotionContent = `Note created: ${trimmedName}`;
      }

      // The promotion is recorded in THIS log — the one being reviewed — through
      // the editor's own update path, exactly like a note edit or delete.
      // `campaignService.addAutoEvent` would target whichever session is live
      // right now, which for a past session is either nothing or the wrong log.
      const promotionEntry: SessionLogEntry = {
          id: newId(),
          timestamp: new Date().toISOString(),
          content: promotionContent,
          taggedEntityIds: [],
          type: promotionType,
          isImportant: false,
      };
      const notesWithPromotion = [...(formData.structuredNotes || []), promotionEntry];
      setFormData(prev => ({ ...prev, structuredNotes: notesWithPromotion }));
      onUpdate(log.id, { structuredNotes: notesWithPromotion });

      addToast(`${trimmedName} added to the world`, 'success');
      setCanonNoteId(null);
  }

  // --- Derived Data ---
  const activeAdventure = campaign.adventures.find(a => a.id === formData.adventureId);
  const possibleTags = [
      ...campaign.npcs.map(n => ({ id: n.id, name: n.name, type: 'NPC' })),
      ...campaign.locations.map(l => ({ id: l.id, name: l.name, type: 'Location' })),
      ...campaign.factions.map(f => ({ id: f.id, name: f.name, type: 'Faction' })),
      ...campaign.items.map(i => ({ id: i.id, name: i.name, type: 'Item' }))
  ];

  // Discovery entries name their lead; an individual learning also names its exact campaign PC.
  const getEntityName = (id: string) =>
      possibleTags.find(t => t.id === id)?.name || campaign.secrets?.find(s => s.id === id)?.title
      || campaign.playerCharacters?.find(pc => pc.id === id)?.characterSocial?.characterName || 'Unknown Entity';

  const drafts = useSessionLogDrafts({
    campaign, log, isMockMode, onUpdate, tags: possibleTags, formDataRef, shownLogIdRef, setFormData,
    onEntriesAdded: () => setActiveTab('structured'),
  });

  const plannedSceneCount = formData.plannedSceneIds?.length || 0;
  const relatedPlotCount = formData.relatedPlotIds?.length || 0;
  // The "Outside a session" log reads in words, never its raw status.
  const statusLabel = formData.status === 'active'
    ? 'Session Active'
    : formData.status === 'outside-session' ? OUTSIDE_SESSION_TITLE : formData.status;
  const statusChipClasses =
    formData.status === 'active'
      ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30'
      : formData.status === 'planned'
        ? 'bg-rose-400/10 text-rose-200 ring-rose-400/25'
        : 'bg-white/[0.06] text-slate-400 ring-white/10';

  /** One pre-flight check: gold when done, quiet when not — never green/amber traffic lights. */
  const preflightItem = (done: boolean, label: string) => (
    <span className={twMerge('inline-flex items-center gap-1.5 text-xs', done ? 'text-amber-200' : 'text-slate-400')}>
      {done
        ? <Icons.CheckCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
        : <span className="h-3 w-3 rounded-full border border-slate-500" aria-hidden="true" />}
      {label}
    </span>
  );

  const tabButtonClasses = (isActive: boolean) =>
    twMerge(
      'inline-flex min-h-9 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors',
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70',
      isActive ? 'bg-white/[0.08] text-slate-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
    );

  /** Per-note actions: visible on a phone and on keyboard focus, revealed by hover from md up. */
  const noteActionClasses =
    'inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-[opacity,color,background-color] ' +
    'hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 md:h-8 md:w-8 ' +
    'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:group-focus-within:opacity-100';

  return (
    // Phone / tablet: one scrolling page with the columns stacked. From lg: a
    // fixed header over two independently scrolling columns.
    <div className="custom-scrollbar h-full overflow-y-auto p-4 animate-fade-in sm:p-6 md:p-8 lg:flex lg:flex-col lg:overflow-hidden">

      {/* Header */}
      <header className="mb-6 flex flex-shrink-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
        <div className="min-w-0 flex-1">
          <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300/90">
            <span className="flex items-center gap-2">
              <Icons.SessionLog className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
              Session
            </span>
            <span className={twMerge('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] tracking-[0.14em] ring-1 ring-inset', statusChipClasses)}>
              {formData.status === 'active' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" aria-hidden="true" />}
              {statusLabel}
            </span>
          </p>
          <textarea
            ref={titleRef}
            name="title"
            rows={1}
            value={formData.title}
            onChange={handleChange}
            onBlur={handleBlur}
            onKeyDown={e => {
              // A title is one line: Enter commits instead of breaking it.
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            aria-label="Session title"
            placeholder="Untitled session"
            className="-mx-1.5 block w-full resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 font-display text-[2rem] font-semibold leading-tight text-slate-50 placeholder:text-slate-500 transition-[border-color,box-shadow] duration-150 hover:border-white/10 focus:border-amber-400/50 focus:outline-none focus:ring-4 focus:ring-amber-400/10 md:text-[2.4rem]"
          />
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="inline-flex items-center gap-1.5 text-sm text-slate-400">
              <Icons.Calendar className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <span className="sr-only">Session date</span>
              <input
                type="date"
                name="sessionDate"
                value={toDateInputValue(formData.sessionDate)}
                onChange={(e) => {
                    const val = e.target.value;
                    // <input type="date"> can be cleared by the user, which fires
                    // onChange with ''. Ignore invalid/empty values instead of
                    // persisting a sessionDate that later throws on render — but
                    // still force a state update (a no-op spread) so React
                    // re-renders and pushes the retained sessionDate back into
                    // this controlled input. Without it, the DOM value stays at
                    // '' (the browser already cleared it) even though formData
                    // and the store still hold the real date, until some
                    // unrelated re-render happens to resync it.
                    if (!val || Number.isNaN(new Date(val).getTime())) {
                        setFormData(prev => ({ ...prev }));
                        return;
                    }
                    setFormData(prev => ({...prev, sessionDate: val}));
                    onUpdate(log.id, { sessionDate: val });
                }}
                className="rounded-md bg-transparent px-1 py-0.5 tabular-nums text-slate-300 outline-none transition-colors [color-scheme:dark] hover:text-slate-100 focus-visible:ring-2 focus-visible:ring-amber-400/70"
              />
            </label>
            {formData.status === 'planned' && (
              // Pre-flight: purely informational, never a blocker.
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" aria-label="Pre-flight checklist">
                {preflightItem(!!formData.adventureId, formData.adventureId ? 'Adventure' : 'No adventure linked')}
                {preflightItem(plannedSceneCount > 0, `Scenes (${plannedSceneCount})`)}
                {preflightItem(relatedPlotCount > 0, 'Plots')}
              </div>
            )}
          </div>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 lg:flex-shrink-0 lg:justify-end">
            {formData.status === 'active' && (
                <>
                    {/* AI Scribe button — shown when a GCP API key is configured, or in
                        mock mode (the mock transcription needs no key, so gating it on the
                        key made the mock branch unreachable from the UI — roadmap X3). */}
                    {(campaign.gcpApiKey || isMockMode) ? (
                        <Button
                            onClick={handleToggleLive}
                            size="sm"
                            variant={isLiveConnected ? 'danger' : 'secondary'}
                            className="min-h-10 md:min-h-0"
                        >
                            {isLiveConnected ? (
                                <><span className="mr-2 h-2 w-2 animate-pulse rounded-full bg-red-400" aria-hidden="true" /> Stop Scribe</>
                            ) : (
                                <><Icons.Mic className="mr-2 h-4 w-4" /> Enable AI Scribe</>
                            )}
                        </Button>
                    ) : (
                        <span className="text-xs italic text-slate-400" title="Add a GCP API key in Campaign Settings to enable real-time transcription">
                            AI Scribe (key required)
                        </span>
                    )}

                    {/* Transcript file import */}
                    <input
                        ref={transcriptFileInputRef}
                        type="file"
                        accept=".txt,.vtt"
                        className="hidden"
                        onChange={handleTranscriptFileChange}
                    />
                    <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => transcriptFileInputRef.current?.click()}
                        disabled={isImportingTranscript}
                        className="min-h-10 min-w-10 md:min-h-0"
                        title="Import transcript (.txt, .vtt, .docx)"
                        aria-label="Import transcript"
                    >
                        {isImportingTranscript ? (
                            <Icons.Loader className="h-4 w-4 animate-spin" />
                        ) : (
                            <Icons.FileUp className="h-4 w-4" />
                        )}
                    </Button>
                </>
            )}

            {formData.status === 'planned' && (
                <>
                    {/* One gilded action: the next step. With a Session Runner to
                        go to, that is Run as human DM; Start Session stays a quiet door. */}
                    <Button
                        onClick={handleStartSession}
                        disabled={anotherSessionIsLive}
                        title={anotherSessionIsLive ? 'A session is already live' : undefined}
                        variant={onGoLive ? 'secondary' : 'primary'}
                    >
                        <Icons.Play className="mr-2 h-4 w-4" /> Start Session
                    </Button>
                    {onGoLive && (
                        <Button onClick={() => onGoLive(log.id)} className="shadow-glow">
                            <Icons.Live className="mr-2 h-4 w-4" /> Run as human DM
                        </Button>
                    )}
                </>
            )}
            {formData.status === 'active' && onGoLive && (
                <Button onClick={() => onGoLive(log.id)} className="shadow-glow">
                    <Icons.Live className="mr-2 h-4 w-4" /> Session Runner
                </Button>
            )}
            {formData.status === 'active' && (
                <Button
                    type="button"
                    variant="danger"
                    onClick={handleEndSession}
                    className="relative z-10"
                >
                    <Icons.CheckCircle className="mr-2 h-4 w-4" /> End Session
                </Button>
            )}
            <Button
                variant="ghost"
                onClick={handleDelete}
                className="min-h-10 min-w-10 px-2.5 text-slate-400 hover:bg-red-500/10 hover:text-red-300 md:min-h-0"
                aria-label="Delete session log"
                title="Delete session log"
            >
                <Icons.Trash className="h-4 w-4" />
            </Button>
        </div>
      </header>

      <div className="flex flex-col gap-6 lg:min-h-0 lg:flex-1 lg:flex-row">

          {/* LEFT COLUMN: Planning & Prep */}
          <div className="custom-scrollbar flex flex-col gap-6 lg:w-[34%] lg:min-w-[18rem] lg:flex-shrink-0 lg:overflow-y-auto lg:pr-2">

                {/* Adventure & Scene Selection */}
                <section className="rounded-2xl border border-white/[0.06] bg-slate-900/55 p-4">
                    <label htmlFor={`session-adventure-${log.id}`} className={FIELD_LABEL_CLASSES}>Target Adventure</label>
                    <select
                        id={`session-adventure-${log.id}`}
                        name="adventureId"
                        value={formData.adventureId || ''}
                        onChange={(e) => {
                            setFormData(prev => ({...prev, adventureId: e.target.value}));
                            onUpdate(log.id, { adventureId: e.target.value });
                        }}
                        className={`${inputBaseClasses} mb-2 w-full px-3 py-2 text-sm`}
                    >
                        <option value="">-- Independent Session --</option>
                        {campaign.adventures.map(adv => (
                            <option key={adv.id} value={adv.id}>{adv.title}</option>
                        ))}
                    </select>
                    {formData.adventureId && onNavigate && (
                        <div className="mb-4 mt-1">
                            <EntityLink
                                entityType="adventure"
                                entityId={formData.adventureId}
                                label={campaign.adventures.find(a => a.id === formData.adventureId)?.title}
                                onNavigate={onNavigate}
                            />
                        </div>
                    )}

                    {activeAdventure && (
                        <div className="mt-3">
                            <p className={FIELD_LABEL_CLASSES}>Planned Scenes</p>
                            <div className="surface-inset custom-scrollbar max-h-48 space-y-0.5 overflow-y-auto rounded-xl p-1.5">
                                {activeAdventure.scenes.map(scene => {
                                    const isPlanned = !!formData.plannedSceneIds?.includes(scene.id);
                                    return (
                                        <label key={scene.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/[0.04]">
                                            <input
                                                type="checkbox"
                                                checked={isPlanned}
                                                onChange={() => handleSceneToggle(scene.id)}
                                                className="h-4 w-4 flex-shrink-0"
                                            />
                                            <SceneIcon type={scene.type} className="mr-0 h-4 w-4 flex-shrink-0 text-blue-300" />
                                            <span className={twMerge('min-w-0 truncate text-sm', isPlanned ? 'font-medium text-slate-100' : 'text-slate-400')}>
                                                {scene.title}
                                            </span>
                                        </label>
                                    );
                                })}
                                {activeAdventure.scenes.length === 0 && (
                                    <p className="p-2 text-xs italic text-slate-400">This adventure has no scenes yet.</p>
                                )}
                            </div>
                        </div>
                    )}
                </section>

                {/* Plot Arc Integration */}
                <section className="rounded-2xl border border-white/[0.06] bg-slate-900/55 p-4">
                    <p className={FIELD_LABEL_CLASSES}>Active Plot Arcs</p>
                    {/* EntityLink chips for checked plots */}
                    {(formData.relatedPlotIds || []).length > 0 && onNavigate && (
                        <div className="mb-2 flex flex-wrap gap-2">
                            {(formData.relatedPlotIds || []).map(plotId => {
                                const p = campaign.plots.find(pl => pl.id === plotId);
                                return p ? (
                                    <EntityLink
                                        key={plotId}
                                        entityType="plot"
                                        entityId={plotId}
                                        label={p.title}
                                        onNavigate={onNavigate!}
                                    />
                                ) : null;
                            })}
                        </div>
                    )}
                    <div className="surface-inset custom-scrollbar max-h-48 space-y-0.5 overflow-y-auto rounded-xl p-1.5">
                        {activePlots.length > 0 ? activePlots.map(plot => {
                            const isRelated = !!formData.relatedPlotIds?.includes(plot.id);
                            return (
                                <label key={plot.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/[0.04]">
                                    <input
                                        type="checkbox"
                                        checked={isRelated}
                                        onChange={() => handlePlotToggle(plot.id)}
                                        className="h-4 w-4 flex-shrink-0"
                                    />
                                    <Icons.Plot className="h-4 w-4 flex-shrink-0 text-yellow-300" aria-hidden="true" />
                                    <span className={twMerge('min-w-0 truncate text-sm', isRelated ? 'font-medium text-slate-100' : 'text-slate-400')}>
                                        {plot.title}
                                    </span>
                                </label>
                            );
                        }) : <p className="p-2 text-xs italic text-slate-400">No active plots yet — start one from Plots & Arcs.</p>}
                    </div>
                </section>

                {/* Prep Notes */}
                <section className="flex flex-col rounded-2xl border border-white/[0.06] bg-slate-900/55 p-4 lg:flex-grow">
                    <AiTextarea
                        label="Prep Notes (DM Eyes Only)"
                        name="prepNotes"
                        value={formData.prepNotes}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className="min-h-[200px] flex-grow"
                        placeholder="Key plot points, NPC motivations, monster tactics, secrets to reveal..."
                        onAiGenerate={handleAiGeneratePrepNotes}
                        isGenerating={prepNotesRequest.isLoading}
                    />
                    {prepNotesRequest.isLoading && (
                        <div className="mt-2 flex items-center justify-between gap-2" role="status">
                            <span className="flex items-center gap-1.5 text-xs text-slate-400">
                                <Icons.Sparkles className="h-3.5 w-3.5 animate-ember text-amber-300" aria-hidden="true" />
                                Drafting prep notes…
                            </span>
                            <Button variant="ghost" size="sm" onClick={cancelPrepNotes}>Cancel</Button>
                        </div>
                    )}
                </section>
          </div>

          {/* RIGHT COLUMN: Execution & History */}
          <div className="custom-scrollbar flex min-w-0 flex-col gap-6 lg:flex-1 lg:overflow-y-auto lg:pr-2">

              {/* Notes Tabs — a fixed-height panel that never shrinks; its lists scroll inside it */}
              <section
                  className={twMerge(
                      'flex h-[34rem] flex-shrink-0 flex-col rounded-2xl border p-4 transition-colors',
                      formData.status === 'active' ? 'border-amber-300/25 bg-amber-400/[0.04]' : 'border-white/[0.06] bg-slate-900/55'
                  )}
              >
                  <div className="mb-4 flex flex-shrink-0 flex-wrap items-center justify-between gap-2">
                      <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-white/[0.07] bg-slate-950/50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          <button
                            type="button"
                            onClick={() => setActiveTab('structured')}
                            aria-pressed={effectiveTab === 'structured'}
                            className={tabButtonClasses(effectiveTab === 'structured')}
                          >
                              Log Entries
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('scratchpad')}
                            aria-pressed={effectiveTab === 'scratchpad'}
                            className={tabButtonClasses(effectiveTab === 'scratchpad')}
                          >
                              Scratchpad
                          </button>
                          {showPrepSheetTab && (
                              <button
                                type="button"
                                onClick={() => setActiveTab('prep-sheet')}
                                aria-pressed={effectiveTab === 'prep-sheet'}
                                className={tabButtonClasses(effectiveTab === 'prep-sheet')}
                              >
                                  Prep Sheet
                              </button>
                          )}
                      </div>
                      {isLiveConnected && (
                          <span className="flex items-center gap-1.5 text-xs text-red-300" role="status">
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" aria-hidden="true" />
                              AI Listening...
                          </span>
                      )}
                  </div>

                  {effectiveTab === 'prep-sheet' ? (
                      <div className="flex min-h-0 flex-1 flex-col">
                          <div className="mb-3 flex flex-shrink-0 flex-wrap items-center justify-between gap-2">
                              <p className="text-xs text-slate-400">
                                  One page for tonight's table — read it, copy it, or print it.
                              </p>
                              <div className="flex flex-shrink-0 gap-2">
                                  <Button onClick={handleCopyPrepSheet} variant="secondary" size="sm">
                                      {hasCopiedPrepSheet ? <Icons.Check className="mr-1.5 h-4 w-4 text-emerald-300" /> : <Icons.Clipboard className="mr-1.5 h-4 w-4" />}
                                      {hasCopiedPrepSheet ? 'Copied!' : 'Copy'}
                                  </Button>
                                  <Button onClick={handleDownloadPrepSheet} variant="secondary" size="sm">
                                      <Icons.FileDown className="mr-1.5 h-4 w-4" /> Download
                                  </Button>
                              </div>
                          </div>
                          <pre className="surface-inset custom-scrollbar min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-xl p-4 font-serif text-[15px] leading-relaxed text-slate-200">
                              {prepSheetMarkdown}
                          </pre>
                      </div>
                  ) : effectiveTab === 'scratchpad' ? (
                      <div className="flex min-h-0 flex-1 flex-col">
                        <textarea
                            ref={scratchpadRef}
                            name="runningNotes"
                            value={formData.runningNotes}
                            onChange={handleChange}
                            onBlur={handleBlur}
                            aria-label="Scratchpad"
                            className={twMerge(textareaBaseClasses, 'min-h-0 w-full flex-1 px-3 py-2 font-mono text-sm leading-relaxed')}
                            placeholder="Freeform text area for quick, unstructured notes..."
                        />
                        {liveTranscript && (
                            <div
                                ref={transcriptPreviewRef}
                                className="custom-scrollbar mt-2 max-h-24 flex-shrink-0 overflow-y-auto rounded-lg border border-white/[0.07] bg-slate-950/60 px-3 py-2 text-xs text-slate-400"
                            >
                                <span className="font-semibold text-slate-300">[Live Transcription]: </span>
                                {liveTranscript}
                            </div>
                        )}
                <ScratchpadActions analysis={drafts.analysis} isTranscribing={isLiveConnected} hasNotes={!!formData.runningNotes.trim()} />
                      </div>
                  ) : (
                      <div className="flex min-h-0 flex-1 flex-col">
                          {/* Input Area */}
                          <div className="mb-4 flex-shrink-0 space-y-2">
                              <div className="flex gap-2">
                                  <input
                                    type="text"
                                    value={newNoteContent}
                                    onChange={e => setNewNoteContent(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && handleAddNote()}
                                    placeholder="Log an event..."
                                    aria-label="Log an event"
                                    className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`}
                                  />
                                  <Button variant="secondary" onClick={handleAddNote} disabled={!newNoteContent.trim()} className="flex-shrink-0">Add</Button>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Tag:</span>
                                  <select
                                    aria-label="Tag an entity"
                                    className={`${inputBaseClasses} max-w-[12rem] px-2 py-1 text-xs`}
                                    onChange={(e) => { if(e.target.value) toggleNoteTag(e.target.value); e.target.value = ""; }}
                                  >
                                      <option value="">Select Entity...</option>
                                      {possibleTags.map(t => <option key={t.id} value={t.id}>{t.name} ({t.type})</option>)}
                                  </select>
                                  {newNoteTags.map(tagId => (
                                      <span key={tagId} className="flex items-center gap-1 rounded-full bg-white/[0.06] py-0.5 pl-2.5 pr-1 text-xs text-slate-200 ring-1 ring-inset ring-white/10">
                                          {getEntityName(tagId)}
                                          <button
                                            type="button"
                                            onClick={() => toggleNoteTag(tagId)}
                                            aria-label={`Remove tag ${getEntityName(tagId)}`}
                                            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-white/[0.08] hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                          >
                                              <Icons.X className="h-3 w-3" />
                                          </button>
                                      </span>
                                  ))}
                              </div>
                          </div>

                          {/* List Area */}
                          <div className="custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                              {(formData.structuredNotes || []).slice().reverse().map(note => {
                                  const isManualNote = !note.type || note.type === 'manual';
                                  // An AI game's "Party learned" entry whose lead the GM took back
                                  //: kept, in quiet ink, with the plain "taken back" tag.
                                  const isTakenBack = note.type === 'discovery-withdrawn';
                                  return (
                                  <div key={note.id} className="group rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 transition-colors hover:border-white/[0.12]">
                                      <div className="flex items-start justify-between gap-2">
                                          <span className="mb-1 block font-mono text-xs tabular-nums text-slate-500">{formatLogEntryTime(note.timestamp)}</span>
                                          <div className="-mr-1 -mt-1 flex items-center gap-0.5">
                                              {isManualNote && (
                                                  <button
                                                      type="button"
                                                      onClick={() => setCanonNoteId(prev => (prev === note.id ? null : note.id))}
                                                      className={twMerge(noteActionClasses, 'hover:text-amber-200')}
                                                      aria-label="Make this canon"
                                                      title="Make this canon"
                                                  >
                                                      <Icons.Save className="h-3.5 w-3.5" />
                                                  </button>
                                              )}
                                              <button
                                                  type="button"
                                                  onClick={() => removeNote(note.id)}
                                                  className={twMerge(noteActionClasses, 'hover:text-red-300')}
                                                  aria-label="Delete log entry"
                                                  title="Delete log entry"
                                              >
                                                  <Icons.Trash className="h-3.5 w-3.5" />
                                              </button>
                                          </div>
                                      </div>
                                      <p className={twMerge('text-sm leading-relaxed', isTakenBack ? 'text-slate-400' : 'text-slate-200')}>
                                          {note.content}
                                          {isTakenBack && (
                                              <span className="ml-2 inline-block rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 align-middle text-[10px] font-medium text-slate-400">taken back</span>
                                          )}
                                      </p>
                                      {note.taggedEntityIds && note.taggedEntityIds.length > 0 && (
                                          <div className="mt-2 flex flex-wrap gap-1">
                                              {note.taggedEntityIds.map(tagId => (
                                                  <span key={tagId} className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-300 ring-1 ring-inset ring-white/10">
                                                      {getEntityName(tagId)}
                                                  </span>
                                              ))}
                                          </div>
                                      )}
                                      {canonNoteId === note.id && (
                                          <div className="mt-2">
                                              <CanonCapturePicker
                                                  content={note.content}
                                                  onCancel={() => setCanonNoteId(null)}
                                                  onSave={(kind, name) => handleMakeCanon(note.content, kind, name)}
                                              />
                                          </div>
                                      )}
                                  </div>
                                  );
                              })}
                              {(formData.structuredNotes || []).length === 0 && (
                                  <p className="py-10 text-center text-sm italic text-slate-400">No log entries yet — log what happens as it happens.</p>
                              )}
                          </div>
                      </div>
                  )}
              </section>

              {/* Post-Game Wrap Up */}
              <section className="space-y-4 rounded-2xl border border-white/[0.06] bg-slate-900/55 p-4">
                  <AiTextarea
                    label="GM recap"
                    aria-label="GM recap"
                    name="recap"
                    value={formData.recap}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    rows={4}
                    className="font-serif text-[15px]"
                    placeholder="What happened, including details for your own preparation..."
              onAiGenerate={drafts.recap.start}
              isGenerating={drafts.recap.isLoading}
                  />
            <RecapDrafting recap={drafts.recap} />
                  <AiTextarea
                    label="Player-facing recap"
                    aria-label="Player-facing recap"
                    name="playerRecap"
                    value={formData.playerRecap ?? ''}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    rows={4}
                    className="font-serif text-[15px]"
                    placeholder="What your players can read about the session..."
                  />
                  <div>
                    <label htmlFor={`session-loose-ends-${log.id}`} className={FIELD_LABEL_CLASSES}>Loose Ends</label>
                    <textarea
                        id={`session-loose-ends-${log.id}`}
                        name="looseEnds"
                        value={formData.looseEnds}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        rows={3}
                        className={twMerge(textareaBaseClasses, 'w-full resize-y px-3 py-2 text-sm leading-relaxed')}
                        placeholder="What needs to be resolved next time?"
                    />
                  </div>
              </section>

              <EntityHistoryManager
                subjectId={log.id}
                subjectType="session"
                campaign={campaign}
                onUpdateEntity={(type, id, changes) => {
                    if (type === 'npc') campaignService.updateNpc(id, changes);
                    if (type === 'location') campaignService.updateLocation(id, changes);
                }}
            />

              {/* Backlinks Panel */}
              <BacklinksPanel entityId={log.id} entityType="session-log" onNavigate={onNavigate} />
          </div>
      </div>
    </div>
  );
};
