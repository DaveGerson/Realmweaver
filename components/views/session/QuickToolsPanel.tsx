
import React, { useRef, useState } from 'react';
import type { Campaign, SessionLog, Scene, PlotSessionStatus } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { DiceRoller } from '@/components/tools/DiceRoller';
import { SecretsTracker } from '@/components/tools/SecretsTracker';
import { QuickNpcGenerator } from './QuickNpcGenerator';
import { sampleDormantMaterial } from '@/utils/dormantMaterial';
import { generateCallbackComplication } from '@/services/aiService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { requestErrorText } from '@/components/dialogs/requestErrorText';
import { buildCampaignContext } from '@/services/contextBuilder';
import { ClockPips } from '@/components/common/ClockPips';
import { normalizePlotClock, isPlotClockExpired } from '@/utils/plotClock';
import { parseStrongStartPrepNotes } from '@/utils/strongStartFormat';
import { useGmIntrusion, GmIntrusionButton, GmIntrusionResult, sceneLine } from './GmIntrusionCard';
import { ComplicationResult, type Complication } from './ComplicationResult';
import { DormantShelf } from './DormantShelf';
import { ExtrasPanel } from './ExtrasPanel';
import { QuickTablesPanel } from './QuickTablesPanel';
import { PANEL_HEADING, TOOL_BUTTON, TOOL_OPEN } from './panelStyles';

interface QuickToolsPanelProps {
    campaign: Campaign;
    sessionLog: SessionLog;
    activeScene: Scene | null;
    activeSceneNpcs: { id: string; name: string }[];
    plotSessionStatus: Record<string, PlotSessionStatus>;
    isMockMode: boolean;
    mobileTab: 'scenes' | 'active' | 'tools';
    canShowCombatTracker: boolean;
    canShowSecretsTracker: boolean;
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

/** The GM's prep notes without the opening, which the scene list shows. */
function LivePrepNotes({ prepNotes }: { prepNotes: string }) {
  const { rest } = parseStrongStartPrepNotes(prepNotes);
  if (!rest) return null;
  return (
    <div className="p-3 border-t border-white/[0.06]">
      <h3 className={twMerge(PANEL_HEADING, 'mb-2')}>Prep Notes</h3>
      <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">{rest}</p>
    </div>
  );
}

export const QuickToolsPanel: React.FC<QuickToolsPanelProps> = ({
    campaign,
    sessionLog,
    activeScene,
    activeSceneNpcs,
    plotSessionStatus,
    isMockMode,
    mobileTab,
    canShowCombatTracker,
    canShowSecretsTracker,
    onOpenCoach,
    onOpenCombat,
    onCyclePlotStatus,
    stageSummary,
    presentNpcIds,
    onTickPlotClock,
    activePlotIds,
    activePlotsFromCampaign = false,
}) => {
    const plotIds = activePlotIds ?? sessionLog.relatedPlotIds ?? [];
    const [showDiceRoller, setShowDiceRoller] = useState(false);
    const [showSecrets, setShowSecrets] = useState(false);
    const [showQuickNpc, setShowQuickNpc] = useState(false);
  const [complication, setComplication] = useState<Complication | null>(null);
  const [nothingToSpend, setNothingToSpend] = useState(false);
  const callbackRequest = useAiRequest<string>();
    // Synchronous in-flight latch: the state-based guard below reads a render
    // closure, so two presses landing before React commits would both pass it.
    const callbackInFlightRef = useRef(false);
  const callbackButtonRef = useRef<HTMLButtonElement>(null);
  /** The twist tool pressed last: its answer is the first one under the buttons. */
  const [lastTwist, setLastTwist] = useState<'complication' | 'intrusion'>('complication');

  // §4.2: GM Intrusion, beside the Callback Machine.
  const intrusion = useGmIntrusion({
        campaign,
        isMockMode,
        stageSummary,
        activeScene,
        activeSceneNpcs,
    });
  const gmIntrusion = { ...intrusion, run: () => { setLastTwist('intrusion'); intrusion.run(); } };

    // Zero-prompt by construction: nothing here is DM-typed. The panel samples
    // the campaign's own dormant material and derives the scene summary and
    // campaign context itself.
  const runCallback = async () => {
    if (callbackInFlightRef.current) return;
    setLastTwist('complication');

    const sample = sampleDormantMaterial({
      campaign,
      activeSceneId: activeScene?.id ?? null,
      presentNpcIds,
    });

    setNothingToSpend(sample.length === 0);
    if (sample.length === 0) return;

    // The Stage-aware line wins when the runner supplies one (it covers a
    // freeform session with no scene); the scene-only line is the fallback.
    const sceneSummary = sceneLine(stageSummary, activeScene, activeSceneNpcs);

    const campaignContext = buildCampaignContext({
      variant: 'coach',
      campaign,
      activeSceneId: campaign.activeSceneId,
      activeSessionId: campaign.activeSessionId,
    });

    callbackInFlightRef.current = true;
    const outcome = await callbackRequest.run(signal =>
      generateCallbackComplication({ material: sample, sceneSummary, campaignContext }, isMockMode, signal));
    // Cancel already freed the latch, and a newer run may hold it by now.
    if (outcome.status === 'cancelled') return;
    callbackInFlightRef.current = false;
    if (outcome.status !== 'success') return;
    const leadId = sample.find(piece => piece.kind === 'secret')?.id;
    setComplication({ material: sample, twist: { words: outcome.data, documentId: campaign.id, leadId } });
  };

  const cancelCallback = () => {
    callbackRequest.cancel();
    callbackInFlightRef.current = false;
  };

  const complicationResult = (
    <ComplicationResult
      key="complication"
      complication={complication}
      nothingToSpend={nothingToSpend}
      isLoading={callbackRequest.isLoading}
      error={requestErrorText(callbackRequest.error, 'Something went wrong generating that complication.')}
      onTwist={twist => setComplication(last => last && { ...last, twist })}
      onAnother={runCallback}
      onClose={() => setComplication(null)}
      onCancel={cancelCallback}
      focusAfter={callbackButtonRef}
    />
  );
  const intrusionResult = <GmIntrusionResult key="intrusion" api={gmIntrusion} />;

    return (
        <div className={twMerge(
            "flex-shrink-0 bg-slate-950/40 border-l border-white/[0.06] flex flex-col overflow-y-auto custom-scrollbar",
            "w-full @min-[60rem]/runner:w-64",
            mobileTab === 'tools' ? "flex @min-[60rem]/runner:flex" : "hidden @min-[60rem]/runner:flex"
        )}>
            <div className="px-3 pt-3 pb-2">
        <h2 className={PANEL_HEADING}>Quick Tools</h2>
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
        <QuickNpcGenerator campaign={campaign} isMockMode={isMockMode} open={showQuickNpc} onNpcSaved={() => setShowQuickNpc(false)} />
        <ExtrasPanel campaign={campaign} isMockMode={isMockMode} />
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
        {canShowSecretsTracker && showSecrets && (
          <div className="flex max-h-[40vh] flex-col overflow-hidden">
            <SecretsTracker
              campaign={campaign}
              activeSessionId={campaign.activeSessionId}
              isMockMode={isMockMode}
            />
          </div>
        )}
        {/* The twist tools come last and answer under both, so an answer moves no tool out from under the pointer. */}
        <Button
          ref={callbackButtonRef}
          variant="secondary"
          size="sm"
          onClick={runCallback}
          disabled={callbackRequest.isLoading}
          className={TOOL_BUTTON}
        >
          <Icons.Zap className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
          Complicate This
        </Button>
        <GmIntrusionButton api={gmIntrusion} />
        {lastTwist === 'intrusion' ? [intrusionResult, complicationResult] : [complicationResult, intrusionResult]}
            </div>

            {/* §4.7 — Browse the Shelf: the same dormant inventory, made choosable */}
            <DormantShelf
                campaign={campaign}
                activeScene={activeScene}
                activeSceneNpcs={activeSceneNpcs}
                presentNpcIds={presentNpcIds}
                stageSummary={stageSummary}
                isMockMode={isMockMode}
            />

            {/* Active Plots */}
            <div className="p-3 border-t border-white/[0.06]">
        <h3 className={twMerge(PANEL_HEADING, 'mb-2')}>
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

      <LivePrepNotes prepNotes={sessionLog.prepNotes} />
        </div>
    );
};
