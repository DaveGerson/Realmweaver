import React, { useId, useMemo, useState } from 'react';
import type { EncounterPlan, NPC, PlannedGroup, PlayerCharacter, Scene, SetPiecePhase } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { fieldLabelClasses } from '../common/fieldStyles';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { EncounterDifficultyReadout } from '../tools/EncounterDifficultyReadout';
import { PlannedFoeRow } from './encounterPlan/PlannedFoeRow';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { newId } from '@/utils/newId';
import { buildCombatant, combatantDataFromPc, plannedCombatants } from '@/utils/plannedFight';

const NO_HEROES: PlayerCharacter[] = [];

interface EncounterPlanPanelProps {
  /** The scene's prepared fight, absent on a scene that has none. */
  plan: EncounterPlan | undefined;
  sceneTitle: string;
  /** The campaign's people and creatures, whom the foes are offered from. */
  npcs: NPC[];
  /** The campaign's heroes, whom the fight is rated for. */
  heroes?: PlayerCharacter[];
  /** The whole plan as edited, or undefined once the GM removes the fight. */
  onChange: (plan: EncounterPlan | undefined) => void;
}

/** A plan with its stakes set, or left out when the box is blank (a plan stores no empty text). */
function withStakes(plan: EncounterPlan, value: string): EncounterPlan {
  const { stakes: _old, ...rest } = plan;
  return value.trim() ? { ...rest, stakes: value } : rest;
}

const textBox = `${inputBaseClasses} w-full min-w-0 min-h-10 px-3 py-2 text-sm`;
const areaBox = `${textareaBaseClasses} w-full min-w-0 min-h-10 px-3 py-2 text-sm`;

/** The twists box's lines as the twists they hold: blank lines dropped. */
const parseTwists = (text: string): string[] => text.split('\n').filter((line) => line.trim());

/**
 * The plan's twists, one per line. The box keeps what was typed (a new line just begun stays), and the plan keeps
 * the twists it parses to; another plan's twists (a switch to another scene) replace the box's text.
 */
function TwistsBox({ twists, onChange }: { twists: string[] | undefined; onChange: (twists: string[]) => void }) {
  const stored = twists ?? [];
  const [text, setText] = useState(stored.join('\n'));
  const shown = parseTwists(text).join('\u0000') === stored.join('\u0000') ? text : stored.join('\n');
  return (
    <div>
      <label htmlFor="encounter-twists" className={`${fieldLabelClasses} mb-1.5`}>Twists (one per line)</label>
      <textarea
        id="encounter-twists"
        value={shown}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseTwists(e.target.value));
        }}
        rows={3}
        className={areaBox}
      />
    </div>
  );
}

interface PlanPartProps {
  plan: EncounterPlan;
  onChange: (plan: EncounterPlan) => void;
}

/** A scene with no fight prepared: what a plan is for, and the one button that starts one. */
function NoEncounter({ sceneTitle, onChange }: { sceneTitle: string; onChange: (plan: EncounterPlan) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-400">
        No fight is prepared for this scene. Say who is in it and what is at stake, and it waits here. In
        the session it is on the scene, one tap from the Combat Tracker.
      </p>
      <Button
        size="sm"
        variant="secondary"
        onClick={() =>
          onChange({
            format: 'rw.encounter-plan/1',
            title: sceneTitle || 'Encounter',
            groups: [{ template: '', side: 'enemies' }],
          })
        }
      >
        <Icons.Plus className="w-3 h-3 mr-1.5" /> Prepare a fight
      </Button>
    </div>
  );
}

/** The plan's title and stakes. */
function PlanHeading({ plan, onChange }: PlanPartProps) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <label htmlFor="encounter-title" className={`${fieldLabelClasses} mb-1.5`}>Name of the fight</label>
        <input
          id="encounter-title"
          type="text"
          value={plan.title}
          onChange={(e) => onChange({ ...plan, title: e.target.value })}
          maxLength={160}
          className={textBox}
        />
      </div>
      <div>
        <label htmlFor="encounter-stakes" className={`${fieldLabelClasses} mb-1.5`}>At stake</label>
        <input
          id="encounter-stakes"
          type="text"
          value={plan.stakes ?? ''}
          onChange={(e) => onChange(withStakes(plan, e.target.value))}
          maxLength={400}
          className={textBox}
        />
      </div>
    </div>
  );
}

/** Who is in the fight, a line each, with Add someone. */
function PlanFoes({ plan, npcs, onChange }: PlanPartProps & { npcs: NPC[] }) {
  const onSet = (index: number, next: PlannedGroup) =>
    onChange({ ...plan, groups: plan.groups.map((group, at) => (at === index ? next : group)) });
  const onRemove = (index: number) => onChange({ ...plan, groups: plan.groups.filter((_, at) => at !== index) });
  return (
    <div className="space-y-2">
      {plan.groups.map((group, index) => (
        <PlannedFoeRow
          key={index}
          group={group}
          index={index}
          npcs={npcs}
          lastOne={plan.groups.length < 2}
          onSet={onSet}
          onRemove={onRemove}
        />
      ))}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onChange({ ...plan, groups: [...plan.groups, { template: '', side: 'enemies' }] })}
      >
        <Icons.Plus className="w-3 h-3 mr-1.5" /> Add someone
      </Button>
    </div>
  );
}

/** How hard the fight looks, rated as the Combat Tracker will rate it once it starts. Information only. */
function PlanDifficulty({ plan, npcs, heroes }: Pick<PlanPartProps, 'plan'> & { npcs: NPC[]; heroes: PlayerCharacter[] }) {
  const [partyLevel, setPartyLevel] = useState(1);
  const [partySize, setPartySize] = useState(4);
  const combatants = useMemo(
    () => [...heroes.map(hero => buildCombatant(combatantDataFromPc(hero))), ...plannedCombatants(plan, npcs)],
    [plan, npcs, heroes],
  );
  return (
    <EncounterDifficultyReadout
      quiet
      combatants={combatants}
      partyLevel={partyLevel}
      partySize={partySize}
      onPartyLevelChange={setPartyLevel}
      onPartySizeChange={setPartySize}
    />
  );
}

type PhaseText = 'title' | 'trigger' | 'changes' | 'cue';

/** The phase with one of its texts set; an emptied cue is left out (a plan stores no empty cue). */
function withPhaseText(phase: SetPiecePhase, key: PhaseText, value: string): SetPiecePhase {
  if (key === 'cue' && !value) {
    const { cue: _cue, ...rest } = phase;
    return rest;
  }
  return { ...phase, [key]: value };
}

const PHASE_BOXES: { key: PhaseText; label: string; example?: string; limit: number; long?: boolean }[] = [
  { key: 'title', label: 'Phase title', limit: 160 },
  { key: 'trigger', label: 'When', example: 'when the lamp goes out', limit: 300 },
  { key: 'changes', label: 'What changes', example: 'two more guards come up the ladder', limit: 600, long: true },
  { key: 'cue', label: 'Cue', example: 'a bell rings under the floor', limit: 300 },
];

interface PhaseRowProps {
  phase: SetPiecePhase;
  index: number;
  onText: (index: number, key: PhaseText, value: string) => void;
  onRemove: (index: number) => void;
}

/** One phase: its title, when it begins, what changes and a cue. */
function PhaseRow({ phase, index, onText, onRemove }: PhaseRowProps) {
  const id = useId();
  return (
    <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
      {PHASE_BOXES.map(({ key, label, example, limit, long }) => {
        const box = {
          id: `${id}-${key}`,
          value: phase[key] ?? '',
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onText(index, key, e.target.value),
          placeholder: example,
          maxLength: limit,
        };
        return (
          <div key={key}>
            <label htmlFor={box.id} className={`${fieldLabelClasses} mb-1.5`}>{label}</label>
            {long ? <textarea {...box} rows={3} className={areaBox} /> : <input type="text" {...box} className={textBox} />}
          </div>
        );
      })}
      <Button size="sm" variant="ghost" onClick={() => onRemove(index)}>
        Remove phase
      </Button>
    </div>
  );
}

/** The plan without one phase; a plan whose last phase went stores none. */
function withoutPhase(plan: EncounterPlan, index: number): EncounterPlan {
  const rest = (plan.phases ?? []).filter((_, at) => at !== index);
  const { phases: _phases, ...bare } = plan;
  return rest.length > 0 ? { ...plan, phases: rest } : bare;
}

/** The plan's phases, with Add phase. */
function PlanPhases({ plan, onChange }: PlanPartProps) {
  const phases = plan.phases ?? [];
  const onText = (index: number, key: PhaseText, value: string) =>
    onChange({ ...plan, phases: phases.map((phase, at) => (at === index ? withPhaseText(phase, key, value) : phase)) });
  const onRemove = (index: number) => onChange(withoutPhase(plan, index));
  const onAdd = () =>
    onChange({ ...plan, phases: [...phases, { id: `phase-${newId().slice(0, 8)}`, title: '', trigger: '', changes: '' }] });
  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
        <span className={fieldLabelClasses}>Phases</span>
        <Button size="sm" variant="ghost" onClick={onAdd}>
          <Icons.Plus className="w-3 h-3 mr-1.5" /> Add phase
        </Button>
      </div>
      <p className="text-xs text-slate-400 mb-2">
        A turn the fight can take, in plain words. Write its numbers as you want them (the Warden becomes the Drowned
        Warden at 60 hp). You decide when it begins.
      </p>
      <div className="space-y-2">
        {phases.map((phase, index) => (
          <PhaseRow key={phase.id} phase={phase} index={index} onText={onText} onRemove={onRemove} />
        ))}
        {phases.length === 0 && <p className="text-sm text-slate-400 italic px-1 py-1">No phases.</p>}
      </div>
    </div>
  );
}

/** The plan's twists; a plan with none stores none. */
function PlanTwists({ plan, onChange }: PlanPartProps) {
  const onTwists = (twists: string[]) => {
    const { twists: _twists, ...rest } = plan;
    onChange(twists.length > 0 ? { ...rest, twists } : rest);
  };
  return <TwistsBox twists={plan.twists} onChange={onTwists} />;
}

/** Whether the plan has phases or twists. */
const saysMore = ({ phases, twists }: EncounterPlan): boolean => !!phases?.length || !!twists?.length;

/** The parts of a plan most fights do without, folded until one of them is filled. */
function PlanDetails({ plan, onChange }: PlanPartProps) {
  const id = useId();
  const [open, setOpen] = useState(() => saysMore(plan));
  return (
    <div className="rounded-xl border border-white/[0.07]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold text-slate-200 transition-colors hover:bg-white/[0.04] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70"
      >
        Phases and twists
        <Icons.ChevronDown aria-hidden="true" className={`ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={id} className="space-y-6 px-3 pb-3 pt-2">
          <PlanPhases plan={plan} onChange={onChange} />
          <PlanTwists plan={plan} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

/** Takes the whole fight off the scene, asked once. */
function RemoveFight({ onRemove }: { onRemove: () => void }) {
  const { confirm } = useConfirmDialog();
  const onAsk = async () => {
    const sure = await confirm(
      'Remove this fight?',
      'Its foes, stakes and phases go from this scene. The people and creatures stay in your campaign.',
      { confirmLabel: 'Remove the fight', variant: 'danger' },
    );
    if (sure) onRemove();
  };
  return (
    <Button size="sm" variant="ghost" onClick={onAsk} className="text-slate-400 hover:text-red-300">
      Remove this fight
    </Button>
  );
}

/**
 * A scene's prepared encounter: who is in it, what is at stake and, folded until used, the turns it can take. GM-only
 * as a whole. Every change writes the whole plan back exactly as stored but for the edit.
 */
export function EncounterPlanPanel({ plan, sceneTitle, npcs, heroes = NO_HEROES, onChange }: EncounterPlanPanelProps) {
  if (!plan) return <NoEncounter sceneTitle={sceneTitle} onChange={onChange} />;
  return (
    <div className="space-y-6">
      <PlanHeading plan={plan} onChange={onChange} />
      <PlanFoes plan={plan} npcs={npcs} onChange={onChange} />
      <PlanDifficulty plan={plan} npcs={npcs} heroes={heroes} />
      <PlanDetails plan={plan} onChange={onChange} />
      <RemoveFight onRemove={() => onChange(undefined)} />
    </div>
  );
}

interface SceneEncounterTabProps {
  /** The scene editor's open tab: the panel shows only on its own. */
  activeTab: string;
  formData: Scene;
  /** The campaign's people and creatures. */
  npcs: NPC[];
  /** The campaign's heroes, whom the fight is rated for. */
  heroes?: PlayerCharacter[];
  setFormData: React.Dispatch<React.SetStateAction<Scene>>;
  /** The editor's debounced commit (`useDebouncedFieldCommit`), so a write runs inside its document. */
  commit: (field: string, value: unknown) => void;
}

/**
 * The scene editor's Encounter tab: the scene's prepared fight, the whole plan written and
 * debounced like every typed field. Nothing unless the tab is open.
 */
export function SceneEncounterTab({ activeTab, formData, npcs, heroes, setFormData, commit }: SceneEncounterTabProps) {
  if (activeTab !== 'encounter') return null;
  const onChange = (encounter: Scene['encounter']) => {
    setFormData((prev) => ({ ...prev, encounter }));
    commit('encounter', encounter);
  };
  return <EncounterPlanPanel plan={formData.encounter} sceneTitle={formData.title} npcs={npcs} heroes={heroes} onChange={onChange} />;
}
