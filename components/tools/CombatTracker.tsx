
import React, { useId, useRef, useState } from 'react';
import type { Encounter, Combatant, CombatCondition, NPC, PlayerCharacter, CombatantType } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { PageTitle } from '../common/PageHeader';
import { Button } from '../common/Button';
import { inputBaseClasses } from '../common/Textarea';
import { twMerge } from 'tailwind-merge';
import { produce, type Draft } from 'immer';
import { estimatePcHp } from '../../utils/entityUtils';
import { pcSummary } from '../../utils/build5e/pcSummary';
import {
  calculateEncounterDifficulty,
  formatChallengeRating,
  parseChallengeRating,
  type EncounterRating,
} from '../../utils/encounterDifficulty';
import { buildCombatant, combatantDataFromNpc, type NewCombatantData } from '../../utils/combatants';
import { EncounterZonesPanel } from './EncounterZonesPanel';

// Preserve the helper's existing component import path.
export { parseNpcCombatStats } from '../../utils/npcCombatStats';

interface CombatTrackerProps {
  encounter: Encounter;
  onUpdate: (encounter: Encounter) => void;
  campaignNpcs: NPC[];
  campaignPcs: PlayerCharacter[];
  /**
   * Drops the tracker's own page title and tightens its padding — for a host
   * that already titles it (the Session Runner's combat drawer). Rows stack by
   * the width of the tracker itself, not the window, so a narrow drawer on a
   * wide screen gets the stacked rows too.
   */
  compact?: boolean;
}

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

/**
 * Removes a combatant from the encounter, preserving whose turn it actually is.
 * Filtering the array shifts every subsequent index down by one, so we re-locate
 * the combatant that was active *before* the removal by identity rather than by
 * index, and only fall back to clamping/resetting turnIndex when the active
 * combatant itself was the one removed (or the index was already out of bounds).
 */
export const removeCombatantFromEncounter = (encounter: Encounter, id: string): Encounter => {
  return produce(encounter, draft => {
    const activeCombatantId = draft.combatants[draft.turnIndex]?.id;
    draft.combatants = draft.combatants.filter(c => c.id !== id);

    if (draft.combatants.length === 0) {
      draft.turnIndex = 0;
      return;
    }

    if (activeCombatantId !== undefined && activeCombatantId !== id) {
      const newIndex = draft.combatants.findIndex(c => c.id === activeCombatantId);
      draft.turnIndex = newIndex >= 0 ? newIndex : 0;
    } else if (draft.turnIndex >= draft.combatants.length) {
      draft.turnIndex = 0;
    }
  });
};

/**
 * Decrements every timed condition by one round and drops any that reach 0.
 * Conditions without `roundsRemaining` are indefinite and left untouched.
 */
const tickConditionsDraft = (draft: Draft<Encounter>) => {
  for (const combatant of draft.combatants) {
    if (!combatant.conditions || combatant.conditions.length === 0) continue;
    combatant.conditions = combatant.conditions
      .map(c => (typeof c.roundsRemaining === 'number' ? { ...c, roundsRemaining: c.roundsRemaining - 1 } : c))
      .filter(c => typeof c.roundsRemaining !== 'number' || c.roundsRemaining > 0);
  }
};

/** Pure wrapper around the round-tick: decrements timed conditions and expires those at 0. */
export const tickConditionDurations = (encounter: Encounter): Encounter => {
  return produce(encounter, draft => {
    tickConditionsDraft(draft);
  });
};

/**
 * Advances to the next combatant's turn, wrapping around to the top of the
 * order and incrementing the round when it moves past the last combatant.
 * When the round increments, timed condition durations tick down by one.
 * No-op when there are no combatants.
 */
export const advanceTurn = (encounter: Encounter): Encounter => {
  return produce(encounter, draft => {
    if (draft.combatants.length === 0) return;
    draft.turnIndex++;
    if (draft.turnIndex >= draft.combatants.length) {
      draft.turnIndex = 0;
      draft.round++;
      tickConditionsDraft(draft);
    }
  });
};

/**
 * Rewinds to the previous combatant's turn, wrapping around to the bottom of
 * the order and decrementing the round (floored at 1) when it moves before
 * the first combatant. No-op when there are no combatants. Condition
 * durations are not restored — an expired condition stays expired.
 */
export const rewindTurn = (encounter: Encounter): Encounter => {
  return produce(encounter, draft => {
    if (draft.combatants.length === 0) return;
    draft.turnIndex--;
    if (draft.turnIndex < 0) {
      draft.turnIndex = draft.combatants.length - 1;
      draft.round = Math.max(1, draft.round - 1);
    }
  });
};

/**
 * Sorts combatants descending by initiative. Once the fight has moved, whose
 * turn it is stays by identity — mirrors removeCombatantFromEncounter's
 * approach so that sorting mid-combat never silently rewinds or skips a turn.
 * A fight that has not moved yet (round 1, first slot: nobody pressed Next
 * Turn) has not given the turn to anyone, so the turn goes to the top of the
 * sorted order instead of staying on whoever was added first. `round` is
 * never touched. No-op when there are no combatants.
 */
export const sortByInitiative = (encounter: Encounter): Encounter => {
  return produce(encounter, draft => {
    if (draft.combatants.length === 0) return;
    const notMovedYet = draft.round === 1 && draft.turnIndex === 0;
    const activeCombatantId = draft.combatants[draft.turnIndex]?.id;
    draft.combatants.sort((a, b) => b.initiative - a.initiative);
    if (notMovedYet || activeCombatantId === undefined) {
      draft.turnIndex = 0;
    } else {
      const newIndex = draft.combatants.findIndex(c => c.id === activeCombatantId);
      draft.turnIndex = newIndex >= 0 ? newIndex : 0;
    }
  });
};

export type HpDeltaMode = 'damage' | 'heal';

/**
 * Applies N points of damage or healing to a combatant's current HP.
 * - Damage floors at 0.
 * - Healing starts from max(hp, 0) and caps at maxHp when maxHp > 0 — but never
 *   lowers HP that is already above max (temporary/over-max HP recorded by hand).
 * Non-positive or non-finite amounts are a no-op.
 */
export const applyHpDelta = (combatant: Pick<Combatant, 'hp' | 'maxHp'>, amount: number, mode: HpDeltaMode): number => {
  const { hp, maxHp } = combatant;
  if (!Number.isFinite(amount) || amount <= 0) return hp;
  const n = Math.floor(amount);
  if (mode === 'damage') return Math.max(0, hp - n);
  const healed = Math.max(0, hp) + n;
  if (maxHp > 0) return Math.max(hp, Math.min(maxHp, healed));
  return healed;
};

/** Encounter-level wrapper for applyHpDelta. Unknown ids are a no-op. */
export const applyHpDeltaToCombatant = (encounter: Encounter, id: string, amount: number, mode: HpDeltaMode): Encounter => {
  return produce(encounter, draft => {
    const combatant = draft.combatants.find(c => c.id === id);
    if (combatant) combatant.hp = applyHpDelta(combatant, amount, mode);
  });
};

/**
 * Adds a condition to a combatant. Re-applying an existing condition (matched
 * case-insensitively) replaces its duration rather than adding a duplicate.
 * A `rounds` value that is not a positive integer means "until removed".
 */
export const addConditionToCombatant = (encounter: Encounter, id: string, name: string, rounds?: number): Encounter => {
  const trimmed = name.trim();
  if (!trimmed) return encounter;
  return produce(encounter, draft => {
    const combatant = draft.combatants.find(c => c.id === id);
    if (!combatant) return;
    const condition: CombatCondition = { name: trimmed };
    if (typeof rounds === 'number' && Number.isFinite(rounds) && rounds >= 1) {
      condition.roundsRemaining = Math.floor(rounds);
    }
    const existing = (combatant.conditions ?? []).filter(c => c.name.toLowerCase() !== trimmed.toLowerCase());
    combatant.conditions = [...existing, condition];
  });
};

/** Removes a condition (matched case-insensitively) from a combatant. */
export const removeConditionFromCombatant = (encounter: Encounter, id: string, name: string): Encounter => {
  return produce(encounter, draft => {
    const combatant = draft.combatants.find(c => c.id === id);
    if (!combatant || !combatant.conditions) return;
    combatant.conditions = combatant.conditions.filter(c => c.name.toLowerCase() !== name.toLowerCase());
  });
};

/**
 * Derives calculator inputs from the combatant list. PCs supply party levels
 * (falling back to `fallbackLevel` when a PC has no level); with no PCs in the
 * fight, a party of `fallbackPartySize` at `fallbackLevel` is assumed.
 * Foes are the non-PC combatants the GM has not marked as on the party's side
 * (`ally`); the foes with a recognised CR are `counted`. The ones on the
 * party's side (`allies`) count on neither side.
 */
export const deriveDifficultyInputs = (combatants: Combatant[], fallbackLevel: number, fallbackPartySize: number) => {
  const pcs = combatants.filter(c => c.type === 'pc');
  const hasPcs = pcs.length > 0;
  const partyLevels = hasPcs
    ? pcs.map(c => (typeof c.level === 'number' && c.level > 0 ? c.level : fallbackLevel))
    : Array.from({ length: Math.max(0, fallbackPartySize) }, () => fallbackLevel);
  const foes = combatants.filter(c => c.type !== 'pc' && c.ally !== true);
  const allies = combatants.filter(c => c.type !== 'pc' && c.ally === true);
  const counted = foes.filter(c => c.cr !== undefined && parseChallengeRating(c.cr) !== null);
  const monsterCRs = counted.map(c => c.cr as string);
  const needsFallbackLevel = !hasPcs || pcs.some(c => !(typeof c.level === 'number' && c.level > 0));
  return { partyLevels, monsterCRs, hasPcs, needsFallbackLevel, hasFoes: foes.length > 0, counted, allies };
};

/** A combatant's name as the side mark and the difficulty line show it; a blank one reads "Unnamed". */
const sideName = (c: Combatant): string => c.name.trim() || 'Unnamed';

/** "Sentry (CR 1/2)" for a counted foe. */
const countedLabel = (c: Combatant): string => {
  const cr = parseChallengeRating(c.cr);
  return cr === null ? sideName(c) : `${sideName(c)} (CR ${formatChallengeRating(cr)})`;
};

const parseOptionalInt = (value: string): number | undefined => {
  if (value.trim() === '') return undefined;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? undefined : n;
};

const RATING_CLASSES: Record<EncounterRating, string> = {
  none: 'text-slate-400',
  trivial: 'text-slate-300',
  easy: 'text-green-300',
  medium: 'text-yellow-300',
  hard: 'text-orange-300',
  deadly: 'text-red-300',
};

const RATING_LABELS: Record<EncounterRating, string> = {
  none: '—',
  trivial: 'Trivial',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  deadly: 'Deadly',
};

const CONDITION_CHIP_CLASSES: Record<string, string> = {
  concentrating: 'bg-amber-400/10 border-amber-300/40 text-amber-200',
  unconscious: 'bg-red-500/10 border-red-400/35 text-red-200',
  paralyzed: 'bg-red-500/10 border-red-400/35 text-red-200',
  petrified: 'bg-red-500/10 border-red-400/35 text-red-200',
  stunned: 'bg-red-500/10 border-red-400/35 text-red-200',
  incapacitated: 'bg-red-500/10 border-red-400/35 text-red-200',
};
const DEFAULT_CONDITION_CHIP_CLASS = 'bg-white/[0.05] border-white/15 text-slate-200';

/**
 * Who is who in the initiative order, from the entity accents: player
 * characters teal, NPCs gold. Monsters are not an entity type — they read as
 * the calm danger red. Static classes only (build-time Tailwind).
 */
const COMBATANT_TYPE_STYLES: Record<CombatantType, { chip: string; name: string; label: string }> = {
  pc: { chip: 'border-teal-400/30 bg-teal-400/10 text-teal-200', name: 'text-teal-100', label: 'PC' },
  npc: { chip: 'border-amber-300/30 bg-amber-400/10 text-amber-200', name: 'text-amber-100', label: 'NPC' },
  monster: { chip: 'border-red-400/25 bg-red-500/10 text-red-200', name: 'text-slate-50', label: 'Monster' },
};

/** Current-HP ink: healthy, bloodied, down. */
const hpTone = (hp: number, maxHp: number) =>
  hp <= 0 ? 'text-red-300' : maxHp > 0 && hp < maxHp / 2 ? 'text-yellow-200' : 'text-green-200';

/** A recessed number/text well. Heights keep every control a comfortable tap target. */
const fieldClass = (extra: string) => twMerge(inputBaseClasses, 'h-10 px-2 text-sm text-center tabular-nums', extra);
/** The small wells (level, CR, condition picker, rounds, party inputs). */
const smallFieldClass = (extra = '') => twMerge(inputBaseClasses, 'h-9 px-1.5 text-xs text-center tabular-nums', extra);

/**
 * Row grid: stacked by default, a five-column table once the tracker itself
 * (not the window — the runner's drawer is narrow on a wide screen) is ≥ 56rem
 * wide. Every row is its own grid, so the columns are fixed widths, not `auto`,
 * or the heads would not line up with the cells.
 */
const ROW_GRID =
  'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 ' +
  '@4xl:grid-cols-[4rem_minmax(0,1fr)_5rem_27rem_2.75rem] @4xl:gap-x-4';

const formatXp = (n: number) => n.toLocaleString('en-US');

export const CombatTracker: React.FC<CombatTrackerProps> = ({ encounter, onUpdate, campaignNpcs, campaignPcs, compact = false }) => {
  const [isAdding, setIsAdding] = useState(false);
  const [partyLevel, setPartyLevel] = useState(1);
  const [partySize, setPartySize] = useState(4);
  const { confirm } = useConfirmDialog();

  // Handlers for Combatant State
  const updateCombatant = (id: string, updates: Partial<Combatant>) => {
      const nextEncounter = produce(encounter, draft => {
          const combatant = draft.combatants.find(c => c.id === id);
          if (combatant) {
              Object.assign(combatant, updates);
          }
      });
      onUpdate(nextEncounter);
  };

  const addCombatant = (data: NewCombatantData) => {
      const nextEncounter = produce(encounter, draft => {
          draft.combatants.push(buildCombatant(data));
      });
      onUpdate(nextEncounter);
      setIsAdding(false);
  };

  const removeCombatant = (id: string) => {
      onUpdate(removeCombatantFromEncounter(encounter, id));
  };

  // Handlers for Encounter Flow
  const nextTurn = () => {
      onUpdate(advanceTurn(encounter));
  };

  const sortInitiative = () => {
      onUpdate(sortByInitiative(encounter));
  };

  const clearEncounter = async () => {
      const confirmed = await confirm('Clear Encounter', 'Clear all combatants and reset rounds?', { variant: 'danger', confirmLabel: 'Clear' });
      if (confirmed) {
          onUpdate({ id: encounter.id, round: 1, turnIndex: 0, combatants: [] });
      }
  };

  const sortedCombatants = encounter.combatants; // Already sorted if user clicked sort, but we display as is for manual reordering support in future.
  const isEmpty = encounter.combatants.length === 0;

  return (
    // No `h-full`: the tracker takes its natural height inside whatever scrolls
    // it (the app's <main> under the breadcrumb, or the runner's drawer body),
    // and the turn bar below is sticky, so it is always on screen.
    <div className={twMerge('flex flex-col gap-5 animate-fade-in', compact ? 'p-4' : 'mx-auto w-full max-w-[1400px] p-4 sm:p-6 md:p-8')}>
        {!compact && (
            <header className="flex flex-wrap items-end justify-between gap-4">
                <PageTitle eyebrow="At the table" icon="Combat" title="Combat Tracker" />
            </header>
        )}

        <section
            aria-label="Initiative order"
        className="@container overflow-clip rounded-2xl border border-white/[0.07] bg-slate-900/60 shadow-card"
        >
            {/* Column heads — only once the tracker is wide enough to lay a row out as a table */}
            {!isEmpty && (
                <div
                    aria-hidden="true"
                    className={twMerge(
                        ROW_GRID,
                        'sticky top-0 z-10 hidden border-b border-white/[0.07] bg-slate-900/95 px-4 py-2.5 backdrop-blur @4xl:grid',
                        'text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500'
                    )}
                >
                    <div className="text-center">Init</div>
                    <div>Name</div>
                    <div className="text-center">AC</div>
                    <div className="pl-11">HP</div>
                    <div />
                </div>
            )}

            {isEmpty ? (
                <div className="px-6 py-12 text-center">
                    <p className="font-serif text-lg text-slate-200">The battlefield is empty.</p>
                    <p className="mt-1 text-sm text-slate-400">Add combatants to begin.</p>
                </div>
            ) : (
                <ol className="divide-y divide-white/[0.05]">
                    {sortedCombatants.map((combatant, index) => (
                        <CombatantRow
                            key={combatant.id}
                            combatant={combatant}
                            isActive={index === encounter.turnIndex}
                            onChange={updates => updateCombatant(combatant.id, updates)}
                            onApplyDelta={(amount, mode) => onUpdate(applyHpDeltaToCombatant(encounter, combatant.id, amount, mode))}
                            onAddCondition={(name, rounds) => onUpdate(addConditionToCombatant(encounter, combatant.id, name, rounds))}
                            onRemoveCondition={name => onUpdate(removeConditionFromCombatant(encounter, combatant.id, name))}
                            onRemove={() => removeCombatant(combatant.id)}
                        />
                    ))}
                </ol>
            )}
        </section>

        <EncounterDifficultyReadout
            combatants={encounter.combatants}
            partyLevel={partyLevel}
            partySize={partySize}
            onPartyLevelChange={setPartyLevel}
            onPartySizeChange={setPartySize}
        />

        <EncounterZonesPanel encounter={encounter} onUpdate={onUpdate} />

        {/* The turn bar — sticky, so Next Turn is on screen however long the order gets */}
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-slate-900/90 px-3 py-2.5 shadow-float backdrop-blur-md">
            <AddCombatantMenu
                npcs={campaignNpcs}
                pcs={campaignPcs}
                onAdd={addCombatant}
                isOpen={isAdding}
                onToggle={() => setIsAdding(!isAdding)}
                onClose={() => setIsAdding(false)}
            />
            <Button variant="secondary" onClick={sortInitiative} disabled={isEmpty} className="h-10">
                <Icons.Dice className="w-4 h-4 mr-2" aria-hidden="true" /> Sort Initiative
            </Button>
            <Button variant="ghost" onClick={clearEncounter} className="h-10 text-red-300 hover:bg-red-500/10 hover:text-red-200">
                Reset
            </Button>
            <div className="ml-auto flex items-center gap-2">
                <div className="flex h-10 items-center gap-2 rounded-lg border border-white/[0.08] bg-slate-950/60 px-3 shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)]">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Round</span>
                    <span className="font-mono text-lg font-semibold leading-none tabular-nums text-amber-200" aria-live="polite">{encounter.round}</span>
                </div>
                <Button onClick={nextTurn} disabled={isEmpty} className="h-10">
                    Next Turn <Icons.ChevronRight className="ml-1.5 w-4 h-4" aria-hidden="true" />
                </Button>
            </div>
        </div>
    </div>
  );
};

interface CombatantRowProps {
  combatant: Combatant;
  isActive: boolean;
  onChange: (updates: Partial<Combatant>) => void;
  onApplyDelta: (amount: number, mode: HpDeltaMode) => void;
  onAddCondition: (name: string, rounds?: number) => void;
  onRemoveCondition: (name: string) => void;
  onRemove: () => void;
}

/** A PC's level or anyone else's challenge rating: what the difficulty line counts. */
function RatingField({ combatant, onChange }: Pick<CombatantRowProps, 'combatant' | 'onChange'>) {
  if (combatant.type === 'pc') {
    return (
      <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        Lv
        <input
          type="number"
          min={1}
          max={20}
          value={combatant.level ?? ''}
          onChange={(e) => onChange({ level: parseOptionalInt(e.target.value) })}
          aria-label={`Level for ${combatant.name}`}
          className={smallFieldClass('w-12')}
        />
      </label>
    );
  }
  const crInvalid = combatant.cr !== undefined && combatant.cr.trim() !== '' && parseChallengeRating(combatant.cr) === null;
  return (
    <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
      CR
      <input
        type="text"
        value={combatant.cr ?? ''}
        onChange={(e) => onChange({ cr: e.target.value.trim() === '' ? undefined : e.target.value })}
        aria-label={`Challenge rating for ${combatant.name}`}
        aria-invalid={crInvalid || undefined}
        placeholder="—"
        className={smallFieldClass(twMerge('w-12', crInvalid && 'border-red-400/70'))}
      />
    </label>
  );
}

/** The GM's mark that an NPC or monster fights on the party's side. */
function SideMark({ combatant, onChange }: Pick<CombatantRowProps, 'combatant' | 'onChange'>) {
  if (combatant.type === 'pc') return null;
  return (
    <label className="flex h-9 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
      <input
        type="checkbox"
        checked={combatant.ally === true}
        onChange={(e) => onChange({ ally: e.target.checked || undefined })}
        aria-label={`Party's side: ${sideName(combatant)}`}
        className="h-4 w-4 rounded accent-amber-400"
      />
      Party's side
    </label>
  );
}

const CombatantRow: React.FC<CombatantRowProps> = ({
  combatant, isActive, onChange, onApplyDelta, onAddCondition, onRemoveCondition, onRemove,
}) => {
  const [delta, setDelta] = useState('');
  const [conditionRounds, setConditionRounds] = useState('');
  const conditions = combatant.conditions ?? [];
  const appliedNames = new Set(conditions.map(c => c.name.toLowerCase()));
  const availableConditions = STANDARD_CONDITIONS.filter(c => !appliedNames.has(c.toLowerCase()));
  const deltaAmount = parseInt(delta, 10);
  const deltaValid = Number.isFinite(deltaAmount) && deltaAmount > 0;
  const typeStyle = COMBATANT_TYPE_STYLES[combatant.type] ?? COMBATANT_TYPE_STYLES.monster;

  const applyDelta = (mode: HpDeltaMode) => {
    if (!deltaValid) return;
    onApplyDelta(deltaAmount, mode);
    setDelta('');
  };

  return (
    <li
      aria-current={isActive ? 'step' : undefined}
      className={twMerge(
        'relative px-4 py-3.5 transition-colors',
        isActive ? 'bg-white/[0.06]' : 'hover:bg-white/[0.025]',
      )}
    >
      {/* Whose turn it is: a lifted row with a short gold edge */}
      {isActive && (
        <span
          aria-hidden="true"
          className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full bg-amber-300 shadow-[0_0_12px_rgb(246_212_126/0.55)]"
        />
      )}
      <div className={ROW_GRID}>
        {/* Initiative */}
        <div className="col-start-1 row-start-1 flex justify-center">
          <input
            type="number"
            value={combatant.initiative}
            onChange={(e) => onChange({ initiative: parseInt(e.target.value) || 0 })}
            aria-label={`Initiative for ${combatant.name}`}
            className={fieldClass('w-14 text-lg font-semibold text-slate-100')}
          />
        </div>

        {/* Name, Type, CR / Level */}
        <div className="col-start-2 row-start-1 min-w-0">
          {isActive && <span className="sr-only">Current turn: </span>}
          <input
            type="text"
            value={combatant.name}
            onChange={(e) => onChange({ name: e.target.value })}
            aria-label="Combatant name"
            className={twMerge(
              '-mx-2 block h-9 w-[calc(100%+1rem)] min-w-0 rounded-lg border border-transparent bg-transparent px-2 font-serif text-[17px] font-semibold',
              'placeholder:text-slate-500 hover:border-white/10 focus:border-amber-400/60 focus:bg-slate-950/70 focus:outline-none focus:ring-4 focus:ring-amber-400/10',
              'transition-[border-color,background-color,box-shadow]',
              typeStyle.name,
            )}
            placeholder="Combatant Name"
          />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className={twMerge('rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]', typeStyle.chip)}>
              {typeStyle.label}
            </span>
            <RatingField combatant={combatant} onChange={onChange} />
            <SideMark combatant={combatant} onChange={onChange} />
          </div>
        </div>

        {/* Remove */}
        <div className="col-start-3 row-start-1 flex justify-end self-start @4xl:col-start-5 @4xl:self-center">
          <Button
            variant="icon"
            onClick={onRemove}
            className="h-10 w-10 text-slate-500 hover:bg-red-500/10 hover:text-red-300"
            aria-label={`Remove ${combatant.name}`}
          >
            <Icons.Trash className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Armor class + hit points: their own line when stacked, table cells when wide */}
        <div className="col-span-3 row-start-2 flex flex-wrap items-center gap-x-4 gap-y-2.5 @4xl:contents">
          <div className="flex items-center gap-1.5 @4xl:col-span-1 @4xl:col-start-3 @4xl:row-start-1 @4xl:justify-center">
            <span aria-hidden="true" className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 @4xl:hidden">AC</span>
            <input
              type="number"
              min={0}
              value={combatant.ac ?? ''}
              onChange={(e) => onChange({ ac: parseOptionalInt(e.target.value) })}
              aria-label={`Armor class for ${combatant.name}`}
              placeholder="—"
              className={fieldClass('w-12 font-semibold text-slate-100 @4xl:w-14')}
            />
          </div>

          {/* Stacked, the steppers and the ±N group are separate flex items of the
                        line above (so AC + steppers share a line on a phone); wide, one cell. */}
          <div className="contents @4xl:col-start-4 @4xl:row-start-1 @4xl:flex @4xl:flex-wrap @4xl:items-center @4xl:gap-x-3 @4xl:gap-y-2">
            <div className="flex items-center gap-1">
              <span aria-hidden="true" className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 @4xl:hidden">HP</span>
              <Button
                variant="icon"
                onClick={() => onChange({ hp: combatant.hp - 1 })}
                className="h-10 w-10 text-red-300 hover:bg-red-500/10 hover:text-red-200"
                aria-label={`Decrease HP for ${combatant.name}`}
              >
                <Icons.Minus className="w-4 h-4" aria-hidden="true" />
              </Button>
              <input
                type="number"
                value={combatant.hp}
                onChange={(e) => onChange({ hp: parseInt(e.target.value) || 0 })}
                aria-label={`Current HP for ${combatant.name}`}
                title="Current HP"
                className={fieldClass(twMerge('w-14 font-mono text-lg font-semibold @4xl:w-16', hpTone(combatant.hp, combatant.maxHp)))}
              />
              <span aria-hidden="true" className="text-slate-500">/</span>
              <input
                type="number"
                value={combatant.maxHp}
                onChange={(e) => onChange({ maxHp: parseInt(e.target.value) || 0 })}
                aria-label={`Max HP for ${combatant.name}`}
                title="Max HP"
                className={fieldClass('w-12 font-mono text-slate-400 @4xl:w-14')}
              />
              <Button
                variant="icon"
                onClick={() => onChange({ hp: combatant.hp + 1 })}
                className="h-10 w-10 text-green-300 hover:bg-green-500/10 hover:text-green-200"
                aria-label={`Increase HP for ${combatant.name}`}
              >
                <Icons.Plus className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                inputMode="numeric"
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyDelta(e.shiftKey ? 'heal' : 'damage');
                  }
                }}
                aria-label={`HP change amount for ${combatant.name}`}
                title="Enter applies damage, Shift+Enter heals"
                placeholder="±N"
                className={fieldClass('w-16 font-mono')}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => applyDelta('damage')}
                disabled={!deltaValid}
                aria-label={`Apply damage to ${combatant.name}`}
                className="h-10 px-2.5 text-xs text-red-300 hover:bg-red-500/10 hover:text-red-200"
              >
                Dmg
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => applyDelta('heal')}
                disabled={!deltaValid}
                aria-label={`Apply healing to ${combatant.name}`}
                className="h-10 px-2.5 text-xs text-green-300 hover:bg-green-500/10 hover:text-green-200"
              >
                Heal
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Conditions + Notes — under the name once the row is a table */}
      <div className="mt-3 flex flex-wrap items-center gap-2 @4xl:pl-[5rem]">
        <ul role="list" className="contents" aria-label={`Conditions on ${combatant.name}`}>
          {conditions.map(condition => (
            <li
              key={condition.name}
              className={twMerge(
                'inline-flex items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-0.5 text-xs',
                CONDITION_CHIP_CLASSES[condition.name.toLowerCase()] ?? DEFAULT_CONDITION_CHIP_CLASS,
              )}
            >
              <span>{condition.name}</span>
              {typeof condition.roundsRemaining === 'number' && (
                <span className="font-mono text-[10px] tabular-nums opacity-80" title={`${condition.roundsRemaining} rounds remaining`}>
                  <span aria-hidden="true">{condition.roundsRemaining}r</span>
                  <span className="sr-only">{`, ${condition.roundsRemaining} rounds remaining`}</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => onRemoveCondition(condition.name)}
                aria-label={`Remove ${condition.name} from ${combatant.name}`}
                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
              >
                <Icons.X className="w-3 h-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {availableConditions.length > 0 && (
          <div className="flex items-center gap-1">
            <select
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                onAddCondition(e.target.value, parseOptionalInt(conditionRounds));
                setConditionRounds('');
              }}
              aria-label={`Add condition to ${combatant.name}`}
              className={smallFieldClass('px-2 text-left text-slate-300')}
            >
              <option value="">+ Condition</option>
              {availableConditions.map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={conditionRounds}
              onChange={(e) => setConditionRounds(e.target.value)}
              aria-label={`Condition duration in rounds for ${combatant.name}`}
              title="Duration in rounds (blank = until removed)"
              placeholder="rds"
              className={smallFieldClass('w-14')}
            />
          </div>
        )}
        <input
          type="text"
          value={combatant.notes || ''}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder="Notes..."
          aria-label={`Notes for ${combatant.name}`}
          className="h-9 min-w-[8rem] flex-1 rounded-lg border border-transparent bg-transparent px-2 text-xs text-slate-300 placeholder:text-slate-500 hover:border-white/10 focus:border-amber-400/60 focus:bg-slate-950/70 focus:outline-none focus:ring-4 focus:ring-amber-400/10"
        />
      </div>
    </li>
  );
};

const EncounterDifficultyReadout: React.FC<{
  combatants: Combatant[];
  partyLevel: number;
  partySize: number;
  onPartyLevelChange: (level: number) => void;
  onPartySizeChange: (size: number) => void;
}> = ({ combatants, partyLevel, partySize, onPartyLevelChange, onPartySizeChange }) => {
  const { partyLevels, monsterCRs, hasPcs, needsFallbackLevel, hasFoes, counted, allies } =
    deriveDifficultyInputs(combatants, partyLevel, partySize);
  if (!hasFoes) return null;

  const alliesLine = allies.length > 0 ? (
    <span className="basis-full text-slate-400" data-testid="encounter-difficulty-left-out">
      On the party's side, so left out: {allies.map(sideName).join(', ')}
    </span>
  ) : null;

  if (monsterCRs.length === 0) {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        <p className="italic">Set a CR on enemies to see encounter difficulty.</p>
        {alliesLine}
      </div>
    );
  }

  const result = calculateEncounterDifficulty({ partyLevels, monsterCRs });
  const { thresholds } = result;

  return (
    <section
      aria-label="Encounter difficulty"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-2.5 text-xs text-slate-400"
    >
      <span className="flex items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em]">Difficulty</span>
        <span className={twMerge('text-sm font-semibold', RATING_CLASSES[result.rating])} data-testid="encounter-difficulty-rating">
          {RATING_LABELS[result.rating]}
        </span>
      </span>
      <span className="tabular-nums">
        <span className="font-semibold text-slate-100">{formatXp(result.adjustedXp)}</span> adj. XP
        <span className="text-slate-500"> ({formatXp(result.baseXp)} × {result.multiplier})</span>
      </span>
      <span className="tabular-nums text-slate-500" title="Party XP thresholds: Easy / Medium / Hard / Deadly">
        E {formatXp(thresholds.easy)} · M {formatXp(thresholds.medium)} · H {formatXp(thresholds.hard)} · D {formatXp(thresholds.deadly)}
      </span>
      <span className="ml-auto flex items-center gap-3">
        {hasPcs ? (
          <span>{partyLevels.length} PC{partyLevels.length === 1 ? '' : 's'}</span>
        ) : (
          <label className="flex items-center gap-1.5">
            Party
            <input
              type="number"
              min={1}
              max={10}
              value={partySize}
              onChange={(e) => onPartySizeChange(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 1)))}
              aria-label="Party size"
              className={smallFieldClass('w-12')}
            />
          </label>
        )}
        {needsFallbackLevel && (
          <label className="flex items-center gap-1.5" title={hasPcs ? 'Used for PCs without a level' : undefined}>
            Lv
            <input
              type="number"
              min={1}
              max={20}
              value={partyLevel}
              onChange={(e) => onPartyLevelChange(Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1)))}
              aria-label="Party level"
              className={smallFieldClass('w-12')}
            />
          </label>
        )}
      </span>
      <span className="basis-full text-slate-300" data-testid="encounter-difficulty-foes">
        Foes in this estimate: {counted.map(countedLabel).join(', ')}
      </span>
      {alliesLine}
    </section>
  );
};

const EMPTY_MANUAL_FORM = { name: '', hp: 10, init: 10, ac: '', cr: '', type: 'monster' as CombatantType };

const MANUAL_TYPE_OPTIONS: { type: CombatantType; label: string }[] = [
    { type: 'pc', label: 'PC' },
    { type: 'npc', label: 'NPC' },
    { type: 'monster', label: 'Monster' },
];

const SEGMENT_BASE =
    'rounded-md px-2 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';
const SEGMENT_ON = 'bg-white/[0.08] text-amber-100 shadow-[inset_0_0_0_1px_rgb(246_212_126/0.45)]';
const SEGMENT_OFF = 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200';

const PcRosterRow: React.FC<{ pc: PlayerCharacter; onAdd: (data: NewCombatantData) => void }> = ({ pc, onAdd }) => {
    const pcHp = estimatePcHp(pc);
    const level = pcSummary(pc)?.totalLevel || pc.characterStatistics?.classes?.level;
    return (
        <button
            type="button"
            onClick={() => onAdd({
                name: pc.characterSocial.characterName,
                type: 'pc',
                hp: pcHp,
                initiative: 0,
                level: typeof level === 'number' && level > 0 ? level : undefined,
            })}
            className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
        >
            <span className="truncate font-serif text-sm font-semibold text-teal-200">{pc.characterSocial.characterName}</span>
            <span className="flex-shrink-0 font-mono text-[11px] tabular-nums text-slate-400">({pcHp} HP)</span>
        </button>
    );
};

const NpcRosterRow: React.FC<{ npc: NPC; onAdd: (data: NewCombatantData) => void }> = ({ npc, onAdd }) => {
    const data = combatantDataFromNpc(npc);
    const label = [
        data.ac !== undefined ? `AC ${data.ac}` : null,
        `${data.hp} HP`,
        data.cr ? `CR ${data.cr}` : null,
    ].filter(Boolean).join(' · ');
    return (
        <button
            type="button"
            onClick={() => onAdd(data)}
            className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
        >
            <span className="truncate font-serif text-sm font-semibold text-amber-200">{npc.name}</span>
            <span className="flex-shrink-0 font-mono text-[11px] tabular-nums text-slate-400">({label})</span>
        </button>
    );
};

const AddCombatantMenu: React.FC<{
    npcs: NPC[],
    pcs: PlayerCharacter[],
    onAdd: (data: NewCombatantData) => void,
    isOpen: boolean,
    onToggle: () => void,
    onClose?: () => void,
}> = ({ npcs, pcs, onAdd, isOpen, onToggle, onClose }) => {
    const [activeTab, setActiveTab] = useState<'manual' | 'roster'>('manual');
    const [manualForm, setManualForm] = useState(EMPTY_MANUAL_FORM);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const ids = useId();
    const fieldId = (name: string) => `${ids}-${name}`;
    const manualField = twMerge(inputBaseClasses, 'h-10 w-full px-2.5 text-sm tabular-nums');

    const close = () => {
        (onClose ?? onToggle)();
        triggerRef.current?.focus();
    };

    return (
        <div className="relative">
            <Button
                ref={triggerRef}
                variant="secondary"
                onClick={onToggle}
                aria-expanded={isOpen}
                className={twMerge('h-10', isOpen && 'border-amber-300/40 bg-white/[0.1]')}
            >
                <Icons.Plus className="w-4 h-4 mr-2" aria-hidden="true" /> Add Combatant
            </Button>

            {isOpen && (
                <div
                    role="group"
                    aria-label="New combatant"
                    onKeyDown={(e) => {
                        // Close the pop-over, not the dialog or drawer it sits in.
                        if (e.key === 'Escape' && !e.defaultPrevented) {
                            e.preventDefault();
                            e.stopPropagation();
                            close();
                        }
                    }}
                    className="absolute bottom-full left-0 z-30 mb-2 w-[min(20rem,calc(100vw-2.5rem))] rounded-xl border border-white/10 bg-slate-900 p-4 shadow-float animate-in fade-in slide-in-from-bottom-2"
                >
                    <div className="mb-4 grid grid-cols-2 gap-0.5 rounded-lg border border-white/[0.08] bg-slate-950/60 p-0.5">
                        <button
                            type="button"
                            aria-pressed={activeTab === 'manual'}
                            onClick={() => setActiveTab('manual')}
                            className={twMerge(SEGMENT_BASE, 'h-8', activeTab === 'manual' ? SEGMENT_ON : SEGMENT_OFF)}
                        >
                            Manual
                        </button>
                        <button
                            type="button"
                            aria-pressed={activeTab === 'roster'}
                            onClick={() => setActiveTab('roster')}
                            className={twMerge(SEGMENT_BASE, 'h-8', activeTab === 'roster' ? SEGMENT_ON : SEGMENT_OFF)}
                        >
                            Roster
                        </button>
                    </div>

                    {activeTab === 'manual' ? (
                        <div className="space-y-3">
                            <input
                                type="text"
                                placeholder="Name (e.g. Goblin Archer)"
                                value={manualForm.name}
                                onChange={e => setManualForm({ ...manualForm, name: e.target.value })}
                                aria-label="New combatant name"
                                className={twMerge(manualField, 'px-3')}
                                autoFocus
                            />
                            <div className="grid grid-cols-4 gap-2">
                                <div>
                                    <label htmlFor={fieldId('hp')} className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">HP</label>
                                    <input
                                        id={fieldId('hp')}
                                        type="number"
                                        value={manualForm.hp}
                                        onChange={e => setManualForm({ ...manualForm, hp: parseInt(e.target.value) || 0 })}
                                        className={manualField}
                                    />
                                </div>
                                <div>
                                    <label htmlFor={fieldId('init')} className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Init</label>
                                    <input
                                        id={fieldId('init')}
                                        type="number"
                                        value={manualForm.init}
                                        onChange={e => setManualForm({ ...manualForm, init: parseInt(e.target.value) || 0 })}
                                        className={manualField}
                                    />
                                </div>
                                <div>
                                    <label htmlFor={fieldId('ac')} className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">AC</label>
                                    <input
                                        id={fieldId('ac')}
                                        type="number"
                                        value={manualForm.ac}
                                        onChange={e => setManualForm({ ...manualForm, ac: e.target.value })}
                                        aria-label="New combatant armor class"
                                        className={manualField}
                                    />
                                </div>
                                <div>
                                    <label htmlFor={fieldId('cr')} className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">CR</label>
                                    <input
                                        id={fieldId('cr')}
                                        type="text"
                                        value={manualForm.cr}
                                        placeholder="1/4"
                                        onChange={e => setManualForm({ ...manualForm, cr: e.target.value })}
                                        aria-label="New combatant challenge rating"
                                        disabled={manualForm.type === 'pc'}
                                        className={manualField}
                                    />
                                </div>
                            </div>
                            <div role="group" aria-label="Kind of combatant" className="grid grid-cols-3 gap-0.5 rounded-lg border border-white/[0.08] bg-slate-950/60 p-0.5">
                                {MANUAL_TYPE_OPTIONS.map(({ type, label }) => (
                                    <button
                                        key={type}
                                        type="button"
                                        aria-pressed={manualForm.type === type}
                                        onClick={() => setManualForm({ ...manualForm, type })}
                                        className={twMerge(SEGMENT_BASE, 'h-9', manualForm.type === type ? SEGMENT_ON : SEGMENT_OFF)}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            <Button
                                onClick={() => {
                                    onAdd({
                                        name: manualForm.name || 'Unknown',
                                        type: manualForm.type,
                                        hp: manualForm.hp,
                                        initiative: manualForm.init,
                                        ac: parseOptionalInt(manualForm.ac),
                                        cr: manualForm.type !== 'pc' && manualForm.cr.trim() ? manualForm.cr.trim() : undefined,
                                    });
                                    setManualForm(EMPTY_MANUAL_FORM);
                                }}
                                className="h-10 w-full"
                                disabled={!manualForm.name}
                            >Add</Button>
                        </div>
                    ) : (
                        <div className="custom-scrollbar max-h-64 space-y-0.5 overflow-y-auto">
                            <p className="mb-2 text-xs text-slate-400">Tap someone to bring them into the fight.</p>
                            {pcs.map(pc => (
                                <PcRosterRow key={pc.id} pc={pc} onAdd={onAdd} />
                            ))}
                            {npcs.map(npc => (
                                <NpcRosterRow key={npc.id} npc={npc} onAdd={onAdd} />
                            ))}
                            {pcs.length === 0 && npcs.length === 0 && (
                                <p className="text-xs italic text-slate-400">No one in the campaign yet — add them by hand under Manual.</p>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}
