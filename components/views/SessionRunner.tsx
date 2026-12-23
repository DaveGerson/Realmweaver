
import React, { useState, useMemo, useCallback, useEffect, useRef, Suspense } from 'react';
import type { Campaign, Scene, SessionLog, NPC, PlotSessionStatus, SessionStage, Beat } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody, DialogFooter } from '@/components/common/DialogFrame';
// Lazy-loaded — only bundled when the session end flow is triggered
const SessionEndWizard = React.lazy(() => import('@/components/dialogs/SessionEndWizard').then(m => ({ default: m.SessionEndWizard })));
import { createDefaultLocation, createDefaultNpc } from '@/utils/entityUtils';
import { isFeatureVisible } from '@/utils/dmStyleUtils';
import { getLastRecappedSession, resolveSceneById, countPcSpotlightInSession } from '@/utils/storyDerivations';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { SceneListPanel } from './session/SceneListPanel';
import type { SpotlightTonightEntry } from './session/SceneListPanel';
import { ActiveScenePanel } from './session/ActiveScenePanel';
import { CombatDrawer } from './session/CombatDrawer';
import { PreparedFightPanel } from './session/PreparedFightPanel';
import { useSessionFight } from './session/useSessionFight';
import { QuickToolsPanel } from './session/QuickToolsPanel';
import { RunningLog } from './session/RunningLog';
import { WorldResearchView } from './session/WorldResearchView';
import { linkedPlotIds, sessionPlotIds } from '@/utils/sessionPlots';
import { expectedTonight, notShownInScene, peopleHere, sceneCastHere, sceneRoster } from '@/utils/sessionRoster';

/** A session log written before the Stage existed reads as an empty Stage. */
const EMPTY_STAGE: SessionStage = { npcIds: [] };

function buildStageSummary(
    activeScene: Scene | undefined,
    presentLocationName: string | undefined,
    presentNpcs: NPC[],
    stage: SessionStage
): string | undefined {
    const parts: string[] = [];
    if (activeScene) parts.push(`The current scene is "${activeScene.title}".`);
    const placeName = presentLocationName ?? (stage.place?.trim() || null);
    if (placeName) parts.push(`The party is at ${placeName}.`);
    if (presentNpcs.length > 0) parts.push(`Present: ${presentNpcs.map(n => n.name).join(', ')}.`);
    const focus = stage.focus?.trim();
    if (focus) parts.push(`Right now: ${focus}`);
    return parts.length > 0 ? parts.join(' ') : undefined;
}

interface SessionRunnerProps {
    campaign: Campaign;
    sessionLog: SessionLog;
    isMockMode: boolean;
    onEndSession: () => void;
    onOpenCoach?: () => void;
    onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

export const SessionRunner: React.FC<SessionRunnerProps> = ({
    campaign,
    sessionLog,
    isMockMode,
    onEndSession,
    onOpenCoach,
    onNavigate,
}) => {
    // Derive feature visibility from campaign's DM style settings
    const _dmStyle = campaign.dmStyle ?? 'standard';
    const _featureOverrides = campaign.featureOverrides ?? {};
    const canShowCombatTracker = isFeatureVisible('combat-tracker', _dmStyle, _featureOverrides);
    const canShowSecretsTracker = isFeatureVisible('secrets-tracker', _dmStyle, _featureOverrides);

    // Session timer — M21: use persisted startedAt from sessionLog so the timer
    // survives navigation away and back. Fall back to Date.now() only if not set yet.
    const startedAtRef = useRef<number>(
        sessionLog.startedAt
            ? new Date(sessionLog.startedAt).getTime()
            : Date.now()
    );
    const [elapsedMinutes, setElapsedMinutes] = useState(0);

    // Persist the start timestamp on first mount when it is not already saved
    useEffect(() => {
        if (!sessionLog.startedAt) {
            campaignService.setSessionStartedAt(sessionLog.id, new Date(startedAtRef.current).toISOString());
        }
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const tick = () => {
            setElapsedMinutes(Math.floor((Date.now() - startedAtRef.current) / 60000));
        };
        tick();
        const id = setInterval(tick, 60000);
        return () => clearInterval(id);
    }, []);

    const elapsedDisplay = (() => {
        const h = Math.floor(elapsedMinutes / 60);
        const m = elapsedMinutes % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    })();

    // Top-level UI state
    const [showEndWizard, setShowEndWizard] = useState(false);
    const [showLoreDrawer, setShowLoreDrawer] = useState(false);
    const [mobileTab, setMobileTab] = useState<'scenes' | 'active' | 'tools'>('active');

    // Plot session status tracking (persisted on sessionLog)
    const plotSessionStatus = sessionLog.plotProgressions || {};

    // --- Derived data ---

    // Tonight's main adventure (the header). It is context, not a constraint:
    // scenes in tonight's list and the active scene are resolved campaign-wide
    // (docs/design/unstructured-play.md — the scene menu).
    const adventure = useMemo(() =>
        sessionLog.adventureId
            ? campaign.adventures.find(a => a.id === sessionLog.adventureId) || null
            : null,
        [campaign.adventures, sessionLog.adventureId]
    );

    const plannedScenes = useMemo(() =>
        sessionLog.plannedSceneIds
            .map(id => resolveSceneById(campaign, id)?.scene)
            .filter((s): s is Scene => !!s),
        // resolveSceneById reads only campaign.adventures.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [campaign.adventures, sessionLog.plannedSceneIds]
    );

    const activeSceneResolved = useMemo(
        () => resolveSceneById(campaign, campaign.activeSceneId),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [campaign.adventures, campaign.activeSceneId]
    );
    const activeScene = activeSceneResolved?.scene ?? null;
    const activeSceneAdventureTitle =
        activeSceneResolved && activeSceneResolved.adventure.id !== sessionLog.adventureId
            ? activeSceneResolved.adventure.title
            : null;

  // The scene's own people and place, less anyone taken out of tonight in prep or made up in it and not
  // met yet. The Stage's pickers offer whoever that leaves out first, then whoever is planned but in no scene.
  const activeSceneRoster = useMemo(
    () => activeScene && { ...sceneRoster(sessionLog, activeScene), npcIds: sceneCastHere(campaign, sessionLog, activeScene) },
    [activeScene, campaign, sessionLog],
  );
  const leftOut = useMemo(() => notShownInScene(campaign, sessionLog, activeScene), [campaign, sessionLog, activeScene]);
  const expected = useMemo(() => expectedTonight(campaign, sessionLog), [campaign, sessionLog]);
  const activeSceneLocation = useMemo(
    () => campaign.locations.find(l => l.id === activeSceneRoster?.locationId) ?? null,
    [activeSceneRoster, campaign.locations],
  );
  const activeSceneNpcs = useMemo(
    () => (activeSceneRoster?.npcIds ?? [])
      .map(id => campaign.npcs.find(n => n.id === id))
      .filter((n): n is NPC => !!n),
    [activeSceneRoster, campaign.npcs],
  );

    // --- The Stage (unstructured play) ---
    // The live where/who/what of the table, layered over the scene: the
    // Stage's place wins when set, and everyone the DM put on stage joins the
    // scene's own cast. A freeform session runs on the Stage alone.
    const stage = sessionLog.stage ?? EMPTY_STAGE;

    const stageLocation = useMemo(
        () => (stage.locationId ? campaign.locations.find(l => l.id === stage.locationId) ?? null : null),
        [campaign.locations, stage.locationId]
    );
    const presentLocation = stageLocation ?? activeSceneLocation;

    const stageNpcs = useMemo(
        () => stage.npcIds.map(id => campaign.npcs.find(n => n.id === id)).filter((n): n is NPC => !!n),
        [campaign.npcs, stage.npcIds]
    );

  const presentNpcs = useMemo(() => peopleHere(campaign, sessionLog, activeScene), [campaign, sessionLog, activeScene]);

    const presentNpcIds = useMemo(() => presentNpcs.map(n => n.id), [presentNpcs]);

    const sceneNpcRelationshipMap = useMemo(() => {
        const presentIds = new Set(presentNpcs.map(n => n.id));
        const map = new Map<string, { relationType: string; targetId: string; targetName: string }[]>();
        for (const npc of presentNpcs) {
            const rels = (npc.relationships ?? []).filter(r => presentIds.has(r.targetId));
            if (rels.length > 0) {
                map.set(npc.id, rels.map(r => ({
                    relationType: r.relationType,
                    targetId: r.targetId,
                    targetName: campaign.npcs.find(n => n.id === r.targetId)?.name ?? r.targetId,
                })));
            }
        }
        return map;
    }, [presentNpcs, campaign.npcs]);

    const castDynamicsSummary = useMemo(() => {
        if (sceneNpcRelationshipMap.size === 0) return null;
        const parts: string[] = [];
        for (const [npcId, rels] of sceneNpcRelationshipMap) {
            const npcName = presentNpcs.find(n => n.id === npcId)?.name ?? npcId;
            for (const r of rels) {
                parts.push(`${npcName} ${r.relationType.toLowerCase()}s ${r.targetName}`);
            }
        }
        if (parts.length === 0) return null;
        return 'Cast dynamics: ' + parts.join('. ') + '.';
    }, [sceneNpcRelationshipMap, presentNpcs]);

    // One line about what is on stage right now, for the zero-prompt tools
    // (Complicate This, GM Intrusion). Built from the Stage as well as the
    // scene, so it exists in a freeform session with no scene at all.
    const stageSummary = useMemo(
        () => buildStageSummary(activeScene, presentLocation?.name, presentNpcs, stage),
        [activeScene, presentLocation?.name, presentNpcs, stage]
    );

    const activeSceneIndex = sessionLog.plannedSceneIds.indexOf(campaign.activeSceneId ?? '');
    const hasNextScene = activeSceneIndex !== -1 && activeSceneIndex < sessionLog.plannedSceneIds.length - 1;

    const spotlightTonight = useMemo<SpotlightTonightEntry[]>(() => {
        const pcs = campaign.playerCharacters ?? [];
        if (pcs.length === 0) return [];
        const counts = countPcSpotlightInSession(campaign, sessionLog);
        return pcs.map(pc => ({
            pcId: pc.id,
            pcName: pc.characterSocial?.characterName?.trim() || 'Unnamed character',
            count: counts.get(pc.id) ?? 0,
        }));
    }, [campaign, sessionLog]);

  // Active Plots in Quick Tools, so their clocks can be ticked at the table. The end-of-session
  // review reads the same list.
  const activePlotIds = useMemo(
    () => sessionPlotIds(sessionLog, campaign.plots),
    [sessionLog, campaign.plots],
  );
  const activePlotsFromCampaign = activePlotIds.length > 0 && linkedPlotIds(sessionLog, campaign.plots).length === 0;

  const previousSession = useMemo(() => getLastRecappedSession(campaign), [campaign]);

    // --- Handlers ---

    // A menu, not a track: entering a scene leaves the previous one started
    // (not finished) and clears the Stage — the scene now says where we are.
    const handleSelectScene = (sceneId: string) => {
        campaignService.enterScene(sceneId);
    };

    const handleAdvanceScene = () => {
        campaignService.advanceScene();
    };

    const handleFinishScene = useCallback(() => {
        campaignService.leaveScene({ complete: true });
    }, []);

    const handleSetAsideScene = useCallback(() => {
        campaignService.leaveScene({ complete: false });
    }, []);

    const handleAddScene = useCallback((sceneId: string) => {
        campaignService.addPlannedScene(sceneId);
    }, []);

    const handleRemoveScene = useCallback((sceneId: string) => {
        campaignService.removePlannedScene(sceneId);
    }, []);

    const handlePlayBeat = useCallback((beat: Beat) => {
        campaignService.setStageFocus(beat.title);
    }, []);

    const handleSetStageLocation = useCallback((locationId: string | null, place?: string) => {
        campaignService.setStageLocation(locationId, place);
    }, []);

    const handleAddNpcToStage = useCallback((npcId: string) => {
        campaignService.addNpcToStage(npcId);
    }, []);

  const handleNameNpc = useCallback((name: string) => {
    const { id: _unusedId, ...defaults } = createDefaultNpc();
    void _unusedId;
    campaignService.bringIntoScene(campaignService.createNpc({ ...defaults, name }));
  }, []);

  const handleRemoveNpcFromStage = useCallback((npcId: string) => {
    campaignService.removeNpcFromStage(npcId);
  }, []);

    const handleSetStageFocus = useCallback((focus: string) => {
        campaignService.setStageFocus(focus);
    }, []);

    // Improv becomes canon: a place typed at the table turns into a Location
  // the party can come back to, and the Stage now points at it. What is happening there is
  // tonight's moment and stays on the Stage and in the log.
    const handleSaveFreeformPlace = useCallback(() => {
        const place = stage.place?.trim();
        if (!place) return;
        const { id: _unusedId, ...defaults } = createDefaultLocation();
        void _unusedId;
        const locationId = campaignService.createLocation({
            ...defaults,
            name: place,
        });
        campaignService.setStageLocation(locationId);
  }, [stage.place]);

    const handleTickPlotClock = useCallback((plotId: string) => {
        campaignService.tickPlotClock(plotId);
    }, []);

    const handleEndSession = () => {
        setShowEndWizard(true);
    };

  const fight = useSessionFight({ campaign, sessionLog, activeScene });

    const cyclePlotStatus = useCallback((plotId: string) => {
        const current = plotSessionStatus[plotId] || 'unchanged';
        const next: PlotSessionStatus =
            current === 'unchanged' ? 'advanced' :
            current === 'advanced' ? 'stalled' :
            'unchanged';
        campaignService.updatePlotProgression(plotId, next);
    }, [plotSessionStatus]);

    return (
        <section aria-label="Live session workspace" className="@container/runner relative flex h-full min-w-0 flex-col">
            {/* Give the title its own line when the runner shares a narrow workspace with the app sidebar. */}
            <div className="surface-glass relative z-40 grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 border-b border-white/[0.07] px-3 py-2 @2xl/runner:flex @min-[60rem]/runner:gap-3 @min-[60rem]/runner:px-6 @min-[60rem]/runner:py-3">
                <h1 className="col-span-2 min-w-0 break-words font-display text-xl font-semibold leading-tight text-slate-50 @2xl/runner:order-2 @2xl/runner:truncate @min-[60rem]/runner:text-2xl">{sessionLog.title}</h1>
                <span className="inline-flex shrink-0 items-center gap-1.5 justify-self-start rounded-full border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-rose-200 @2xl/runner:order-1">
                    <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-70"></span>
                        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-400"></span>
                    </span>
                    Live
                </span>
                {adventure && (
                    <span className="order-3 hidden truncate text-sm text-slate-400 @min-[60rem]/runner:inline">
                        — {adventure.title}
                    </span>
                )}
                <span className="order-4 hidden shrink-0 rounded-md border border-white/[0.08] bg-slate-950/60 px-2 py-0.5 font-mono text-xs tabular-nums text-amber-200 @min-[60rem]/runner:inline" title="Elapsed session time">
                    {elapsedDisplay}
                </span>
                <div className="order-5 flex shrink-0 items-center justify-self-end gap-1.5 @2xl/runner:ml-auto @min-[60rem]/runner:gap-2">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setShowLoreDrawer(true)}
                    >
                        <Icons.Search className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                        Look up lore
                    </Button>
                    {onOpenCoach && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onOpenCoach}
                            className="hidden @min-[60rem]/runner:inline-flex"
                        >
                            <Icons.Coach className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                            DM Coach
                        </Button>
                    )}

                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleEndSession}
                        aria-label="End Session"
                        title="End Session"
                        className="h-10 @min-[60rem]/runner:h-auto"
                    >
                        <Icons.Stop className="w-4 h-4" aria-hidden="true" />
            <span className="ml-1.5 hidden @min-[21rem]/runner:inline">End Session</span>
                    </Button>
                </div>
            </div>

            {/* Mobile Tab Bar */}
            <div className="@min-[60rem]/runner:hidden flex-shrink-0 flex border-b border-white/[0.07] bg-slate-950/40">
                {([
                    { id: 'scenes' as const, label: 'Scenes', icon: <Icons.Scenes className="w-4 h-4" aria-hidden="true" /> },
                    { id: 'active' as const, label: 'Active', icon: <Icons.Play className="w-4 h-4" aria-hidden="true" /> },
                    { id: 'tools' as const, label: 'Tools', icon: <Icons.Sparkles className="w-4 h-4" aria-hidden="true" /> },
                ] as const).map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setMobileTab(tab.id)}
                        aria-pressed={mobileTab === tab.id}
                        className={twMerge(
                            'relative flex-1 flex flex-col items-center gap-0.5 py-2 text-xs font-medium transition-colors min-h-[44px]',
                            'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70',
                            mobileTab === tab.id
                                ? 'text-amber-200 bg-white/[0.04]'
                                : 'text-slate-400 hover:text-slate-200'
                        )}
                    >
                        {tab.icon}
                        {tab.label}
                        {mobileTab === tab.id && (
                            <span aria-hidden="true" className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-amber-300 shadow-[0_0_10px_rgb(246_212_126/0.6)]" />
                        )}
                    </button>
                ))}
            </div>

            {/* Two 16rem rails need a 60rem workspace to leave the scene at least 28rem. */}
            <div className="flex-1 flex overflow-hidden">
                <SceneListPanel
                    plannedScenes={plannedScenes}
                    activeSceneId={campaign.activeSceneId}
                    campaign={campaign}
                    sessionLog={sessionLog}
                    mobileTab={mobileTab}
                    onSelectScene={handleSelectScene}
                    onNavigate={onNavigate}
                    onAddScene={handleAddScene}
                    onRemoveScene={handleRemoveScene}
                    onPlayBeat={handlePlayBeat}
                    spotlightTonight={spotlightTonight}
                />

                <ActiveScenePanel
                    activeScene={activeScene}
                    activeSceneLocation={activeSceneLocation}
                    activeSceneNpcs={activeSceneNpcs}
                    sceneNpcRelationshipMap={sceneNpcRelationshipMap}
                    castDynamicsSummary={castDynamicsSummary}
                    campaign={campaign}
                    previousSession={previousSession}
          sessionLog={sessionLog}
                    mobileTab={mobileTab}
                    onAdvanceScene={handleAdvanceScene}
                    onNavigate={onNavigate}
                    stage={stage}
                    stageNpcs={stageNpcs}
                    presentNpcs={presentNpcs}
                    presentLocation={presentLocation}
          leftOut={leftOut}
          expected={expected}
                    activeSceneAdventureTitle={activeSceneAdventureTitle}
                    hasNextScene={hasNextScene}
                    onFinishScene={handleFinishScene}
                    onSetAsideScene={handleSetAsideScene}
                    onSetStageLocation={handleSetStageLocation}
                    onAddNpcToStage={handleAddNpcToStage}
          onNameNpc={handleNameNpc}
                    onRemoveNpcFromStage={handleRemoveNpcFromStage}
                    onSetStageFocus={handleSetStageFocus}
                    onSaveFreeformPlace={handleSaveFreeformPlace}
          preparedFight={activeScene?.encounter && fight.prepared && (
            <PreparedFightPanel plan={activeScene.encounter} prepared={fight.prepared} zones={fight.preparedZones} />
          )}
                />

                <QuickToolsPanel
                    campaign={campaign}
                    sessionLog={sessionLog}
                    activeScene={activeScene}
                    activeSceneNpcs={presentNpcs}
                    plotSessionStatus={plotSessionStatus}
                    isMockMode={isMockMode}
                    mobileTab={mobileTab}
                    canShowCombatTracker={canShowCombatTracker}
                    canShowSecretsTracker={canShowSecretsTracker}
                    onOpenCoach={onOpenCoach}
          onOpenCombat={fight.open}
                    onCyclePlotStatus={cyclePlotStatus}
                    onNavigate={onNavigate}
                    stageSummary={stageSummary}
                    presentNpcIds={presentNpcIds}
                    onTickPlotClock={handleTickPlotClock}
                    activePlotIds={activePlotIds}
                    activePlotsFromCampaign={activePlotsFromCampaign}
                />
            </div>

      <RunningLog campaign={campaign} sessionLog={sessionLog} mobileTab={mobileTab} onNavigate={onNavigate} />

            {/* Session End Wizard */}
            {showEndWizard && (
                <Suspense fallback={null}>
          <SessionEndWizard key={JSON.stringify([campaign.id, sessionLog.id])}
                        campaign={campaign}
                        sessionLog={sessionLog}
                        isMockMode={isMockMode}
                        onComplete={onEndSession}
                        onCancel={() => setShowEndWizard(false)}
                    />
                </Suspense>
            )}

      <CombatDrawer campaign={campaign} fight={fight} onStage={presentNpcs} />

            {/* In-Place Lore Lookup Drawer */}
            <DialogShell
                isOpen={showLoreDrawer}
                onClose={() => setShowLoreDrawer(false)}
                ariaLabel="Look up lore"
        fitKeyboard
            >
                <DialogPanel size="xl">
                    <DialogHeader
                        icon="Search"
                        eyebrow="Session Reference"
                        title="Look up lore"
            description="Search what you wrote and what came up in play, without leaving the table."
                        onClose={() => setShowLoreDrawer(false)}
                        closeLabel="Close lore lookup"
                    />
                    <DialogBody className="space-y-4">
                        <WorldResearchView
                            campaign={campaign}
                            presentLocationName={presentLocation?.name ?? (stage.place?.trim() || null)}
                            presentNpcs={presentNpcs}
                            onNavigate={onNavigate}
                        />
                    </DialogBody>
                    <DialogFooter>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setShowLoreDrawer(false)}
                        >
                            Return to table
                        </Button>
                    </DialogFooter>
                </DialogPanel>
            </DialogShell>
        </section>
    );
};
