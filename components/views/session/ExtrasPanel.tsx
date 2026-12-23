
import React, { useRef, useState } from 'react';
import type { Campaign, Scene, Adventure } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { generateExtras, type ExtraNpc } from '@/services/aiService';
import { buildCampaignContext } from '@/services/contextBuilder';
import { createDefaultNpc } from '@/utils/entityUtils';
import { useAiRequest } from '@/hooks/useAiRequest';
import { CancelRequestButton } from '@/components/dialogs/CancelRequestButton';
import { requestErrorText } from '@/components/dialogs/requestErrorText';

/**
 * §4.8 — Extras & spear-carriers (Sly Flourish step 6, scoped to the truly
 * disposable case the shipped Quick NPC Generator doesn't target). A
 * disclosure using the same toggle pattern as Quick Tools' Dice Roller: one
 * click generates 4-6 throwaway name + one-line-detail pairs for a crowd
 * scene, shown as plain copy-ready text. Each line can optionally be
 * promoted to a real NPC — everything else defaulted via the existing
 * `createDefaultNpc()` factory (read-only import) — and, the way
 * `QuickNpcGenerator.tsx` already does, linked to the active scene when one
 * is prepped and reported to the host via `onNpcCreated` when supplied.
 */

const EXTRAS_COUNT = 5;

export interface ExtrasPanelProps {
    campaign: Campaign;
    activeScene: Scene | null;
    adventure: Adventure | null;
    isMockMode: boolean;
    /** Forwarded to the caller after each promotion, same contract as `QuickNpcGenerator`'s prop of the same name. */
    onNpcCreated?: (npcId: string) => void;
}

interface GenerateRowProps {
  generating: boolean;
  /** Whether a crowd is already on screen. */
  again: boolean;
  onGenerate: () => void;
  onCancel: () => void;
}

/** The generate button, with Cancel beside it while it runs. */
function GenerateRow({ generating, again, onGenerate, onCancel }: GenerateRowProps) {
  const generateRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex items-center gap-1.5">
      <Button
        ref={generateRef}
        variant="secondary"
        size="sm"
        onClick={onGenerate}
        disabled={generating}
        className="flex-1 h-10 md:h-9"
      >
        {generating ? (
          <Icons.Loader className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" />
        ) : (
          <Icons.Sparkles className="w-4 h-4 mr-1.5 text-amber-300" aria-hidden="true" />
        )}
        {again ? 'Generate more' : 'Generate extras'}
      </Button>
      {generating && (
        <CancelRequestButton onCancel={onCancel} focusAfter={generateRef} className="h-10 md:h-9 flex-shrink-0" />
      )}
    </div>
  );
}

export const ExtrasPanel: React.FC<ExtrasPanelProps> = ({ campaign, activeScene, adventure, isMockMode, onNpcCreated }) => {
    const [expanded, setExpanded] = useState(false);
  const [emptyError, setEmptyError] = useState<string | null>(null);
  const { run, cancel, isLoading: generating, error: requestError } =
    useAiRequest<ExtraNpc[]>();
  const error = emptyError ?? requestErrorText(requestError, 'Generation failed.');
    const [extras, setExtras] = useState<ExtraNpc[] | null>(null);
    const [promoted, setPromoted] = useState<Set<number>>(new Set());
    const [copied, setCopied] = useState(false);

  const handleGenerate = async () => {
    if (generating) return;
    setEmptyError(null);
    setCopied(false);

    const campaignContext = buildCampaignContext({ variant: 'generation', campaign });
    const outcome = await run((signal) =>
      generateExtras(EXTRAS_COUNT, campaignContext, false, isMockMode, signal),
    );
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      setExtras(null);
      return;
    }
    if (outcome.data.length === 0) {
      setExtras(null);
      setEmptyError('Nothing came back — try again.');
    } else {
      setExtras(outcome.data);
      setPromoted(new Set());
    }
  };

    const handleCopyAll = () => {
        if (!extras || !navigator.clipboard?.writeText) return;
        const text = extras.map((e) => `${e.name} — ${e.detail}`).join('\n');
        navigator.clipboard.writeText(text)
            .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            })
            .catch(() => { /* copy failed silently; no success state shown */ });
    };

    const handlePromote = (index: number) => {
        if (!extras || promoted.has(index)) return;
        const extra = extras[index];
        const { id: _defaultId, ...npcDefaults } = createDefaultNpc();
        const newNpcId = campaignService.createNpc({
            ...npcDefaults,
            name: extra.name,
            description: extra.detail,
        });

        // Auto-link to the current scene if there is one — same as QuickNpcGenerator.
        if (activeScene && adventure) {
            campaignService.updateScene(adventure.id, activeScene.id, {
                npcIds: [...activeScene.npcIds, newNpcId],
            });
        }

        campaignService.addAutoEvent('npc-created', `NPC created: ${extra.name}`);
        onNpcCreated?.(newNpcId);

        setPromoted((prev) => new Set(prev).add(index));
    };

    return (
        <>
            <Button
                variant="secondary"
                size="sm"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                className={twMerge('w-full justify-start h-10 md:h-9', expanded && 'border-amber-300/40 bg-white/[0.1]')}
            >
                <Icons.UserPlus className="w-4 h-4 mr-2 text-amber-300" aria-hidden="true" />
                Extras
                <Icons.ChevronDown className={twMerge('w-3.5 h-3.5 ml-auto text-slate-400 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
            </Button>

            {expanded && (
                <div className="space-y-2">
          <GenerateRow generating={generating} again={extras !== null} onGenerate={handleGenerate} onCancel={cancel} />

                    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}

                    {extras && extras.length > 0 && (
                        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-2 space-y-1">
                            <div className="flex justify-end">
                                <Button variant="ghost" size="sm" onClick={handleCopyAll} className="h-8">
                                    {copied ? (
                                        <Icons.Check className="w-3.5 h-3.5 mr-1 text-green-300" aria-hidden="true" />
                                    ) : (
                                        <Icons.Clipboard className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                                    )}
                                    {copied ? 'Copied' : 'Copy all'}
                                </Button>
                            </div>
                            <ul className="divide-y divide-white/[0.05]">
                                {extras.map((extra, i) => (
                                    // The line gets the column's full width; its promote
                                    // control sits under it rather than squeezing it.
                                    <li key={`${extra.name}-${i}`} className="flex flex-col items-start gap-1 px-1 py-2">
                                        <p className="text-xs leading-relaxed text-slate-200">
                                            <span className="font-serif text-[13px] font-semibold text-amber-200">{extra.name}</span>
                                            <span className="text-slate-400"> — {extra.detail}</span>
                                        </p>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handlePromote(i)}
                                            disabled={promoted.has(i)}
                                            className="-ml-2 h-8 text-xs text-slate-300 hover:text-amber-200"
                                            aria-label={promoted.has(i) ? `Added: ${extra.name}` : `Promote to NPC: ${extra.name}`}
                                        >
                                            {promoted.has(i) ? (
                                                <>
                                                    <Icons.Check className="w-3.5 h-3.5 mr-1 text-green-300" aria-hidden="true" />
                                                    Added
                                                </>
                                            ) : (
                                                <>
                                                    <Icons.Plus className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                                                    Promote to NPC
                                                </>
                                            )}
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </>
    );
};
