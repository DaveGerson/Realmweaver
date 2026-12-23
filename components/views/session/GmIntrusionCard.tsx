
import React, { useRef, useState } from 'react';
import type { Campaign, Scene } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { campaignService } from '@/services/campaignService';
import { generateGmIntrusion } from '@/services/aiService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { CancelRequestButton } from '@/components/dialogs/CancelRequestButton';
import { buildCampaignContext } from '@/services/contextBuilder';

/**
 * §4.2 — GM Intrusion (Monte Cook / Cypher System), Quick Tools' second
 * live-complication control, sitting next to the Callback Machine's
 * "Complicate This" in `QuickToolsPanel.tsx`. Distinct from Callback:
 * Callback looks *backward* into the campaign's own dormant inventory and
 * throws when it has nothing to spend; this looks *forward* and needs
 * nothing established at all, so it is the one live-complication button that
 * still works in a session-1 campaign. Same zero-prompt, one-request,
 * in-flight-latched idiom as `QuickToolsPanel.tsx`'s `runCallback`
 * (docs/design/lazy-dm-lens.md §5's no-crafted-prompt rule).
 *
 * Split into a hook (`useGmIntrusion`) plus two presentational pieces
 * (`GmIntrusionButton`, `GmIntrusionResult`) rather than one component,
 * because — like every other Quick Tools control — the trigger button lives
 * in the tool button list while its result card renders in a separate spot
 * below; a single component can only render into one place in the tree.
 */

/** What the last finished run left. It is kept while another runs, so Cancel brings it back. */
type GmIntrusionPhase =
    | { status: 'idle' }
    | { status: 'error'; message: string }
    | {
      status: 'result';
      complication: string;
      /** Set only once `addAutoEvent` actually landed — a false return must not claim success. */
      usedMessage: string | null;
    };

/** What is on stage now, for a twist: the runner's own line when it has one, else the active scene. */
export function sceneLine(
  stageSummary: string | undefined,
  activeScene: Scene | null,
  activeSceneNpcs: { name: string }[],
): string | undefined {
  const line = stageSummary?.trim();
  if (line) return line;
  if (!activeScene) return undefined;
  const present = activeSceneNpcs.length ? `, with ${activeSceneNpcs.map(n => n.name).join(', ')} present` : '';
  return `The current scene is "${activeScene.title}"${present}.`;
}

/** The words for a twist that failed. */
export function twistErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export interface UseGmIntrusionOptions {
  campaign: Campaign;
  isMockMode: boolean;
  /**
     * Unstructured play's derived stage line, when the runner supplies one —
     * takes priority over the scene-only fallback below, same as
     * `QuickToolsPanel.tsx`'s own `runCallback`.
     */
  stageSummary?: string;
  activeScene: Scene | null;
  activeSceneNpcs: { id: string; name: string }[];
}

export interface GmIntrusionApi {
  phase: GmIntrusionPhase;
  isLoading: boolean;
  run: () => void;
  cancel: () => void;
  useIt: () => void;
  /** The tool's button: it takes the focus when Cancel goes away. */
  buttonRef: React.RefObject<HTMLButtonElement | null>;
}

export function useGmIntrusion(options: UseGmIntrusionOptions): GmIntrusionApi {
  const { campaign, isMockMode, stageSummary, activeScene, activeSceneNpcs } = options;
  const [phase, setPhase] = useState<GmIntrusionPhase>({ status: 'idle' });
  const request = useAiRequest<string>();
  // Synchronous in-flight latch: the state-based guard below reads a render
  // closure, so two presses landing before React commits would both pass
  // it — same reasoning as runCallback's own ref latch.
  const inFlightRef = useRef(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const run = async () => {
    if (inFlightRef.current) return;

    // Zero-precondition by construction: nothing here is DM-typed, and
    // nothing here is sampled from the campaign's dormant inventory
    // either — that is the whole difference from the Callback Machine.
    const sceneSummary = sceneLine(stageSummary, activeScene, activeSceneNpcs);

    const campaignContext = buildCampaignContext({
      variant: 'coach',
      campaign,
      activeSceneId: campaign.activeSceneId,
      activeSessionId: campaign.activeSessionId,
    });

    inFlightRef.current = true;
    if (phase.status === 'error') setPhase({ status: 'idle' });
    const outcome = await request.run(signal =>
      generateGmIntrusion(isMockMode, campaignContext, sceneSummary, undefined, signal));
    // Cancel already freed the latch, and a newer run may hold it by now.
    if (outcome.status === 'cancelled') return;
    inFlightRef.current = false;
    if (outcome.status === 'success') {
      setPhase({ status: 'result', complication: outcome.data, usedMessage: null });
      return;
    }
    setPhase({
      status: 'error',
      message: twistErrorMessage(outcome.error, 'Something went wrong generating that intrusion.'),
    });
  };

  const cancel = () => {
    request.cancel();
    inFlightRef.current = false;
  };

  const useIt = () => {
    if (phase.status !== 'result' || phase.usedMessage) return;
    const logged = campaignService.addAutoEvent('coach-used', `GM Intrusion: ${phase.complication}`);
    // The confirmation only appears when the write actually landed — a
    // DM whose session already ended must not be told it was logged.
    setPhase({ ...phase, usedMessage: logged ? 'Logged to the running log.' : null });
  };

  return { phase, isLoading: request.isLoading, run, cancel, useIt, buttonRef };
}

export const GmIntrusionButton: React.FC<{ api: GmIntrusionApi }> = ({ api }) => (
  <Button
    ref={api.buttonRef}
    variant="secondary"
    size="sm"
    onClick={api.run}
    disabled={api.isLoading}
    className="w-full justify-start h-10 md:h-9"
  >
    <Icons.Sparkles className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
    GM Intrusion
  </Button>
);

export const GmIntrusionResult: React.FC<{ api: GmIntrusionApi }> = ({ api }) => {
  const { phase, isLoading, run, cancel, useIt, buttonRef } = api;
  if (!isLoading && phase.status === 'idle') return null;

  return (
    <div className="border-t border-white/[0.06] p-3">
      {isLoading && (
        <div role="status" aria-label="GM Intrusion" className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-400 flex items-center gap-2">
            <Icons.Loader className="w-3.5 h-3.5 flex-shrink-0 animate-spin" aria-hidden="true" />
            Reaching for a twist...
          </span>
          <CancelRequestButton onCancel={cancel} focusAfter={buttonRef} />
        </div>
      )}
      {!isLoading && phase.status === 'error' && (
        <p role="alert" className="text-xs text-red-300 flex items-start gap-2">
          <Icons.AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
          {phase.message}
        </p>
      )}
      {!isLoading && phase.status === 'result' && (
        <div className="surface-page rounded-xl p-3.5 space-y-2.5">
          <h4 className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.16em] flex items-center gap-1.5">
            <Icons.Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            GM Intrusion
          </h4>
          <p className="font-serif text-[15px] text-slate-100 leading-relaxed">{phase.complication}</p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {/* Named per tool: Complicate This's own Use It / Another can sit right beside these. */}
            <Button variant="secondary" size="sm" onClick={useIt} aria-label="Use it — this intrusion" className="h-9">
              <Icons.Check className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              Use It
            </Button>
            <Button variant="ghost" size="sm" onClick={run} aria-label="Another intrusion" className="h-9">
              <Icons.RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              Another
            </Button>
          </div>
          {phase.usedMessage && (
            <p className="text-[11px] text-green-300">{phase.usedMessage}</p>
          )}
        </div>
      )}
    </div>
  );
};
