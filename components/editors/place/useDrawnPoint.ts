import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Location, LootItem, PointOfInterest } from '@/types/index';
import { generatePoiFromLoot } from '@/services/aiService';
import { campaignService } from '@/services/campaignService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { newId } from '@/utils/newId';
import type { RecordDraft } from '../record/useRecordDraft';

interface DrawnPointOptions {
  draft: RecordDraft<Location>;
  isMockMode: boolean;
  /** The campaign's context, so the point the AI draws fits the world (`buildCampaignContext`). */
  campaignContext?: string;
}

/**
 * The AI draws a point of interest from a thing in its loot list. The answer is added to what the page
 * holds when it arrives, so a point named or a thing typed while the AI worked is kept, and only while the document and
 * the place it was asked from are still open. Cancel, another place, deleting the thing and leaving the editor call it
 * off. One is drawn at a time: a second request would drop the first.
 */
export function useDrawnPoint({ draft, isMockMode, campaignContext }: DrawnPointOptions) {
  const place = draft.form;
  /** The thing a point of interest is being drawn from. */
  const [drawingFor, setDrawingFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { run, cancel } = useAiRequest<Omit<PointOfInterest, 'id'>>();
  // The place on the page now, and its lists as they are now, for an answer that arrives later.
  const shownId = useRef(place.id);
  const latest = useRef(place);
  useLayoutEffect(() => {
    latest.current = place;
  });
  // Another place on the page: what was asked for the last one is called off.
  useEffect(() => {
    shownId.current = place.id;
    cancel();
    setDrawingFor(null);
    setError(null);
  }, [place.id, cancel]);
  // The thing itself is gone: there is nothing left to draw a point for.
  const thingGone = drawingFor !== null && !(Array.isArray(place.loot) && place.loot.some((item) => item.id === drawingFor));
  useLayoutEffect(() => {
    if (!thingGone) return;
    cancel();
    setDrawingFor(null);
  }, [thingGone, cancel]);

  const apply = (itemId: string, drawn: Omit<PointOfInterest, 'id'>, docId: string | null) => {
    const point: PointOfInterest = { ...drawn, id: newId() };
    const { pointsOfInterest, loot } = latest.current;
    const write = () =>
      draft.writeNow({
        pointsOfInterest: [...(Array.isArray(pointsOfInterest) ? pointsOfInterest : []), point],
        loot: (Array.isArray(loot) ? loot : []).map((other) => (other.id === itemId ? { ...other, pointOfInterestId: point.id } : other)),
      });
    if (docId) campaignService.inDocument(docId, write);
    else write();
  };

  const draw = async (item: LootItem) => {
    if (!item.description) return;
    setDrawingFor(item.id);
    setError(null);
    const askedFor = place.id;
    const docId = campaignService.getState().activeCampaignId;
    const outcome = await run((signal) => generatePoiFromLoot(item.description, campaignContext, isMockMode, signal));
    if (outcome.status === 'cancelled') return;
    setDrawingFor(null);
    if (shownId.current !== askedFor || campaignService.getState().activeCampaignId !== docId) return;
    if (outcome.status === 'error') {
      console.error('Failed to generate Point of Interest from loot', outcome.error);
      setError('Failed to generate Point of Interest. Please try again.');
      return;
    }
    apply(item.id, outcome.data, docId);
  };

  const stop = () => {
    cancel();
    setDrawingFor(null);
  };

  return { draw, stop, drawingFor, error };
}
