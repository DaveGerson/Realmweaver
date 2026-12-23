import React, { useId, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Campaign, SessionLog } from '../../../types/index';
import { stillOpen } from '../../../utils/sessionFacts';
import { getLastCompletedSession, getLastRecappedSession } from '../../../utils/storyDerivations';
import { Button } from '../../common/Button';
import { OpenEndsList } from './OpenEndsList';

interface PreviouslyOnProps {
  campaign: Campaign;
  onNavigate: (entityType: string, entityId: string) => void;
}

/** About three lines on this panel: a shorter recap is never folded. */
const FOLDED_RECAP_LENGTH = 280;
const FOLDED_RECAP_LINES = 3;

function Recap({ recap }: { recap: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const recapId = useId();
  const folds = recap.length > FOLDED_RECAP_LENGTH || recap.split('\n').length > FOLDED_RECAP_LINES;
  return (
    <div>
      <p
        id={recapId}
        className={twMerge('whitespace-pre-wrap break-words font-serif text-base leading-relaxed text-slate-100', folds && !isOpen && 'line-clamp-3 whitespace-normal')}
      >
        {recap}
      </p>
      {folds && (
        <Button variant="ghost" size="sm" aria-expanded={isOpen} aria-controls={recapId} onClick={() => setIsOpen(!isOpen)} className="-ml-2.5 mt-1">
          {isOpen ? 'Show less' : 'Read the whole recap'}
        </Button>
      )}
    </div>
  );
}

/** Says that the recap below is an older session's, because the newest has none of the GM's. */
function NewerSession({ session, onNavigate }: { session: SessionLog; onNavigate: PreviouslyOnProps['onNavigate'] }) {
  return (
    <p className="text-sm text-slate-400">
      <button
        type="button" onClick={() => onNavigate('session-log', session.id)}
        className="inline-flex items-center rounded text-left font-medium text-amber-300 underline-offset-4 transition-colors hover:text-amber-200 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70 pointer-coarse:min-h-10"
      >
        {session.title}
      </button>
      {session.playerRecap?.trim() ? ' has no GM recap yet.' : ' has no recap yet.'} Before that:
    </p>
  );
}

/** What is still open, then the last recap there is. A newer session without one is named first. */
export function PreviouslyOn({ campaign, onNavigate }: PreviouslyOnProps) {
  const headingId = useId();
  const sessions = campaign.sessionLogs ?? [];
  const openEnds = stillOpen(sessions);
  const newest = getLastCompletedSession(campaign);
  const session = getLastRecappedSession(campaign) ?? newest;
  const recap = (session?.recap ?? '').trim();
  if (!session || (!recap && openEnds.length === 0)) return null;
  return (
    <section role="region" aria-labelledby={headingId} className="surface-page space-y-3 rounded-2xl p-5 md:p-7">
      <h2 id={headingId} className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300/90">Previously on</h2>
      {newest && newest.id !== session.id && <NewerSession session={newest} onNavigate={onNavigate} />}
      <p className="break-words font-serif text-lg font-semibold text-slate-100">{session.title}</p>
      <OpenEndsList openEnds={openEnds} sessions={sessions} sessionId={session.id} />
      {recap && <Recap key={session.id} recap={recap} />}
    </section>
  );
}
