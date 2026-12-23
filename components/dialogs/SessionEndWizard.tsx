
import React, { useState, useCallback, useMemo, useEffect, useId } from 'react';
import type { Campaign, SessionLog, Plot, PlotSessionStatus } from '../../types/index';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '../../services/campaignService';
import { generateSessionRecap } from '../../services/aiService';
import { buildCampaignContext } from '../../services/contextBuilder';
import { getSessionAppearanceIds, getSessionOnStageIds, resolveSceneById } from '../../utils/storyDerivations';
import { letGoOf, looseEndKey, looseEndLines, stillOpen } from '../../utils/sessionFacts';
import { sceneRoster } from '../../utils/sessionRoster';
import { formatRecapNotes } from '../../utils/recapNotes';
import { answersTo, recordLabels } from '../../utils/recordLabels';
import { sessionPlotIds } from '../../utils/sessionPlots';
import { DialogShell } from '../common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody, DialogFooter } from '../common/DialogFrame';
import { StepIndicator } from '../common/StepIndicator';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { useAiRequest } from '@/hooks/useAiRequest';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useToast } from '@/hooks/useToast';
import { requestErrorText } from './requestErrorText';
import { ReplacedWords } from '../common/ReplacedWords';
import { useDraftUndo } from '../common/useDraftUndo';
import { appendLooseEnds, hasUnsavedWords, withGeneratedRecap, withoutLooseEnd, type RecapDraft } from './sessionRecapDraft';

type WizardStep = 'recap' | 'plots' | 'loose-ends' | 'player-recap' | 'confirm';

const STEP_ORDER: WizardStep[] = ['recap', 'plots', 'loose-ends', 'player-recap', 'confirm'];
const STEP_LABELS: Record<WizardStep, string> = {
    'recap': 'AI Recap',
    'plots': 'Plot Status',
    'loose-ends': 'Loose Ends',
    'player-recap': 'Player Recap',
    'confirm': 'Save & End',
};

// ── Shared class strings (literal, so the Tailwind scanner sees them) ─────────
const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';
/** A quiet row / panel: hairline edge on a faint lift. */
const ROW_CLASSES = 'rounded-xl border border-white/[0.07] bg-white/[0.025]';
/** Step heading (h3 → Literata via the base heading rules) and its one-line lede. */
const STEP_TITLE_CLASSES = 'text-lg font-semibold leading-snug text-slate-50';
const STEP_LEDE_CLASSES = 'mt-1 text-sm text-slate-400';
/** Structural eyebrow for small section labels. */
const EYEBROW_CLASSES = 'flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400';
/** A long-form prose field (recaps are read aloud, so they're set in Literata). A block: an
 *  inline-block textarea leaves a baseline gap under it, which pushes a caption away. */
const PROSE_FIELD_CLASSES = twMerge(textareaBaseClasses, 'block w-full resize-y px-4 py-3 font-serif text-[15px] leading-relaxed');

interface SessionEndWizardProps {
    campaign: Campaign;
    sessionLog: SessionLog;
    isMockMode: boolean;
    onComplete: () => void;
    onCancel: () => void;
}

// M24: Only auto-trigger recap if there are enough notes to produce a quality result.
// With sparse notes the AI tends to hallucinate; let the DM decide instead.
const AUTO_TRIGGER_NOTE_THRESHOLD = 5;

/** What the recap can be written from: how many notes are the GM's own, and which other sources there are. */
interface RecapSources {
  ownNotes: number;
  hasLog: boolean;
  hasScratchpad: boolean;
}

/** What a recap will be written from, before one is. */
function recapNotesHint({ ownNotes, hasLog, hasScratchpad }: RecapSources): string {
  const notes = `your ${ownNotes} note${ownNotes === 1 ? '' : 's'}`;
  if (ownNotes && hasScratchpad) return `Written from ${notes} and your Scratchpad.`;
  if (ownNotes) return `Written from ${notes}.`;
  if (hasScratchpad) return 'Written from your Scratchpad.';
  if (hasLog) return "Written from tonight's automatic log only.";
  return 'No notes from this session. Write the recap yourself below.';
}

/** The GM's recap reads the whole log and the Scratchpad. */
function gmRecapNotes(log: string, runningNotes: string | undefined): string {
  const scratchpad = runningNotes?.trim() ? runningNotes : '';
  if (log && scratchpad) return `${log}\n\nScratchpad:\n${scratchpad}`;
  return log || scratchpad || 'No notes recorded.';
}

/** The recap is being written: shown on every step, so the GM can always stop it. */
function RecapProgress({ onCancel, onRecapStep }: { onCancel: () => void; onRecapStep: boolean }) {
  return (
    <div className={twMerge(ROW_CLASSES, 'mb-4 space-y-3', onRecapStep ? 'p-5' : 'px-3 py-1.5')} role="status">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-slate-300">
          <Icons.Sparkles className="h-4 w-4 animate-ember text-amber-300" aria-hidden="true" />
          Generating session recap...
        </p>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {onRecapStep && (
        <div className="space-y-2" aria-hidden="true">
          <div className="shimmer h-3 rounded bg-white/[0.04]" />
          <div className="shimmer h-3 w-11/12 rounded bg-white/[0.04]" />
          <div className="shimmer h-3 w-4/5 rounded bg-white/[0.04]" />
        </div>
      )}
    </div>
  );
}

function RecapStep({ recap, sources, isGenerating, error, putMineBack, onGenerate, onChange }: {
  recap: string;
  sources: RecapSources;
  isGenerating: boolean;
  error: string | null;
  putMineBack: (() => void) | null;
  onGenerate: () => void;
  onChange: (recap: string) => void;
}) {
  const boxId = useId();
  return (
    <div className="space-y-4">
      <div>
        <h3 className={STEP_TITLE_CLASSES}>Session Recap</h3>
        <p className={STEP_LEDE_CLASSES}>Generate an AI recap from your session notes, or write your own.</p>
      </div>

      {!recap && !isGenerating && (
        <div className={twMerge(ROW_CLASSES, 'flex flex-col items-center px-5 py-7 text-center')}>
          <Icons.Sparkles className="mb-3 h-7 w-7 text-amber-300/70" aria-hidden="true" />
          <p className="mb-4 max-w-md text-sm text-slate-400">{recapNotesHint(sources)}</p>
          {/* Secondary: Next is the one gilded action on this step. */}
          <Button onClick={onGenerate} variant="secondary">
            <Icons.Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
            Generate AI Recap
          </Button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5">
          <p className="text-sm text-red-200">{error}</p>
          <Button onClick={onGenerate} variant="secondary" size="sm" className="mt-2.5">
            Try Again
          </Button>
        </div>
      )}

      {/* One field for both states — empty (write your own) and drafted
          (edit it) — so clearing the text never unmounts the field mid-edit. */}
      <div className="space-y-2">
        {recap && (
          <div className="flex items-center justify-between gap-2">
            <span className={EYEBROW_CLASSES}>Edit Recap</span>
            <Button onClick={onGenerate} variant="secondary" size="sm" disabled={isGenerating}>
              <Icons.Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Regenerate
            </Button>
          </div>
        )}
        <div>
          <textarea
            id={boxId}
            value={recap}
            onChange={(e) => onChange(e.target.value)}
            rows={10}
            disabled={isGenerating}
            aria-label="Session recap"
            placeholder="Or write the recap yourself — what happened, in the order it happened..."
            className={PROSE_FIELD_CLASSES}
          />
          <ReplacedWords boxId={boxId} putMineBack={putMineBack} />
        </div>
      </div>
    </div>
  );
}

/** Confirm only the people who actually appeared. Suggestions are never preselected. */
function NpcAppearanceReview({ campaign, sessionLog, selected, onChange }: {
  campaign: Campaign;
  sessionLog: SessionLog;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const recorded = getSessionAppearanceIds(campaign, sessionLog);
  const suggested = getSessionOnStageIds(campaign, sessionLog);
  // A GM can also go off the prepared list or leave a scene on the Stage.
  if (campaign.activeSessionId === sessionLog.id) {
    const active = resolveSceneById(campaign, campaign.activeSceneId)?.scene;
    for (const id of active ? sceneRoster(sessionLog, active).npcIds : []) suggested.add(id);
    for (const id of sessionLog.stage?.npcIds ?? []) suggested.add(id);
  }
  const query = search.trim().toLowerCase();
  const npcs = campaign.npcs ?? [];
  if (!npcs.length) return null;
  const labels = recordLabels(npcs);
  const already = npcs.filter(n => recorded.has(n.id));
  const choices = npcs.filter(n => !recorded.has(n.id)
    && (selected.includes(n.id) || (query ? answersTo(n, query) || labels.get(n.id)?.toLowerCase().includes(query) : suggested.has(n.id))));
  return (
    <fieldset className="min-w-0 px-4 py-3">
      <legend className={twMerge(EYEBROW_CLASSES, 'pt-3')}>Who appeared?</legend>
      <p className="text-sm text-slate-400">Mark the NPCs the party saw to update Last seen in your GM notes.</p>
      {already.length > 0 && <p className="mt-1 text-sm text-slate-300">Already logged · {already.map(n => labels.get(n.id)).join(', ')}</p>}
      {already.length < npcs.length && (
        <>
          <input
            type="search" aria-label="Find an NPC who appeared" placeholder="Search all NPCs"
            value={search} onChange={e => setSearch(e.target.value)}
            className={`${inputBaseClasses} mt-2 w-full px-3 py-2 text-sm`}
          />
          <div className="mt-1 max-h-44 overflow-y-auto">
            {choices.map(n => (
              <label key={n.id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-sm text-slate-200">
                <input
                  type="checkbox" checked={selected.includes(n.id)}
                  onChange={e => onChange(e.target.checked ? [...selected, n.id] : selected.filter(id => id !== n.id))}
                  className="h-4 w-4 shrink-0 accent-amber-400"
                />
                <span className="min-w-0">
                  {labels.get(n.id)}
                  {n.description && <span className="block truncate text-xs text-slate-400">{n.description}</span>}
                </span>
              </label>
            ))}
            {query && !choices.length && <p className="py-2 text-sm text-slate-400">No other NPCs match.</p>}
          </div>
        </>
      )}
    </fieldset>
  );
}

const CHECK_ROW_CLASSES = 'flex min-h-11 cursor-pointer items-center gap-3 py-1 text-sm leading-relaxed text-slate-200';

/** Last time's loose ends. Each is carried into this session's unless the GM lets it go. */
function StillOpen({ lines, letGo, onKeep }: { lines: string[]; letGo: string[]; onKeep: (line: string, keep: boolean) => void }) {
  const hintId = useId();
  if (lines.length === 0) return null;
  return (
    <fieldset aria-describedby={hintId} className={twMerge(ROW_CLASSES, 'min-w-0 px-3.5 pb-2')}>
      <legend className={twMerge(EYEBROW_CLASSES, 'float-left w-full pt-3')}>Still open from last time</legend>
      <p id={hintId} className="clear-both pt-1 text-sm text-slate-400">They stay on your list until you untick them.</p>
      <ul className="mt-1">
        {lines.map((line) => (
          <li key={line}>
            <label className={CHECK_ROW_CLASSES}>
              <input
                type="checkbox" checked={!letGo.includes(line)} onChange={(e) => onKeep(line, e.target.checked)}
                className="h-4 w-4 shrink-0 accent-amber-400"
              />
              <span className="min-w-0 break-words">{line}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

/** The AI's loose ends, saved only when the GM adds them. Focus stays on the row whose button goes away. */
function SuggestedLooseEnds({ lines, looseEnds, onAdd }: { lines: string[]; looseEnds: string; onAdd: (lines: string[]) => void }) {
  const headingId = useId();
  if (lines.length === 0) return null;
  const held = new Set(looseEndLines(looseEnds).map(looseEndKey));
  const add = (event: React.MouseEvent<HTMLButtonElement>, added: string[]) => {
    event.currentTarget.closest<HTMLElement>('[tabindex="-1"]')?.focus();
    onAdd(added);
  };
  return (
    <section aria-labelledby={headingId} tabIndex={-1} className={twMerge(ROW_CLASSES, 'px-3.5 py-2', FOCUS_RING)}>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h4 id={headingId} className={twMerge(EYEBROW_CLASSES, 'text-amber-300/90')}>
          <Icons.Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          AI suggestions
        </h4>
        {lines.some((line) => !held.has(looseEndKey(line))) && (
          <Button variant="ghost" size="sm" onClick={(event) => add(event, lines)}>Add all</Button>
        )}
      </div>
      <ul>
        {lines.map((line) => (
          <li
            key={line} tabIndex={-1}
            className={twMerge('flex min-h-11 items-center justify-between gap-3 rounded-lg py-1 text-sm leading-relaxed text-slate-300', FOCUS_RING)}
          >
            <span className="min-w-0 break-words">{line}</span>
            {held.has(looseEndKey(line)) ? (
              <span className="flex flex-shrink-0 items-center gap-1 text-xs text-slate-400">
                <Icons.Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                Added
              </span>
            ) : (
              <Button variant="secondary" size="sm" aria-label={`Add: ${line}`} onClick={(event) => add(event, [line])} className="flex-shrink-0">
                Add
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What is still unresolved: last time's, the GM's own words, the beats nobody reached and the AI's offers. */
function LooseEndsStep({ looseEnds, openBefore, letGo, beats, suggested, lineBeingTyped, onKeep, onChange, onTypeLine, onAdd }: {
  looseEnds: string;
  /** What was still open when the wrap-up began. */
  openBefore: string[];
  letGo: string[];
  /** Titles of tonight's unfinished beats. */
  beats: string[];
  suggested: string[];
  lineBeingTyped: string;
  onKeep: (line: string, keep: boolean) => void;
  onChange: (looseEnds: string) => void;
  onTypeLine: (line: string) => void;
  onAdd: (lines: string[]) => void;
}) {
  const typed = lineBeingTyped.trim();
  const addTyped = () => {
    if (!typed) return;
    onChange(looseEnds ? `${looseEnds}\n${typed}` : typed);
    onTypeLine('');
  };
  return (
    <div className="space-y-4">
      <div>
        <h3 className={STEP_TITLE_CLASSES}>Loose Ends</h3>
        <p className={STEP_LEDE_CLASSES}>Unresolved threads and hooks for future sessions.</p>
      </div>
      <StillOpen lines={openBefore} letGo={letGo} onKeep={onKeep} />
      <textarea
        value={looseEnds} onChange={(e) => onChange(e.target.value)} rows={6} aria-label="Loose ends"
        placeholder="Add unresolved threads, cliffhangers, or hooks for next session..."
        className={twMerge(textareaBaseClasses, 'block w-full resize-y px-4 py-3 text-sm leading-relaxed')}
      />
      <div className="flex gap-2">
        <input
          type="text" value={lineBeingTyped} onChange={(e) => onTypeLine(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addTyped(); }}
          aria-label="Add a loose end" placeholder="Add a loose end..."
          className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`}
        />
        <Button onClick={addTyped} variant="secondary" disabled={!typed} className="flex-shrink-0">Add</Button>
      </div>
      {beats.length > 0 && (
        <Button onClick={() => onAdd(beats)} variant="secondary" size="sm">
          <Icons.List className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Add {beats.length} unfinished beat{beats.length !== 1 ? 's' : ''} to loose ends
        </Button>
      )}
      <SuggestedLooseEnds lines={suggested} looseEnds={looseEnds} onAdd={onAdd} />
    </div>
  );
}

/** Finish the live session with the GM's recap, plot updates and cast confirmations. */
export const SessionEndWizard: React.FC<SessionEndWizardProps> = ({
    campaign,
    sessionLog,
    isMockMode,
    onComplete,
    onCancel,
}) => {
    const { addToast } = useToast();
  const { confirm } = useConfirmDialog();
    const [currentStep, setCurrentStep] = useState<WizardStep>('recap');
  const recapRequest = useAiRequest<Awaited<ReturnType<typeof generateSessionRecap>>>();
  const isGenerating = recapRequest.isLoading;

  const [appearedNpcIds, setAppearedNpcIds] = useState<string[]>([]);
  // Seeded from the saved log, so re-opening the wizard never blanks what an earlier wrap-up wrote (#25).
  const [draft, setDraft] = useState<RecapDraft>(() => ({
    recap: sessionLog.recap || '',
    looseEnds: sessionLog.looseEnds || '',
    playerRecap: sessionLog.playerRecap || '',
    suggested: [],
    playerRecapEdited: !!sessionLog.playerRecap?.trim(),
  }));
  const { recap, playerRecap } = draft;

    // Plot status state -- initialized from existing plotProgressions
    const [plotStatuses, setPlotStatuses] = useState<Record<string, PlotSessionStatus>>(
        () => sessionLog.plotProgressions || {}
    );

    const [manualLooseEnd, setManualLooseEnd] = useState('');

    // R5: unfinished beats carried forward into loose ends. Blank/whitespace
    // titles never count as "something to carry" and never get appended.
    const incompleteBeats = useMemo(
        () => (sessionLog.beats || []).filter(b => !b.isCompleted && b.title.trim() !== ''),
        [sessionLog.beats]
    );

  // What was still open is saved again in its own words, after tonight's own, so a promise stays open until the
  // GM lets it go. The session then says which ones: with nothing else written, the old list would come back.
  const openBefore = useMemo(() => stillOpen(campaign.sessionLogs ?? []).map(end => end.text), [campaign.sessionLogs]);
  const [letGo, setLetGo] = useState<string[]>(sessionLog.looseEndsLetGo ?? []);
  const looseEnds = appendLooseEnds(draft.looseEnds, openBefore.filter(line => !letGo.includes(line)));

  const handleKeepOpen = (line: string, keep: boolean) => {
    setLetGo(prev => keep ? prev.filter(other => other !== line) : [...prev, line]);
    if (!keep) setDraft(prev => ({ ...prev, looseEnds: withoutLooseEnd(prev.looseEnds, line) }));
  };

    const [showCopied, setShowCopied] = useState(false);
    const playerRecapHintId = useId();

  // The plots the cockpit showed, so a mark made at the table is here to review.
  const relatedPlots = useMemo(() => {
    return sessionPlotIds(sessionLog, campaign.plots)
      .map(id => campaign.plots.find(p => p.id === id))
      .filter((p): p is Plot => !!p);
  }, [sessionLog, campaign.plots]);

    // Build session notes for AI
    const sessionNotesText = useMemo(
        () => formatRecapNotes(sessionLog.structuredNotes || []),
        [sessionLog.structuredNotes]
    );

    const plotSummariesText = useMemo(() => {
        return relatedPlots.map(p => `- ${p.title}: ${p.description || 'No description'}`).join('\n');
    }, [relatedPlots]);

    // Generate AI recap
  const runRecap = recapRequest.run;
  const { noteDraft, putMineBack } = useDraftUndo((change) => {
    recapRequest.cancel();
    setDraft(prev => ({ ...prev, recap: change(prev.recap) }));
  });
  const handleGenerateRecap = async () => {
    // The box is locked while the draft is written, so this is what the draft replaces.
    const before = recap;
    const campaignContext = buildCampaignContext({
      variant: 'generation',
      campaign,
      activeSceneId: campaign.activeSceneId,
      activeSessionId: sessionLog.id,
    });
    const outcome = await runRecap(signal =>
      generateSessionRecap(
        gmRecapNotes(sessionNotesText, sessionLog.runningNotes),
        plotSummariesText,
        campaignContext,
        isMockMode,
        signal,
      ),
    );
    if (outcome.status !== 'success') return;
    setDraft(prev => withGeneratedRecap(prev, outcome.data));
    noteDraft(before, outcome.data.recap);
  };

  const loggedLines = sessionLog.structuredNotes ?? [];
  const sources: RecapSources = {
    ownNotes: loggedLines.filter(line => !line.type || line.type === 'manual').length,
    hasLog: loggedLines.length > 0,
    hasScratchpad: !!sessionLog.runningNotes?.trim(),
  };
  const hasEnoughNotesForAutoRecap = loggedLines.length >= AUTO_TRIGGER_NOTE_THRESHOLD;

    useEffect(() => {
        if (!recap && hasEnoughNotesForAutoRecap && (sessionNotesText || sessionLog.runningNotes)) {
            handleGenerateRecap();
        }
    // Run only on mount.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Plot status cycling
    const cyclePlotStatus = useCallback((plotId: string) => {
        setPlotStatuses(prev => {
            const current = prev[plotId] || 'unchanged';
            const next: PlotSessionStatus =
                current === 'unchanged' ? 'advanced' :
                current === 'advanced' ? 'stalled' :
                'unchanged';
            return { ...prev, [plotId]: next };
        });
    }, []);

    // Copy player recap
    const handleCopyPlayerRecap = useCallback(() => {
        if (!navigator.clipboard?.writeText) {
            addToast('Copy failed — select the text and copy manually', 'error');
            return;
        }
        navigator.clipboard.writeText(playerRecap)
            .then(() => {
                setShowCopied(true);
                setTimeout(() => setShowCopied(false), 2000);
            })
            .catch(() => {
                addToast('Copy failed — select the text and copy manually', 'error');
            });
    }, [playerRecap, addToast]);

  // Save the recap and appearances together, only if this log is still live.
  const handleSaveAndEnd = useCallback(() => {
    const allEnds = appendLooseEnds(looseEnds, [manualLooseEnd]);
    const ended = campaignService.endSession({
      campaignId: campaign.id, sessionId: sessionLog.id, appearedNpcIds,
      wrapUp: {
        recap, looseEnds: allEnds, looseEndsLetGo: letGoOf(openBefore, allEnds), plotProgressions: plotStatuses, playerRecap,
      },
    });
    if (ended) onComplete();
    else addToast('This session is no longer active. Your changes were not saved.', 'error');
  }, [recap, looseEnds, manualLooseEnd, openBefore, plotStatuses, playerRecap, campaign.id, sessionLog.id, appearedNpcIds, onComplete, addToast]);

  // Every way out but End Session: the X, Cancel, Escape and the backdrop.
  const handleDismiss = async () => {
    if (hasUnsavedWords(sessionLog, draft, manualLooseEnd)) {
      const discard = await confirm(
        'Discard this wrap-up?',
        "The recap and loose ends you've written or generated here aren't saved yet. Closing now loses them.",
        { confirmLabel: 'Discard', cancelLabel: 'Keep working', variant: 'danger' },
      );
      if (!discard) return;
    }
    onCancel();
  };

    // Navigation
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    const canGoNext = currentIndex < STEP_ORDER.length - 1;
    const canGoPrev = currentIndex > 0;
    const goNext = () => { if (canGoNext) setCurrentStep(STEP_ORDER[currentIndex + 1]); };
    const goPrev = () => { if (canGoPrev) setCurrentStep(STEP_ORDER[currentIndex - 1]); };

    const plotStatusBadge = (status: PlotSessionStatus) => {
        switch (status) {
            case 'advanced':
                return <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-emerald-400/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-inset ring-emerald-400/25"><Icons.Advanced className="h-3 w-3" aria-hidden="true" />Advanced</span>;
            case 'stalled':
                return <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-red-300 ring-1 ring-inset ring-red-400/25"><Icons.Stalled className="h-3 w-3" aria-hidden="true" />Stalled</span>;
            default:
                return <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-slate-300 ring-1 ring-inset ring-white/10"><Icons.Unchanged className="h-3 w-3" aria-hidden="true" />Unchanged</span>;
        }
    };

    return (
    <DialogShell isOpen={true} onClose={() => void handleDismiss()} ariaLabel="End Session">
            {/* A steady height, so stepping through the wizard doesn't re-centre the panel; less the
                status banners' stack while one shows (utils/bannerStack), so the footer stays in view. */}
            <DialogPanel size="lg" className="h-[calc(100dvh-1rem)] sm:h-auto sm:min-h-[min(40rem,calc(100dvh_-_3rem_-_var(--rw-banner-stack,0px)))]">
                <DialogHeader
                    icon="SessionLog"
                    eyebrow={<span className="block truncate">{sessionLog.title || 'Wrap up'}</span>}
                    title="End Session"
          onClose={() => void handleDismiss()}
                    closeLabel="Close"
                >
                    <StepIndicator
                        ariaLabel="Wizard steps"
                        className="mt-4"
                        steps={STEP_ORDER.map(step => ({ label: STEP_LABELS[step] }))}
                        activeStep={currentIndex}
                        onStepClick={index => setCurrentStep(STEP_ORDER[index])}
                        allowSkipAhead
                    />
                </DialogHeader>

                <DialogBody>
          {isGenerating && <RecapProgress onCancel={recapRequest.cancel} onRecapStep={currentStep === 'recap'} />}

          {/* Step 1: AI Recap */}
          {currentStep === 'recap' && (
            <RecapStep
              recap={recap}
              sources={sources}
              isGenerating={isGenerating}
              error={requestErrorText(recapRequest.error, 'Failed to generate recap')}
              putMineBack={putMineBack}
              onGenerate={handleGenerateRecap}
              onChange={(text) => setDraft(prev => ({ ...prev, recap: text }))}
            />
          )}

                    {/* Step 2: Plot Status Review */}
                    {currentStep === 'plots' && (
                        <div className="space-y-4">
                            <div>
                                <h3 className={STEP_TITLE_CLASSES}>Plot Status Review</h3>
                                <p className={STEP_LEDE_CLASSES}>Click each plot to cycle its status for this session.</p>
                            </div>

                            {relatedPlots.length > 0 ? (
                                <div className="space-y-2">
                                    {relatedPlots.map(plot => {
                                        const status = plotStatuses[plot.id] || 'unchanged';
                                        return (
                                            <button
                                                type="button"
                                                key={plot.id}
                                                onClick={() => cyclePlotStatus(plot.id)}
                                                className={twMerge(ROW_CLASSES, 'group block w-full p-4 text-left transition-colors hover:border-white/[0.14] hover:bg-white/[0.04]', FOCUS_RING)}
                                            >
                                                <span className="mb-1 flex flex-wrap items-center justify-between gap-2">
                                                    <span className="min-w-0 font-serif text-[15px] font-medium text-slate-50">{plot.title}</span>
                                                    {plotStatusBadge(status)}
                                                </span>
                                                {plot.description && (
                                                    <span className="line-clamp-2 block text-xs leading-relaxed text-slate-400">{plot.description}</span>
                                                )}
                                                <span className="mt-1.5 block text-[11px] text-slate-500 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100">Click to cycle status</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="py-2 text-sm italic text-slate-400">
                                  No plots to review: this session has none linked, and no plot in the campaign is active.
                                </p>
                            )}
                        </div>
                    )}

          {/* Step 3: Loose Ends */}
          {currentStep === 'loose-ends' && (
            <LooseEndsStep
              looseEnds={draft.looseEnds}
              openBefore={openBefore}
              letGo={letGo}
              beats={incompleteBeats.map(beat => beat.title)}
              suggested={draft.suggested}
              lineBeingTyped={manualLooseEnd}
              onKeep={handleKeepOpen}
              onChange={(text) => setDraft(prev => ({ ...prev, looseEnds: text }))}
              onTypeLine={setManualLooseEnd}
              onAdd={(lines) => setDraft(prev => ({ ...prev, looseEnds: appendLooseEnds(prev.looseEnds, lines) }))}
            />
          )}

                    {/* Step 4: Player-Facing Recap */}
                    {currentStep === 'player-recap' && (
                        <div className="space-y-4">
                            <div>
                                <h3 className={STEP_TITLE_CLASSES}>Player-Facing Recap</h3>
                                <p className={STEP_LEDE_CLASSES}>A spoiler-free version to share with your players. Edit or copy as needed.</p>
                            </div>

                            {/* One textarea serves both the empty and filled states — only
                                the helper text and Copy button around it vary. Splitting the
                                states into different subtrees remounted the field on the
                                first keystroke ('' → truthy), dropping focus mid-typing. */}
                            <div className="space-y-3">
                                {!playerRecap && (
                                    <p className="text-sm italic text-slate-400">
                                        Generate a recap first to get a player-facing version — or write one yourself below.
                                    </p>
                                )}
                                <textarea
                                    value={playerRecap}
                  onChange={(e) => setDraft(prev => ({ ...prev, playerRecap: e.target.value, playerRecapEdited: true }))}
                                    rows={8}
                                    aria-label="Player-facing recap"
                                    aria-describedby={playerRecap ? playerRecapHintId : undefined}
                                    placeholder="Write a player-facing recap..."
                                    className={PROSE_FIELD_CLASSES}
                                />
                                {/* The model writes the draft, and a typed place reaches it as the GM
                                    wrote it, so it can still carry what the party hasn't found: one
                                    quiet reminder before it leaves. */}
                                {playerRecap && (
                                    <p id={playerRecapHintId} className="-mt-1.5 text-xs leading-relaxed text-slate-400">
                                        Check it for secrets before you share it.
                                    </p>
                                )}
                                {playerRecap && (
                                    <Button onClick={handleCopyPlayerRecap} variant="secondary">
                                        {showCopied ? (
                                            <><Icons.CheckCircle className="mr-2 h-4 w-4 text-emerald-300" aria-hidden="true" />Copied!</>
                                        ) : (
                                            <><Icons.Clipboard className="mr-2 h-4 w-4" aria-hidden="true" />Copy to Clipboard</>
                                        )}
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Step 5: Confirm & Save */}
                    {currentStep === 'confirm' && (
                        <div className="space-y-4">
                            <div>
                                <h3 className={STEP_TITLE_CLASSES}>Review & End Session</h3>
                                <p className={STEP_LEDE_CLASSES}>Review your session wrap-up before saving.</p>
                            </div>

                            {/* Summary — one list of quiet rows */}
                            <div className={twMerge(ROW_CLASSES, 'divide-y divide-white/[0.06]')}>
                <NpcAppearanceReview campaign={campaign} sessionLog={sessionLog} selected={appearedNpcIds} onChange={setAppearedNpcIds} />
                                <div className="px-4 py-3">
                                    <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>Recap</h4>
                                    {recap ? (
                                        <p className="line-clamp-4 whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-slate-200">{recap}</p>
                                    ) : (
                                        <p className="text-sm italic text-slate-400">No recap written</p>
                                    )}
                                </div>

                                {relatedPlots.length > 0 && (
                                    <div className="px-4 py-3">
                                        <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>Plot Updates</h4>
                                        <div className="space-y-1.5">
                                            {relatedPlots.map(plot => (
                                                <div key={plot.id} className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="min-w-0 text-sm text-slate-300">{plot.title}</span>
                                                    {plotStatusBadge(plotStatuses[plot.id] || 'unchanged')}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {looseEnds && (
                                    <div className="px-4 py-3">
                                        <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>Loose Ends</h4>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-300">{looseEnds}</p>
                                    </div>
                                )}
                            </div>

                            <div className="flex items-start gap-2.5 rounded-xl border border-red-400/30 bg-red-500/10 p-3.5">
                                <Icons.AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-300" aria-hidden="true" />
                                <p className="text-sm leading-relaxed text-red-100/90">
                                    This will mark the session as <strong className="font-semibold text-red-50">completed</strong> and clear the active session state. This cannot be undone.
                                </p>
                            </div>
                        </div>
                    )}
                </DialogBody>

                {/* Footer Navigation */}
                <DialogFooter className="justify-between">
                    <div>
                        {canGoPrev ? (
                            <Button onClick={goPrev} variant="secondary">
                                <Icons.ChevronDown className="mr-1 h-4 w-4 rotate-90" />
                                Back
                            </Button>
                        ) : (
              <Button onClick={() => void handleDismiss()} variant="ghost">
                Cancel
              </Button>
                        )}
                    </div>
                    <div>
                        {currentStep === 'confirm' ? (
                            <Button onClick={handleSaveAndEnd} variant="danger">
                                <Icons.Stop className="mr-2 h-4 w-4" />
                                End Session
                            </Button>
                        ) : (
                            <Button onClick={goNext}>
                                Next
                                <Icons.ChevronDown className="ml-1 h-4 w-4 rotate-[-90deg]" />
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogPanel>
        </DialogShell>
    );
};
