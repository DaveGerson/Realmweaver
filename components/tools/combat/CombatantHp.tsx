/**
 * One combatant's hit points in the Combat Tracker: the current and maximum boxes with their steppers, and the box
 * that deals damage or heals. HP nobody has written down shows "?" and takes no damage until it is set.
 */
import React, { useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Combatant } from '@/types/index';
import { Button } from '@/components/common/Button';
import { captionClasses } from '@/components/common/fieldStyles';
import { Icons } from '@/components/common/Icons';
import { hpNotOnFile } from '@/utils/plannedFight';
import { fieldClass, hpTone } from './rowStyles';

/** Whether an amount hurts or heals. */
export type HpDeltaMode = 'damage' | 'heal';

type Numbers = Pick<Combatant, 'hp' | 'maxHp'>;

interface HpProps {
  combatant: Combatant;
  onChange: (updates: Partial<Combatant>) => void;
}

interface HpBoxProps extends HpProps {
  which: keyof Numbers;
  label: string;
  title: string;
  className: string;
  /** Whether what is typed is the other number too, decided once when the GM starts typing. */
  setsBoth: (numbers: Numbers) => boolean;
}

const HpBox: React.FC<HpBoxProps> = ({ combatant, onChange, which, label, title, className, setsBoth }) => {
  const both = useRef<boolean | null>(null);
  const notOnFile = hpNotOnFile(combatant);
  return (
    <input
      type="number"
      value={notOnFile ? '' : combatant[which]}
      placeholder={notOnFile ? '?' : undefined}
      onChange={event => {
        const typed = parseInt(event.target.value) || 0;
        both.current ??= setsBoth(combatant);
        onChange(both.current ? { hp: typed, maxHp: typed } : { [which]: typed });
      }}
      onBlur={() => { both.current = null; }}
      aria-label={`${label} for ${combatant.name}`}
      title={title}
      className={fieldClass(className)}
    />
  );
};

const HpStep: React.FC<HpProps & { by: 1 | -1 }> = ({ combatant, onChange, by }) => {
  const Icon = by > 0 ? Icons.Plus : Icons.Minus;
  const tone = by > 0 ? 'text-green-300 hover:bg-green-500/10 hover:text-green-200' : 'text-red-300 hover:bg-red-500/10 hover:text-red-200';
  return (
    <Button
      variant="icon"
      onClick={() => onChange({ hp: combatant.hp + by })}
      disabled={hpNotOnFile(combatant)}
      className={twMerge('h-10 w-10', tone)}
      aria-label={`${by > 0 ? 'Increase' : 'Decrease'} HP for ${combatant.name}`}
    >
      <Icon className="w-4 h-4" aria-hidden="true" />
    </Button>
  );
};

const HpLabel = () => (
  <span aria-hidden="true" className={twMerge(captionClasses, '@4xl:hidden')}>HP</span>
);

/**
 * Current HP of maximum. Open, both are typed over by hand, with a step either way; folded, only the current HP is,
 * and the maximum is read.
 */
export const HpFields: React.FC<HpProps & { isOpen: boolean }> = ({ isOpen, ...props }) => {
  const { maxHp } = props.combatant;
  const current = (
    <HpBox
      {...props} which="hp" label="Current HP" title="Current HP" setsBoth={hpNotOnFile}
      className={twMerge('w-14 px-1 font-mono text-lg font-semibold @4xl:w-16', hpTone(props.combatant))}
    />
  );
  if (!isOpen) {
    return (
      <div className="flex items-center gap-1.5">
        <HpLabel />
        {current}
        {!hpNotOnFile(props.combatant) && <span className="font-mono text-sm tabular-nums text-slate-400">of {maxHp}</span>}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <HpLabel />
      <HpStep {...props} by={-1} />
      {current}
      <span aria-hidden="true" className="text-slate-500">/</span>
      <HpBox
        {...props} which="maxHp" label="Max HP" title="Max HP" setsBoth={({ hp, maxHp: max }) => hp === max}
        className="w-14 px-1 font-mono text-slate-400 @md:w-16"
      />
      <HpStep {...props} by={1} />
    </div>
  );
};

interface HpDeltaProps {
  combatant: Combatant;
  onApplyDelta: (amount: number, mode: HpDeltaMode) => void;
}

/** The amount box with Dmg and Heal. */
export const HpDelta: React.FC<HpDeltaProps> = ({ combatant, onApplyDelta }) => {
  const [typed, setTyped] = useState('');
  const amount = parseInt(typed, 10);
  const notOnFile = hpNotOnFile(combatant);
  const ready = amount > 0 && !notOnFile;
  const apply = (mode: HpDeltaMode) => {
    if (!ready) return;
    onApplyDelta(amount, mode);
    setTyped('');
  };
  return (
    <div className="flex items-center gap-1">
      {notOnFile && <span className="mr-1 text-xs text-slate-300">Set HP first</span>}
      <input
        type="number"
        min={1}
        inputMode="numeric"
        value={typed}
        onChange={event => setTyped(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          apply(event.shiftKey ? 'heal' : 'damage');
        }}
        disabled={notOnFile}
        aria-label={`HP change amount for ${combatant.name}`}
        title="Enter applies damage, Shift+Enter heals"
        placeholder="±N"
        className={fieldClass('w-16 font-mono disabled:opacity-45')}
      />
      <Button
        variant="ghost" size="sm" onClick={() => apply('damage')} disabled={!ready} aria-label={`Apply damage to ${combatant.name}`}
        className="h-10 px-2.5 text-xs text-red-300 hover:bg-red-500/10 hover:text-red-200"
      >
        Dmg
      </Button>
      <Button
        variant="ghost" size="sm" onClick={() => apply('heal')} disabled={!ready} aria-label={`Apply healing to ${combatant.name}`}
        className="h-10 px-2.5 text-xs text-green-300 hover:bg-green-500/10 hover:text-green-200"
      >
        Heal
      </Button>
    </div>
  );
};
