import React from 'react';
import { Icons } from '../../common/Icons';
import type { madeFrom } from './makeCanon';

/** The button that makes a note a record, or what the note was made into. */
export function CanonAction({ made, onPick, className }: {
  made: ReturnType<typeof madeFrom>;
  onPick: () => void;
  className: string;
}) {
  if (made) return <span className="mr-1 text-xs text-slate-400">Made canon: {made.name}</span>;
  return (
    <button type="button" onClick={onPick} className={className} aria-label="Make this canon" title="Make this canon">
      <Icons.Save className="h-3.5 w-3.5" />
    </button>
  );
}
