import type { Mock } from 'vitest';

/** The AbortSignal a mocked AI function was given on its latest call: Cancel stops the model call only through it. */
export function lastSignal(aiFunction: unknown): AbortSignal {
  const args = (aiFunction as Mock).mock.lastCall ?? [];
  const signal = args.find((arg: unknown) => arg instanceof AbortSignal) as AbortSignal | undefined;
  if (!signal) throw new Error('The AI function was called without an AbortSignal.');
  return signal;
}
