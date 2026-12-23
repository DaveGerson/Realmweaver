/**
 * Small shared class strings for forms in the entity editors and generators.
 *
 * - `fieldLabelClasses` is the one label style for a form field. `AiTextarea`
 *   (components/common/Textarea.tsx) uses it too, so a form that mixes plain
 *   inputs, selects, mention fields and AI textareas reads as one form instead
 *   of four label styles.
 * - `quietChipClasses` is the suggestion / prompt chip: a hairline pill that
 *   warms to gold on hover. Many can sit in a row without shouting; the gold
 *   fill stays reserved for the one primary action on the surface. 40px tall
 *   on a phone (tap target), 32px from `sm` up.
 */

export const fieldLabelClasses =
  'block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';

/** The caption beside or over a value that is read, or typed over in place: "HP" in the tracker, a fight's "At stake". */
export const captionClasses = 'text-[11px] font-semibold uppercase tracking-wider text-slate-400';

export const quietChipClasses =
  'inline-flex min-h-10 items-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-left text-xs leading-snug ' +
  'text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-100 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ' +
  'disabled:pointer-events-none disabled:opacity-50 sm:min-h-8';
