/**
 * The few class strings every piece of a record's page shares, in one place.
 *
 * How to use it. Import the constant; never copy its classes. They are whole, static class
 * names, so Tailwind reads them here. (A link has no constant: it is the design system's
 * `rw-link`, written once, in `RecordLink.tsx`.)
 */
import { ruledInputClasses } from '@/components/common/page';

/** A line's own field: the page's ruled line, at the size of the words it replaces (44px floor on touch). */
export const LINE_FIELD = `${ruledInputClasses} pointer-coarse:min-h-11`;

/** A small field inside a line that has several (a tie's kind, a way on's place). 44px tall and 16px text so a phone does not zoom. */
export const SMALL_FIELD = `${ruledInputClasses} h-11 text-[1rem]`;

/** The same, for a box of several lines (44px floor). */
export const SMALL_AREA = `${ruledInputClasses} field-sizing-content min-h-11 resize-none text-[1rem] leading-[1.55]`;

/** Gives an inline `TextButton` (`size="inline"`, 28px visual height) a >= 44px touch target without spreading prose lines. */
export const INLINE_ACTION = 'relative pointer-coarse:min-h-11 before:absolute before:-inset-x-1 before:-inset-y-2.5';

/** Human-readable label for a closed-vocabulary facet token (`"wilderness"` -> `"Wilderness"`). */
export function formatFacetLabel(token: string): string {
  return token.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** A name as a sentence writes it: "The Lamp Wardens" is "the Lamp Wardens" after the first word. */
export function midSentence(name: string): string {
  return name.replace(/^The(?=\s)/, 'the');
}

/** "A", "A and B", "A, B and C". */
export function joinWords(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
