import React, { useState } from 'react';
import { Icons } from '@/components/common/Icons';
import type { ChecklistRow, LazyChecklistStepId } from '@/utils/lazyChecklist';

export interface LazyChecklistProps {
  rows: ChecklistRow[];
  /** Jumps the wizard to the given step. Only ever called with a row's own `stepId`. */
  onNavigate: (stepId: LazyChecklistStepId) => void;
}

/**
 * §4.5 Lazy DM Checklist (docs/design/lazy-dm-lens.md §4.5) — a collapsible,
 * purely informational mirror of Shea's eight-step method on the Review & Go
 * Live step. NEVER red, never a "missing" badge, never blocks Go Live: every
 * row uses the same neutral tones as the rest of the wizard, whether it has
 * something to report or not. Collapsed by default so a DM who never opens it
 * pays zero cost.
 *
 * The toggle and the row list are siblings in one container — tests scope the
 * rows through the toggle's parent element.
 */
export const LazyChecklist: React.FC<LazyChecklistProps> = ({ rows, onNavigate }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          <Icons.CheckCircle className="h-3.5 w-3.5 text-amber-300/80" aria-hidden="true" />
          Lazy DM checklist
        </span>
        <Icons.ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      {expanded && (
        <ul className="space-y-0.5 border-t border-white/[0.06] px-2 py-2">
          {rows.map(row => (
            <li key={row.id}>
              {row.stepId ? (
                <button
                  type="button"
                  onClick={() => onNavigate(row.stepId as LazyChecklistStepId)}
                  className="flex min-h-10 w-full items-baseline justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                >
                  <span className="font-medium text-slate-200">{row.label}</span>
                  <span className="text-right text-xs text-slate-400">{row.detail}</span>
                </button>
              ) : (
                <div className="flex items-baseline justify-between gap-3 px-2.5 py-2 text-sm">
                  <span className="font-medium text-slate-200">{row.label}</span>
                  <span className="text-right text-xs text-slate-400">{row.detail}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
