/**
 * A combatant's conditions in the Combat Tracker: a chip each, with the rounds left and a way to take it off, and the
 * picker that adds one.
 */
import React, { useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { CombatCondition, Combatant } from '@/types/index';
import { Icons } from '@/components/common/Icons';
import { parseOptionalInt, smallFieldClass } from './rowStyles';

/** The standard 5e conditions (plus exhaustion and concentration) offered by the condition picker. */
export const STANDARD_CONDITIONS = [
  'Blinded',
  'Charmed',
  'Deafened',
  'Frightened',
  'Grappled',
  'Incapacitated',
  'Invisible',
  'Paralyzed',
  'Petrified',
  'Poisoned',
  'Prone',
  'Restrained',
  'Stunned',
  'Unconscious',
  'Exhaustion',
  'Concentrating',
] as const;

const SEVERE_CHIP = 'bg-red-500/10 border-red-400/35 text-red-200';
const CHIP_CLASSES: Record<string, string> = {
  concentrating: 'bg-amber-400/10 border-amber-300/40 text-amber-200',
  unconscious: SEVERE_CHIP,
  paralyzed: SEVERE_CHIP,
  petrified: SEVERE_CHIP,
  stunned: SEVERE_CHIP,
  incapacitated: SEVERE_CHIP,
};
const DEFAULT_CHIP = 'bg-white/[0.05] border-white/15 text-slate-200';

const RoundsLeft: React.FC<{ rounds: number | undefined }> = ({ rounds }) => (
  typeof rounds === 'number' ? (
    <span className="font-mono text-[10px] tabular-nums opacity-80" title={`${rounds} rounds remaining`}>
      <span aria-hidden="true">{rounds}r</span>
      <span className="sr-only">{`, ${rounds} rounds remaining`}</span>
    </span>
  ) : null
);

const ConditionChip: React.FC<{ condition: CombatCondition; of: string; onRemove: () => void }> = ({ condition, of, onRemove }) => (
  <li
    className={twMerge(
      'inline-flex items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-0.5 text-xs',
      CHIP_CLASSES[condition.name.toLowerCase()] ?? DEFAULT_CHIP,
    )}
  >
    <span>{condition.name}</span>
    <RoundsLeft rounds={condition.roundsRemaining} />
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Remove ${condition.name} from ${of}`}
      className="flex h-7 w-7 pointer-coarse:h-10 pointer-coarse:w-10 items-center justify-center rounded-full hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
    >
      <Icons.X className="w-3 h-3" aria-hidden="true" />
    </button>
  </li>
);

interface ConditionChipsProps {
  combatant: Combatant;
  onRemoveCondition: (name: string) => void;
}

/** The conditions a combatant has. */
export const ConditionChips: React.FC<ConditionChipsProps> = ({ combatant, onRemoveCondition }) => (
  <ul role="list" className="contents" aria-label={`Conditions on ${combatant.name}`}>
    {(combatant.conditions ?? []).map(condition => (
      <ConditionChip
        key={condition.name} condition={condition} of={combatant.name} onRemove={() => onRemoveCondition(condition.name)}
      />
    ))}
  </ul>
);

interface ConditionPickerProps {
  combatant: Combatant;
  onAddCondition: (name: string, rounds?: number) => void;
}

/** Adds a condition the combatant does not have yet, for some rounds or until it is taken off. */
export const ConditionPicker: React.FC<ConditionPickerProps> = ({ combatant, onAddCondition }) => {
  const [rounds, setRounds] = useState('');
  const applied = new Set((combatant.conditions ?? []).map(condition => condition.name.toLowerCase()));
  const available = STANDARD_CONDITIONS.filter(name => !applied.has(name.toLowerCase()));
  if (available.length === 0) return null;
  return (
    <div className="flex items-center gap-1">
      <select
        value=""
        onChange={event => {
          if (!event.target.value) return;
          onAddCondition(event.target.value, parseOptionalInt(rounds));
          setRounds('');
        }}
        aria-label={`Add condition to ${combatant.name}`}
        className={smallFieldClass('px-2 text-left text-slate-300')}
      >
        <option value="">+ Condition</option>
        {available.map(name => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
      <input
        type="number"
        min={1}
        value={rounds}
        onChange={event => setRounds(event.target.value)}
        aria-label={`Condition duration in rounds for ${combatant.name}`}
        title="Duration in rounds (blank = until removed)"
        placeholder="rds"
        className={smallFieldClass('w-14')}
      />
    </div>
  );
};
