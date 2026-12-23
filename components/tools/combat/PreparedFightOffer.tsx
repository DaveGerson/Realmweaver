/**
 * The offer of a scene's prepared fight: one button that starts it, joins it to the fight that is running, or opens
 * it, and the strip the Combat Tracker shows it in. The live scene's panel uses the same button.
 */
import React from 'react';
import type { PreparedFightState } from '@/utils/plannedFight';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';

/** A scene's prepared fight as the table offers it. */
export interface PreparedFight {
  title: string;
  /** Who is in it, in one line. Empty when the plan names nobody yet. */
  foes: string;
  state: PreparedFightState;
  /** Brings it onto the board, or opens the board when it is there already. */
  onStart: () => void;
  /** Given while the board holds a fight whose foes are all down: brings these foes into that one, for a foe who may get up. */
  onJoin?: () => void;
}

const LABELS: Record<PreparedFightState, string> = {
  ready: 'Start this fight',
  'other-fight': 'Add these foes to the fight',
  running: 'Open the fight',
  fought: 'Run it again',
};

/** What a prepared fight can do right now, quieter once it has been fought tonight. */
export const PreparedFightButton: React.FC<Pick<PreparedFight, 'state' | 'onStart' | 'onJoin'>> = ({ state, onStart, onJoin }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
    {state === 'fought' && <span className="text-sm text-slate-400">Fought this session</span>}
    <Button variant={state === 'fought' ? 'ghost' : 'secondary'} onClick={onStart} className="h-10">
      <Icons.Combat className="mr-2 h-4 w-4 text-red-300" aria-hidden="true" />
      {LABELS[state]}
    </Button>
    {onJoin && (
      <>
        <Button variant="ghost" onClick={onJoin} className="h-10">{LABELS['other-fight']}</Button>
        <p className="w-full text-sm text-slate-400">Starting it logs and closes the last fight.</p>
      </>
    )}
  </div>
);

/** At the top of the tracker while the scene's prepared fight is not on the board. */
export const PreparedFightStrip: React.FC<{ prepared: PreparedFight }> = ({ prepared }) => (
  <section
    aria-label="Prepared for this scene"
    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3"
  >
    <p className="min-w-0 text-sm text-slate-300">
      Prepared for this scene:{' '}
      <span className="font-serif font-semibold text-slate-100">{prepared.title}</span>
      {prepared.foes && ` (${prepared.foes})`}
    </p>
    <PreparedFightButton state={prepared.state} onStart={prepared.onStart} onJoin={prepared.onJoin} />
  </section>
);
