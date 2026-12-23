import React, { useMemo, useSyncExternalStore } from 'react';
import { twMerge } from 'tailwind-merge';
import { LinkedText, getCampaignLinkCandidates, segmentsFromMatches } from '@/components/common/LinkedText';
import { campaignService } from '@/services/campaignService';
import { getMatchingEngine } from '@/services/linking/engineRegistry';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';

interface LinkedTextWellProps {
  /** The prose of an @-mention field. */
  text: string;
  /** Navigation for the rendered links; without it nothing renders. */
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  className?: string;
}

/**
 * The read view under an @-mention prose field in the entity editors: the same
 * text with every entity name as a clickable `EntityLink`.
 *
 * It renders only when the text actually names an entity (the shared linking
 * engine finds at least one link) — otherwise it would just repeat the field
 * above it — and then as a labelled ("Linked") inset well set in the serif, so
 * it reads as a view of the field, not as a second copy of the content.
 */
export const LinkedTextWell: React.FC<LinkedTextWellProps> = ({ text, onNavigate, className }) => {
  // Same source LinkedText reads, so the check and the rendered links agree.
  const state = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = state.campaigns?.find(c => c.id === state.activeCampaignId);
  const candidates = getCampaignLinkCandidates(campaign);

  const hasLinks = useMemo(() => {
    if (!text || !text.trim() || candidates.length === 0) return false;
    return segmentsFromMatches(text, getMatchingEngine().findMatches(text, candidates))
      .some(segment => segment.kind === 'link');
  }, [text, candidates]);

  if (!onNavigate || !hasLinks) return null;

  return (
    <div className={twMerge('surface-inset rounded-xl px-4 py-3', className)}>
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Linked</p>
      <p className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-slate-300">
        <LinkedText text={text} onNavigate={onNavigate} />
      </p>
    </div>
  );
};
