import { useCallback, useEffect, useState } from 'react';
import { useAiRequest } from '@/hooks/useAiRequest';
import { campaignService } from '@/services/campaignService';

interface GenerateHereJob<T> {
  /** Calls the aiService facade. MUST forward `signal`, so Cancel stops the real request. */
  ask: (signal: AbortSignal) => Promise<T>;
  /** Adds the answer. Runs inside the document that was open when the GM asked. */
  add: (answer: T) => void;
  /** Shown to the GM when the request or the write fails. */
  failure: string;
}

/**
 * The request behind an editor's `GenerateHerePanel`. The answer belongs to the document open when the GM asked,
 * whichever is open when it arrives. Cancel, leaving the editor and opening another record in it
 * (`recordId` changes: editors are not remounted) all drop the request, and nothing is added.
 */
export function useGenerateHere<T>(recordId: string) {
  const { run, cancel, isLoading } = useAiRequest<T>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    cancel();
    setError(null);
  }, [recordId, cancel]);

  const generate = useCallback(async ({ ask, add, failure }: GenerateHereJob<T>) => {
    setError(null);
    const docId = campaignService.getState().activeCampaignId;
    const outcome = await run(ask);
    if (outcome.status === 'cancelled') return;
    try {
      if (outcome.status === 'error') throw outcome.error;
      if (docId) campaignService.inDocument(docId, () => add(outcome.data));
    } catch (err) {
      console.error(`[GenerateHere] ${failure}`, err);
      setError(failure);
    }
  }, [run]);

  return { generate, cancel, isGenerating: isLoading, error };
}
