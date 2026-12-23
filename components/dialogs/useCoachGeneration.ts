import { useState } from 'react';
import { useAiRequest } from '../../hooks/useAiRequest';

/**
 * One coach tool's generation. The last result stays on screen until the next one succeeds, and `reset` (a tool
 * switch) stops the request and clears what belonged to the tool left behind.
 */
export function useCoachGeneration<Result>() {
  const { run, cancel, isLoading } = useAiRequest<Result>();
  // `id` tells one result from the next, so a new table never opens on the last table's roll.
  const [result, setResult] = useState<{ id: number; value: Result } | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Resolves with the new result, or null when it failed or was cancelled. */
  async function generate(request: (signal: AbortSignal) => Promise<Result>): Promise<Result | null> {
    setError(null);
    const outcome = await run(request);
    if (outcome.status === 'cancelled') return null;
    if (outcome.status === 'error') {
      console.error(outcome.error);
      setError('Failed to get a response from the AI. Please try again.');
      return null;
    }
    setResult((last) => ({ id: (last?.id ?? 0) + 1, value: outcome.data }));
    return outcome.data;
  }

  function reset() {
    cancel();
    setResult(null);
    setError(null);
  }

  return { result, error, setError, isLoading, generate, cancel, reset };
}
