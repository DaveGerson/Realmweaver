/**
 * The Combat Tracker's short lines: who is on stage and one tap from the fight, which heroes are still hurt from an
 * earlier one, and what the GM can still take back.
 */
import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { Encounter, NPC } from '@/types/index';
import { Button } from '@/components/common/Button';
import { quietChipClasses } from '@/components/common/fieldStyles';
import { healHeroes, stillHurt } from '@/utils/heroWounds';

const CHIP = twMerge(quietChipClasses, 'text-sm text-amber-200 pointer-coarse:min-h-11');

interface OnStageChipsProps {
  encounter: Encounter;
  onStage: readonly NPC[];
  onAdd: (npcs: NPC[]) => void;
}

/** The people on stage who are not in the fight, each a tap away. */
export const OnStageChips: React.FC<OnStageChipsProps> = ({ encounter, onStage, onAdd }) => {
  const seated = new Set(encounter.combatants.map(row => row.npcId));
  const waiting = onStage.filter(npc => !seated.has(npc.id));
  if (waiting.length === 0) return null;
  return (
    <div role="group" aria-label="On stage" className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-slate-400">On stage:</span>
      {waiting.map(npc => (
        <button key={npc.id} type="button" onClick={() => onAdd([npc])} className={CHIP}>+ {npc.name}</button>
      ))}
      {waiting.length > 1 && (
        <Button variant="ghost" size="sm" onClick={() => onAdd(waiting)} className="h-10 text-sm">Everyone</Button>
      )}
    </div>
  );
};

interface StillHurtLineProps {
  encounter: Encounter;
  earlier: Encounter[] | undefined;
  onUpdate: (encounter: Encounter) => void;
}

/** Says who brought wounds into this fight, with one press to start everyone at full. */
export const StillHurtLine: React.FC<StillHurtLineProps> = ({ encounter, earlier, onUpdate }) => {
  const hurt = stillHurt(encounter, earlier);
  if (hurt.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300">
      <p>Still hurt: {hurt.map(row => `${row.name} ${row.hp} of ${row.maxHp}`).join(', ')}.</p>
      <Button variant="secondary" size="sm" onClick={() => onUpdate(healHeroes(encounter))} className="h-10">Full HP</Button>
    </div>
  );
};

/** A fight that has just ended, and what brings it back. */
export interface EndedFightOffer {
  words: string;
  onUndo: () => void;
}

/**
 * Says what was just taken away, with one press to bring it back. It floats over the left of the turn bar, so Next Turn
 * stays free and nothing on screen moves when it comes or goes.
 */
export const UndoLine: React.FC<EndedFightOffer> = ({ words, onUndo }) => (
  <div
    role="status"
    className="absolute bottom-full left-0 mb-2 flex max-w-full items-center gap-x-1 rounded-xl border border-white/10 bg-slate-900 py-1 pl-3 pr-1 text-sm text-slate-200 shadow-float"
  >
    <p className="min-w-0 truncate">{words}</p>
    <Button variant="ghost" size="sm" onClick={onUndo} className="h-10 shrink-0 text-amber-200 pointer-coarse:h-11">Undo</Button>
  </div>
);
