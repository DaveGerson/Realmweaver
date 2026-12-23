import React, { useCallback, useMemo, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Adventure, Beat, Campaign, Location, NPC, Plot, SessionLog } from '@/types/index';
import type { DormantPiece } from '@/utils/dormantMaterial';
import { formatThreadsForPrep, type ContinuityThread } from '@/utils/continuityThreads';
import { deriveLazyChecklistRows, type LazyChecklistStepId } from '@/utils/lazyChecklist';
import { composeStrongStartPrepNotes } from '@/utils/strongStartFormat';
import { useAiRequest } from '@/hooks/useAiRequest';
import { generateColdOpen, generateStrongStart, hasColdOpenMaterial } from '@/services/aiService';
import { buildCampaignContext } from '@/services/contextBuilder';
import { campaignService } from '@/services/campaignService';
import { ContinuityThreadIcon } from '@/components/common/ContinuityThreadIcon';
import { Icons, SceneIcon } from '@/components/common/Icons';
import { ReplacedWords } from '@/components/common/ReplacedWords';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import { LazyChecklist } from './LazyChecklist';
import {
  EYEBROW_CLASSES,
  FIELD_LABEL_CLASSES,
  FOCUS_RING,
  ROW_CLASSES,
  STEP_LEDE_CLASSES,
  STEP_TITLE_CLASSES,
  STRONG_START_EXAMPLE,
  type DraftBeatItem,
} from './PrepStepScenes';
import { StrongStartStyles, type StrongStartStyle } from './StrongStartStyles';

export interface PrepStepReviewGoLiveProps {
  campaign: Campaign;
  sessionTitle: string;
  defaultTitle: string;
  onChangeSessionTitle: (next: string) => void;
  lazyPrepOn: boolean;
  strongStart: string;
  goLiveColdOpen: string;
  onChangeGoLiveColdOpen: (next: string) => void;
  canDraftColdOpen: boolean;
  coldOpenPhase: 'idle' | 'loading' | 'error';
  onSelectColdOpenStyle: (style: StrongStartStyle, dormantPiece?: DormantPiece) => void;
  onCancelDraft: () => void;
  putMineBack: (() => void) | null;
  lazyBeats: ReadonlyArray<DraftBeatItem>;
  selectedAdventure: Adventure | null;
  selectedSceneIds: ReadonlySet<string>;
  tonightsLeadCount: number;
  activeLocationIds: ReadonlySet<string>;
  activeNpcIds: ReadonlySet<string>;
  resolvedNpcCount: number;
  resolvedLocationCount: number;
  selectedPlotIds: ReadonlySet<string>;
  carriedThreads: ReadonlyArray<ContinuityThread>;
  prepNotes: string;
  onChangePrepNotes: (next: string) => void;
  onNavigateChecklistStep: (stepId: LazyChecklistStepId) => void;
  /** Which running games will not see this prep (`RunningGameNotice`). */
  runningGameNotice?: React.ReactNode;
}

interface CastTileProps {
  icon: React.ReactNode;
  label: string;
  count: number;
  countClass: string;
  action: string;
  onOpen: () => void;
}

/** How many people, or places, are expected tonight, and the way to change them. */
function CastTile({ icon, label, count, countClass, action, onOpen }: CastTileProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={twMerge('min-w-0 px-4 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:ring-inset', FOCUS_RING)}
    >
      <span className={EYEBROW_CLASSES}>{icon} {label}</span>
      <span className={twMerge('mt-1 block text-2xl font-semibold tabular-nums', countClass)}>{count}</span>
      <span className="mt-0.5 block text-xs text-slate-400">{action}</span>
    </button>
  );
}

function CarriedForward({ threads }: { threads: ReadonlyArray<ContinuityThread> }) {
  if (threads.length === 0) return null;
  return (
    <div className="px-4 py-3">
      <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>
        <Icons.SessionLog className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" /> Carried Forward
      </h4>
      <ul className="space-y-1">
        {threads.map((t) => (
          <li key={t.id} className="flex items-start gap-2 text-sm text-slate-300">
            <ContinuityThreadIcon kind={t.kind} />
            <span className="min-w-0 break-words">{t.title}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate-500">Appended to your prep notes on Go Live.</p>
    </div>
  );
}

/** The wizard's last step: everything chosen, to check and to finish. */
export const PrepStepReviewGoLive: React.FC<PrepStepReviewGoLiveProps> = ({
  campaign,
  sessionTitle,
  defaultTitle,
  onChangeSessionTitle,
  lazyPrepOn,
  strongStart,
  goLiveColdOpen,
  onChangeGoLiveColdOpen,
  canDraftColdOpen,
  coldOpenPhase,
  onSelectColdOpenStyle,
  onCancelDraft,
  putMineBack,
  lazyBeats,
  selectedAdventure,
  selectedSceneIds,
  tonightsLeadCount,
  activeLocationIds,
  activeNpcIds,
  resolvedNpcCount,
  resolvedLocationCount,
  selectedPlotIds,
  carriedThreads,
  prepNotes,
  onChangePrepNotes,
  onNavigateChecklistStep,
  runningGameNotice,
}) => (
  <div className="space-y-5">
    <div>
      <h3 className={STEP_TITLE_CLASSES}>Review &amp; Go Live</h3>
      <p className={STEP_LEDE_CLASSES}>Confirm your session setup, set a title, then start the session.</p>
    </div>

    {runningGameNotice}

    <div>
      <label htmlFor="session-title-field" className={FIELD_LABEL_CLASSES}>Session Title</label>
      <input
        id="session-title-field"
        type="text"
        value={sessionTitle}
        onChange={(e) => onChangeSessionTitle(e.target.value)}
        placeholder={defaultTitle}
        className={`${inputBaseClasses} w-full px-3.5 py-2.5 font-serif text-[15px]`}
      />
    </div>

    <LazyChecklist
      rows={deriveLazyChecklistRows({
        hasPlayerCharacters: (campaign.playerCharacters ?? []).length > 0,
        strongStart: lazyPrepOn ? strongStart : goLiveColdOpen,
        beatsCount: lazyPrepOn ? lazyBeats.length : 0,
        scenesSelectedCount: selectedSceneIds.size,
        unrevealedSecretsCount: tonightsLeadCount,
        locationsCount: activeLocationIds.size,
        npcsCount: activeNpcIds.size,
        itemsCount: campaign.items.length,
        sceneRewardsCount: selectedAdventure
          ? selectedAdventure.scenes.filter((s) => selectedSceneIds.has(s.id) && (s.rewards ?? '').trim().length > 0).length
          : 0,
        lazyStepsAvailable: lazyPrepOn,
      })}
      onNavigate={onNavigateChecklistStep}
    />

    <div className={twMerge(ROW_CLASSES, 'divide-y divide-white/[0.06]')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
        <h4 className={EYEBROW_CLASSES}>
          <Icons.Adventures className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" /> Adventure
        </h4>
        {selectedAdventure ? (
          <p className="min-w-0 font-serif text-[15px] text-slate-100">{selectedAdventure.title}</p>
        ) : (
          <p className="text-sm italic text-slate-400">Freeform session — no adventure selected</p>
        )}
      </div>

      {selectedAdventure && (
        <div className="px-4 py-3">
          <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>
            <Icons.Scenes className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" /> Scenes Planned
          </h4>
          {selectedSceneIds.size > 0 ? (
            <ul className="space-y-1">
              {selectedAdventure.scenes
                .filter((s) => selectedSceneIds.has(s.id))
                .map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-sm text-slate-300">
                    <SceneIcon type={s.type} className="mr-0 h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
                    <span className="min-w-0 truncate">{s.title}</span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-sm italic text-slate-400">No scenes selected</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 divide-x divide-white/[0.06]">
        <CastTile
          icon={<Icons.NPCs className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />}
          label="NPCs"
          count={resolvedNpcCount}
          countClass="text-amber-200"
          action="Choose who might turn up"
          onOpen={() => onNavigateChecklistStep('entities')}
        />
        <CastTile
          icon={<Icons.Locations className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />}
          label="Locations"
          count={resolvedLocationCount}
          countClass="text-emerald-200"
          action="Choose where it might go"
          onOpen={() => onNavigateChecklistStep('entities')}
        />
      </div>

      {selectedPlotIds.size > 0 && (
        <div className="px-4 py-3">
          <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>
            <Icons.Plot className="h-3.5 w-3.5 text-yellow-300" aria-hidden="true" /> Active Plot Threads
          </h4>
          <ul className="space-y-1">
            {Array.from(selectedPlotIds).map((id) => {
              const plot = campaign.plots.find((p) => p.id === id);
              return plot ? (
                <li key={id} className="flex items-center gap-2 text-sm text-slate-300">
                  <Icons.Target className="h-3 w-3 flex-shrink-0 text-slate-500" aria-hidden="true" />
                  <span className="min-w-0 truncate">{plot.title}</span>
                </li>
              ) : null;
            })}
          </ul>
        </div>
      )}

      <CarriedForward threads={carriedThreads} />
    </div>

    {!lazyPrepOn && (
      <div className={twMerge(ROW_CLASSES, 'space-y-3 p-4')}>
        <h4 className={EYEBROW_CLASSES}>
          <Icons.Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" /> Strong start
        </h4>
        <StrongStartStyles
          campaign={campaign}
          canDraftColdOpen={canDraftColdOpen}
          phase={coldOpenPhase}
          onSelectStyle={onSelectColdOpenStyle}
          onCancel={onCancelDraft}
        />
        <div>
          <label htmlFor="cold-open-field" className={FIELD_LABEL_CLASSES}>
            Read this to open the session
          </label>
          <textarea
            id="cold-open-field"
            value={goLiveColdOpen}
            onChange={(e) => {
              onCancelDraft();
              onChangeGoLiveColdOpen(e.target.value);
            }}
            rows={4}
            placeholder={STRONG_START_EXAMPLE}
            className={`${textareaBaseClasses} block w-full px-3.5 py-2.5 font-serif text-[15px] leading-relaxed`}
          />
          <ReplacedWords boxId="cold-open-field" putMineBack={putMineBack} />
        </div>
      </div>
    )}

    <div>
      <label htmlFor="prep-notes-field" className={FIELD_LABEL_CLASSES}>
        Prep Notes <span className="font-normal normal-case tracking-normal text-slate-500">(optional)</span>
      </label>
      <textarea
        id="prep-notes-field"
        value={prepNotes}
        onChange={(e) => onChangePrepNotes(e.target.value)}
        rows={4}
        placeholder={
          'e.g. "Use a Scottish accent for Angus"\n"The thieves\' guild contact arrives at the docks"\n"Players may skip the dungeon — prep the shortcut path"'
        }
        className={`${textareaBaseClasses} w-full px-3 py-2 text-sm`}
      />
      <p className="mt-1.5 text-xs text-slate-500">Personal reminders, accents, contingencies — only you see this.</p>
    </div>

    <p className="flex items-start gap-2 text-sm text-slate-400">
      <Icons.Live className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" aria-hidden="true" />
      <span>
        Go Live creates the session log and starts tracking immediately.
      </span>
    </p>
  </div>
);

export function buildCuratedPrepContext(params: {
  campaign: Campaign;
  selectedAdventure: Adventure | null;
  selectedSceneIds: ReadonlySet<string>;
  selectedPlotIds: ReadonlySet<string>;
  carriedThreads: ReadonlyArray<ContinuityThread>;
  resolvedNpcs: ReadonlyArray<{ npc: NPC | null; id: string }>;
  resolvedLocations: ReadonlyArray<{ loc: Location | null; id: string }>;
}): string {
  const { campaign, selectedAdventure, selectedSceneIds, selectedPlotIds, carriedThreads, resolvedNpcs, resolvedLocations } = params;
  const baseContext = buildCampaignContext({ variant: 'generation', campaign });
  const prepLines: string[] = [];
  if (selectedAdventure) {
    prepLines.push(`Adventure: ${selectedAdventure.title}${selectedAdventure.hook?.trim() ? ` — ${selectedAdventure.hook.trim()}` : ''}`);
  }
  const selectedScenes = (selectedAdventure ? selectedAdventure.scenes : campaign.adventures.flatMap((a) => a.scenes))
    .filter((s) => selectedSceneIds.has(s.id));
  if (selectedScenes.length > 0) {
    prepLines.push(
      'Selected Scenes for Tonight:\n' +
        selectedScenes
          .map((s) => {
            const detail = [s.readAloudText?.trim(), s.gmNotes?.trim()].filter(Boolean).join(' — ');
            return `  - ${s.title}${detail ? `: ${detail}` : ''}`;
          })
          .join('\n'),
    );
  }
  const plotIdsForSession = new Set(selectedPlotIds);
  carriedThreads.forEach((t) => {
    if (t.kind === 'plot') plotIdsForSession.add(t.entityId);
  });
  const selectedPlots = Array.from(plotIdsForSession)
    .map((id) => campaign.plots.find((p) => p.id === id))
    .filter((p): p is Plot => Boolean(p));
  if (selectedPlots.length > 0) {
    prepLines.push(
      'Selected Plot Threads for Tonight:\n' +
        selectedPlots
          .map((p) => `  - ${p.title}${p.description?.trim() ? `: ${p.description.trim()}` : ''}`)
          .join('\n'),
    );
  }
  const activeNpcs = resolvedNpcs.map((r) => r.npc).filter((n): n is NPC => n !== null);
  if (activeNpcs.length > 0) {
    prepLines.push(
      'Active Session Cast (NPCs):\n' +
        activeNpcs
          .map((n) => `  - ${n.name}${n.description?.trim() ? `: ${n.description.trim()}` : ''}`)
          .join('\n'),
    );
  }
  const activeLocs = resolvedLocations.map((r) => r.loc).filter((l): l is Location => l !== null);
  if (activeLocs.length > 0) {
    prepLines.push(
      'Active Session Locations:\n' +
        activeLocs
          .map((l) => `  - ${l.name}${l.description?.trim() ? `: ${l.description.trim()}` : ''}`)
          .join('\n'),
    );
  }
  const carriedText = formatThreadsForPrep([...carriedThreads]);
  if (carriedText) {
    prepLines.push(carriedText);
  }
  return prepLines.length > 0
    ? [baseContext, '--- CURATED SESSION PREP FOCUS ---', ...prepLines].filter(Boolean).join('\n')
    : baseContext;
}

export function useColdOpenDraft(params: {
  campaign: Campaign;
  isMockMode: boolean;
  selectedAdventure: Adventure | null;
  selectedSceneIds: ReadonlySet<string>;
  selectedPlotIds: ReadonlySet<string>;
  carriedThreads: ReadonlyArray<ContinuityThread>;
  resolvedNpcs: ReadonlyArray<{ npc: NPC | null; id: string }>;
  resolvedLocations: ReadonlyArray<{ loc: Location | null; id: string }>;
}) {
  const {
    campaign,
    isMockMode,
    selectedAdventure,
    selectedSceneIds,
    selectedPlotIds,
    carriedThreads,
    resolvedNpcs,
    resolvedLocations,
  } = params;

  const canDraftColdOpen = useMemo(() => hasColdOpenMaterial(campaign), [campaign]);
  // The draft request (hooks/useAiRequest): its AbortSignal reaches the
  // facade, and it is aborted when the wizard closes, when the GM presses
  // Cancel beside the chips, and when the wizard re-hydrates (another
  // campaign, or a planned session resumed). A reply that lands after any of
  // those resolves 'cancelled' and is dropped, so it never fills a field.
  const coldOpenRequest = useAiRequest<string>();
  const { run: runColdOpen, cancel: cancelColdOpen } = coldOpenRequest;
  const [coldOpenFailed, setColdOpenFailed] = useState(false);
  const coldOpenPhase: 'idle' | 'loading' | 'error' = coldOpenRequest.isLoading
    ? 'loading'
    : coldOpenFailed
      ? 'error'
      : 'idle';
  // Synchronous in-flight latch — same idiom as QuickToolsPanel's Callback
  // Machine (`callbackInFlightRef`): a state-based guard alone reads a
  // render closure, so two clicks landing before React commits would both
  // pass it, and run() would abort the first draft and fire a second.
  const coldOpenInFlightRef = useRef(false);

  // §4.6 Strong Start Styles: widens the cold-open drafting action with two
  // more zero-prompt styles. 'previously-on' is UNCHANGED — same
  // `generateColdOpen` request shape as before (plus the abort signal), so
  // every pinned cold-open test (tests/coldOpen.prepWizard.test.tsx) keeps
  // passing. The shared latch and request below guard ALL THREE styles, at
  // BOTH call sites (lazy Strong Start step, standard Go Live step) — only
  // one of which is ever mounted at a time.
  const handleDraftStrongStart = useCallback(
    (style: StrongStartStyle, applyDraft: (text: string) => void, dormantPiece?: DormantPiece) => {
      if (coldOpenInFlightRef.current) return;
      coldOpenInFlightRef.current = true;
      setColdOpenFailed(false);
      const campaignContext = buildCuratedPrepContext({
        campaign,
        selectedAdventure,
        selectedSceneIds,
        selectedPlotIds,
        carriedThreads,
        resolvedNpcs,
        resolvedLocations,
      });
      void runColdOpen((signal) =>
        style === 'previously-on'
          ? generateColdOpen({ campaign, campaignContext }, isMockMode, signal)
          : generateStrongStart({ style, campaign, campaignContext, dormantPiece }, isMockMode, signal),
      ).then((outcome) => {
        if (outcome.status === 'cancelled') return;
        coldOpenInFlightRef.current = false;
        if (outcome.status === 'success') {
          applyDraft(outcome.data);
          return;
        }
        setColdOpenFailed(true);
      });
    },
    [
      campaign,
      isMockMode,
      selectedAdventure,
      selectedSceneIds,
      selectedPlotIds,
      carriedThreads,
      resolvedNpcs,
      resolvedLocations,
      runColdOpen,
    ],
  );

  const handleCancelDraft = useCallback(() => {
    cancelColdOpen();
    coldOpenInFlightRef.current = false;
  }, [cancelColdOpen]);

  const resetColdOpenError = useCallback(() => {
    setColdOpenFailed(false);
  }, []);

  return {
    canDraftColdOpen,
    coldOpenPhase,
    handleDraftStrongStart,
    handleCancelDraft,
    resetColdOpenError,
  };
}

export interface PersistPrepDraftOutcome {
  sessionId: string | null;
  createdNew?: boolean;
  error?: string;
}

/**
 * plannedNpcIds and plannedLocationIds below are the curated result of step 3
 * (extra + auto-linked NPCs/locations minus anything the DM removed), persisted
 * onto the SessionLog (finding #26). `utils/sessionRoster.ts` reads them for the
 * Session Runner: each scene shows its own people and place minus the removals,
 * and the extras are offered first on the Stage. An empty array is a deliberate
 * all-removed curation; `undefined` (a log from before the fields) removes nobody.
 */
export function persistPrepDraftInCampaign(params: {
  campaignId: string;
  existingId: string | null;
  createdHere: boolean;
  effectiveTitle: string;
  selectedAdventureId: string | null;
  selectedSceneIds: ReadonlySet<string>;
  selectedPlotIds: ReadonlySet<string>;
  prepNotes: string;
  activeNpcIds: ReadonlySet<string>;
  activeLocationIds: ReadonlySet<string>;
  lazyPrepOn: boolean;
  strongStart: string;
  goLiveColdOpen: string;
  lazyBeats: ReadonlyArray<DraftBeatItem>;
  carriedThreads: ReadonlyArray<ContinuityThread>;
}): PersistPrepDraftOutcome {
  // A stale dialog must not save or navigate after its document closes.
  // The completion callback also uses the currently open campaign.
  if (campaignService.getActiveCampaign()?.id !== params.campaignId) {
    return { sessionId: null, error: 'This campaign is no longer open. Your prep is still here.' };
  }
  return campaignService.inDocument(params.campaignId, (): PersistPrepDraftOutcome => {
    // Read the intended document now: the dialog's campaign prop can lag
    // behind another writer, including a deletion or a session going live.
    const currentCampaign = campaignService.getActiveCampaign();
    const existing = params.existingId
      ? currentCampaign?.sessionLogs.find((session) => session.id === params.existingId)
      : null;
    if (!currentCampaign || (params.existingId && !existing)) {
      return { sessionId: null, error: 'This planned session is no longer available. Your prep is still here.' };
    }
    if (existing && existing.status !== 'planned') {
      return { sessionId: null, error: 'This session is no longer planned. Your prep is still here.' };
    }
    // Zero new schema: with the lazy path on, the strong start is folded
    // into prepNotes as a leading delimited section (see
    // composeStrongStartPrepNotes above); with it off, neither the strong
    // start nor the beats ship, even if the fields were filled in earlier
    // (a resumed planned session keeps the beats it already has).
    // The Go Live step's own cold open (P4) follows the identical rule in
    // the other direction: it folds in via the SAME encoding when lazy
    // prep is off, and is dropped exactly as the strong start is dropped
    // when lazy prep is on — `composeStrongStartPrepNotes('', prepNotes)`
    // is just `prepNotes.trim()`, so a blank box here already
    // ships no markers at all.
    // L3: checked loose ends ride along AFTER the DM's own notes (and after
    // any strong-start block, which must stay first — see strongStartFormat).
    const carriedText = formatThreadsForPrep([...params.carriedThreads]);
    const notesWithCarried = [params.prepNotes.trim(), carriedText].filter(Boolean).join('\n\n');
    const relatedPlotIds = new Set(params.selectedPlotIds);
    params.carriedThreads.forEach((t) => {
      if (t.kind === 'plot') relatedPlotIds.add(t.entityId);
    });
    const finalPrepNotes = params.lazyPrepOn
      ? composeStrongStartPrepNotes(params.strongStart, notesWithCarried)
      : composeStrongStartPrepNotes(params.goLiveColdOpen, notesWithCarried);
    // This form edits beat text, never completion. Keep the latest saved
    // ticks by ID when another view has changed them since Resume.
    const savedBeats = new Map((existing?.beats ?? []).map((beat) => [beat.id, beat]));
    const finalBeats: Beat[] = params.lazyBeats
      .map((b) => ({
        id: b.id,
        title: b.title.trim(),
        isCompleted: (savedBeats.get(b.id)?.isCompleted ?? b.isCompleted) === true,
        ...(b.notes?.trim() ? { notes: b.notes.trim() } : {}),
      }))
      .filter((b) => b.title.length > 0);

    // The fields this wizard sets. Beats count on the lazy path, the one
    // place the wizard edits them, and on a session this sitting created.
    const owned = {
      title: params.effectiveTitle,
      status: 'planned' as const,
      adventureId: params.selectedAdventureId ?? undefined,
      plannedSceneIds: Array.from(params.selectedSceneIds),
      prepNotes: finalPrepNotes,
      plannedNpcIds: Array.from(params.activeNpcIds),
      plannedLocationIds: Array.from(params.activeLocationIds),
      relatedPlotIds: Array.from(relatedPlotIds),
    };

    // Updating a planned session sends only those fields: the store's patch
    // overwrites every key it is given, and a planned session can already
    // hold a scratchpad, a running log, fights, a recap, notable events,
    // loose ends and a date — none of which the wizard set or may blank.
    if (params.existingId) {
      const sendsBeats = params.lazyPrepOn || params.createdHere;
      campaignService.updateSessionLog(
        params.existingId,
        sendsBeats ? { ...owned, beats: params.lazyPrepOn ? finalBeats : [] } : owned,
      );
      return { sessionId: params.existingId, createdNew: false };
    }

    const sessionData: Omit<SessionLog, 'id'> = {
      ...owned,
      sessionDate: new Date().toISOString(),
      runningNotes: '',
      structuredNotes: [],
      encounterLog: [],
      beats: params.lazyPrepOn ? finalBeats : [],
      recap: '',
      notableEvents: '',
      looseEnds: '',
    };
    const sessionId = campaignService.createSessionLog(sessionData);
    return { sessionId, createdNew: true };
  });
}
