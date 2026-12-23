import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { SessionLog } from '@/types';
import { FoldHeading } from '@/components/common/FoldHeading';
import { Icons } from '@/components/common/Icons';
import { sessionDateWords } from '@/utils/sessionDates';
import type { OpenEnd } from '@/utils/sessionFacts';
import { OpenEndsList } from './OpenEndsList';
import { PANEL } from './panelStyles';

interface PreviouslyPanelProps {
  session: SessionLog;
  openEnds: OpenEnd[];
  /** The campaign's sessions, for the title of the one that first wrote a line still open. */
  sessions: SessionLog[];
  open: boolean;
  onToggle: () => void;
  /** Whether the fold still shows the first lines, for a GM improvising from them. */
  glimpse: boolean;
}

const ASIDE = 'text-xs font-medium normal-case tracking-normal text-amber-300';

/** Last session's recap and what is still open, folded to its heading or its first lines until the GM opens it. */
export const PreviouslyPanel: React.FC<PreviouslyPanelProps> = ({ session, openEnds, sessions, open, onToggle, glimpse }) => (
  <section aria-label="Previously" className={twMerge(PANEL, 'py-1 @min-[60rem]/runner:py-1.5')}>
    <FoldHeading open={open} onToggle={onToggle} aside={<span className={ASIDE}>{open ? 'Show less' : 'Read the whole recap'}</span>}>
      <Icons.History className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
      Previously...
    </FoldHeading>
    {(open || glimpse) && (
      <div className="px-1 pb-3">
        <p className="text-xs text-slate-400">{[session.title, sessionDateWords(session.sessionDate)].filter(Boolean).join(' · ')}</p>
        <p className={twMerge('mt-1 whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-slate-100', !open && 'line-clamp-2')}>
          {session.recap}
        </p>
        {/* On a wide screen the rail beside this leads with the same lines. */}
        {openEnds.length > 0 && (
          <div className="mt-3 border-t border-white/[0.06] pt-3 @min-[60rem]/runner:hidden">
            <OpenEndsList openEnds={openEnds} sessions={sessions} sessionId={session.id} level="h4" listClassName={open ? undefined : 'line-clamp-3'} />
          </div>
        )}
      </div>
    )}
  </section>
);
