
import React, { useMemo, useRef, useState } from 'react';
import type { Campaign, Scene } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { collectDormantCandidates, DORMANT_KIND_ORDER } from '@/utils/dormantMaterial';
import type { DormantPiece, DormantKind } from '@/utils/dormantMaterial';
import { generateCallbackComplication } from '@/services/aiService';
import { buildCampaignContext } from '@/services/contextBuilder';

/**
 * §4.7 — Browse the Shelf (Monte Cook: "prep what excites you, discard
 * freely" — unused prep is inventory, not a failure). The Callback Machine's
 * own sampler in `QuickToolsPanel.tsx` is random; this is the same
 * inventory, made choosable. A disclosure — collapsed by default, so it
 * costs nothing to a DM who never opens it — listing every bucket
 * `collectDormantCandidates` already computes, each item spendable on its
 * own via the exact same `generateCallbackComplication` facade Callback
 * uses, bypassing the random sampler entirely. `utils/dormantMaterial.ts` is
 * read-only here — nothing in this file changes it.
 *
 * Deliberately self-contained rather than sharing `QuickToolsPanel.tsx`'s own
 * `callback` state: that state lives inside the host component, so this
 * feature keeps a small state machine of its own — result card included —
 * rather than reaching into a sibling component's internals.
 */

const BUCKET_LABELS: Record<DormantKind, string> = {
    npc: 'Offstage cast',
    secret: 'Leads not yet learned',
    plot: 'Stalled threads',
    scene: 'Unused scenes',
};

type SpendPhase =
    | { status: 'idle' }
    | { status: 'loading'; pieceId: string }
    | { status: 'error'; message: string }
    | {
          status: 'result';
          complication: string;
          /** Set only once `addAutoEvent` actually landed — a false return must not claim success. */
          usedMessage: string | null;
      };

export interface DormantShelfProps {
    campaign: Campaign;
    activeScene: Scene | null;
    activeSceneNpcs: { id: string; name: string }[];
    /** Everyone on stage right now (scene cast ∪ Stage cast) — forwarded verbatim to `collectDormantCandidates`. */
    presentNpcIds?: string[];
    /** Unstructured play's derived stage line, when the runner supplies one. */
    stageSummary?: string;
    isMockMode: boolean;
}

export const DormantShelf: React.FC<DormantShelfProps> = ({
    campaign,
    activeScene,
    activeSceneNpcs,
    presentNpcIds,
    stageSummary,
    isMockMode,
}) => {
    const [expanded, setExpanded] = useState(false);
    const [spend, setSpend] = useState<SpendPhase>({ status: 'idle' });
    const inFlightRef = useRef(false);

    const pools = useMemo(
        () => collectDormantCandidates(campaign, activeScene?.id ?? null, presentNpcIds),
        [campaign, activeScene?.id, presentNpcIds]
    );

    const nonEmptyKinds = DORMANT_KIND_ORDER.filter((kind) => pools[kind].length > 0);

    const handleSpend = (piece: DormantPiece) => {
        if (inFlightRef.current) return;
        inFlightRef.current = true;
        setSpend({ status: 'loading', pieceId: piece.id });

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

        generateCallbackComplication({ material: [piece], sceneSummary, campaignContext }, isMockMode)
            .then((complication) => {
                setSpend({ status: 'result', complication, usedMessage: null });
            })
            .catch((err) => {
                setSpend({
                    status: 'error',
                    message: err instanceof Error ? err.message : 'Something went wrong generating that complication.',
                });
            })
            .finally(() => {
                inFlightRef.current = false;
            });
    };

    const handleUseIt = () => {
        if (spend.status !== 'result' || spend.usedMessage) return;
        const logged = campaignService.addAutoEvent('coach-used', `Complication: ${spend.complication}`);
        setSpend({ ...spend, usedMessage: logged ? 'Logged to the running log.' : null });
    };

    return (
        <div className="border-t border-white/[0.06]">
            <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                className="w-full min-h-11 flex items-center gap-2 px-3 py-2.5 text-left text-[11px] font-semibold text-slate-400 hover:text-slate-200 uppercase tracking-[0.18em] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70"
            >
                <Icons.FolderOpen className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                Browse dormant material
                <Icons.ChevronDown className={twMerge('w-3.5 h-3.5 ml-auto flex-shrink-0 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
            </button>

            {expanded && (
                <div className="px-3 pb-3 space-y-3">
                    {nonEmptyKinds.length === 0 && (
                        <p role="status" className="text-xs text-slate-400 italic">
                            Nothing dormant to browse yet — maybe it's time to write something new.
                        </p>
                    )}

                    {nonEmptyKinds.map((kind) => (
                        <div key={kind}>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-[0.14em] mb-1.5">
                                {BUCKET_LABELS[kind]}
                            </p>
                            <ul className="space-y-1">
                                {pools[kind].map((piece) => (
                                    // The piece gets the column's full width; Spend this sits under it.
                                    <li
                                        key={piece.id}
                                        className="flex flex-col items-start gap-0.5 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-2"
                                    >
                                        <p className="text-xs text-slate-100 font-medium leading-snug break-words">{piece.label}</p>
                                        <p className="text-[11px] leading-snug text-slate-400">{piece.reason}</p>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handleSpend(piece)}
                                            disabled={spend.status === 'loading'}
                                            className="-ml-2 mt-0.5 h-8 text-xs text-slate-300 hover:text-amber-200"
                                            aria-label={`Spend this: ${piece.label}`}
                                        >
                                            {spend.status === 'loading' && spend.pieceId === piece.id ? (
                                                <Icons.Loader className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <>
                                                    <Icons.Zap className="w-3.5 h-3.5 mr-1 text-amber-300" aria-hidden="true" />
                                                    Spend this
                                                </>
                                            )}
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}

                    {spend.status === 'error' && (
                        <p role="alert" className="text-xs text-red-300 flex items-start gap-2">
                            <Icons.AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
                            {spend.message}
                        </p>
                    )}

                    {spend.status === 'result' && (
                        <div className="surface-page rounded-xl p-3.5 space-y-2.5">
                            <h4 className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.16em] flex items-center gap-1.5">
                                <Icons.Zap className="w-3.5 h-3.5" aria-hidden="true" />
                                Complication
                            </h4>
                            <p className="font-serif text-[15px] text-slate-100 leading-relaxed">{spend.complication}</p>
                            {/* Named per tool: Complicate This's own Use It can be on screen at the same time. */}
                            <Button variant="secondary" size="sm" onClick={handleUseIt} aria-label="Use it — from the shelf" className="h-9">
                                <Icons.Check className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                                Use It
                            </Button>
                            {spend.usedMessage && (
                                <p className="text-[11px] text-green-300">{spend.usedMessage}</p>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
