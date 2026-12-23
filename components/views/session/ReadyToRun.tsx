import React, { useId, useState } from 'react';
import type { SessionLog } from '../../../types/index';
import { plannedDateWords } from '../../../utils/sessionDates';
import { parseStrongStartPrepNotes, plannedSessionLabel } from '../../../utils/strongStartFormat';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';

interface ReadyToRunProps {
  /** The prepared sessions, the next one first. Nothing shows when there are none. */
  sessions: SessionLog[];
  /** The first was planned for a day before the last session played, so it no longer leads the page. */
  slipped: boolean;
  onRun: (sessionId: string) => void;
  onKeepPrepping: (sessionId: string) => void;
}

const counted = (count: number, noun: string): string[] => (count > 0 ? [`${count} ${noun}${count === 1 ? '' : 's'}`] : []);

/** When it is for and what was prepared for it, with nothing said about what was not. */
function whenAndWhat(session: SessionLog): string {
  const date = plannedDateWords(session);
  const prepared = [...counted(session.beats?.length ?? 0, 'beat'), ...counted(session.plannedSceneIds?.length ?? 0, 'scene')];
  return [
    ...(session.startedAt ? ['Already started'] : []),
    ...(date ? [date] : []),
    ...(prepared.length ? [prepared.join(', ')] : []),
  ].join(' · ');
}

function SessionSummary({ session }: { session: SessionLog }) {
  const opening = parseStrongStartPrepNotes(session.prepNotes).strongStart;
  return (
    <div className="min-w-0 flex-1">
      <p className="break-words font-serif text-lg font-semibold text-slate-100">{plannedSessionLabel(session)}</p>
      <p className="mt-0.5 text-sm tabular-nums text-slate-400">{whenAndWhat(session)}</p>
      {opening && <p className="mt-2 line-clamp-2 font-serif text-[15px] leading-relaxed text-slate-300">{opening}</p>}
    </div>
  );
}

/** The session the GM prepared, one press from the table, with any others behind "Show more". */
export function ReadyToRun({ sessions, slipped, onRun, onKeepPrepping }: ReadyToRunProps) {
  const [showsAll, setShowsAll] = useState(false);
  const headingId = useId();
  const listId = useId();
  const [next, ...others] = sessions;
  if (!next) return null;
  return (
    <section role="region" aria-labelledby={headingId} className="surface-card space-y-4 rounded-2xl p-4 md:p-5">
      <h2 id={headingId} className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300/90">{slipped ? 'Prepared earlier, not played' : 'Ready to run'}</h2>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <SessionSummary session={next} />
        <div className="flex flex-col gap-2 sm:flex-shrink-0 sm:flex-row">
          <Button variant={slipped ? 'secondary' : 'primary'} onClick={() => onRun(next.id)}>
            <Icons.Live className="mr-2 h-4 w-4" aria-hidden="true" />
            {next.startedAt ? 'Pick up this session' : 'Run this session'}
          </Button>
          <Button variant={slipped ? 'ghost' : 'secondary'} onClick={() => onKeepPrepping(next.id)}>Keep prepping</Button>
        </div>
      </div>
      {others.length > 0 && (
        <Button variant="ghost" size="sm" aria-expanded={showsAll} aria-controls={listId} onClick={() => setShowsAll(!showsAll)}>
          {showsAll ? 'Show fewer' : `Show ${others.length} more`}
        </Button>
      )}
      {showsAll && others.length > 0 && (
        <ul id={listId} className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
          {others.map((session) => (
            <li key={session.id} className="flex flex-col gap-3 py-3 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
              <SessionSummary session={session} />
              <Button
                variant="secondary" className="sm:flex-shrink-0" onClick={() => onRun(session.id)}
                aria-label={`${session.startedAt ? 'Pick up' : 'Run'} ${plannedSessionLabel(session)}`}
              >
                {session.startedAt ? 'Pick up' : 'Run'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
