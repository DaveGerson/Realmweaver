
import React, { useState, useCallback, useEffect } from 'react';
import type { Campaign, Scene, Location, NPC, SessionLog, DiceRoll, HistoryEntry, HistoryReferenceType, SessionStage } from '@/types';
import { Icons, SceneIcon } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { EntityLink } from '@/components/common/EntityLink';
import { LinkedText } from '@/components/common/LinkedText';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import { rollDice } from '@/utils/diceUtils';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { StagePanel } from './StagePanel';
import { newId } from '@/utils/newId';

// ─── The quote ledger (Wave 2 / P3) ──────────────────────────────────────────
//
// Zero new schema: a logged line is an ordinary `HistoryEntry` on the NPC's
// existing `history[]`, distinguished from a hand-written history row purely by
// the shape of its `summary` — `Said: "…"`. That keeps the whole mechanism
// inside machinery that already exists and already survives the cascade purge
// (`_purgeEntityReferences` blanks a dangling `referenceId` and demotes the row
// to `referenceType: 'manual'`, leaving the words the NPC said intact).
//
// These helpers live here because the scene NPC card is the ledger's primary
// surface; `components/dialogs/DmCoach.tsx` imports them for the roleplay tool's
// "log this line" action so the format is defined exactly once.

/** Prefix that marks a `HistoryEntry` as a logged spoken line. */
export const QUOTE_LEDGER_PREFIX = 'Said: ';

/** How many logged lines an NPC card shows. */
export const QUOTE_LEDGER_DISPLAY_LIMIT = 3;

/** The slice of the campaign store the ledger writes through. */
export interface QuoteLedgerStore {
    getActiveCampaign: () => Campaign | null | undefined;
    updateNpc: (id: string, updatedData: Partial<NPC>) => void;
}

/** The wrapper a formatted line always starts/ends with: `Said: "`…`"`. */
const QUOTE_WRAPPER_OPEN = `${QUOTE_LEDGER_PREFIX}"`;

/** `Hold the line.` → `Said: "Hold the line."` */
export const formatQuoteLedgerSummary = (line: string): string =>
    `${QUOTE_WRAPPER_OPEN}${line.trim()}"`;

/**
 * True when this history row was written by the quote ledger — its summary
 * wraps non-empty text in the ledger's `Said: "…"` shape. Anchored to the
 * START of the string (not a substring match anywhere in it), so an ordinary
 * history row that merely mentions someone saying something ("The captain
 * Said: "run" — but nobody moved") is never mistaken for a logged line.
 */
export const isQuoteLedgerEntry = (entry: HistoryEntry): boolean => {
    const { summary } = entry;
    if (!summary.startsWith(QUOTE_WRAPPER_OPEN) || !summary.endsWith('"')) return false;
    return summary.slice(QUOTE_WRAPPER_OPEN.length, -1).length > 0;
};

/** The spoken words inside a ledger row, or null for any other history row. */
export const extractQuoteLine = (entry: HistoryEntry): string | null => {
    if (!isQuoteLedgerEntry(entry)) return null;
    return entry.summary.slice(QUOTE_WRAPPER_OPEN.length, -1);
};

/** The NPC's most recently logged lines, newest first. */
export const selectRecentQuoteLines = (
    npc: NPC | null | undefined,
    limit: number = QUOTE_LEDGER_DISPLAY_LIMIT,
): string[] => {
    if (!npc || !npc.history || limit <= 0) return [];
    const lines: string[] = [];
    for (let i = npc.history.length - 1; i >= 0 && lines.length < limit; i--) {
        const line = extractQuoteLine(npc.history[i]);
        if (line !== null) lines.push(line);
    }
    return lines;
};

/**
 * Appends a spoken line to the NPC's ledger, reading the NPC's history from the
 * live store rather than from a render-time closure. Returns whether a row was
 * actually written.
 *
 * A fumbled double press must not log the same line twice, but a genuinely new
 * utterance — the same words said again after another line intervened, or in a
 * different session — is real and IS recorded. So the duplicate check compares
 * the proposed line AND its reference (session id, or the manual fallback)
 * against only the most recently logged LEDGER row (skipping any ordinary
 * history rows appended after it), not the row array's literal last entry.
 */
export const logNpcQuote = (
    npcId: string,
    line: string,
    store: QuoteLedgerStore = campaignService,
): boolean => {
    const trimmed = line.trim();
    if (!trimmed) return false;

    const campaign = store.getActiveCampaign();
    if (!campaign) return false;

    const npc = campaign.npcs.find(n => n.id === npcId);
    if (!npc) return false;

    const history = npc.history ?? [];
    const sessionId = campaign.activeSessionId;
    const referenceType: HistoryReferenceType = sessionId ? 'session' : 'manual';

    for (let i = history.length - 1; i >= 0; i--) {
        const priorLine = extractQuoteLine(history[i]);
        if (priorLine === null) continue;
        const priorEntry = history[i];
        const isSameReference = priorEntry.referenceType === referenceType && priorEntry.referenceId === sessionId;
        if (priorLine === trimmed && isSameReference) return false;
        break;
    }

    const entry: HistoryEntry = {
        id: newId(),
        summary: formatQuoteLedgerSummary(trimmed),
        referenceType,
        ...(sessionId ? { referenceId: sessionId } : {}),
    };

    store.updateNpc(npcId, { history: [...history, entry] });
    return true;
};

// ─── Look ─────────────────────────────────────────────────────────────────────
// Tonight's Table's panel family: one quiet panel per section, rows inside it,
// never a box in a box in a box. Entity names in Literata in their accent's 200
// tint; read-aloud prose on the page (`surface-page`).

/** A section of the centre column. */
const PANEL = 'rounded-xl border border-white/[0.07] bg-slate-800/45 p-4 @min-[60rem]/runner:p-5 shadow-card backdrop-blur-sm';
/** A section's heading: small letter-spaced caps with a quiet icon. */
const PANEL_HEADING = 'flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400';
/** A row inside a panel (an NPC on stage, a skill check). */
const ROW = 'rounded-xl border border-white/[0.07] bg-white/[0.025]';

/** Copy-to-clipboard button with 2-second visual feedback. */
const CopyButton: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
    const [copied, setCopied] = useState(false);
    const handleCopy = () => {
        // In a non-secure context (plain http on the home network) `navigator.clipboard` is
        // undefined, so `.writeText` would throw: guard first, and ignore a refused write.
        if (!navigator.clipboard?.writeText) return;
        navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }).catch(() => {});
    };
    return (
        <button
            type="button"
            onClick={handleCopy}
            className={twMerge(
                "flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
                "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
                copied
                    ? "text-green-300"
                    : "text-slate-400 hover:text-amber-200 hover:bg-white/[0.06]",
                className
            )}
            title={copied ? 'Copied!' : 'Copy read-aloud text'}
            aria-label={copied ? 'Copied!' : 'Copy read-aloud text'}
        >
            {copied ? <Icons.Check className="w-4 h-4" aria-hidden="true" /> : <Icons.Duplicate className="w-4 h-4" aria-hidden="true" />}
        </button>
    );
};

interface ActiveScenePanelProps {
    activeScene: Scene | null;
    activeSceneLocation: Location | null;
    activeSceneNpcs: NPC[];
    sceneNpcRelationshipMap: Map<string, { relationType: string; targetId: string; targetName: string }[]>;
    castDynamicsSummary: string | null;
    campaign: Campaign;
    previousSession: SessionLog | null;
    mobileTab: 'scenes' | 'active' | 'tools';
    onAdvanceScene: () => void;
    onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;

    // ── Unstructured play (docs/design/unstructured-play.md) ─────────────────
    // Everything below is optional so a legacy caller (or an older test) that
    // renders the scene-only panel is unaffected. The Stage renders only when
    // `stage` AND all four stage handlers are supplied.
    /** The live where/who/what of the table, independent of the scene. */
    stage?: SessionStage;
    /** NPCs the DM put on the Stage (removable chips). */
    stageNpcs?: NPC[];
    /** Everyone present: scene cast ∪ Stage cast. Falls back to `activeSceneNpcs`. */
    presentNpcs?: NPC[];
    /** The place in effect: the Stage's, else the scene's. `undefined` falls back to `activeSceneLocation`. */
    presentLocation?: Location | null;
    /** The adventure the active scene belongs to, when it is not tonight's main one. */
    activeSceneAdventureTitle?: string | null;
    /** False hides "Next Scene" — there is nothing after this scene in tonight's list. */
    hasNextScene?: boolean;
    /** "Done": the scene is finished; the room persists on the Stage. */
    onFinishScene?: () => void;
    /** "Set Aside": step out without finishing; come back any time. */
    onSetAsideScene?: () => void;
    onSetStageLocation?: (locationId: string | null, place?: string) => void;
    onAddNpcToStage?: (npcId: string) => void;
    onRemoveNpcFromStage?: (npcId: string) => void;
    onSetStageFocus?: (focus: string) => void;
    onSaveFreeformPlace?: () => void;
}

export const ActiveScenePanel: React.FC<ActiveScenePanelProps> = ({
    activeScene,
    activeSceneLocation,
    activeSceneNpcs,
    sceneNpcRelationshipMap,
    castDynamicsSummary,
    campaign,
    previousSession,
    mobileTab,
    onAdvanceScene,
    onNavigate,
    stage,
    stageNpcs = [],
    presentNpcs,
    presentLocation,
    activeSceneAdventureTitle,
    hasNextScene = true,
    onFinishScene,
    onSetAsideScene,
    onSetStageLocation,
    onAddNpcToStage,
    onRemoveNpcFromStage,
    onSetStageFocus,
    onSaveFreeformPlace,
}) => {
    const [showRecap, setShowRecap] = useState(true);
    const [skillCheckRolls, setSkillCheckRolls] = useState<Record<number, { d20: number; modifier: number; total: number; passed: boolean }>>({});
    const [skillCheckModifiers, setSkillCheckModifiers] = useState<Record<number, number>>({});

    // Quote ledger composer: only one card's composer is open at a time, and its
    // text resets whenever a card's "Log a line" button (re)opens it, so a
    // fumbled second press never re-sends a line still sitting in the box.
    const [quoteComposerNpcId, setQuoteComposerNpcId] = useState<string | null>(null);
    const [quoteComposerText, setQuoteComposerText] = useState('');

    const handleOpenQuoteComposer = useCallback((npcId: string) => {
        setQuoteComposerNpcId(npcId);
        setQuoteComposerText('');
    }, []);

    const handleCloseQuoteComposer = useCallback(() => {
        setQuoteComposerNpcId(null);
        setQuoteComposerText('');
    }, []);

    const handleSaveQuoteLine = useCallback((npcId: string) => {
        // logNpcQuote reads the NPC through campaignService.getActiveCampaign()
        // at press time, not from the `campaign` prop this panel rendered with
        // (finding: a line logged from a second surface in between must survive).
        const wrote = logNpcQuote(npcId, quoteComposerText, campaignService);
        if (wrote) {
            setQuoteComposerNpcId(null);
            setQuoteComposerText('');
        }
    }, [quoteComposerText]);

    // Skill check rolls are keyed by array index, which is only meaningful within a
    // single scene's skillChecks list. Reset them whenever the active scene changes so a
    // stale roll from the previous scene can't display against the new scene's checks.
    useEffect(() => {
        setSkillCheckRolls({});
        setSkillCheckModifiers({});
    }, [activeScene?.id]);

    const handleSkillCheckRoll = useCallback((checkIndex: number, dc: number, skillName: string) => {
        const modifier = skillCheckModifiers[checkIndex] ?? 0;
        const { results, total: d20 } = rollDice({ count: 1, sides: 20, modifier: 0 });
        const total = d20 + modifier;
        const passed = total >= dc;
        setSkillCheckRolls(prev => ({ ...prev, [checkIndex]: { d20, modifier, total, passed } }));

        const roll: DiceRoll = {
            id: newId(),
            formula: modifier !== 0 ? `1d20${modifier >= 0 ? '+' : ''}${modifier}` : '1d20',
            results,
            total,
            timestamp: new Date().toISOString(),
            note: `${skillName} check (DC ${dc}) - ${passed ? 'Pass' : 'Fail'}`,
        };
        campaignService.addDiceRollToSession(roll);
    }, [skillCheckModifiers]);

    // Who and where, for the cards below: the union the runner derived when it
    // supplied one, otherwise the scene-only sets a legacy caller passed.
    const npcsToShow = presentNpcs ?? activeSceneNpcs;
    const locationToShow = presentLocation === undefined ? activeSceneLocation : presentLocation;
    const stageNpcIdSet = new Set(stageNpcs.map(n => n.id));
    const sceneCastForStage = npcsToShow.filter(n => !stageNpcIdSet.has(n.id));
    const hasStage = !!stage && !!onSetStageLocation && !!onAddNpcToStage && !!onRemoveNpcFromStage && !!onSetStageFocus;

    return (
        <div className={twMerge(
            "min-w-0 flex-1 overflow-y-auto custom-scrollbar p-4 @min-[60rem]/runner:p-6",
            mobileTab === 'active' ? "flex flex-col @min-[60rem]/runner:block" : "hidden @min-[60rem]/runner:block"
        )}>
            <div className="max-w-3xl w-full mx-auto space-y-5">
                {/* Previously... Recap Banner — shown whether or not a scene is
                    active; a freeform session opens on it too. */}
                {showRecap && previousSession?.recap && (
                    <section className={twMerge(PANEL, 'relative')}>
                        <Button
                            variant="icon"
                            onClick={() => setShowRecap(false)}
                            aria-label="Hide the recap"
                            title="Hide the recap"
                            className="absolute top-2 right-2"
                        >
                            <Icons.X className="w-4 h-4" aria-hidden="true" />
                        </Button>
                        <h3 className={PANEL_HEADING}>
                            <Icons.History className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                            Previously...
                        </h3>
                        <p className="mt-2.5 pr-8 font-serif text-[15px] leading-relaxed text-slate-100 whitespace-pre-wrap">{previousSession.recap}</p>
                        {previousSession.looseEnds && (
                            <div className="mt-3 pt-3 border-t border-white/[0.06]">
                                <h4 className={PANEL_HEADING}>Unresolved Threads</h4>
                                <p className="mt-1.5 text-sm leading-relaxed text-slate-300 whitespace-pre-wrap">{previousSession.looseEnds}</p>
                            </div>
                        )}
                    </section>
                )}

                {/* The Stage — the live truth of the table, scene or no scene. */}
                {hasStage && (
                    <StagePanel
                        campaign={campaign}
                        stage={stage!}
                        sceneCast={sceneCastForStage}
                        stageCast={stageNpcs}
                        presentLocation={locationToShow}
                        hasActiveScene={!!activeScene}
                        onSetLocation={onSetStageLocation!}
                        onAddNpc={onAddNpcToStage!}
                        onRemoveNpc={onRemoveNpcFromStage!}
                        onSetFocus={onSetStageFocus!}
                        onSaveFreeformPlace={onSaveFreeformPlace}
                        onNavigate={onNavigate}
                    />
                )}

                {activeScene ? (
                    <>
                        {/* Scene Title */}
                        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-1">
                            {/* A real minimum width, so on a phone the controls wrap under the
                                title instead of squeezing it to a letter per line. */}
                            <div className="min-w-[min(100%,14rem)] flex-1">
                                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                                    <span className="flex items-center text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-300/90">
                                        <SceneIcon type={activeScene.type} className="text-blue-300" />
                                        {activeScene.type}
                                    </span>
                                    {activeSceneAdventureTitle && (
                                        <span className="rounded-full border border-orange-400/25 bg-orange-400/10 px-2 py-0.5 text-[10px] font-medium text-orange-200" title="Pulled from another adventure's shelf">
                                            {activeSceneAdventureTitle}
                                        </span>
                                    )}
                                </div>
                                <h2 className="font-display text-[1.75rem] @min-[60rem]/runner:text-[2rem] font-semibold leading-tight text-slate-50 break-words">{activeScene.title}</h2>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {onFinishScene && (
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        onClick={onFinishScene}
                                        className="h-10 px-3.5"
                                        title="Finish this scene — the room stays on stage"
                                    >
                                        <Icons.CheckCircle className="w-4 h-4 mr-1.5" aria-hidden="true" />
                                        Done
                                    </Button>
                                )}
                                {hasNextScene && (
                                    <Button
                                        variant={onFinishScene ? 'secondary' : 'primary'}
                                        size="sm"
                                        onClick={onAdvanceScene}
                                        className="h-10 px-3.5"
                                        title="Finish this scene and open the next one in tonight's list"
                                    >
                                        <Icons.SkipForward className="w-4 h-4 mr-1.5" aria-hidden="true" />
                                        Next Scene
                                    </Button>
                                )}
                                {onSetAsideScene && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={onSetAsideScene}
                                        className="h-10 px-3 text-slate-300"
                                        title="Step out without finishing — come back any time"
                                    >
                                        <Icons.Stalled className="w-4 h-4 mr-1.5" aria-hidden="true" />
                                        Set Aside
                                    </Button>
                                )}
                            </div>
                        </div>

                        {/* Read-Aloud Text — prose, on the page */}
                        {activeScene.readAloudText && (
                            <section className="surface-page rounded-xl px-4 py-4 @min-[60rem]/runner:px-6 @min-[60rem]/runner:py-5">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300/90">
                                        <Icons.Quote className="w-3.5 h-3.5" aria-hidden="true" />
                                        Read Aloud
                                    </h3>
                                    <CopyButton text={activeScene.readAloudText} className="-mr-2" />
                                </div>
                                <p className="font-serif text-[17px] @min-[60rem]/runner:text-lg leading-[1.75] text-slate-100 whitespace-pre-wrap">
                                    {onNavigate
                                        ? <LinkedText text={activeScene.readAloudText} onNavigate={onNavigate} />
                                        : activeScene.readAloudText
                                    }
                                </p>
                            </section>
                        )}

                        {/* GM Notes */}
                        {activeScene.gmNotes && (
                            <section className={PANEL}>
                                <h3 className={PANEL_HEADING}>
                                    <Icons.Notes className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                                    GM Notes
                                </h3>
                                <p className="mt-2.5 text-[15px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                                    {onNavigate
                                        ? <LinkedText text={activeScene.gmNotes} onNavigate={onNavigate} />
                                        : activeScene.gmNotes
                                    }
                                </p>
                            </section>
                        )}
                    </>
                ) : !hasStage ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                        <Icons.Adventures className="w-10 h-10 mb-3 text-slate-600" aria-hidden="true" />
                        <p className="text-sm italic text-slate-400">No active scene. Select a scene from the list or advance.</p>
                    </div>
                ) : null}

                {/* Location — the place in effect, scene or Stage */}
                {locationToShow && (
                    <section className={PANEL}>
                        <h3 className={PANEL_HEADING}>
                            <Icons.Locations className="w-3.5 h-3.5 text-emerald-400/80" aria-hidden="true" />
                            Location
                        </h3>
                        <p className="mt-2 font-serif text-lg font-semibold leading-snug text-emerald-200">
                            {onNavigate
                                ? <EntityLink entityType="location" entityId={locationToShow.id} label={locationToShow.name} onNavigate={onNavigate} className="text-emerald-200 hover:text-emerald-100" />
                                : locationToShow.name
                            }
                        </p>
                        {/* Aspects (Lazy DM step 5): the sensory one-liners, read before the paragraph. */}
                        {(locationToShow.aspects ?? []).filter(a => a.trim()).length > 0 && (
                            <ul className="mt-2 space-y-1" aria-label={`Aspects of ${locationToShow.name}`}>
                                {(locationToShow.aspects ?? []).filter(a => a.trim()).map((aspect, idx) => (
                                    <li key={idx} className="flex gap-2 font-serif text-[15px] italic text-emerald-100/90">
                                        <span aria-hidden="true" className="text-emerald-400/70">•</span>
                                        <span>{aspect}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {locationToShow.description && (
                            <p className="mt-2 text-sm leading-relaxed text-slate-300">{locationToShow.description}</p>
                        )}
                    </section>
                )}

                {/* NPCs Present — everyone in the room, scene cast and Stage alike */}
                {npcsToShow.length > 0 && (
                    <section className={PANEL}>
                        <h3 className={PANEL_HEADING}>
                            <Icons.NPCs className="w-3.5 h-3.5 text-amber-400/80" aria-hidden="true" />
                            NPCs Present
                        </h3>
                        {/* Cast dynamics summary */}
                        {castDynamicsSummary && (
                            <p className="mt-2 text-xs italic leading-relaxed text-slate-400">{castDynamicsSummary}</p>
                        )}
                        <div className="mt-3 grid grid-cols-1 @min-[60rem]/runner:grid-cols-2 gap-3">
                            {npcsToShow.map(npc => {
                                const faction = npc.factionId ? campaign.factions.find(f => f.id === npc.factionId) : null;
                                const npcRels = sceneNpcRelationshipMap.get(npc.id) ?? [];
                                const hasVoice = Boolean(npc.voiceNotes && npc.voiceNotes.trim());
                                const recentLines = selectRecentQuoteLines(npc);
                                const isComposerOpen = quoteComposerNpcId === npc.id;
                                return (
                                    <div key={npc.id} className={twMerge(ROW, 'p-3.5')}>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <p className="font-serif text-base font-semibold leading-snug text-amber-200">
                                                {onNavigate
                                                    ? <EntityLink entityType="npc" entityId={npc.id} label={npc.name} onNavigate={onNavigate} className="text-amber-200 hover:text-amber-100" />
                                                    : npc.name
                                                }
                                            </p>
                                            {faction && (
                                                <span className="rounded-full border border-violet-400/25 bg-violet-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-200">
                                                    {onNavigate
                                                        ? <EntityLink entityType="faction" entityId={faction.id} label={faction.name} onNavigate={onNavigate} className="text-[10px] uppercase font-semibold no-underline text-violet-200 hover:text-violet-100" />
                                                        : faction.name
                                                    }
                                                </span>
                                            )}
                                        </div>
                                        {/* Voice (Wave 2 / P3) — leads the card: mid-scene the DM needs to
                                            know how she sounds before who she hates. */}
                                        {hasVoice && (
                                            <p className="mt-1.5 text-[13px] leading-snug text-amber-100/90">
                                                <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-300/80">Voice</span>
                                                {npc.voiceNotes}
                                            </p>
                                        )}
                                        {npc.traits && <p className="mt-1.5 text-[13px] leading-snug text-slate-300">{npc.traits}</p>}
                                        {npc.motivations && <p className="mt-1 text-[13px] leading-snug italic text-slate-400">{npc.motivations}</p>}
                                        {npc.exampleQuote && <p className="mt-1.5 font-serif text-[13px] italic leading-snug text-amber-100/75">"{npc.exampleQuote}"</p>}
                                        {/* The quote ledger (Wave 2 / P3) — the 3 most recent lines actually
                                            heard at the table, next to the aspirational exampleQuote. */}
                                        {recentLines.length > 0 && (
                                            <div className="mt-1 space-y-0.5">
                                                {recentLines.map((line, idx) => (
                                                    <p key={idx} className="font-serif text-[13px] italic leading-snug text-amber-200/65">"{line}"</p>
                                                ))}
                                            </div>
                                        )}
                                        {/* Inter-NPC relationship badges */}
                                        {npcRels.length > 0 && (
                                            <div className="flex flex-wrap gap-1 mt-2">
                                                {npcRels.map((r, idx) => {
                                                    const relLower = r.relationType.toLowerCase();
                                                    const badgeClass = relLower.includes('rival') || relLower.includes('enemy') || relLower.includes('foe')
                                                        ? 'bg-red-500/10 text-red-300 border-red-400/25'
                                                        : relLower.includes('ally') || relLower.includes('friend') || relLower.includes('allied')
                                                            ? 'bg-green-500/10 text-green-300 border-green-400/25'
                                                            : relLower.includes('family') || relLower.includes('sibling') || relLower.includes('parent') || relLower.includes('child')
                                                                ? 'bg-blue-500/10 text-blue-300 border-blue-400/25'
                                                                : 'bg-white/[0.04] text-slate-300 border-white/10';
                                                    return (
                                                        <span
                                                            key={idx}
                                                            className={twMerge('text-[10px] px-2 py-0.5 rounded-full border font-medium', badgeClass)}
                                                        >
                                                            {r.relationType} of{' '}
                                                            {onNavigate
                                                                ? <EntityLink entityType="npc" entityId={r.targetId} label={r.targetName} onNavigate={onNavigate} className="text-[10px] font-medium no-underline" />
                                                                : r.targetName
                                                            }
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        {/* The quote ledger's "log a line" affordance (Wave 2 / P3) */}
                                        <div className="mt-2.5 pt-2 border-t border-white/[0.06]">
                                            {isComposerOpen ? (
                                                <div className="space-y-1.5">
                                                    <textarea
                                                        aria-label={`Line spoken by ${npc.name}`}
                                                        value={quoteComposerText}
                                                        onChange={e => setQuoteComposerText(e.target.value)}
                                                        rows={2}
                                                        placeholder={`What did ${npc.name} just say?`}
                                                        className={twMerge(textareaBaseClasses, 'w-full px-2.5 py-2 text-sm')}
                                                    />
                                                    <div className="flex gap-1.5 justify-end">
                                                        <Button variant="ghost" size="sm" onClick={handleCloseQuoteComposer} className="h-9 text-xs">
                                                            Cancel
                                                        </Button>
                                                        <Button
                                                            variant="primary"
                                                            size="sm"
                                                            onClick={() => handleSaveQuoteLine(npc.id)}
                                                            disabled={!quoteComposerText.trim()}
                                                            aria-label={`Save line for ${npc.name}`}
                                                            className="h-9 text-xs"
                                                        >
                                                            Save line
                                                        </Button>
                                                    </div>
                                                </div>
                                            ) : (
                                                // The NPC's name is carried in aria-label rather than the
                                                // visible label so it doesn't duplicate the name text
                                                // already on the card — a duplicate would trip getByText
                                                // and any DOM-position check keyed on the NPC's name.
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleOpenQuoteComposer(npc.id)}
                                                    aria-label={`Log a line for ${npc.name}`}
                                                    className="-ml-2 h-9 text-xs text-slate-400 hover:text-amber-200"
                                                >
                                                    <Icons.Mic className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                                                    Log a line
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* Skill Checks */}
                {activeScene && activeScene.skillChecks.length > 0 && (
                    <section className={PANEL}>
                        <h3 className={PANEL_HEADING}>
                            <Icons.Dice className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                            Skill Checks
                        </h3>
                        <ul className="mt-3 space-y-2">
                            {activeScene.skillChecks.map((check, i) => {
                                const rollResult = skillCheckRolls[i];
                                const modifier = skillCheckModifiers[i] ?? 0;
                                return (
                                    <li key={i} className={twMerge(ROW, 'flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3 py-2.5 text-sm')}>
                                        <div className="min-w-[12rem] flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="rounded-md border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-amber-200">DC {check.dc}</span>
                                                <span className="font-medium text-slate-100">{check.skill}</span>
                                            </div>
                                            {check.description && <p className="mt-1 leading-relaxed text-slate-400">{check.description}</p>}
                                        </div>
                                        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
                                            {rollResult && (
                                                <span className={twMerge(
                                                    "mr-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums",
                                                    rollResult.passed
                                                        ? "border-green-400/25 bg-green-500/10 text-green-300"
                                                        : "border-red-400/25 bg-red-500/10 text-red-300"
                                                )}>
                                                    {rollResult.d20}{rollResult.modifier !== 0 ? (rollResult.modifier > 0 ? `+${rollResult.modifier}` : rollResult.modifier) : ''} = {rollResult.total} — {rollResult.passed ? 'Pass' : 'Fail'}
                                                </span>
                                            )}
                                            <label className="text-xs text-slate-400 sr-only" htmlFor={`modifier-${i}`}>Modifier</label>
                                            <input
                                                id={`modifier-${i}`}
                                                type="number"
                                                value={modifier}
                                                onChange={e => setSkillCheckModifiers(prev => ({ ...prev, [i]: parseInt(e.target.value, 10) || 0 }))}
                                                className={twMerge(inputBaseClasses, 'h-10 w-16 px-2 text-center text-sm font-mono tabular-nums')}
                                                title="Modifier (e.g. +5 for proficiency)"
                                                aria-label="Roll modifier"
                                            />
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                onClick={() => handleSkillCheckRoll(i, check.dc, check.skill)}
                                                className="h-10 px-3"
                                                title={`Roll 1d20${modifier >= 0 ? '+' : ''}${modifier} vs DC ${check.dc}`}
                                            >
                                                <Icons.Dice className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                                                Roll
                                            </Button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                )}

                {/* Rewards */}
                {activeScene?.rewards && (
                    <section className={PANEL}>
                        <h3 className={PANEL_HEADING}>
                            <Icons.Gem className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                            Rewards
                        </h3>
                        <p className="mt-2.5 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">{activeScene.rewards}</p>
                    </section>
                )}
            </div>
        </div>
    );
};
