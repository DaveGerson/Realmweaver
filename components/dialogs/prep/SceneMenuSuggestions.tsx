
import React, { useCallback, useRef, useState } from 'react';
import type { Campaign } from '@/types/index';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { generateSceneMenu, type SceneMenuDraft } from '@/services/aiService';
import { buildCampaignContext } from '@/services/contextBuilder';

export interface SceneMenuSuggestionsProps {
  campaign: Campaign;
  isMockMode: boolean;
  /**
   * Fires once, with the checked drafts only (`hook` carried through as
   * `notes`) — the caller (the Beats step) folds them into its own
   * `lazyBeats` state. Never called with an empty array.
   */
  onAdd: (items: Array<{ title: string; notes?: string }>) => void;
}

/**
 * §4.1 Scene Menu Generator (docs/design/lazy-dm-lens.md §4 R1 / the "scene
 * menu"). Mirrors `SecretsTracker.tsx`'s `GenerateTenPanel` (R2) generate ->
 * preview -> keep-some idiom one step down in scale: one click (zero typed
 * prompt — the request is a fixed constant inside `dmCoach.ts`) fetches 5-6
 * draft scenes, the DM checks the ones they like, "Add N" folds them into the
 * Beats list, "Discard" drops the whole batch with no trace.
 */
export const SceneMenuSuggestions: React.FC<SceneMenuSuggestionsProps> = ({ campaign, isMockMode, onAdd }) => {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<SceneMenuDraft[] | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());

  // Synchronous re-entry latch, like every other zero-prompt tool in the
  // runner: the `generating` state alone reads a render closure, so two
  // presses landing before React commits would both pass it and the second
  // response would silently replace a list the DM is already ticking through.
  const inFlightRef = useRef(false);

  const handleGenerate = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setGenerating(true);
    setError(null);
    try {
      const campaignContext = buildCampaignContext({ variant: 'generation', campaign });
      const result = await generateSceneMenu(campaignContext, isMockMode);
      if (result.length === 0) {
        setDrafts(null);
        setError('Nothing came back — try again, or add beats by hand.');
      } else {
        setDrafts(result);
        setChecked(new Set(result.map((_, i) => i)));
      }
    } catch (err) {
      setDrafts(null);
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      inFlightRef.current = false;
      setGenerating(false);
    }
  }, [campaign, isMockMode]);

  const toggleChecked = useCallback((index: number) => {
    setChecked(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  }, []);

  const handleAdd = useCallback(() => {
    if (!drafts) return;
    const items = drafts
      .filter((_, i) => checked.has(i))
      .map(d => ({ title: d.title, ...(d.hook ? { notes: d.hook } : {}) }));
    if (items.length === 0) return;
    onAdd(items);
    // One-shot: dismiss immediately so the same batch cannot be added twice.
    setDrafts(null);
    setChecked(new Set());
  }, [drafts, checked, onAdd]);

  const handleDiscard = useCallback(() => {
    setDrafts(null);
    setChecked(new Set());
    setError(null);
  }, []);

  return (
    <div>
      <Button
        variant="secondary"
        size="sm"
        onClick={handleGenerate}
        disabled={generating}
      >
        <Icons.Sparkles className={`mr-1.5 h-4 w-4 ${generating ? 'animate-ember text-amber-300' : ''}`} aria-hidden="true" />
        Suggest a few
      </Button>

      {error && (
        <p className="mt-2 text-xs text-red-300">{error}</p>
      )}

      {drafts && drafts.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {drafts.map((draft, i) => {
            const isChecked = checked.has(i);
            return (
              <label
                key={`${draft.title}-${i}`}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                  isChecked
                    ? 'border-amber-300/40 bg-amber-400/[0.08]'
                    : 'border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleChecked(i)}
                  aria-label={draft.title}
                  className="mt-1 h-4 w-4 flex-shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-serif text-[15px] text-slate-100">{draft.title}</p>
                  {draft.hook && (
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{draft.hook}</p>
                  )}
                </div>
              </label>
            );
          })}

          {/* Secondary on purpose: the wizard's Next is the one gilded action on this step. */}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleAdd}
              disabled={checked.size === 0}
            >
              <Icons.Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Add {checked.size}
            </Button>
            <Button variant="ghost" size="sm" onClick={handleDiscard}>
              Discard
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
