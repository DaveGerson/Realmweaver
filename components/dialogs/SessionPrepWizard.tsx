/**
 * The "Prep tonight's session" wizard: the standard and lazy prep steps, saving a draft, and Go Live.
 */

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import type { Campaign } from '../../types/index';
import type { DormantPiece } from '../../utils/dormantMaterial';
import type { LazyChecklistStepId } from '../../utils/lazyChecklist';
import { leadsForTonight, type LeadsForTonight } from '../../utils/storyDerivations';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { campaignService } from '../../services/campaignService';
import { DialogShell } from '../common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody, DialogFooter } from '../common/DialogFrame';
import { StepIndicator } from '../common/StepIndicator';
import { computeContinuityThreads } from '@/utils/continuityThreads';
import { newId } from '@/utils/newId';
import { useDraftUndo } from '../common/useDraftUndo';
import {
    PrepStepAdventure,
    PrepStepBeats,
    PrepStepScenes,
    PrepStepStrongStart,
    computeDraftHydration,
    findResumableDraft,
    toggleSetItem,
    type DraftBeatItem,
    type DraftHydration,
} from './prep/PrepStepScenes';
import { rememberLazyPrepChoice } from './prep/lazyPrepChoice';
import { PrepStepCast, deriveSessionCast } from './prep/PrepStepCast';
import {
    LEADS_FOR_TONIGHT_LEDE,
    LEADS_FOR_TONIGHT_EMPTY,
    LEADS_FOR_ANY_SCENE,
    PrepStepSecrets,
} from './prep/PrepStepSecrets';
import { PrepStepPlots } from './prep/PrepStepPlots';
import {
    PrepStepReviewGoLive,
    persistPrepDraftInCampaign,
    useColdOpenDraft,
} from './prep/PrepStepReviewGoLive';
import type { StrongStartStyle } from './prep/StrongStartStyles';
import { useUnsavedPrep, type PrepWork } from './prep/useUnsavedPrep';

export { LEADS_FOR_TONIGHT_LEDE, LEADS_FOR_TONIGHT_EMPTY, LEADS_FOR_ANY_SCENE };

type WizardStep = 'adventure' | 'scenes' | 'entities' | 'plots' | 'strongStart' | 'beats' | 'secretsCheck' | 'review';

// Standard flow (lazy prep OFF, adventure selected).
const STEP_ORDER: WizardStep[] = ['adventure', 'scenes', 'entities', 'plots', 'review'];
// Lazy prep path (docs/design/lazy-dm-lens.md §4 R1): a strong start, a loose
// list of beats, a glance at the unrevealed secrets, then go. It composes with
// whatever adventure is selected rather than forking on it — Scenes, NPCs &
// Locations and Plot Threads simply drop out of the visible flow while their
// underlying selections (auto-gathered cast/places, auto-selected scenes)
// keep feeding Go Live and the Leads for tonight step untouched.
const LAZY_STEP_ORDER: WizardStep[] = ['adventure', 'strongStart', 'beats', 'secretsCheck', 'review'];
const STEP_LABELS: Record<WizardStep, string> = {
    adventure: 'Adventure',
    scenes: 'Scenes',
    entities: 'NPCs & Locations',
    plots: 'Plot Threads',
    strongStart: 'Strong Start',
    beats: 'Beats',
    secretsCheck: 'Leads for tonight',
    review: 'Go Live',
};

/**
 * The steps in order. People and places join any flow that lacks them once the GM has asked for them, just before
 * the last step.
 */
function stepOrder(lazyPrepOn: boolean, hasAdventure: boolean, castStepOpen: boolean): WizardStep[] {
  if (!lazyPrepOn && hasAdventure) return STEP_ORDER;
  const steps: WizardStep[] = lazyPrepOn ? LAZY_STEP_ORDER : ['adventure', 'plots', 'review'];
  return castStepOpen ? [...steps.slice(0, -1), 'entities', 'review'] : steps;
}

/** A session with people or places of the GM's own opens with the step that shows them. */
const hasOwnCast = (prep: Pick<DraftHydration, 'extraNpcIds' | 'extraLocationIds'>) => prep.extraNpcIds.size > 0 || prep.extraLocationIds.size > 0;

/** A session's status in the store now, or undefined when it is gone. */
const storedStatus = (campaignId: string, sessionId: string) => campaignService.inDocument(campaignId, () =>
  campaignService.getActiveCampaign()?.sessionLogs.find(session => session.id === sessionId)?.status);

export interface SessionPrepWizardProps {
    campaign: Campaign;
    onComplete: (sessionLogId: string) => void;
    onClose: () => void;
    /** Optional explicit planned draft session ID to resume. */
    draftSessionId?: string;
    /** Optional callback invoked when a planned draft is saved without going live. */
    onSaveDraft?: (sessionLogId: string) => void;
    /**
     * P4 (cold open): routes the one AI action this wizard offers through the
     * facade's mock switch. Threaded from both call sites (`SessionLogDashboard`,
     * `TonightsTable`); kept optional (default `false`, the real provider path)
     * so a caller that legitimately has no mock-mode concept of its own still
     * compiles.
     */
    isMockMode?: boolean;
}

export const SessionPrepWizard: React.FC<SessionPrepWizardProps> = ({
    campaign,
    onComplete,
    onClose,
    draftSessionId,
    onSaveDraft,
    isMockMode = false,
}) => {
    const initialHydration = useMemo(
        () => computeDraftHydration(campaign, findResumableDraft(campaign, draftSessionId)),
        // Evaluated on initial mount; subsequent document/session switches are handled by the effect below.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        []
    );
    const draftIdRef = useRef<string | null>(initialHydration.draftId ?? draftSessionId ?? null);
    // The planned session this wizard writes to: a resumed one, or the one a
    // fresh Save draft just created.
    const [resumedDraftId, setResumedDraftId] = useState<string | null>(initialHydration.draftId);
    // Set only by hydration from a planned session (never by Save draft), so
    // the first step can say which session is being resumed.
    const [resumedTitle, setResumedTitle] = useState<string | null>(initialHydration.resumedTitle);
  // What the form held at the last Save draft: “Draft saved” shows only while it still holds that.
  const [savedForm, setSavedForm] = useState<unknown[] | null>(null);
    const [draftSaveError, setDraftSaveError] = useState<string | null>(null);

    // ── Step tracking ─────────────────────────────────────────────────────────
    const [currentStep, setCurrentStep] = useState<WizardStep>('adventure');

    // ── Step 1a: "Previously on…" — loose ends carried forward (roadmap L3) ──
    // Threads come from utils/continuityThreads (built on storyDerivations) and
    // are computed once per campaign snapshot. Carrying is opt-in (nothing
    // starts checked; "All" is one click), so a DM who ignores the panel gets a
    // byte-identical Go Live payload. On Go Live the checked threads
    // are appended to prepNotes as plain text (which contextBuilder already
    // feeds to every AI call made during the live session) and their plot ids
    // are merged into relatedPlotIds. Both the standard and lazy flows open on
    // the Adventure step, so the panel serves both.
    const continuityThreads = useMemo(() => computeContinuityThreads(campaign), [campaign]);
    const [carriedThreadIds, setCarriedThreadIds] = useState<Set<string>>(() => new Set());
    const carriedThreads = useMemo(
        () => continuityThreads.filter(t => carriedThreadIds.has(t.id)),
        [continuityThreads, carriedThreadIds]
    );
    const toggleCarriedThread = (id: string) => setCarriedThreadIds(prev => toggleSetItem(prev, id));

    // ── Step 1: Adventure selection ───────────────────────────────────────────
    const [selectedAdventureId, setSelectedAdventureId] = useState<string | null>(initialHydration.selectedAdventureId);

    // Lazy prep path toggle (docs/design/lazy-dm-lens.md §4 R1) — off by default,
    // sits alongside the adventure choice on step 1. It COMPOSES with the
    // adventure selection rather than replacing it; see computeStepOrder below.
    const [lazyPrepOn, setLazyPrepOn] = useState(initialHydration.lazyPrepOn);
  const toggleLazyPrep = () => {
    const next = !lazyPrepOn;
    setLazyPrepOn(next);
    rememberLazyPrepChoice(next);
  };

    // ── Step 2: Scene selection ───────────────────────────────────────────────
    const selectedAdventure = useMemo(
        () => campaign.adventures.find(a => a.id === selectedAdventureId) ?? null,
        [campaign.adventures, selectedAdventureId]
    );

    const [selectedSceneIds, setSelectedSceneIds] = useState<Set<string>>(() => new Set(initialHydration.selectedSceneIds));

  // Each adventure keeps the scenes chosen for it while the wizard is open, and starts with the ones still to be played.
  const handleSelectAdventure = (id: string | null) => {
    if (id === selectedAdventureId) return;
    setSelectedAdventureId(id);
    setSelectedSceneIds(switchScenes(id));
  };

    const toggleScene = (id: string) => setSelectedSceneIds(prev => toggleSetItem(prev, id));

    const selectAllScenes = () => {
        if (!selectedAdventure) return;
        setSelectedSceneIds(new Set(selectedAdventure.scenes.map(s => s.id)));
    };

    const deselectAllScenes = () => {
        setSelectedSceneIds(new Set());
    };

    // ── Step 3: NPCs & Locations ──────────────────────────────────────────────
    const [extraNpcIds, setExtraNpcIds] = useState<Set<string>>(() => new Set(initialHydration.extraNpcIds));
    const [removedNpcIds, setRemovedNpcIds] = useState<Set<string>>(() => new Set(initialHydration.removedNpcIds));
    const [extraLocationIds, setExtraLocationIds] = useState<Set<string>>(() => new Set(initialHydration.extraLocationIds));
    const [removedLocationIds, setRemovedLocationIds] = useState<Set<string>>(() => new Set(initialHydration.removedLocationIds));

  const cast = useMemo(
        () => deriveSessionCast({
            campaign,
            selectedAdventure,
            selectedSceneIds,
            extraNpcIds,
            removedNpcIds,
            extraLocationIds,
            removedLocationIds,
        }),
        [campaign, selectedAdventure, selectedSceneIds, extraNpcIds, removedNpcIds, extraLocationIds, removedLocationIds]
    );
  const { activeNpcIds, activeLocationIds, resolvedNpcs, resolvedLocations, resolvedNpcCount, resolvedLocationCount } = cast;

  // Whether the GM has asked for the people and places step in a flow that lacks it.
  const [castStepOpen, setCastStepOpen] = useState(() => hasOwnCast(initialHydration));
  const goToReviewLink = (step: LazyChecklistStepId) => {
    if (step === 'entities') setCastStepOpen(true);
    setCurrentStep(step);
  };

    const toggleNpc = (id: string, wasAutoLinked: boolean) => {
        if (wasAutoLinked) setRemovedNpcIds(prev => toggleSetItem(prev, id));
        else setExtraNpcIds(prev => toggleSetItem(prev, id));
    };

    const toggleLocation = (id: string, wasAutoLinked: boolean) => {
        if (wasAutoLinked) setRemovedLocationIds(prev => toggleSetItem(prev, id));
        else setExtraLocationIds(prev => toggleSetItem(prev, id));
    };

    // ── Step 4: Plot threads ──────────────────────────────────────────────────
    const [selectedPlotIds, setSelectedPlotIds] = useState<Set<string>>(() => new Set(initialHydration.selectedPlotIds));

    const togglePlot = (id: string) => setSelectedPlotIds(prev => toggleSetItem(prev, id));

    // ── Lazy path: Strong Start & P4 cold open ────────────────────────────────
    const [strongStart, setStrongStart] = useState(initialHydration.strongStart);
  const [goLiveColdOpen, setGoLiveColdOpen] = useState(initialHydration.goLiveColdOpen);
    const {
        canDraftColdOpen,
        coldOpenPhase,
        handleDraftStrongStart,
        handleCancelDraft,
        resetColdOpenError,
    } = useColdOpenDraft({
        campaign,
        isMockMode,
        selectedAdventure,
        selectedSceneIds,
        selectedPlotIds,
        carriedThreads,
        resolvedNpcs,
        resolvedLocations,
    });
  // Putting the GM's words back changes the box, so it ends a draft in flight as typing there does.
  const strongStartUndo = useDraftUndo((change) => { handleCancelDraft(); setStrongStart(change); });
  const coldOpenUndo = useDraftUndo((change) => { handleCancelDraft(); setGoLiveColdOpen(change); });
  const withdrawStrongStart = strongStartUndo.withdraw;
  const withdrawColdOpen = coldOpenUndo.withdraw;
  const draftOpening = (before: string, change: (draft: string) => void, { noteDraft }: typeof coldOpenUndo) =>
    (style: StrongStartStyle, dormantPiece?: DormantPiece) => handleDraftStrongStart(style, (draft) => {
      change(draft);
      noteDraft(before, draft);
    }, dormantPiece);

    // ── Lazy path: Beats ──────────────────────────────────────────────────────
    // Local title-only list; turned into real Beat[] (unique ids, isCompleted:
    // false unless a resumed beat was already ticked, trimmed, blanks dropped)
    // at Go Live and attached to the SessionLog — the same array
    // components/views/session/SceneListPanel.tsx already renders and checks off.
    const [lazyBeats, setLazyBeats] = useState<DraftBeatItem[]>(() => [...initialHydration.lazyBeats]);
    const [beatDraft, setBeatDraft] = useState('');

    const addLazyBeat = useCallback(() => {
        const title = beatDraft.trim();
        if (!title) return;
        setLazyBeats(prev => [...prev, { id: newId(), title }]);
        setBeatDraft('');
    }, [beatDraft]);

    // §4.1 Scene Menu Generator: bulk-adds the checked drafts from
    // SceneMenuSuggestions in one go — title -> title, hook -> notes (Beat
    // already supports an optional `notes` field; see handleGoLive below).
    const addLazyBeatsFromMenu = useCallback((items: Array<{ title: string; notes?: string }>) => {
        if (items.length === 0) return;
        setLazyBeats(prev => [
            ...prev,
            ...items.map(item => ({ id: newId(), title: item.title, notes: item.notes })),
        ]);
    }, []);

    const updateLazyBeatTitle = useCallback((id: string, title: string) => {
        setLazyBeats(prev => prev.map(b => (b.id === id ? { ...b, title } : b)));
    }, []);

    const removeLazyBeat = useCallback((id: string) => {
        setLazyBeats(prev => prev.filter(b => b.id !== id));
    }, []);

  // ── Lazy path: Leads for tonight (step id `secretsCheck`) ─────────────────
  // A glance, not an editor (docs/design/lazy-dm-lens.md §2 step 4): the one
  // thing it writes is a new clue linked to nothing (persona story LAZ-J1-S3).
  // The leads the party has not learned (`leadsForTonight`): those tied to tonight's roster —
  // the same activeNpcIds/activeLocationIds the standard path persists as
  // plannedNpcIds/plannedLocationIds — then the unlinked ones "For any scene"
  // With an empty roster (a freeform lazy session, or an adventure whose
  // scenes carry no cast) every lead not learned is listed once.
  const tonightsLeads = useMemo<LeadsForTonight>(
    () => leadsForTonight(campaign, { npcIds: activeNpcIds, locationIds: activeLocationIds }),
    [campaign, activeNpcIds, activeLocationIds],
  );
  const tonightsLeadCount = tonightsLeads.tied.length + tonightsLeads.anyScene.length;

  // Jots a clue linked to nothing, through the same store call Leads & Lore's
  // New Entry makes, pinned to the wizard's own campaign (the Play dialog can
  // open the wizard on one that is not the open document). It joins "For any
  // scene" when the store hands the wizard its new campaign; the wizard
  // re-hydrates only on a change of campaign id or draft, so the Strong Start,
  // beats and every other choice stay as they are. The line being typed lives
  // here, like `beatDraft`, so it survives a trip to another step.
  const [clueDraft, setClueDraft] = useState('');
  const addAnySceneClue = useCallback(() => {
    const title = clueDraft.trim();
    if (!title) return;
    campaignService.inDocument(campaign.id, () =>
      campaignService.createSecret({ title, content: '', category: 'clue', linkedEntityIds: [] }));
    setClueDraft('');
  }, [campaign.id, clueDraft]);

    // ── Step 5: Review / title ────────────────────────────────────────────────
    // The "Outside a session" log is never a session, so it never
    // numbers this one.
    const sessionNumber = (campaign.sessionLogs ?? [])
        .filter(s => s?.id !== resumedDraftId && s?.status !== 'outside-session').length + 1;
    const defaultTitle = selectedAdventure
        ? `Session ${sessionNumber} — ${selectedAdventure.title}`
        : `Session ${sessionNumber}`;

    const [sessionTitle, setSessionTitle] = useState(initialHydration.sessionTitle);
    const [prepNotes, setPrepNotes] = useState(initialHydration.prepNotes);
    const effectiveTitle = sessionTitle.trim() || defaultTitle;
  const work: PrepWork = {
    selectedAdventureId, selectedSceneIds, extraNpcIds, removedNpcIds, extraLocationIds, removedLocationIds,
    selectedPlotIds, carriedThreadIds, strongStart, goLiveColdOpen, lazyBeats, sessionTitle, prepNotes,
  };
  const form = [...Object.values(work), lazyPrepOn, beatDraft, clueDraft];
  const isDraftSaved = savedForm?.every((part, index) => part === form[index]);
  const { markLoaded, switchScenes, markPersisted, discardThen } = useUnsavedPrep(initialHydration, work, [beatDraft, clueDraft], {
    onClose, adventures: campaign.adventures,
    isStored: () => !draftIdRef.current || storedStatus(campaign.id, draftIdRef.current) !== undefined,
  });
  const handleDismiss = () => void discardThen('Closing now loses it.', onClose);

    // Fills every wizard choice from a hydration (a resumed planned session, or
    // a fresh plan) — shared by the identity effect below and by Resume.
    const applyHydration = useCallback((next: DraftHydration) => {
        hasGoneLiveRef.current = false;
        createdHereRef.current = false;
        resetColdOpenError();
    withdrawStrongStart();
    withdrawColdOpen();
    setSavedForm(null);
        setDraftSaveError(null);
        draftIdRef.current = next.draftId;
        setResumedDraftId(next.draftId);
        setResumedTitle(next.resumedTitle);
        setCurrentStep('adventure');
        setCarriedThreadIds(new Set());
        setSelectedAdventureId(next.selectedAdventureId);
        setLazyPrepOn(next.lazyPrepOn);
        setSelectedSceneIds(new Set(next.selectedSceneIds));
        setExtraNpcIds(new Set(next.extraNpcIds));
        setRemovedNpcIds(new Set(next.removedNpcIds));
        setExtraLocationIds(new Set(next.extraLocationIds));
        setRemovedLocationIds(new Set(next.removedLocationIds));
    setCastStepOpen(hasOwnCast(next));
        setSelectedPlotIds(new Set(next.selectedPlotIds));
        setStrongStart(next.strongStart);
        setGoLiveColdOpen(next.goLiveColdOpen);
        setLazyBeats(next.lazyBeats);
    setBeatDraft(''); setClueDraft('');
        setSessionTitle(next.sessionTitle);
        setPrepNotes(next.prepNotes);
    markLoaded(next);
  }, [resetColdOpenError, withdrawStrongStart, withdrawColdOpen, markLoaded]);

    // Re-hydrate, and abort any draft in flight, if the active campaign or the
    // requested planned session changes while the wizard stays mounted.
    const lastIdentityRef = useRef({ campaignId: campaign.id, draftSessionId });
    useEffect(() => {
        if (
            lastIdentityRef.current.campaignId === campaign.id &&
            lastIdentityRef.current.draftSessionId === draftSessionId
        ) {
            return;
        }
        lastIdentityRef.current = { campaignId: campaign.id, draftSessionId };
        handleCancelDraft();
        applyHydration(computeDraftHydration(campaign, findResumableDraft(campaign, draftSessionId)));
        if (draftSessionId) draftIdRef.current = draftSessionId;
    }, [campaign, draftSessionId, handleCancelDraft, applyHydration]);

    // Resume, pressed beside a planned session on the first step: fills in that
    // session's saved choices. Its notes are untouched — Save draft and Go Live
    // send only what the wizard sets (persistDraftSession below).
  // It replaces what is on the form, so unsaved prep is asked about first.
  const resumeDraft = (id: string) => void discardThen('Opening another planned session replaces it.', () => {
    const draft = findResumableDraft(campaign, id);
    if (!draft || lastIdentityRef.current.campaignId !== campaign.id) return;
    handleCancelDraft();
    applyHydration(computeDraftHydration(campaign, draft));
  });

    // Planned sessions the GM can resume, newest first.
    const plannedSessions = useMemo(
        () => (campaign.sessionLogs ?? []).filter(s => s.status === 'planned').reverse(),
        [campaign.sessionLogs]
    );

    // ── Navigation ────────────────────────────────────────────────────────────
  const computeStepOrder = useCallback(
    () => stepOrder(lazyPrepOn, selectedAdventureId !== null, castStepOpen),
    [lazyPrepOn, selectedAdventureId, castStepOpen],
  );

    const goNext = useCallback(() => {
        const steps = computeStepOrder();
        const idx = steps.indexOf(currentStep);
        if (idx < steps.length - 1) setCurrentStep(steps[idx + 1]);
    }, [computeStepOrder, currentStep]);

    const goPrev = useCallback(() => {
        const steps = computeStepOrder();
        const idx = steps.indexOf(currentStep);
        if (idx > 0) setCurrentStep(steps[idx - 1]);
    }, [computeStepOrder, currentStep]);

    const isLastStep = useCallback(() => {
        const steps = computeStepOrder();
        return steps.indexOf(currentStep) === steps.length - 1;
    }, [computeStepOrder, currentStep]);

    // Display dot for a step — check if it's in the active flow
    const activeSteps = useMemo(() => computeStepOrder(), [computeStepOrder]);
    const displayIndex = activeSteps.indexOf(currentStep);
    // Derived from the active (possibly adventure-less, shortened) step order rather than
    // the fixed STEP_ORDER, so Back/Next reflect the flow actually being shown.
    const canGoPrev = displayIndex > 0;

    // ── Go Live ───────────────────────────────────────────────────────────────
  // plannedNpcIds and plannedLocationIds are the curated result of step 3
  // (extra + auto-linked NPCs/locations minus anything the DM removed);
  // `utils/sessionRoster.ts` says how the Session Runner reads them.
    // Guards against a double-click minting two session logs — Go Live is a
    // one-way door (it also calls campaignService.goLive), so firing it twice
    // must never create a second session.
    const hasGoneLiveRef = useRef(false);
    // True once this sitting's own Save draft created the planned session. Its
    // beats are only what this wizard wrote, so they follow the lazy-prep rule
    // below exactly as they would had Go Live created the session.
    const createdHereRef = useRef(false);

  const persistDraftSession = (): string | null => {
    setSavedForm(null);
        setDraftSaveError(null);
        const outcome = persistPrepDraftInCampaign({
            campaignId: campaign.id,
            existingId: draftIdRef.current,
            createdHere: createdHereRef.current,
            effectiveTitle,
            selectedAdventureId,
            selectedSceneIds,
            selectedPlotIds,
            prepNotes,
            activeNpcIds,
            activeLocationIds,
            lazyPrepOn,
            strongStart,
            goLiveColdOpen,
            lazyBeats,
            carriedThreads,
        });
        if (!outcome.sessionId) {
            if (outcome.error) setDraftSaveError(outcome.error);
            return null;
        }
        if (outcome.createdNew) {
            draftIdRef.current = outcome.sessionId;
            createdHereRef.current = true;
            setResumedDraftId(outcome.sessionId);
        }
    markPersisted(lazyPrepOn, createdHereRef.current);
        return outcome.sessionId;
  };

  const handleSaveDraft = () => {
        if (hasGoneLiveRef.current) return;
        const sessionId = persistDraftSession();
        if (!sessionId) return;
    setSavedForm(form);
        onSaveDraft?.(sessionId);
  };

  const handleGoLive = () => {
        if (hasGoneLiveRef.current) return;
        const sessionId = persistDraftSession();
        if (!sessionId) return;
        campaignService.inDocument(campaign.id, () => campaignService.goLive(sessionId));
        // A rejected save or a store error leaves the action pressable.
        hasGoneLiveRef.current = true;
        onComplete(sessionId);
  };

    return (
    <DialogShell isOpen={true} onClose={handleDismiss} ariaLabel="Session Prep Wizard">
            {/* A steady height, so stepping through the wizard doesn't re-centre the panel; less the
                status banners' stack while one shows (utils/bannerStack), so the footer stays in view. */}
            <DialogPanel size="lg" className="h-[calc(100dvh-1rem)] sm:h-auto sm:min-h-[min(40rem,calc(100dvh_-_3rem_-_var(--rw-banner-stack,0px)))]">
                <DialogHeader
                    icon="Live"
                    eyebrow={`Session ${sessionNumber}`}
                    title="Session Prep Wizard"
          onClose={handleDismiss}
                    closeLabel="Close"
                >
                    <StepIndicator
                        ariaLabel="Wizard steps"
                        className="mt-4"
                        steps={activeSteps.map(step => ({ label: STEP_LABELS[step] }))}
                        activeStep={displayIndex}
                        onStepClick={index => setCurrentStep(activeSteps[index])}
                        allowSkipAhead
                    />
                </DialogHeader>

                <DialogBody className="space-y-4">
                    {currentStep === 'adventure' && (
                        <PrepStepAdventure
                            campaign={campaign}
                            resumedTitle={resumedTitle}
                            resumedDraftId={resumedDraftId}
                            plannedSessions={plannedSessions}
                            onResumeDraft={resumeDraft}
                            continuityThreads={continuityThreads}
                            carriedThreadIds={carriedThreadIds}
                            onToggleCarriedThread={toggleCarriedThread}
                            onCarryAllThreads={() => setCarriedThreadIds(new Set(continuityThreads.map(t => t.id)))}
                            onCarryNoThreads={() => setCarriedThreadIds(new Set())}
                            lazyPrepOn={lazyPrepOn}
              onToggleLazyPrep={toggleLazyPrep}
                            selectedAdventureId={selectedAdventureId}
                            onSelectAdventure={handleSelectAdventure}
                        />
                    )}

                    {currentStep === 'strongStart' && (
                        <PrepStepStrongStart
                            campaign={campaign}
                            strongStart={strongStart}
                            onChangeStrongStart={setStrongStart}
                            canDraftColdOpen={canDraftColdOpen}
                            coldOpenPhase={coldOpenPhase}
              onSelectStyle={draftOpening(strongStart, setStrongStart, strongStartUndo)}
              putMineBack={strongStartUndo.putMineBack}
                            onCancelDraft={handleCancelDraft}
                        />
                    )}

                    {currentStep === 'beats' && (
                        <PrepStepBeats
                            campaign={campaign}
                            isMockMode={isMockMode}
                            lazyBeats={lazyBeats}
                            beatDraft={beatDraft}
                            onChangeBeatDraft={setBeatDraft}
                            onAddBeat={addLazyBeat}
                            onAddBeatsFromMenu={addLazyBeatsFromMenu}
                            onUpdateBeatTitle={updateLazyBeatTitle}
                            onRemoveBeat={removeLazyBeat}
                        />
                    )}

                    {currentStep === 'secretsCheck' && (
                        <PrepStepSecrets
              tonightsLeads={tonightsLeads} clueDraft={clueDraft} onChangeClueDraft={setClueDraft} onAddClue={addAnySceneClue}
                            stepTitle={STEP_LABELS.secretsCheck}
                        />
                    )}

                    {currentStep === 'scenes' && selectedAdventure && (
                        <PrepStepScenes
                            selectedAdventure={selectedAdventure}
                            selectedSceneIds={selectedSceneIds}
                            onToggleScene={toggleScene}
                            onSelectAllScenes={selectAllScenes}
                            onDeselectAllScenes={deselectAllScenes}
                        />
                    )}

                    {currentStep === 'entities' && (
                        <PrepStepCast
                            campaign={campaign}
              cast={cast}
                            extraNpcIds={extraNpcIds}
                            extraLocationIds={extraLocationIds}
              hasScenes={selectedSceneIds.size > 0}
                            onToggleNpc={toggleNpc}
                            onToggleLocation={toggleLocation}
                        />
                    )}

                    {currentStep === 'plots' && (
                        <PrepStepPlots
                            plots={campaign.plots}
                            selectedPlotIds={selectedPlotIds}
                            onTogglePlot={togglePlot}
                        />
                    )}

                    {currentStep === 'review' && (
                        <PrepStepReviewGoLive
                            campaign={campaign}
                            sessionTitle={sessionTitle}
                            defaultTitle={defaultTitle}
                            onChangeSessionTitle={setSessionTitle}
                            lazyPrepOn={lazyPrepOn}
                            strongStart={strongStart}
                            goLiveColdOpen={goLiveColdOpen}
                            onChangeGoLiveColdOpen={setGoLiveColdOpen}
                            canDraftColdOpen={canDraftColdOpen}
                            coldOpenPhase={coldOpenPhase}
              onSelectColdOpenStyle={draftOpening(goLiveColdOpen, setGoLiveColdOpen, coldOpenUndo)}
              putMineBack={coldOpenUndo.putMineBack}
                            onCancelDraft={handleCancelDraft}
                            lazyBeats={lazyBeats}
                            selectedAdventure={selectedAdventure}
                            selectedSceneIds={selectedSceneIds}
                            tonightsLeadCount={tonightsLeadCount}
                            activeLocationIds={activeLocationIds}
                            activeNpcIds={activeNpcIds}
                            resolvedNpcCount={resolvedNpcCount}
                            resolvedLocationCount={resolvedLocationCount}
                            selectedPlotIds={selectedPlotIds}
                            carriedThreads={carriedThreads}
                            prepNotes={prepNotes}
                            onChangePrepNotes={setPrepNotes}
                            onNavigateChecklistStep={goToReviewLink}
                        />
                    )}

                    {draftSaveError && (
                        <p role="alert" className="mt-4 text-sm text-amber-200">{draftSaveError}</p>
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
              <Button onClick={handleDismiss} variant="ghost">
                Cancel
              </Button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
            {isDraftSaved && (
                            <span role="status" className="text-xs text-emerald-300">
                                Draft saved
                            </span>
                        )}
                        <Button onClick={handleSaveDraft} variant="secondary">
                            Save draft
                        </Button>
                        {isLastStep() ? (
                            <Button onClick={handleGoLive}>
                                <Icons.Play className="mr-2 h-4 w-4" />
                                Go Live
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
