/** A failed AI request in words for the GM: the error's own message, else `fallback`. Null when nothing failed. */
export function requestErrorText(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof Error ? error.message : fallback;
}
