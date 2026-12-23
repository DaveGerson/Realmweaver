
import React, { useState, useMemo, useCallback, useEffect, useRef, Suspense } from 'react';
import type { Campaign, Scene, SessionLog, NPC, Combatant, CombatantType, Encounter, PlotSessionStatus, SessionStage, Beat } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { CombatTracker } from '@/components/tools/CombatTracker';
import { PlannedFightBar } from '@/components/tools/PlannedFightBar';
import { buildCombatant, combatantDataFromNpc } from '@/utils/combatants';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody, DialogFooter } from '@/components/common/DialogFrame';
import { inputBaseClasses } from '@/components/common/Textarea';
// Lazy-loaded — only bundled when the session end flow is triggered
const SessionEndWizard = React.lazy(() => import('@/components/dialogs/SessionEndWizard').then(m => ({ default: m.SessionEndWizard })));
import { estimatePcHp, createDefaultLocation } from '@/utils/entityUtils';
import { isFeatureVisible } from '@/utils/dmStyleUtils';
import { resolveSceneById, countPcSpotlightInSession } from '@/utils/storyDerivations';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { SceneListPanel } from './session/SceneListPanel';
import type { SpotlightTonightEntry } from './session/SceneListPanel';
import { ActiveScenePanel } from './session/ActiveScenePanel';
import { QuickToolsPanel } from './session/QuickToolsPanel';
import { RunningLog } from './session/RunningLog';
import { newId } from '@/utils/newId';
import { linkedPlotIds, sessionPlotIds } from '@/utils/sessionPlots';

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

function handleQuickMenuKeyDown(
    e: React.KeyboardEvent<HTMLDivElement>,
    closeMenu: () => void
): void {
    if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
        return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLElement);
    const nextIdx =
        currentIdx < 0
            ? e.key === 'ArrowDown'
                ? 0
                : items.length - 1
            : (currentIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[nextIdx]?.focus();
}

export interface WorldResearchViewProps {
    campaign: Campaign;
    presentLocationName?: string | null;
    presentNpcs?: NPC[];
    onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

export const WorldResearchView: React.FC<WorldResearchViewProps> = ({
    campaign,
    presentLocationName,
    presentNpcs = [],
    onNavigate,
}) => {
    const [query, setQuery] = useState('');

    const loreEntries = useMemo(() => {
        const items: { id: string; type: QuickCardEntityType; entityId: string; kind: string; title: string; summary: string }[] = [];
        for (const article of campaign.articles ?? []) {
            items.push({
                id: `article:${article.id}`,
                type: 'article',
                entityId: article.id,
                kind: 'Lore Article',
                title: article.title,
                summary: article.content || '',
            });
        }
        for (const faction of campaign.factions ?? []) {
            items.push({
                id: `faction:${faction.id}`,
                type: 'faction',
                entityId: faction.id,
                kind: 'Faction',
                title: faction.name,
                summary: [faction.description, faction.goals].filter(Boolean).join(' · '),
            });
        }
        for (const npc of campaign.npcs ?? []) {
            items.push({
                id: `npc:${npc.id}`,
                type: 'npc',
                entityId: npc.id,
                kind: 'NPC',
                title: npc.name,
                summary: [npc.description, npc.motivations, npc.traits].filter(Boolean).join(' · '),
            });
        }
        for (const loc of campaign.locations ?? []) {
            items.push({
                id: `location:${loc.id}`,
                type: 'location',
                entityId: loc.id,
                kind: 'Location',
                title: loc.name,
                summary: loc.description || '',
            });
        }
        for (const item of campaign.items ?? []) {
            items.push({
                id: `item:${item.id}`,
                type: 'item',
                entityId: item.id,
                kind: 'Item',
                title: item.name,
                summary: [item.description, item.properties].filter(Boolean).join(' · '),
            });
        }
        return items;
    }, [campaign.articles, campaign.factions, campaign.npcs, campaign.locations, campaign.items]);

    const filteredEntries = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return loreEntries.slice(0, 8);
        return loreEntries
            .filter(entry => entry.title.toLowerCase().includes(q) || entry.summary.toLowerCase().includes(q) || entry.kind.toLowerCase().includes(q))
            .slice(0, 12);
    }, [loreEntries, query]);

    const quickPrompts = useMemo(() => {
        const chips: string[] = [];
        if (presentLocationName) chips.push(presentLocationName);
        for (const npc of presentNpcs.slice(0, 4)) {
            if (npc.name && !chips.includes(npc.name)) chips.push(npc.name);
        }
        return chips;
    }, [presentLocationName, presentNpcs]);

    return (
        <section aria-label="Lore Research" className="space-y-4">
            <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-[0.16em] text-amber-300/90" htmlFor="session-lore-search">
                    Search campaign lore
                </label>
                <div className="relative">
                    <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input
                        id="session-lore-search"
                        type="search"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Search NPCs, places, factions, lore articles…"
                        aria-label="Search campaign lore"
                        className={twMerge(inputBaseClasses, 'w-full pl-9 pr-3 py-2 text-sm')}
                    />
                </div>
                {quickPrompts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-xs text-slate-400">On stage:</span>
                        {quickPrompts.map(label => (
                            <Button
                                key={label}
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setQuery(label)}
                                className="h-7 px-2.5 text-xs text-amber-200 hover:text-amber-100"
                            >
                                {label}
                            </Button>
                        ))}
                    </div>
                )}
            </div>

            {filteredEntries.length > 0 ? (
                <ul className="space-y-2" aria-label="Campaign lore matches">
                    {filteredEntries.map(entry => (
                        <li key={entry.id} className="rounded-xl border border-white/[0.08] bg-slate-800/60 p-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                                <h4 className="font-serif text-base font-semibold text-amber-100">
                                    {onNavigate ? (
                                        <button
                                            type="button"
                                            onClick={() => onNavigate(entry.type, entry.entityId)}
                                            className="rounded text-left underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/60"
                                        >
                                            {entry.title}
                                        </button>
                                    ) : entry.title}
                                </h4>
                                <span className="rounded-full border border-white/10 bg-slate-900/70 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                                    {entry.kind}
                                </span>
                            </div>
                            {entry.summary && (
                                <p className="text-sm text-slate-300 leading-relaxed line-clamp-3">{entry.summary}</p>
                            )}
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-sm italic text-slate-400">
                    {query.trim() ? `No campaign entries match "${query.trim()}".` : 'No lore entries written in this campaign yet.'}
                </p>
            )}

        </section>
    );
};

interface SessionRunnerProps {
    canRecordDiscovery?: boolean;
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
    canRecordDiscovery = true,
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
    const [showCombatPanel, setShowCombatPanel] = useState(false);
    const [showLoreDrawer, setShowLoreDrawer] = useState(false);
    const [mobileTab, setMobileTab] = useState<'scenes' | 'active' | 'tools'>('active');
    const [fabOpen, setFabOpen] = useState(false);
    const fabMenuRef = useRef<HTMLDivElement>(null);
    const fabButtonRef = useRef<HTMLButtonElement>(null);

    // Finding #57: the FAB menu's arrow-key/Escape handler lives on the menu
    // <div> itself, so it only fires once focus is already inside the menu.
    // Nothing moved focus there on open — mirror Header's requestAnimationFrame
    // pattern here, and return focus to the FAB button when the menu closes.
    useEffect(() => {
        if (!fabOpen) return;
        const frame = requestAnimationFrame(() => {
            const first = fabMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
            first?.focus();
        });
        return () => {
            cancelAnimationFrame(frame);
            fabButtonRef.current?.focus();
        };
    }, [fabOpen]);

    // Finding #56: the Combat Tracker slide-out is a full modal but had no
    // Escape handling. DialogShell's own Escape handler only fires when the
    // event bubbles up through its own subtree; a document-level listener
    // (mirroring DmCoach's pattern) also catches an Escape dispatched
    // directly at `document`.
    //
    // Verifier follow-up: this listener fired for ANY Escape while
    // showCombatPanel was true, with no defaultPrevented check — bypassing
    // DialogShell's own cross-package guard (a child that already consumed
    // Escape marks it defaultPrevented, and the dialog must stay open) and
    // closing the combat panel out from under a modal opened on top of it
    // (e.g. Escape dismissing the SessionEndWizard would also close the
    // combat tracker underneath). Guard it the same way DialogShell does.
    useEffect(() => {
        if (!showCombatPanel) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (e.defaultPrevented) return;
            setShowCombatPanel(false);
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [showCombatPanel]);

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

    // Finding #26: the prep wizard's step-3 curation is persisted as
    // plannedNpcIds / plannedLocationIds on the session log. When present
    // (arrays — an empty one is a deliberate all-removed curation) they are
    // the session cast and win over the scene-linked sets; logs created
    // before these fields existed leave them undefined and keep the pure
    // scene-derived behavior.
    const activeSceneLocation = useMemo(() => {
        if (!activeScene?.locationId) return null;
        if (sessionLog.plannedLocationIds && !sessionLog.plannedLocationIds.includes(activeScene.locationId)) return null;
        return campaign.locations.find(l => l.id === activeScene.locationId) || null;
    }, [activeScene, campaign.locations, sessionLog.plannedLocationIds]);

    const activeSceneNpcs = useMemo(() => {
        if (!activeScene) return [];
        const castIds = sessionLog.plannedNpcIds ?? activeScene.npcIds;
        return castIds
            .map(id => campaign.npcs.find(n => n.id === id))
            .filter((n): n is NPC => !!n);
    }, [activeScene, campaign.npcs, sessionLog.plannedNpcIds]);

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

    const presentNpcs = useMemo(() => {
        const seen = new Set<string>();
        const out: NPC[] = [];
        for (const npc of [...activeSceneNpcs, ...stageNpcs]) {
            if (seen.has(npc.id)) continue;
            seen.add(npc.id);
            out.push(npc);
        }
        return out;
    }, [activeSceneNpcs, stageNpcs]);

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

    const previousSession = useMemo(() => {
        const completed = campaign.sessionLogs
            .filter(s => s.status === 'completed')
            .sort((a, b) => new Date(b.sessionDate).getTime() - new Date(a.sessionDate).getTime());
        return completed[0] || null;
    }, [campaign.sessionLogs]);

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

    const handleRemoveNpcFromStage = useCallback((npcId: string) => {
        campaignService.removeNpcFromStage(npcId);
    }, []);

    const handleSetStageFocus = useCallback((focus: string) => {
        campaignService.setStageFocus(focus);
    }, []);

    // Improv becomes canon: a place typed at the table turns into a Location
    // the party can come back to, and the Stage now points at it.
    const handleSaveFreeformPlace = useCallback(() => {
        const place = stage.place?.trim();
        if (!place) return;
        const { id: _unusedId, ...defaults } = createDefaultLocation();
        void _unusedId;
        const locationId = campaignService.createLocation({
            ...defaults,
            name: place,
            description: stage.focus?.trim() ?? '',
        });
        campaignService.setStageLocation(locationId);
    }, [stage.place, stage.focus]);

    // A Quick NPC made with no scene active walks straight onto the Stage;
    // with a scene active the generator already linked them to the scene.
    const handleNpcCreated = useCallback((npcId: string) => {
        if (!activeScene) campaignService.addNpcToStage(npcId);
    }, [activeScene]);

    const handleTickPlotClock = useCallback((plotId: string) => {
        campaignService.tickPlotClock(plotId);
    }, []);

    const handleEndSession = () => {
        setShowEndWizard(true);
    };

    const handleOpenCombat = useCallback(() => {
        const encounter = campaign.activeEncounter;
        if (!encounter || encounter.combatants.length === 0) {
            const autoCombatants: Combatant[] = [
        // The tracker's own reading of a person or creature: stat block first, then the stats text.
        ...presentNpcs.map(npc => ({ ...buildCombatant(combatantDataFromNpc(npc)), notes: npc.traits || '' })),
                ...(campaign.playerCharacters || []).map(pc => {
                    const pcHp = estimatePcHp(pc);
                    return {
                        id: newId(),
                        name: pc.characterSocial.characterName,
                        type: 'pc' as CombatantType,
                        initiative: 0,
                        hp: pcHp,
                        maxHp: pcHp,
                        notes: '',
                    };
                })
            ];
            const newEncounter: Encounter = {
                id: encounter ? encounter.id : newId(),
                round: encounter ? encounter.round : 1,
                turnIndex: 0,
                combatants: autoCombatants,
                sessionId: sessionLog.id,
                sceneId: campaign.activeSceneId || undefined,
            };
            campaignService.updateEncounter(newEncounter);
        }
        setShowCombatPanel(true);
    }, [presentNpcs, campaign.activeEncounter, campaign.playerCharacters, campaign.activeSceneId, sessionLog.id]);

    const handleUpdateEncounter = useCallback((updatedEncounter: Encounter) => {
        campaignService.updateEncounter(updatedEncounter);
    }, []);

    const handleEndCombat = useCallback(() => {
        const encounter = campaign.activeEncounter;
        if (!encounter) return;
        const combatantCount = encounter.combatants.length;
        const rounds = encounter.round;
        campaignService.addAutoEvent(
            'combat',
            `Combat ended. ${combatantCount} combatant${combatantCount !== 1 ? 's' : ''}, ${rounds} round${rounds !== 1 ? 's' : ''}.`
        );
        // Archive the full fight (combatants/HP/rounds) onto this session's
        // encounterLog before resetting, so ending one fight mid-session no
        // longer discards it (X6).
        campaignService.endCombat(campaign.id, sessionLog.id);
        setShowCombatPanel(false);
    }, [campaign.activeEncounter, campaign.id, sessionLog.id]);

    const cyclePlotStatus = useCallback((plotId: string) => {
        const current = plotSessionStatus[plotId] || 'unchanged';
        const next: PlotSessionStatus =
            current === 'unchanged' ? 'advanced' :
            current === 'advanced' ? 'stalled' :
            'unchanged';
        campaignService.updatePlotProgression(plotId, next);
    }, [plotSessionStatus]);

    // One item in the phone header's Quick tools menu.
    const quickMenuItemClass =
        'w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-lg text-left text-sm text-slate-200 transition-colors hover:bg-white/[0.06] focus:outline-none focus:bg-white/[0.08]';

    return (
        <section aria-label="Live session workspace" className="@container/runner relative flex h-full min-w-0 flex-col">
            {/* Clicking anywhere outside the phone Quick tools menu closes it. */}
            {fabOpen && (
                <div
                    aria-hidden="true"
                    className="fixed inset-0 z-30 @min-[60rem]/runner:hidden"
                    onClick={() => setFabOpen(false)}
                />
            )}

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

                    {/* Quick tools — a phone's shortcut menu, docked here in the header.
                        It used to float over the bottom-right corner, right on top of
                        the note composer's Add button. */}
                    <div className="relative @min-[60rem]/runner:hidden">
                        <Button
                            ref={fabButtonRef}
                            variant="icon"
                            onClick={() => setFabOpen(p => !p)}
                            aria-haspopup="menu"
                            aria-expanded={fabOpen}
                            aria-label="Quick tools"
                            className={twMerge(
                                'h-10 w-10 border border-white/10 bg-white/[0.06] text-amber-200 hover:bg-white/[0.1] hover:text-amber-100',
                                fabOpen && 'border-amber-300/40 bg-white/[0.1]'
                            )}
                        >
                            <Icons.Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
                        </Button>
                        {fabOpen && (
                            <div
                                ref={fabMenuRef}
                                className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-white/10 bg-slate-900 p-1.5 shadow-float animate-in fade-in slide-in-from-top-2"
                                role="menu"
                                aria-label="Quick tools"
                                onKeyDown={e => handleQuickMenuKeyDown(e, () => setFabOpen(false))}
                            >
                                {onOpenCoach && (
                                    <button
                                        role="menuitem"
                                        onClick={() => { onOpenCoach(); setFabOpen(false); }}
                                        className={quickMenuItemClass}
                                    >
                                        <Icons.Coach className="w-4 h-4 text-amber-300 flex-shrink-0" aria-hidden="true" />
                                        DM Coach
                                    </button>
                                )}
                                <button
                                    role="menuitem"
                                    onClick={() => { setMobileTab('tools'); setFabOpen(false); }}
                                    className={quickMenuItemClass}
                                >
                                    <Icons.Dice className="w-4 h-4 text-amber-300 flex-shrink-0" aria-hidden="true" />
                                    Dice Roller
                                </button>
                                {canShowCombatTracker && (
                                    <button
                                        role="menuitem"
                                        onClick={() => { handleOpenCombat(); setMobileTab('tools'); setFabOpen(false); }}
                                        className={quickMenuItemClass}
                                    >
                                        <Icons.Combat className="w-4 h-4 text-red-300 flex-shrink-0" aria-hidden="true" />
                                        Combat Tracker
                                    </button>
                                )}
                                {canShowSecretsTracker && (
                                    <button
                                        role="menuitem"
                                        onClick={() => { setMobileTab('tools'); setFabOpen(false); }}
                                        className={quickMenuItemClass}
                                    >
                                        <Icons.Lock className="w-4 h-4 text-amber-300 flex-shrink-0" aria-hidden="true" />
                                        Leads & Lore
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleEndSession}
                        aria-label="End Session"
                        title="End Session"
                        className="h-10 @min-[60rem]/runner:h-auto"
                    >
                        <Icons.Stop className="w-4 h-4" aria-hidden="true" />
                        <span className="hidden @md/runner:inline ml-1.5">End Session</span>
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
                    previousSessionRecap={previousSession?.recap ?? null}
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
                    mobileTab={mobileTab}
                    onAdvanceScene={handleAdvanceScene}
                    onNavigate={onNavigate}
                    stage={stage}
                    stageNpcs={stageNpcs}
                    presentNpcs={presentNpcs}
                    presentLocation={presentLocation}
                    activeSceneAdventureTitle={activeSceneAdventureTitle}
                    hasNextScene={hasNextScene}
                    onFinishScene={handleFinishScene}
                    onSetAsideScene={handleSetAsideScene}
                    onSetStageLocation={handleSetStageLocation}
                    onAddNpcToStage={handleAddNpcToStage}
                    onRemoveNpcFromStage={handleRemoveNpcFromStage}
                    onSetStageFocus={handleSetStageFocus}
                    onSaveFreeformPlace={handleSaveFreeformPlace}
                />

                <QuickToolsPanel
                    campaign={campaign}
                    sessionLog={sessionLog}
                    activeScene={activeScene}
                    adventure={activeSceneResolved?.adventure ?? adventure}
                    activeSceneNpcs={presentNpcs}
                    plotSessionStatus={plotSessionStatus}
                    isMockMode={isMockMode}
                    mobileTab={mobileTab}
                    canShowCombatTracker={canShowCombatTracker}
                    canShowSecretsTracker={canShowSecretsTracker}
                    canRecordDiscovery={canRecordDiscovery}
                    onOpenCoach={onOpenCoach}
                    onOpenCombat={handleOpenCombat}
                    onCyclePlotStatus={cyclePlotStatus}
                    onNavigate={onNavigate}
                    stageSummary={stageSummary}
                    presentNpcIds={presentNpcIds}
                    onNpcCreated={handleNpcCreated}
                    onTickPlotClock={handleTickPlotClock}
                    activePlotIds={activePlotIds}
                    activePlotsFromCampaign={activePlotsFromCampaign}
                />
            </div>

            <RunningLog
                sessionLog={sessionLog}
                mobileTab={mobileTab}
            />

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

            {/* Combat Tracker Slide-out Panel — Finding #56: previously raw divs
                with no role="dialog"/aria-modal/focus trap/scroll lock/Escape
                handling. DialogShell provides all of that; the panel keeps its
                slide-out look via `fixed` positioning (which escapes
                DialogShell's centering flex layout) and gains a responsive
                max-width instead of a hard-coded 500px. */}
            {canShowCombatTracker && (
                <DialogShell
                    isOpen={showCombatPanel}
                    onClose={() => setShowCombatPanel(false)}
                    ariaLabel="Combat Tracker"
                    className="fixed inset-y-0 right-0 flex w-full max-w-[520px] flex-col border-l border-white/[0.08] bg-slate-900 shadow-float animate-in slide-in-from-right"
                >
                    <DialogHeader
                        icon="Combat"
                        // One line beside End Combat on a phone; the full display size from sm up.
                        title={<span className="text-xl sm:text-2xl">Combat Tracker</span>}
                        onClose={() => setShowCombatPanel(false)}
                        closeLabel="Close combat tracker"
                        className="px-4 py-3 sm:px-5"
                        actions={campaign.activeEncounter && campaign.activeEncounter.combatants.length > 0 ? (
                            <Button
                                variant="danger"
                                size="sm"
                                onClick={handleEndCombat}
                                title="End combat and log summary"
                                className="h-9"
                            >
                                <Icons.Stop className="w-4 h-4 mr-1.5" aria-hidden="true" />
                                End Combat
                            </Button>
                        ) : undefined}
                    />
                    {/* The drawer body scrolls; the tracker's turn bar sticks to its foot. */}
                    <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
                        {campaign.activeEncounter && activeScene?.encounter && (
                            <PlannedFightBar
                                plan={activeScene.encounter}
                                encounter={campaign.activeEncounter}
                                npcs={campaign.npcs}
                                zones={presentLocation?.zones}
                                onUpdate={handleUpdateEncounter}
                            />
                        )}
                        {campaign.activeEncounter && (
                            <CombatTracker
                                compact
                                encounter={campaign.activeEncounter}
                                onUpdate={handleUpdateEncounter}
                                campaignNpcs={campaign.npcs}
                                campaignPcs={campaign.playerCharacters || []}
                            />
                        )}
                    </div>
                </DialogShell>
            )}

            {/* In-Place Lore Lookup Drawer */}
            <DialogShell
                isOpen={showLoreDrawer}
                onClose={() => setShowLoreDrawer(false)}
                ariaLabel="Look up lore"
            >
                <DialogPanel size="xl">
                    <DialogHeader
                        icon="Search"
                        eyebrow="Session Reference"
                        title="Look up lore"
                        description="Search campaign lore without leaving the table."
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
