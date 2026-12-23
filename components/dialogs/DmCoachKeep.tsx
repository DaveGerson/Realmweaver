import React, { useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { RollableTable } from '@/types/index';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';

/** Where the coach's words can go: the live session's log, or Campaign Notes when nobody is playing. */
export interface CoachKeeping {
  isLive: boolean;
  /** Returns whether the line landed in a live session's log. */
  log?: (line: string) => boolean;
  /** Returns whether the note was saved. */
  saveNote?: (title: string, content: string) => boolean;
}

/** One result of the coach's, as the session log and as a Campaign Note would hold it. */
export interface CoachResult {
  logLine: string;
  title: string;
  content: string;
}

const ASK = { log: 'Add to session log', note: 'Save to Campaign Notes' } as const;
const DONE = { log: 'Added to session log', note: 'Saved to Campaign Notes' } as const;
const REFUSED = {
  log: 'The session has ended, so this wasn’t logged. You can save it to Campaign Notes.',
  note: 'This could not be saved to Campaign Notes.',
} as const;

/** A table as the session log and as a note hold it. */
export function tableResult({ title, dieType, entries }: RollableTable): CoachResult {
  const rows = entries.map(({ range, result }) => `${range}. ${result}`);
  return { title, content: [`Roll ${dieType}`, ...rows].join('\n'), logLine: `[Table] ${title} (${dieType}): ${rows.join('; ')}` };
}

type Place = keyof typeof ASK;

/** What the last press did with which words. */
interface Press {
  place: Place;
  content: string;
  isKept: boolean;
}

/** Where one result stands: what its button says, and whether a press was refused. */
export interface KeepState {
  keep: () => void;
  isKept: boolean;
  label: string;
  notice: string | null;
  /** False when the coach was opened with nowhere to put this. */
  isOffered: boolean;
}

/** What the button says for a result pressed before, or not yet pressed. */
function wordsFor(place: Place, press: Press | null): Pick<KeepState, 'isKept' | 'label' | 'notice'> {
  if (press?.isKept) return { isKept: true, label: DONE[press.place], notice: null };
  return { isKept: false, label: ASK[place], notice: press && REFUSED[press.place] };
}

/**
 * Keeping one result. A result that was kept stays kept until its words change, so a second press never makes a
 * second note. A session that ended under the coach refuses the line, and then the note is offered.
 */
export function useKeepResult({ isLive, log, saveNote }: CoachKeeping, result: CoachResult | null): KeepState {
  const [lastPress, setLastPress] = useState<Press | null>(null);
  const press = lastPress?.content === result?.content ? lastPress : null;
  const hasLogRefused = press?.place === 'log' && !press.isKept;
  const place: Place = isLive && !hasLogRefused ? 'log' : 'note';
  const write = {
    log: log && ((made: CoachResult) => log(made.logLine)),
    note: saveNote && ((made: CoachResult) => saveNote(made.title, made.content)),
  }[place];

  const keep = () => {
    if (!result || !write || press?.isKept) return;
    setLastPress({ place, content: result.content, isKept: write(result) });
  };

  return { keep, isOffered: result !== null && write !== undefined, ...wordsFor(place, press) };
}

/** The button that keeps it, and a tick with the same place's name once it is there. */
export const KeepButton: React.FC<{ state: KeepState; className?: string }> = ({ state, className }) => {
  if (!state.isOffered) return null;
  const Icon = state.isKept ? Icons.Check : Icons.FileText;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={state.keep}
      aria-disabled={state.isKept || undefined}
      className={twMerge('text-xs text-slate-300 hover:text-amber-200', className, state.isKept && 'cursor-default text-emerald-200 hover:text-emerald-200')}
    >
      <Icon className="mr-1.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
      {state.label}
    </Button>
  );
};

/** Why a press kept nothing. */
export const KeepNotice: React.FC<{ state: KeepState; className?: string }> = ({ state, className }) =>
  state.notice ? <p role="status" className={twMerge('text-xs text-amber-200', className)}>{state.notice}</p> : null;
