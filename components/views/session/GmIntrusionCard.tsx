
import React, { useRef, useState } from 'react';
import type { Campaign, Scene } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { generateGmIntrusion } from '@/services/aiService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { requestErrorText } from '@/components/dialogs/requestErrorText';
import { buildCampaignContext } from '@/services/contextBuilder';
import { TOOL_BUTTON } from './panelStyles';
import { TwistCard, TwistProblem, TwistWait, type Twist } from './TwistCard';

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
 * A hook (`useGmIntrusion`) plus the button and the answer, which opens under both twist tools
 * (`GmIntrusionButton`, `GmIntrusionResult`).
 */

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
  /** The last intrusion. It is kept while another is on its way, so neither Cancel nor a failure loses it. */
  twist: Twist | null;
  /** What the GM did with the intrusion, or null when they closed it. */
  setTwist: (twist: Twist | null) => void;
  isLoading: boolean;
  /** What went wrong with the last run, if anything did. */
  error: string | null;
  run: () => void;
  cancel: () => void;
  /** The tool's button: it takes the focus when Cancel or the card goes away. */
  buttonRef: React.RefObject<HTMLButtonElement | null>;
}

export function useGmIntrusion(options: UseGmIntrusionOptions): GmIntrusionApi {
  const { campaign, isMockMode, stageSummary, activeScene, activeSceneNpcs } = options;
  const [twist, setTwist] = useState<Twist | null>(null);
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
    const outcome = await request.run(signal =>
      generateGmIntrusion(isMockMode, campaignContext, sceneSummary, undefined, signal));
    // Cancel already freed the latch, and a newer run may hold it by now.
    if (outcome.status === 'cancelled') return;
    inFlightRef.current = false;
    if (outcome.status === 'success') setTwist({ words: outcome.data, documentId: campaign.id });
  };

  const cancel = () => {
    request.cancel();
    inFlightRef.current = false;
  };

  return {
    twist,
    setTwist,
    isLoading: request.isLoading,
    error: requestErrorText(request.error, 'Something went wrong generating that intrusion.'),
    run,
    cancel,
    buttonRef,
  };
}

export const GmIntrusionButton: React.FC<{ api: GmIntrusionApi }> = ({ api }) => (
  <Button
    ref={api.buttonRef}
    variant="secondary"
    size="sm"
    onClick={api.run}
    disabled={api.isLoading}
    className={TOOL_BUTTON}
  >
    <Icons.Sparkles className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
    GM Intrusion
  </Button>
);

export const GmIntrusionResult: React.FC<{ api: GmIntrusionApi }> = ({ api }) => {
  const { twist, setTwist, isLoading, error, run, cancel, buttonRef } = api;
  if (isLoading) {
    return <TwistWait tool="GM Intrusion" label="Reaching for a twist…" onCancel={cancel} focusAfter={buttonRef} />;
  }
  return (
    <>
      {error && <TwistProblem message={error} />}
      {twist && (
        <TwistCard
          kind="intrusion"
          twist={twist}
          onChange={setTwist}
          useItName="Use it — this intrusion"
          another={{ name: 'Another intrusion', onPress: run }}
          close={{ name: 'Close this intrusion', onPress: () => setTwist(null), focusAfter: () => buttonRef.current }}
        />
      )}
    </>
  );
};
