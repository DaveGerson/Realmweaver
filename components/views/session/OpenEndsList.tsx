import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { SessionLog } from '../../../types/index';
import type { OpenEnd } from '../../../utils/sessionFacts';

interface OpenEndsListProps {
  openEnds: OpenEnd[];
  /** The campaign's sessions, for the title of the one that first wrote a line. */
  sessions: SessionLog[];
  /** The session named above the list. A line it wrote first says nothing of where it is from. */
  sessionId: string;
  level?: 'h3' | 'h4';
  /** For the list itself, such as a fold that shows its first lines. */
  listClassName?: string;
}

/** The promises still open, in the GM's words, each with the earlier session that first wrote it. Nothing when none is. */
export const OpenEndsList: React.FC<OpenEndsListProps> = ({ openEnds, sessions, sessionId, level: Heading = 'h3', listClassName }) => {
  if (openEnds.length === 0) return null;
  return (
    <div>
      <Heading className="text-sm font-semibold text-slate-200">Still open</Heading>
      <ul className={twMerge('mt-1 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-300', listClassName)}>
        {openEnds.map(({ text, since }) => (
          <li key={text} className="break-words">
            {text}
            {since !== sessionId && <span className="text-slate-400"> (since {sessions.find((log) => log.id === since)?.title})</span>}
          </li>
        ))}
      </ul>
    </div>
  );
};
