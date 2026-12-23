import React, { useMemo, useState } from 'react';
import type { SessionLog } from '@/types';
import { FoldHeading } from '@/components/common/FoldHeading';
import { Icons } from '@/components/common/Icons';
import { parseStrongStartPrepNotes } from '@/utils/strongStartFormat';

/** The first thing the GM says, so it reads as prose on the page. */
export const StrongStartText: React.FC<{ text: string }> = ({ text }) => (
  <p className="surface-page rounded-lg px-3 py-2.5 font-serif text-[14px] leading-relaxed text-slate-100 whitespace-pre-wrap">{text}</p>
);

/**
 * The strong start at the top of the Active column on a phone or tablet, where the scene list that
 * also carries it is a tab away. It opens for a session just started and folded for one under way,
 * then stays as the GM leaves it.
 */
export const StrongStartFold: React.FC<{ sessionLog: SessionLog }> = ({ sessionLog }) => {
  const { strongStart } = useMemo(() => parseStrongStartPrepNotes(sessionLog.prepNotes), [sessionLog.prepNotes]);
  // Going live writes the first log line itself.
  const [open, setOpen] = useState(() => (sessionLog.structuredNotes ?? []).length <= 1);
  if (!strongStart) return null;
  return (
    <section className="@min-[60rem]/runner:hidden">
      <FoldHeading open={open} onToggle={() => setOpen(was => !was)} className="text-amber-300/90 hover:text-amber-200">
        <Icons.Zap className="h-3.5 w-3.5" aria-hidden="true" />
        Strong Start
      </FoldHeading>
      {open && <StrongStartText text={strongStart} />}
    </section>
  );
};
