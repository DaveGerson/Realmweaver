/**
 * One line of the Combat Tracker's order: initiative, name, numbers, conditions and notes, with whose turn it is.
 */
import React, { useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Combatant, NPC } from '@/types/index';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';
import { captionClasses } from '@/components/common/fieldStyles';
import { parseChallengeRating } from '@/utils/encounterDifficulty';
import { ConditionChips, ConditionPicker } from './CombatantConditions';
import { HpDelta, HpFields, type HpDeltaMode } from './CombatantHp';
import { CombatantStatBlock } from './CombatantStatBlock';
import { COMBATANT_TYPE_STYLES, fieldClass, parseOptionalInt, sideName, smallFieldClass } from './rowStyles';

/**
 * Row grid: stacked by default, a five-column table once the tracker itself
 * (not the window — the runner's drawer is narrow on a wide screen) is ≥ 56rem
 * wide. Every row is its own grid, so the columns are fixed widths, not `auto`,
 * or the heads would not line up with the cells.
 */
export const ROW_GRID =
  'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 ' +
  '@4xl:grid-cols-[4rem_minmax(0,1fr)_4.5rem_26rem_6.5rem] @4xl:gap-x-4';

interface CombatantRowProps {
  combatant: Combatant;
  isActive: boolean;
  /** Everything about them, or only what a turn needs. */
  isOpen: boolean;
  /** Folds or opens the row. Absent when it is always open: whoever is up, and everyone in a small fight. */
  onToggle?: () => void;
  /** The person or creature the row came from. */
  npc?: NPC;
  onChange: (updates: Partial<Combatant>) => void;
  onApplyDelta: (amount: number, mode: HpDeltaMode) => void;
  onAddCondition: (name: string, rounds?: number) => void;
  onRemoveCondition: (name: string) => void;
  onRemove: () => void;
}

type FieldProps = Pick<CombatantRowProps, 'combatant' | 'onChange'>;

const MARK_LABEL = twMerge(captionClasses, 'flex items-center gap-1.5');

/** A PC's level or anyone else's challenge rating: what the difficulty line counts. */
function RatingField({ combatant, onChange }: FieldProps) {
  if (combatant.type === 'pc') {
    return (
      <label className={MARK_LABEL}>
        Lv
        <input
          type="number"
          min={1}
          max={20}
          value={combatant.level ?? ''}
          onChange={event => onChange({ level: parseOptionalInt(event.target.value) })}
          aria-label={`Level for ${combatant.name}`}
          className={smallFieldClass('w-12')}
        />
      </label>
    );
  }
  const unreadable = !!combatant.cr?.trim() && parseChallengeRating(combatant.cr) === null;
  return (
    <label className={MARK_LABEL}>
      CR
      <input
        type="text"
        value={combatant.cr ?? ''}
        onChange={event => onChange({ cr: event.target.value.trim() === '' ? undefined : event.target.value })}
        aria-label={`Challenge rating for ${combatant.name}`}
        aria-invalid={unreadable || undefined}
        placeholder="—"
        className={smallFieldClass(twMerge('w-12', unreadable && 'border-red-400/70'))}
      />
    </label>
  );
}

/** The GM's mark that an NPC or monster fights on the party's side. */
function SideMark({ combatant, onChange }: FieldProps) {
  if (combatant.type === 'pc') return null;
  return (
    <label className={twMerge(MARK_LABEL, 'h-9 pointer-coarse:h-10')}>
      <input
        type="checkbox"
        checked={combatant.ally === true}
        onChange={event => onChange({ ally: event.target.checked || undefined })}
        aria-label={`Party's side: ${sideName(combatant)}`}
        className="h-4 w-4 rounded accent-amber-400"
      />
      Party's side
    </label>
  );
}

const InitiativeField: React.FC<FieldProps> = ({ combatant, onChange }) => (
  <div className="col-start-1 row-start-1 flex justify-center">
    <input
      type="number"
      value={combatant.initiative}
      onChange={event => onChange({ initiative: parseInt(event.target.value) || 0 })}
      aria-label={`Initiative for ${combatant.name}`}
      className={fieldClass('w-14 text-lg font-semibold text-slate-100')}
    />
  </div>
);

const NameField: React.FC<FieldProps> = ({ combatant, onChange }) => (
  <input
    type="text"
    value={combatant.name}
    onChange={event => onChange({ name: event.target.value })}
    aria-label="Combatant name"
    className={twMerge(
      '-mx-2 block h-9 pointer-coarse:h-10 w-[calc(100%+1rem)] min-w-0 rounded-lg border border-transparent bg-transparent px-2 font-serif text-[17px] font-semibold',
      'placeholder:text-slate-500 hover:border-white/10 focus:border-amber-400/60 focus:bg-slate-950/70 focus:outline-none focus:ring-4 focus:ring-amber-400/10',
      'transition-[border-color,background-color,box-shadow]',
      typeStyle(combatant).name,
    )}
    placeholder="Combatant Name"
  />
);

const typeStyle = ({ type }: Combatant) => COMBATANT_TYPE_STYLES[type] ?? COMBATANT_TYPE_STYLES.monster;

const TypeChip: React.FC<{ combatant: Combatant }> = ({ combatant }) => (
  <span
    className={twMerge(
      'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]', typeStyle(combatant).chip,
    )}
  >
    {typeStyle(combatant).label}
  </span>
);

const ArmorField: React.FC<FieldProps> = ({ combatant, onChange }) => (
  <div className="flex items-center gap-1.5 @4xl:col-span-1 @4xl:col-start-3 @4xl:row-start-1 @4xl:justify-center">
    <span aria-hidden="true" className={twMerge(captionClasses, '@4xl:hidden')}>AC</span>
    <input
      type="number"
      min={0}
      value={combatant.ac ?? ''}
      onChange={event => onChange({ ac: parseOptionalInt(event.target.value) })}
      aria-label={`Armor class for ${combatant.name}`}
      placeholder="—"
      className={fieldClass('w-14 px-1 font-semibold text-slate-100 @md:w-16')}
    />
  </div>
);

const NotesField: React.FC<FieldProps> = ({ combatant, onChange }) => (
  <input
    type="text"
    value={combatant.notes || ''}
    onChange={event => onChange({ notes: event.target.value })}
    placeholder="Notes..."
    aria-label={`Notes for ${combatant.name}`}
    className="h-9 pointer-coarse:h-10 min-w-[8rem] flex-1 rounded-lg border border-transparent bg-transparent px-2 text-xs text-slate-300 placeholder:text-slate-500 hover:border-white/10 focus:border-amber-400/60 focus:bg-slate-950/70 focus:outline-none focus:ring-4 focus:ring-amber-400/10"
  />
);

/** Whose turn it is: a lifted row with a short gold edge. */
const TurnEdge = () => (
  <span
    aria-hidden="true"
    className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full bg-amber-300 shadow-[0_0_12px_rgb(246_212_126/0.55)]"
  />
);

/** What the difficulty line and the GM's eye go by: kind, level or CR, and whose side they are on. */
const Marks: React.FC<FieldProps> = field => (
  <div className="mt-1 flex flex-wrap items-center gap-2">
    <TypeChip combatant={field.combatant} />
    <RatingField {...field} />
    <SideMark {...field} />
  </div>
);

const FoldButton: React.FC<{ name: string; isOpen: boolean; onToggle: () => void }> = ({ name, isOpen, onToggle }) => (
  <Button
    variant="ghost"
    size="sm"
    onClick={onToggle}
    aria-expanded={isOpen}
    aria-label={`${isOpen ? 'Less' : 'More'} about ${name}`}
    className="h-10 px-2 text-xs"
  >
    {isOpen ? 'Less' : 'More'}
    <Icons.ChevronDown className={twMerge('ml-1 h-3.5 w-3.5 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
  </Button>
);

const RemoveButton: React.FC<{ name: string; onRemove: () => void }> = ({ name, onRemove }) => (
  <Button
    variant="icon"
    onClick={onRemove}
    className="h-10 w-10 text-slate-500 hover:bg-red-500/10 hover:text-red-300"
    aria-label={`Remove ${name}`}
  >
    <Icons.Trash className="w-4 h-4" aria-hidden="true" />
  </Button>
);

/**
 * The end of the name line: the way to take them out of an open row, then More or Less. More and Less stay last, so a
 * second press where More was closes the row and never removes anyone.
 */
const RowEnd: React.FC<CombatantRowProps> = ({ combatant, isOpen, onToggle, onRemove }) => (
  <div className="col-start-3 row-start-1 flex justify-end self-start @4xl:col-start-5 @4xl:self-center">
    {isOpen && <RemoveButton name={combatant.name} onRemove={onRemove} />}
    {onToggle && <FoldButton name={sideName(combatant)} isOpen={isOpen} onToggle={onToggle} />}
  </div>
);

/** The stat block of whoever the row came from, opened in place and left open for their next turn. */
const StatBlockDrawer: React.FC<{ npc: NPC; isOpen: boolean; onToggle: () => void }> = ({ npc, isOpen, onToggle }) => (
  <div className="mt-2 @4xl:pl-[5rem]">
    <Button variant="ghost" size="sm" onClick={onToggle} aria-expanded={isOpen} className="-ml-1.5 h-10 px-1.5 text-xs text-amber-200">
      {isOpen ? 'Hide stat block' : 'Stat block'}
    </Button>
    {isOpen && <CombatantStatBlock npc={npc} />}
  </div>
);

/** Conditions, and in an open row the picker and the notes. Under the name once the row is a table. */
const ConditionsAndNotes: React.FC<CombatantRowProps> = ({ combatant, isOpen, onChange, onAddCondition, onRemoveCondition }) => (
  isOpen || combatant.conditions?.length ? (
    <div className="mt-3 flex flex-wrap items-center gap-2 @4xl:pl-[5rem]">
      <ConditionChips combatant={combatant} onRemoveCondition={onRemoveCondition} />
      {isOpen && <ConditionPicker combatant={combatant} onAddCondition={onAddCondition} />}
      {isOpen && <NotesField combatant={combatant} onChange={onChange} />}
    </div>
  ) : null
);

/** A combatant's row: open, with every field typed over in place, or folded to what a turn needs. */
export const CombatantRow: React.FC<CombatantRowProps> = props => {
  const { combatant, isActive, isOpen, npc, onChange, onApplyDelta } = props;
  const [showsBlock, setShowsBlock] = useState(false);
  const field = { combatant, onChange };
  return (
    <li
      aria-current={isActive ? 'step' : undefined}
      className={twMerge(
        'relative px-3 transition-colors @md:px-4', isOpen ? 'py-3.5' : 'py-2.5', isActive ? 'bg-white/[0.06]' : 'hover:bg-white/[0.025]',
      )}
    >
      {isActive && <TurnEdge />}
      <div className={ROW_GRID}>
        <InitiativeField {...field} />
        <div className="col-start-2 row-start-1 min-w-0">
          {isActive && <span className="sr-only">Current turn: </span>}
          <NameField {...field} />
          {isOpen && <Marks {...field} />}
        </div>
        <RowEnd {...props} />
        {/* Armor class + hit points: their own line when stacked, table cells when wide */}
        <div className="col-span-3 row-start-2 flex flex-wrap items-center gap-x-3 gap-y-2.5 @md:gap-x-4 @4xl:contents">
          <ArmorField {...field} />
          {/* Stacked, the HP and the ±N group are separate flex items of the line above;
              wide, one cell. */}
          <div className="contents @4xl:col-start-4 @4xl:row-start-1 @4xl:flex @4xl:flex-wrap @4xl:items-center @4xl:gap-x-3 @4xl:gap-y-2">
            <HpFields {...field} isOpen={isOpen} />
            <HpDelta combatant={combatant} onApplyDelta={onApplyDelta} />
          </div>
        </div>
      </div>
      <ConditionsAndNotes {...props} />
      {isOpen && npc && <StatBlockDrawer npc={npc} isOpen={showsBlock} onToggle={() => setShowsBlock(!showsBlock)} />}
    </li>
  );
};
