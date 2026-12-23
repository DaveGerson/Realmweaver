import { useEffect, useRef, useState } from 'react';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import type { Location } from '@/types/index';
import { generateLocationAspects } from '@/services/aiService';
import { campaignService } from '@/services/campaignService';
import { useAiRequest } from '@/hooks/useAiRequest';
import type { RecordDraft } from '../record/useRecordDraft';

/** The list is kept small on purpose: it must never grow into a second description. */
export const MAX_LOCATION_ASPECTS = 4;

/** Trims, drops blanks, and drops exact-duplicate aspects, preserving order. */
export const dedupeAspects = (list: string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
};

interface LocationAspectsOptions {
  draft: RecordDraft<Location>;
  isMockMode: boolean;
  campaignContext?: string;
}

/** Suggests a place's aspects from its own name and description, and merges them into what it holds by then. */
export function useLocationAspects({ draft, isMockMode, campaignContext }: LocationAspectsOptions) {
  const place = draft.form;
  const request = useAiRequest<string[]>();
  const { cancel } = request;
  const suggesting = request.isLoading;
  const [error, setError] = useState<string | null>(null);

  // The place on the page now, for an answer that arrives after the GM has moved on.
  const shownId = useRef(place.id);
  const latest = useRef(place.aspects);
  latest.current = place.aspects;
  // Another place on the page: what was asked for the last one is called off.
  useEffect(() => {
    shownId.current = place.id;
    cancel();
    setError(null);
  }, [place.id, cancel]);

  // No typed prompt: the request is the place's own name and description.
  // It runs through `useAiRequest` (a Cancel while it works; another place or leaving the page
  // calls it off), and lands only while the campaign and the place it was asked from are open.
  const suggest = async () => {
    const askedFor = place.id;
    const docId = campaignService.getState().activeCampaignId;
    setError(null);
    const outcome = await request.run((signal) =>
      generateLocationAspects({ name: place.name, description: place.description }, isMockMode, campaignContext, signal),
    );
    const stale = outcome.status === 'cancelled' || shownId.current !== askedFor || campaignService.getState().activeCampaignId !== docId;
    if (stale) return;
    if (outcome.status === 'error') {
      console.error('Failed to suggest location aspects:', outcome.error);
      setError('Failed to suggest aspects. Please try again.');
      return;
    }
    if (outcome.data.length === 0) {
      setError('Nothing came back — try again, or add one by hand.');
      return;
    }
    const merged = dedupeAspects([...(latest.current ?? []), ...outcome.data]).slice(0, MAX_LOCATION_ASPECTS);
    const write = () => draft.writeNow({ aspects: merged.length ? merged : undefined });
    if (docId) campaignService.inDocument(docId, write);
    else write();
    return merged;
  };

  return { suggest, suggesting, error, cancel };
}
