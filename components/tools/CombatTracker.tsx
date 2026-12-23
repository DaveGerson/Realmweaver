
import React, { useEffect, useId, useRef, useState } from 'react';
import type { Encounter, Combatant, CombatCondition, NPC, PlayerCharacter, CombatantType } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { PageTitle } from '../common/PageHeader';
import { Button } from '../common/Button';
import { inputBaseClasses } from '../common/Textarea';
import { twMerge } from 'tailwind-merge';
import { produce, type Draft } from 'immer';
import {
  buildCombatant, combatantDataFromNpc, combatantDataFromPc, numberedName, numbersLine, type NewCombatantData,
} from '../../utils/plannedFight';
import { answersTo } from '../../utils/recordLabels';
import { CombatantRow, ROW_GRID } from './combat/CombatantRow';
import type { HpDeltaMode } from './combat/CombatantHp';
import { UNDO_MS } from '@/components/common/useDraftUndo';
import { OnStageChips, StillHurtLine, UndoLine, type EndedFightOffer } from './combat/FightNotices';
import { PreparedFightStrip, type PreparedFight } from './combat/PreparedFightOffer';
import { parseOptionalInt, sideName } from './combat/rowStyles';
import { useFollowTurn } from './combat/useFollowTurn';
import { EncounterDifficultyReadout } from './EncounterDifficultyReadout';
import { EncounterZonesPanel } from './EncounterZonesPanel';

// Preserve the helpers' existing component import paths.
export { parseNpcCombatStats } from '../../utils/npcCombatStats';
export { buildCombatant, combatantDataFromNpc } from '../../utils/plannedFight';
export { STANDARD_CONDITIONS } from './combat/CombatantConditions';
export type { HpDeltaMode } from './combat/CombatantHp';
export { deriveDifficultyInputs } from './EncounterDifficultyReadout';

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
  /** The fight prepared for the scene on stage: offered at the top until it is on the board. */
  prepared?: PreparedFight;
  /** Who is on stage and not a hero: one tap from the fight, never in it by themselves. */
  onStage?: NPC[];
  /** The fights this session ended, oldest first, for the wounds the heroes brought from them. */
  earlierFights?: Encounter[];
  /** What else the page can do with the fight, beside its title. Not shown when `compact`. */
  actions?: React.ReactNode;
  /** The fight that has just ended, for as long as it can be brought back. */
  lastFight?: EndedFightOffer;
}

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
 * Puts back someone taken out of the fight, as they were `before` it: after whoever stood ahead of them and is still
 * there. Everything that happened since stays. The turn is theirs again only if it was, and nobody has moved on.
 * No-op when they are in the fight already.
 */
export const putCombatantBack = (encounter: Encounter, before: Encounter, id: string): Encounter => {
  const place = before.combatants.findIndex(c => c.id === id);
  if (place < 0 || encounter.combatants.some(c => c.id === id)) return encounter;
  const without = removeCombatantFromEncounter(before, id);
  const isUp = encounter.combatants[encounter.turnIndex]?.id;
  const hasNotMoved = encounter.round === before.round && isUp === without.combatants[without.turnIndex]?.id;
  const ahead = new Set(before.combatants.slice(0, place).map(c => c.id));
  return produce(encounter, draft => {
    const at = draft.combatants.reduce((after, c, index) => (ahead.has(c.id) ? index + 1 : after), 0);
    draft.combatants.splice(at, 0, before.combatants[place]);
    draft.turnIndex = before.turnIndex === place && hasNotMoved ? at : Math.max(0, draft.combatants.findIndex(c => c.id === isUp));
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

/** In a fight this small everyone's whole row is on screen. */
const ALL_OPEN_UP_TO = 3;

/** Rows the GM opened by hand, for as long as the tracker is on screen. */
function useOpenedRows() {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => setOpened(rows => new Set(rows.has(id) ? [...rows].filter(row => row !== id) : [...rows, id]));
  return { opened, toggle };
}

/** Taking people out of the fight, and the way to put the last one back for as long as Undo is offered. */
function useTakenOut(encounter: Encounter, onUpdate: (encounter: Encounter) => void) {
  const [taken, setTaken] = useState<{ row: Combatant; before: Encounter }[]>([]);
  useEffect(() => {
    if (taken.length === 0) return undefined;
    const timer = setTimeout(() => setTaken([]), UNDO_MS);
    return () => clearTimeout(timer);
  }, [taken]);
  // A fight that has ended since is another board, with another id.
  const last = taken.filter(({ row, before }) => before.id === encounter.id && !encounter.combatants.some(c => c.id === row.id)).at(-1);
  const takeOut = (row: Combatant) => {
    setTaken([...taken, { row, before: encounter }]);
    onUpdate(removeCombatantFromEncounter(encounter, row.id));
  };
  const putBack = last && (() => {
    setTaken(taken.filter(one => one !== last));
    onUpdate(putCombatantBack(encounter, last.before, last.row.id));
  });
  return { takeOut, last: last?.row, putBack, forget: () => setTaken([]) };
}

interface InitiativeOrderProps {
  encounter: Encounter;
  onUpdate: (encounter: Encounter) => void;
  onTakeOut: (combatant: Combatant) => void;
  npcs: NPC[];
  listRef: React.Ref<HTMLOListElement>;
  headsRef: React.Ref<HTMLDivElement>;
}

/** Everyone in the fight in turn order: whoever is up has their whole row, the rest what a turn needs. */
const InitiativeOrder: React.FC<InitiativeOrderProps> = ({ encounter, onUpdate, onTakeOut, npcs, listRef, headsRef }) => {
  const { opened, toggle } = useOpenedRows();
  const { combatants, turnIndex } = encounter;
  const change = (id: string, updates: Partial<Combatant>) =>
    onUpdate({ ...encounter, combatants: combatants.map(row => (row.id === id ? { ...row, ...updates } : row)) });
  return (
    <section
      aria-label="Initiative order"
      className="@container overflow-clip rounded-2xl border border-white/[0.07] bg-slate-900/60 shadow-card"
    >
      {combatants.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="font-serif text-lg text-slate-200">The battlefield is empty.</p>
          <p className="mt-1 text-sm text-slate-400">Add combatants to begin.</p>
        </div>
      ) : (
        <>
          {/* Column heads, only once the tracker is wide enough to lay a row out as a table */}
          <div
            ref={headsRef}
            aria-hidden="true"
            className={twMerge(
              ROW_GRID,
              'sticky top-0 z-10 hidden border-b border-white/[0.07] bg-slate-900/95 px-4 py-2.5 backdrop-blur @4xl:grid',
              'text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500',
            )}
          >
            <div className="text-center">Init</div>
            <div>Name</div>
            <div className="text-center">AC</div>
            <div>HP</div>
            <div />
          </div>
          <ol ref={listRef} className="divide-y divide-white/[0.05]">
            {combatants.map((row, index) => {
              const alwaysOpen = index === turnIndex || combatants.length <= ALL_OPEN_UP_TO;
              return (
                <CombatantRow
                  key={row.id}
                  combatant={row}
                  isActive={index === turnIndex}
                  isOpen={alwaysOpen || opened.has(row.id)}
                  onToggle={alwaysOpen ? undefined : () => toggle(row.id)}
                  npc={npcs.find(npc => npc.id === row.npcId)}
                  onChange={updates => change(row.id, updates)}
                  onApplyDelta={(amount, mode) => onUpdate(applyHpDeltaToCombatant(encounter, row.id, amount, mode))}
                  onAddCondition={(name, rounds) => onUpdate(addConditionToCombatant(encounter, row.id, name, rounds))}
                  onRemoveCondition={name => onUpdate(removeConditionFromCombatant(encounter, row.id, name))}
                  onRemove={() => onTakeOut(row)}
                />
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
};

/** The GM's combat tracker: the order of the fight, everyone's numbers, the difficulty line and the turn bar. */
export const CombatTracker: React.FC<CombatTrackerProps> = ({
  encounter, onUpdate, campaignNpcs, campaignPcs, compact = false, prepared, onStage, earlierFights, actions, lastFight,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [partyLevel, setPartyLevel] = useState(1);
  const [partySize, setPartySize] = useState(4);
  const { listRef, headsRef, follow } = useFollowTurn(encounter);
  const { confirm } = useConfirmDialog();
  const takenOut = useTakenOut(encounter, onUpdate);

  const addCombatant = (data: NewCombatantData): string => {
    const name = numberedName(data.name, encounter.combatants);
    const { combatants, seatedPcIds } = encounter;
    onUpdate({
      ...encounter,
      combatants: [...combatants, buildCombatant({ ...data, name })],
      ...(seatedPcIds && data.pcId && { seatedPcIds: [...new Set([...seatedPcIds, data.pcId])] }),
    });
    return name;
  };

  const addFromStage = (npcs: NPC[]) => {
    onUpdate(produce(encounter, draft => {
      for (const npc of npcs) {
        draft.combatants.push(buildCombatant({ ...combatantDataFromNpc(npc), name: numberedName(npc.name, draft.combatants) }));
      }
    }));
  };

  // Handlers for Encounter Flow
  const nextTurn = () => {
    follow();
      onUpdate(advanceTurn(encounter));
  };

  const sortInitiative = () => {
      onUpdate(sortByInitiative(encounter));
  };

  const clearEncounter = async () => {
      const confirmed = await confirm('Clear Encounter', 'Clear all combatants and reset rounds?', { variant: 'danger', confirmLabel: 'Clear' });
      if (confirmed) {
      takenOut.forget();
      const { id, sessionId, sceneId } = encounter;
      // The next fight on this board is still in the same scene of the same night.
      onUpdate({ id, ...(sessionId && { sessionId }), ...(sceneId && { sceneId }), round: 1, turnIndex: 0, combatants: [] });
      }
  };

  const isEmpty = encounter.combatants.length === 0;

  return (
    // No `h-full`: the tracker takes its natural height inside whatever scrolls
    // it (the app's <main> under the breadcrumb, or the runner's drawer body),
    // and the turn bar below is sticky, so it is always on screen.
    <div className={twMerge('flex flex-col gap-5 animate-fade-in', compact ? 'p-4' : 'mx-auto w-full max-w-[1400px] p-4 sm:p-6 md:p-8')}>
        {!compact && (
            <header className="flex flex-wrap items-end justify-between gap-4">
                <PageTitle eyebrow="At the table" icon="Combat" title="Combat Tracker" />
          {actions}
            </header>
        )}

      {prepared && prepared.state !== 'running' && <PreparedFightStrip prepared={prepared} />}
      {onStage && <OnStageChips encounter={encounter} onStage={onStage} onAdd={addFromStage} />}
      <StillHurtLine encounter={encounter} earlier={earlierFights} onUpdate={onUpdate} />

      <InitiativeOrder
        encounter={encounter}
        onUpdate={onUpdate}
        onTakeOut={takenOut.takeOut}
        npcs={campaignNpcs}
        listRef={listRef}
        headsRef={headsRef}
      />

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
        {takenOut.last && takenOut.putBack
          ? <UndoLine words={`${sideName(takenOut.last)} is out of the fight.`} onUndo={takenOut.putBack} />
          : lastFight && <UndoLine {...lastFight} />}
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

const EMPTY_MANUAL_FORM = { name: '', hp: '10', init: 10, ac: '', cr: '', type: 'monster' as CombatantType };

const MANUAL_TYPE_OPTIONS: { type: CombatantType; label: string }[] = [
    { type: 'pc', label: 'PC' },
    { type: 'npc', label: 'NPC' },
    { type: 'monster', label: 'Monster' },
];

const SEGMENT_BASE =
  'rounded-md px-2 text-xs font-semibold transition-colors pointer-coarse:min-h-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';
const SEGMENT_ON = 'bg-white/[0.08] text-amber-100 shadow-[inset_0_0_0_1px_rgb(246_212_126/0.45)]';
const SEGMENT_OFF = 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200';

const PcRosterRow: React.FC<{ pc: PlayerCharacter; onAdd: (data: NewCombatantData) => void }> = ({ pc, onAdd }) => {
  const data = combatantDataFromPc(pc);
  return (
    <button
      type="button"
      onClick={() => onAdd(data)}
      className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
    >
      <span className="truncate font-serif text-sm font-semibold text-teal-200">{data.name}</span>
      <span className="flex-shrink-0 font-mono text-[11px] tabular-nums text-slate-400">({data.hp} HP)</span>
    </button>
  );
};

const NpcRosterRow: React.FC<{ npc: NPC; onAdd: (data: NewCombatantData) => void }> = ({ npc, onAdd }) => (
  <button
    type="button"
    onClick={() => onAdd(combatantDataFromNpc(npc))}
    className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
  >
    <span className="truncate font-serif text-sm font-semibold text-amber-200">{npc.name}</span>
    <span className="flex-shrink-0 font-mono text-[11px] tabular-nums text-slate-400">({numbersLine(npc)})</span>
  </button>
);

/** The campaign's heroes and people, each a tap from the fight. People are found by any name they answer to. */
const Roster: React.FC<{ npcs: NPC[]; pcs: PlayerCharacter[]; onAdd: (data: NewCombatantData) => void }> = ({ npcs, pcs, onAdd }) => {
  const [query, setQuery] = useState('');
  if (pcs.length === 0 && npcs.length === 0) {
    return <p className="text-xs italic text-slate-400">No one in the campaign yet — add them by hand under Manual.</p>;
  }
  const heroes = pcs.filter(pc => answersTo(combatantDataFromPc(pc), query));
  const people = npcs.filter(npc => answersTo(npc, query));
  return (
    <>
      <p className="mb-2 text-xs text-slate-400">Tap someone to bring them into the fight.</p>
      <input
        type="text"
        value={query}
        onChange={event => setQuery(event.target.value)}
        placeholder="Who joins the fight?"
        aria-label="Search the roster"
        autoComplete="off"
        className={twMerge(inputBaseClasses, 'mb-2 h-10 w-full px-3 text-sm')}
      />
      {/* One height however many match: the panel stands on its foot, so a shorter list would drop the box under the GM's hands. */}
      <div className="custom-scrollbar h-64 space-y-0.5 overflow-y-auto">
        {heroes.map(pc => <PcRosterRow key={pc.id} pc={pc} onAdd={onAdd} />)}
        {people.map(npc => <NpcRosterRow key={npc.id} npc={npc} onAdd={onAdd} />)}
        {heroes.length + people.length === 0 && <p className="px-1 text-xs italic text-slate-400">Nothing matches.</p>}
      </div>
    </>
  );
};

const AddCombatantMenu: React.FC<{
    npcs: NPC[],
    pcs: PlayerCharacter[],
  /** Adds one and gives the name they go by in the fight. */
  onAdd: (data: NewCombatantData) => string,
    isOpen: boolean,
    onToggle: () => void,
    onClose?: () => void,
}> = ({ npcs, pcs, onAdd, isOpen, onToggle, onClose }) => {
    const [activeTab, setActiveTab] = useState<'manual' | 'roster'>('manual');
    const [manualForm, setManualForm] = useState(EMPTY_MANUAL_FORM);
  const [added, setAdded] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const ids = useId();
    const fieldId = (name: string) => `${ids}-${name}`;
    const manualField = twMerge(inputBaseClasses, 'h-10 w-full px-2.5 text-sm tabular-nums');

  const add = (data: NewCombatantData) => setAdded(`${onAdd(data)} is in the fight.`);
    const close = () => {
        (onClose ?? onToggle)();
        triggerRef.current?.focus();
    };

    return (
        <div className="relative">
            <Button
                ref={triggerRef}
                variant="secondary"
        onClick={() => { setAdded(''); onToggle(); }}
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
                ref={nameRef}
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
                    onChange={e => setManualForm({ ...manualForm, hp: e.target.value })}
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
                variant="secondary"
                                onClick={() => {
                  add({
                                        name: manualForm.name || 'Unknown',
                                        type: manualForm.type,
                    hp: parseOptionalInt(manualForm.hp),
                                        initiative: manualForm.init,
                                        ac: parseOptionalInt(manualForm.ac),
                                        cr: manualForm.type !== 'pc' && manualForm.cr.trim() ? manualForm.cr.trim() : undefined,
                                    });
                                    setManualForm(EMPTY_MANUAL_FORM);
                  nameRef.current?.focus();
                                }}
                                className="h-10 w-full"
                                disabled={!manualForm.name}
                            >Add</Button>
                        </div>
                    ) : (
            <Roster npcs={npcs} pcs={pcs} onAdd={add} />
                    )}
          <p role="status" className="mt-2 min-h-4 text-xs text-slate-300">{added}</p>
                </div>
            )}
        </div>
    )
}
