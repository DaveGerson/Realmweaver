
import React, { useRef, useState } from 'react';
import type { Campaign, SessionLog, Scene, Adventure, PlotSessionStatus } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { DiceRoller } from '@/components/tools/DiceRoller';
import { SecretsTracker, RECORD_REFUSED_TOAST } from '@/components/tools/SecretsTracker';
import { useOptionalToast } from '@/hooks/useToast';
import { QuickNpcGenerator } from './QuickNpcGenerator';
import { sampleDormantMaterial } from '@/utils/dormantMaterial';
import type { DormantPiece } from '@/utils/dormantMaterial';
import { generateCallbackComplication } from '@/services/aiService';
import { buildCampaignContext } from '@/services/contextBuilder';
import { ClockPips } from '@/components/common/ClockPips';
import { normalizePlotClock, isPlotClockExpired } from '@/utils/plotClock';
import { useGmIntrusion, GmIntrusionButton, GmIntrusionResult } from './GmIntrusionCard';
import { DormantShelf } from './DormantShelf';
import { ExtrasPanel } from './ExtrasPanel';
import { QuickTablesPanel } from './QuickTablesPanel';

interface QuickToolsPanelProps {
    campaign: Campaign;
    sessionLog: SessionLog;
    activeScene: Scene | null;
    adventure: Adventure | null;
    activeSceneNpcs: { id: string; name: string }[];
    plotSessionStatus: Record<string, PlotSessionStatus>;
    isMockMode: boolean;
    mobileTab: 'scenes' | 'active' | 'tools';
    canShowCombatTracker: boolean;
    canShowSecretsTracker: boolean;
    canRecordDiscovery?: boolean;
    onOpenCoach?: () => void;
    onOpenCombat: () => void;
    onCyclePlotStatus: (plotId: string) => void;
    onNavigate?: (entityType: string, entityId: string) => void;
    /**
     * Unstructured play (docs/design/unstructured-play.md): one derived line
     * about what is on stage right now — scene, place, who is present, what is
     * happening — built by the Session Runner from the Stage as well as the
     * active scene. When given it replaces the scene-only summary below, so
     * "Complicate This" works in a freeform session with no scene at all.
     */
    stageSummary?: string;
    /** Everyone on stage right now (scene cast ∪ Stage cast) — not "offstage" for the dormant sampler. */
    presentNpcIds?: string[];
    /** Forwarded to the Quick NPC generator; the runner puts the new NPC on the Stage. */
    onNpcCreated?: (npcId: string) => void;
    /** Ticks a plot's countdown clock by one; when absent, clocks render read-only. */
    onTickPlotClock?: (plotId: string) => void;
    /**
     * The plots the Active Plots list shows. The Session Runner passes the
     * session's linked plots, or — for a session that linked none (a "Just
     * start playing" session) — every plot still active in the campaign, the
     * same threads Tonight's Table shows. Absent: the session's
     * `relatedPlotIds`, as before.
     */
    activePlotIds?: string[];
    /** True when `activePlotIds` is the campaign-wide fallback, not the session's own links. */
    activePlotsFromCampaign?: boolean;
}

/** The rail's section headings: small letter-spaced caps, structural. */
const RAIL_HEADING = 'flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400';

/** A tool toggle that is open: lifted glass with a gold edge (never a filled block). */
const TOOL_OPEN = 'border-amber-300/40 bg-white/[0.1]';

/** Every tool in the column is the same quiet glass button. */
const TOOL_BUTTON = 'w-full justify-start h-10 @min-[60rem]/runner:h-9';

/**
 * P2 — the Callback Machine. Distinct from `onOpenCoach`'s DM Coach (which
 * looks *forward* from a DM-typed situation): this looks *backward* into the
 * campaign's own dormant inventory and spends it, with nothing typed. See
 * `docs/design/storyteller-first-design.md` P2 and `lazy-dm-lens.md` §5's
 * no-crafted-prompt rule.
 */
type CallbackPhase =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'empty'; message: string }
    | { status: 'error'; message: string }
    | {
          status: 'result';
          material: DormantPiece[];
          complication: string;
          /** The generated result remains attached to its originating document. */
          documentId: string;
          /** The session where Use It actually logged the complication. */
          usedSessionId?: string;
          /** True once "Use It" has been pressed at least once — gates "Party learned this". */
          usedPressed: boolean;
          /** Set only once `addAutoEvent` actually landed — a false return must not claim success. */
          usedMessage: string | null;
          /** "Party learned this" was tapped for the spent lead: it reads "Recorded as learned". */
          secretRecorded: boolean;
      };

const plotStatusBadge = (status: PlotSessionStatus) => {
    switch (status) {
        case 'advanced':
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-green-400/25 bg-green-500/10 text-green-300 text-[10px] font-semibold uppercase tracking-wider">
                    <Icons.Advanced className="w-3 h-3" aria-hidden="true" />
                    Advanced
                </span>
            );
        case 'stalled':
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-red-400/25 bg-red-500/10 text-red-300 text-[10px] font-semibold uppercase tracking-wider">
                    <Icons.Stalled className="w-3 h-3" aria-hidden="true" />
                    Stalled
                </span>
            );
        default:
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-white/10 bg-white/[0.04] text-slate-400 text-[10px] font-semibold uppercase tracking-wider">
                    <Icons.Unchanged className="w-3 h-3" aria-hidden="true" />
                    Unchanged
                </span>
            );
    }
};

const PLOT_STATUS_LABEL: Record<PlotSessionStatus, string> = {
    advanced: 'advanced',
    stalled: 'stalled',
    unchanged: 'unchanged',
};

export const QuickToolsPanel: React.FC<QuickToolsPanelProps> = ({
    campaign,
    sessionLog,
    activeScene,
    adventure,
    activeSceneNpcs,
    plotSessionStatus,
    isMockMode,
    mobileTab,
    canShowCombatTracker,
    canShowSecretsTracker,
    canRecordDiscovery = true,
    onOpenCoach,
    onOpenCombat,
    onCyclePlotStatus,
    stageSummary,
    presentNpcIds,
    onNpcCreated,
    onTickPlotClock,
    activePlotIds,
    activePlotsFromCampaign = false,
}) => {
    const plotIds = activePlotIds ?? sessionLog.relatedPlotIds ?? [];
    const [showDiceRoller, setShowDiceRoller] = useState(false);
    const [showSecrets, setShowSecrets] = useState(false);
    const [showQuickNpc, setShowQuickNpc] = useState(false);
    const [callback, setCallback] = useState<CallbackPhase>({ status: 'idle' });
    const toast = useOptionalToast();
    // Synchronous in-flight latch: the state-based guard below reads a render
    // closure, so two presses landing before React commits would both pass it.
    const callbackInFlightRef = useRef(false);

    // §4.2 — GM Intrusion. See components/views/session/GmIntrusionCard.tsx
    // for why this is a hook plus two presentational pieces rather than one
    // component: the trigger button lives in the tool list below and the
    // result card renders separately, mirroring every other Quick Tools
    // control (Dice Roller, Quick NPC, Leads & Lore).
    const gmIntrusion = useGmIntrusion({
        campaign,
        isMockMode,
        stageSummary,
        activeScene,
        activeSceneNpcs,
    });

    // Zero-prompt by construction: nothing here is DM-typed. The panel samples
    // the campaign's own dormant material and derives the scene summary and
    // campaign context itself.
    const runCallback = async () => {
        if (callbackInFlightRef.current || callback.status === 'loading') return;
        callbackInFlightRef.current = true;
        setCallback({ status: 'loading' });

        const sample = sampleDormantMaterial({
            campaign,
            activeSceneId: activeScene?.id ?? null,
            presentNpcIds,
        });

        if (sample.length === 0) {
            callbackInFlightRef.current = false;
            setCallback({
                status: 'empty',
                message: "Nothing dormant to spend right now — maybe it's time to write something new.",
            });
            return;
        }

        // The Stage-aware line wins when the runner supplies one (it covers a
        // freeform session with no scene); the scene-only line is the fallback.
        const sceneSummary = stageSummary?.trim()
            ? stageSummary.trim()
            : activeScene
                ? `The current scene is "${activeScene.title}"${activeSceneNpcs.length ? `, with ${activeSceneNpcs.map(n => n.name).join(', ')} present` : ''}.`
                : undefined;

        const campaignContext = buildCampaignContext({
            variant: 'coach',
            campaign,
            activeSceneId: campaign.activeSceneId,
            activeSessionId: campaign.activeSessionId,
        });

        try {
            const complication = await generateCallbackComplication(
                { material: sample, sceneSummary, campaignContext },
                isMockMode
            );
            setCallback({
                status: 'result',
                material: sample,
                complication,
                documentId: campaign.id,
                usedPressed: false,
                usedMessage: null,
                secretRecorded: false,
            });
        } catch (err) {
            setCallback({
                status: 'error',
                message: err instanceof Error ? err.message : 'Something went wrong generating that complication.',
            });
        } finally {
            callbackInFlightRef.current = false;
        }
    };

    const handleUseIt = () => {
        if (callback.status !== 'result' || callback.usedMessage) return;
        const usedSessionId = campaignService.inDocument(callback.documentId, () => {
            const current = campaignService.getActiveCampaign();
            const logs = current?.sessionLogs;
            // addAutoEvent also reads these rows; refuse malformed history before that write.
            if (!Array.isArray(logs) || logs.findIndex(log => log == null) !== -1) return undefined;
            const session = logs.find(log => log?.id === current?.activeSessionId);
            if (!session || (session.structuredNotes != null && !Array.isArray(session.structuredNotes))) return undefined;
            return campaignService.addAutoEvent('coach-used', `Complication: ${callback.complication}`)
                ? session.id : undefined;
        });
        const logged = !!usedSessionId;
        if (!logged) toast?.addToast("Couldn't add this complication: its session log is unavailable or unreadable.", 'error');
        // "Party learned this" is gated on usedPressed, so only latch it when the
        // entry actually landed — otherwise a DM whose session already ended
        // would be offered to record a lead against a session that never logged it.
        setCallback({ ...callback, usedSessionId, usedPressed: logged, usedMessage: logged ? 'Logged to the running log.' : null });
    };

    // A refused recording keeps the result available to retry and never claims success.
    const handleRecordSecret = () => {
        if (!canRecordDiscovery || callback.status !== 'result' || callback.secretRecorded || !callback.usedSessionId) return;
        const secretPiece = callback.material.find(p => p.kind === 'secret');
        if (!secretPiece) return;
        const recorded = campaignService.inDocument(callback.documentId, () => {
            // A deleted session must not turn this receipt into an outside-session record.
            const current = campaignService.getActiveCampaign();
            const logs = current?.sessionLogs;
            if (!Array.isArray(logs) || logs.findIndex(log => log == null) !== -1
                || !logs.some(log => log?.id === callback.usedSessionId)) return false;
            return campaignService.recordPartyLearned(secretPiece.id, callback.usedSessionId);
        });
        if (!recorded) {
            toast?.addToast(RECORD_REFUSED_TOAST, 'error');
            return;
        }
        setCallback({ ...callback, secretRecorded: true });
    };

    const spentSecret = callback.status === 'result' ? callback.material.find(p => p.kind === 'secret') : undefined;

    return (
        <div className={twMerge(
            "flex-shrink-0 bg-slate-950/40 border-l border-white/[0.06] flex flex-col overflow-y-auto custom-scrollbar",
            "w-full @min-[60rem]/runner:w-64",
            mobileTab === 'tools' ? "flex @min-[60rem]/runner:flex" : "hidden @min-[60rem]/runner:flex"
        )}>
            <div className="px-3 pt-3 pb-2">
                <h2 className={RAIL_HEADING}>Quick Tools</h2>
            </div>

            <div className="px-3 pb-3 space-y-2">
                {onOpenCoach && (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={onOpenCoach}
                        className={TOOL_BUTTON}
                    >
                        <Icons.Coach className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                        DM Coach
                    </Button>
                )}
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={runCallback}
                    disabled={callback.status === 'loading'}
                    className={TOOL_BUTTON}
                >
                    <Icons.Zap className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                    Complicate This
                </Button>
                <GmIntrusionButton api={gmIntrusion} />
                {canShowCombatTracker && (
                    <Button
                        variant="secondary"
                        size="sm"
                        className={TOOL_BUTTON}
                        onClick={onOpenCombat}
                    >
                        <Icons.Combat className="w-4 h-4 mr-2 text-red-300" aria-hidden="true" />
                        Combat Tracker
                    </Button>
                )}
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowDiceRoller(p => !p)}
                    aria-expanded={showDiceRoller}
                    className={twMerge(TOOL_BUTTON, showDiceRoller && TOOL_OPEN)}
                >
                    <Icons.Dice className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                    Dice Roller
                    <Icons.ChevronDown className={twMerge("w-3.5 h-3.5 ml-auto text-slate-400 transition-transform", showDiceRoller && "rotate-180")} aria-hidden="true" />
                </Button>
                {showDiceRoller && (
                    <DiceRoller onLogRoll={(roll) => campaignService.addDiceRollToSession(roll)} />
                )}
                <QuickTablesPanel />
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowQuickNpc(!showQuickNpc)}
                    aria-expanded={showQuickNpc}
                    className={twMerge(TOOL_BUTTON, showQuickNpc && TOOL_OPEN)}
                >
                    <Icons.UserPlus className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                    Quick NPC
                    <Icons.ChevronDown className={twMerge("w-3.5 h-3.5 ml-auto text-slate-400 transition-transform", showQuickNpc && "rotate-180")} aria-hidden="true" />
                </Button>
                {/* Quick NPC opens right under its button, like the Dice Roller */}
                {showQuickNpc && (
                    <QuickNpcGenerator
                        campaign={campaign}
                        activeScene={activeScene}
                        adventure={adventure}
                        isMockMode={isMockMode}
                        onNpcSaved={() => setShowQuickNpc(false)}
                        onNpcCreated={onNpcCreated}
                    />
                )}
                <ExtrasPanel
                    campaign={campaign}
                    activeScene={activeScene}
                    adventure={adventure}
                    isMockMode={isMockMode}
                    onNpcCreated={onNpcCreated}
                />
                {canShowSecretsTracker && (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setShowSecrets(prev => !prev)}
                        aria-expanded={showSecrets}
                        className={twMerge(TOOL_BUTTON, showSecrets && TOOL_OPEN)}
                    >
                        <Icons.Lock className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                        Leads & Lore
                        <Icons.ChevronDown className={twMerge("w-3.5 h-3.5 ml-auto text-slate-400 transition-transform", showSecrets && "rotate-180")} aria-hidden="true" />
                    </Button>
                )}
            </div>

            {/* Callback Machine — zero-prompt reincorporation (P2) */}
            {callback.status !== 'idle' && (
                <div className="border-t border-white/[0.06] p-3">
                    {callback.status === 'loading' && (
                        <p className="text-xs text-slate-400 flex items-center gap-2">
                            <Icons.Loader className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            Sampling the world for something to spend...
                        </p>
                    )}
                    {callback.status === 'empty' && (
                        <p role="status" className="text-xs text-slate-400 italic">{callback.message}</p>
                    )}
                    {callback.status === 'error' && (
                        <p role="alert" className="text-xs text-red-300 flex items-start gap-2">
                            <Icons.AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
                            {callback.message}
                        </p>
                    )}
                    {callback.status === 'result' && (
                        <div className="surface-page rounded-xl p-3.5 space-y-2.5">
                            <h4 className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.16em] flex items-center gap-1.5">
                                <Icons.Zap className="w-3.5 h-3.5" aria-hidden="true" />
                                Complication
                            </h4>
                            <p className="font-serif text-[15px] text-slate-100 leading-relaxed">{callback.complication}</p>
                            <ul className="space-y-1">
                                {/* A piece the complication already names outright needs no
                                    restating here — this list calls out what got spent that
                                    isn't otherwise visible in the read-aloud text above. */}
                                {callback.material.filter(piece => !callback.complication.includes(piece.label)).map(piece => (
                                    <li key={piece.id} className="text-[11px] leading-snug text-slate-400">
                                        <span className="text-slate-200 font-medium">{piece.label}</span>
                                        {' — '}{piece.reason}
                                    </li>
                                ))}
                            </ul>
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                {/* Named per tool: GM Intrusion's own Use It / Another can sit right beside these. */}
                                <Button variant="secondary" size="sm" onClick={handleUseIt} aria-label="Use it — this complication">
                                    <Icons.Check className="w-3.5 h-3.5 mr-1.5" />
                                    Use It
                                </Button>
                                <Button variant="ghost" size="sm" onClick={runCallback} aria-label="Another complication">
                                    <Icons.RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                                    Another
                                </Button>
                                {/* The tap records the experience without changing prepared text. */}
                                {canRecordDiscovery && callback.usedPressed && spentSecret && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={handleRecordSecret}
                                        disabled={callback.secretRecorded}
                                        title="Records in tonight's session log that the party learned this lead"
                                    >
                                        <Icons.Eye className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                                        {callback.secretRecorded ? 'Recorded as learned' : 'Party learned this'}
                                    </Button>
                                )}
                            </div>
                            {callback.usedMessage && (
                                <p className="text-[11px] text-green-300">{callback.usedMessage}</p>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* §4.2 — GM Intrusion result card, sibling of the Callback Machine's above */}
            <GmIntrusionResult api={gmIntrusion} />

            {/* §4.7 — Browse the Shelf: the same dormant inventory, made choosable */}
            <DormantShelf
                campaign={campaign}
                activeScene={activeScene}
                activeSceneNpcs={activeSceneNpcs}
                presentNpcIds={presentNpcIds}
                stageSummary={stageSummary}
                isMockMode={isMockMode}
            />

            {/* Leads & Lore panel (the Secrets tracker) */}
            {canShowSecretsTracker && showSecrets && (
                <div className="border-t border-white/[0.06] flex-shrink-0 max-h-[40vh] overflow-hidden flex flex-col">
                    <SecretsTracker
                        canRecord={canRecordDiscovery}
                        campaign={campaign}
                        activeSessionId={campaign.activeSessionId}
                        isMockMode={isMockMode}
                    />
                </div>
            )}

            {/* Active Plots */}
            <div className="p-3 border-t border-white/[0.06]">
                <h3 className={twMerge(RAIL_HEADING, 'mb-2')}>
                    <Icons.Plot className="w-3.5 h-3.5 text-yellow-300/80" aria-hidden="true" />
                    Active Plots
                </h3>
                {activePlotsFromCampaign && plotIds.length > 0 && (
                    <p className="mb-2 text-[11px] leading-snug text-slate-400">
                        Nothing was linked to tonight, so these are every thread still open in the campaign.
                    </p>
                )}
                {plotIds.length > 0 ? (
                    <div className="space-y-2">
                        {plotIds.map(plotId => {
                            const plot = campaign.plots.find(p => p.id === plotId);
                            const status = plotSessionStatus[plotId] || 'unchanged';
                            if (!plot) return null;
                            const clock = normalizePlotClock(plot.clock);
                            const expired = isPlotClockExpired(clock);
                            const ifIgnored = plot.ifIgnored?.trim();
                            return (
                                <div key={plot.id} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5">
                                    <button
                                        type="button"
                                        onClick={() => onCyclePlotStatus(plot.id)}
                                        aria-label={`${plot.title}: ${PLOT_STATUS_LABEL[status]} tonight — change it`}
                                        className="w-full text-left rounded-lg -m-1 p-1 hover:bg-white/[0.04] transition-colors group focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                    >
                                        <p className="font-serif text-sm font-semibold leading-snug text-yellow-200">{plot.title}</p>
                                        {plot.description && (
                                            <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                                                {plot.description.substring(0, 120)}{plot.description.length > 120 ? '...' : ''}
                                            </p>
                                        )}
                                        <div className="flex items-center justify-between mt-1.5">
                                            {plotStatusBadge(status)}
                                            <span className="text-[10px] text-slate-500 opacity-100 @min-[60rem]/runner:opacity-0 @min-[60rem]/runner:group-hover:opacity-100 @min-[60rem]/runner:group-focus-visible:opacity-100 transition-opacity flex items-center gap-1">
                                                <Icons.RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                                                Click to cycle
                                            </span>
                                        </div>
                                    </button>
                                    {/* Pressure (unstructured play): the plot's own move when the
                                        party looks away, and the clock that says when it's due. */}
                                    {ifIgnored && (
                                        <p className="text-[11px] text-slate-400 italic mt-1.5 line-clamp-2">
                                            <span className="not-italic font-semibold text-slate-300 mr-1">If ignored:</span>
                                            {ifIgnored}
                                        </p>
                                    )}
                                    {clock && (
                                        <div className="flex items-center gap-1.5 mt-1.5">
                                            <ClockPips clock={clock} label={plot.title} />
                                            <span className="text-[10px] text-slate-400 font-mono tabular-nums">{clock.filled}/{clock.segments}</span>
                                            {onTickPlotClock && (
                                                <button
                                                    type="button"
                                                    onClick={() => onTickPlotClock(plot.id)}
                                                    disabled={expired}
                                                    aria-label={`Tick the clock for ${plot.title}`}
                                                    title={expired ? 'The clock has run out' : 'The world moves: tick the clock'}
                                                    className="flex h-8 w-8 items-center justify-center rounded-md text-yellow-300/90 hover:text-yellow-200 hover:bg-yellow-400/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                                >
                                                    <Icons.ChevronRight className="w-4 h-4" aria-hidden="true" />
                                                </button>
                                            )}
                                            {expired && (
                                                <span className="text-[10px] font-semibold text-yellow-300 uppercase tracking-wider">Time's up</span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="text-xs text-slate-400 italic">
                        {activePlotIds !== undefined
                            ? 'Nothing is pulling at the party yet. Open a thread in Plots & Arcs when a question starts to itch.'
                            : 'No plots linked to this session'}
                    </p>
                )}
            </div>

            {/* Prep Notes */}
            {sessionLog.prepNotes && (
                <div className="p-3 border-t border-white/[0.06]">
                    <h3 className={twMerge(RAIL_HEADING, 'mb-2')}>Prep Notes</h3>
                    <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">{sessionLog.prepNotes}</p>
                </div>
            )}
        </div>
    );
};
