import { useRef } from 'react';

/**
 * What a box's record held before the GM typed in it. These boxes save each entry they can read as it is typed, so on
 * the way to "55" they have saved "5" already. Leaving with an entry the box does not take puts the old value back, as
 * the character sheet's `NumberField` does.
 */
export function useValueBefore<T>(value: T, save: (value: T) => void) {
  const before = useRef<{ value: T } | null>(null);
  return {
    /** Saves an entry the box takes, remembering what it replaces. */
    keep(next: T) {
      if (next === value) return;
      before.current ??= { value };
      save(next);
    },
    /** The GM left the box: with an entry it does not take, the record gets its old value back. */
    leave(isTaken: boolean) {
      const held = before.current;
      before.current = null;
      if (!isTaken && held && held.value !== value) save(held.value);
    },
  };
}
