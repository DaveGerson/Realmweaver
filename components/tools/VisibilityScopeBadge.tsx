import React from 'react';
import { twMerge } from 'tailwind-merge';

const SCOPES = {
  party: { label: 'Party', title: 'The party has learned this', className: 'border-amber-300/30 bg-amber-400/10 text-amber-200' },
  character: { label: 'Character', title: 'Learned by specific characters only', className: 'border-teal-400/25 bg-teal-400/10 text-teal-200' },
  gm_only: { label: 'GM Only', title: 'Nobody at the table has learned this', className: 'border-white/[0.08] bg-white/[0.03] text-slate-400' },
} as const;

/** Compact pill saying who has learned a lead: the party, single characters, or nobody but the GM. */
export function VisibilityScopeBadge({ learned, heldByCount }: { learned: boolean; heldByCount: number }): React.ReactElement {
  const scope = learned ? 'party' : heldByCount > 0 ? 'character' : 'gm_only';
  const { label, title, className } = SCOPES[scope];
  return (
    <span
      data-visibility-scope={scope}
      title={title}
      className={twMerge('inline-flex flex-shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-[0.04em]', className)}
    >
      {label}
    </span>
  );
}
