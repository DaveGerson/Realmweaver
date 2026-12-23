import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Location, Zone } from '@/types/index';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import { withUndo } from '@/components/common/useDraftUndo';
import { requestErrorText } from '@/components/dialogs/requestErrorText';
import { useAiRequest } from '@/hooks/useAiRequest';
import { useOptionalToast } from '@/hooks/useToast';
import { generateZoneDrafts, type ZoneDraft } from '@/services/aiService';
import { listOf } from '@/utils/stageEvents';
import type { RecordDraft } from '../record/useRecordDraft';
import { draftBatch, draftedZones, withDrafts, type ZoneDraftBatch } from './zoneDraftRows';

interface ZoneDraftsOptions {
  draft: RecordDraft<Location>;
  /** The open document: a game's copy of a place has the same id as its campaign's. */
  docId?: string;
  isMockMode: boolean;
  campaignContext?: string;
}

/** The drafts to choose from, and the names of those the GM unticked. */
interface Batch extends ZoneDraftBatch {
  left: ReadonlySet<string>;
}

const NOTHING: Batch = { drafts: [], ids: new Map(), left: new Set() };

/** Why there is nothing to choose from, and what the GM can do next. */
function whyNone(answer: readonly ZoneDraft[]): string {
  return answer.length > 0
    ? 'The AI found nothing to add to your zones. Write more about this place, then draft again.'
    : 'Nothing came back. Write a few lines about this place, then draft again, or add a zone yourself.';
}

function whyFailed(error: unknown): string {
  const reason = (requestErrorText(error, '') ?? '').trim().replace(/[.!]*$/, '');
  return `The zones could not be drafted. ${reason && `${reason}. `}Try again, or add a zone yourself.`;
}

/**
 * "Draft zones" for both editor styles. The drafts live here until the GM keeps or discards them, so closing the
 * battlefield to read the place again loses nothing. Another place or document lets them go. A press that is
 * cancelled, fails or brings nothing leaves the last drafts as they were.
 */
export function useZoneDrafts({ draft, docId, isMockMode, campaignContext }: ZoneDraftsOptions) {
  const place = draft.form;
  const { run, cancel, isLoading: drafting } = useAiRequest<ZoneDraft[]>();
  const toast = useOptionalToast();
  const [batch, setBatch] = useState(NOTHING);
  const [error, setError] = useState<string | null>(null);
  const drafts = useMemo(() => draftedZones(batch, listOf(place.zones)), [batch, place.zones]);
  useKeepRecordLayout(drafting, drafts.length > 0);
  const ticked = drafts.filter(({ label }) => !batch.left.has(label));

  // The place on the page now, and its zones: the GM may add one by hand while the AI drafts.
  const shown = `${docId} ${place.id}`;
  const now = useRef({ shown, zones: place.zones });
  useLayoutEffect(() => {
    now.current = { shown, zones: place.zones };
  });
  useEffect(() => {
    cancel();
    setBatch(NOTHING);
    setError(null);
  }, [shown, cancel]);

  const ask = async () => {
    setError(null);
    const outcome = await run(signal => generateZoneDrafts(place, isMockMode, campaignContext, signal));
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      console.error('Failed to draft zones:', outcome.error);
      setError(whyFailed(outcome.error));
      return;
    }
    const zones = listOf(now.current.zones);
    const found = draftBatch(outcome.data, zones);
    if (draftedZones(found, zones).length > 0) setBatch({ ...found, left: new Set() });
    else setError(whyNone(outcome.data));
  };

  const toggle = (label: string) => setBatch(held => {
    const left = new Set(held.left);
    if (!left.delete(label)) left.add(label);
    return { ...held, left };
  });

  /** Adds the ticked drafts to the place's zones. The others go with them. */
  const keep = (zones: readonly Zone[]) => {
    draft.writeNow({ zones: withDrafts(zones, ticked) });
    setBatch(NOTHING);
    setError(null);
  };

  const discard = () => {
    setBatch(NOTHING);
    setError(null);
    const putBack = () => {
      if (now.current.shown === shown) setBatch(held => (held.drafts.length > 0 ? held : batch));
    };
    toast?.addToast('Drafts discarded.', 'info', withUndo(putBack));
  };

  return { drafts, ticked, drafting, error, ask, cancel, toggle, keep, discard };
}

/** What the battlefield shows of the drafts, and what the GM can do with them. */
export type ZoneDraftsState = ReturnType<typeof useZoneDrafts>;
