// The look of the live session's centre column: one quiet panel per section, rows inside it, never a
// box in a box in a box. Entity names in Literata in their accent's 200 tint; prose to read aloud on
// the page (`surface-page`).

/** A section of the centre column. */
export const PANEL =
  'rounded-xl border border-white/[0.07] bg-slate-800/45 p-4 @min-[60rem]/runner:p-5 shadow-card backdrop-blur-sm';

/** A section's heading: small letter-spaced caps with a quiet icon. */
export const PANEL_HEADING = 'flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400';

/** A row inside a panel: an NPC on stage, a skill check. */
export const ROW = 'rounded-xl border border-white/[0.07] bg-white/[0.025]';

/** A button in the Quick Tools column: every tool is the same quiet glass, sized by the column it is in. */
export const TOOL_BUTTON = 'w-full justify-start h-10 @min-[60rem]/runner:h-9';

/** A tool that is open: lifted glass with a gold edge, never a filled block. */
export const TOOL_OPEN = 'border-amber-300/40 bg-white/[0.1]';
