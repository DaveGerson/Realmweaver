/**
 * The turns a prepared fight can take, read-only: what sets each one off, what changes, and the words the players
 * hear. The live scene and the Combat Tracker both show it.
 */
import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { EncounterPlan } from '@/types/index';
import { captionClasses } from '@/components/common/fieldStyles';

type Phase = NonNullable<EncounterPlan['phases']>[number];

const PhaseLine: React.FC<{ label: string; text: string | undefined }> = ({ label, text }) => (
  text?.trim() ? (
    <p className="mt-1 text-sm leading-relaxed text-slate-200">
      <span className={captionClasses}>{label}</span> {text}
    </p>
  ) : null
);

/** What the players hear, in the read-aloud style. */
const Cue: React.FC<{ text: string | undefined }> = ({ text }) => (
  text?.trim() ? (
    <div className="surface-page mt-2 rounded-lg px-3 py-2">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">Cue</span>
      <p className="font-serif text-[15px] leading-relaxed text-slate-100">{text}</p>
    </div>
  ) : null
);

/** Every phase of a plan in order. Nothing when it has none. */
export const PlanPhases: React.FC<{ phases: Phase[] | undefined; className?: string }> = ({ phases = [], className }) => (
  phases.length === 0 ? null : (
    <ol aria-label="Phases" className={twMerge('space-y-3', className)}>
      {phases.map((phase, index) => (
        <li key={phase.id || index} className="border-l-2 border-white/10 pl-3">
          <p className="font-serif text-[15px] font-semibold text-slate-100">{phase.title}</p>
          <PhaseLine label="When" text={phase.trigger} />
          <PhaseLine label="What changes" text={phase.changes} />
          <Cue text={phase.cue} />
        </li>
      ))}
    </ol>
  )
);
