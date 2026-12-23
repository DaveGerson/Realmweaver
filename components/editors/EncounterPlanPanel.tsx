import React, { useId, useState } from 'react';
import type { EncounterPlan, NPC, PlannedGroup, Scene, SetPiecePhase } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { fieldLabelClasses } from '../common/fieldStyles';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { newId } from '@/utils/newId';
import { plannedRecord, templateFor } from '@/utils/plannedFight';

interface EncounterPlanPanelProps {
  /** The scene's prepared fight, absent on a scene that has none. */
  plan: EncounterPlan | undefined;
  sceneTitle: string;
  /** The campaign's people and creatures, to build groups from. */
  npcs: NPC[];
  onChange: (plan: EncounterPlan) => void;
}

/** A plan with its stakes set, or left out when the box is blank (a plan stores no empty text). */
function withStakes(plan: EncounterPlan, value: string): EncounterPlan {
  const { stakes: _old, ...rest } = plan;
  return value.trim() ? { ...rest, stakes: value } : rest;
}

const textBox = `${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`;
const areaBox = `${textareaBaseClasses} w-full min-w-0 px-3 py-2 text-sm`;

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
        No fight is prepared for this scene. Prepare one here: who is in it, the turns it can take, and what could
        change halfway through.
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
        <Icons.Plus className="w-3 h-3 mr-1.5" /> Prepare an encounter
      </Button>
    </div>
  );
}

/** The plan's title and stakes. */
function PlanHeading({ plan, onChange }: PlanPartProps) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <label htmlFor="encounter-title" className={`${fieldLabelClasses} mb-1.5`}>Encounter title</label>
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
        <label htmlFor="encounter-stakes" className={`${fieldLabelClasses} mb-1.5`}>Stakes</label>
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

/** What else a plan says about a group: its faction and its role in the fight. */
const groupLine = (group: PlannedGroup): string => [group.faction, group.tacticalRole].filter(Boolean).join(' · ');

interface GroupRowProps {
  group: PlannedGroup;
  index: number;
  npcs: NPC[];
  /** One group stays: a plan stages at least one. */
  lastOne: boolean;
  onSet: (index: number, group: PlannedGroup) => void;
  onRemove: (index: number) => void;
}

/** One group of creatures: who they are (a campaign record, or any name), how many, and whose side they take. */
function GroupRow({ group, index, npcs, lastOne, onSet, onRemove }: GroupRowProps) {
  const listId = useId();
  const record = plannedRecord(group, npcs);
  const line = groupLine(group);
  const onName = (name: string) => {
    const match = npcs.find((npc) => npc.name.toLowerCase() === name.toLowerCase());
    onSet(index, { ...group, template: match ? templateFor(match) : name });
  };
  return (
    <div className="space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,10rem)_auto] sm:items-center">
        {group.custom ? (
          <p className="text-sm text-slate-300 min-w-0 truncate">
            A stat block of its own: {typeof group.custom.name === 'string' ? group.custom.name : 'unnamed'}
          </p>
        ) : (
          <>
            <input
              type="text"
              value={record && group.template === templateFor(record) ? record.name : group.template ?? ''}
              onChange={(e) => onName(e.target.value)}
              list={listId}
              aria-label="Creature"
              placeholder="Pick from your records, or type a name"
              className={textBox}
            />
            <datalist id={listId}>
              {npcs.map((npc) => <option key={npc.id} value={npc.name} />)}
            </datalist>
          </>
        )}
        <input
          type="number"
          min={1}
          max={12}
          value={group.count ?? 1}
          onChange={(e) => onSet(index, { ...group, count: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })}
          aria-label="Group count"
          className={textBox}
        />
        <input
          type="text"
          value={group.side}
          onChange={(e) => onSet(index, { ...group, side: e.target.value })}
          aria-label="Group side"
          className={textBox}
        />
        <Button
          variant="icon"
          onClick={() => onRemove(index)}
          disabled={lastOne}
          className="text-slate-500 hover:text-red-300"
          aria-label={`Remove group ${index + 1}`}
        >
          <Icons.Trash className="w-4 h-4" />
        </Button>
      </div>
      {line && <p className="text-xs text-slate-400 min-w-0 truncate">{line}</p>}
    </div>
  );
}

/** The plan's groups, with Add group. */
function PlanGroups({ plan, npcs, onChange }: PlanPartProps & { npcs: NPC[] }) {
  const onSet = (index: number, next: PlannedGroup) =>
    onChange({ ...plan, groups: plan.groups.map((group, at) => (at === index ? next : group)) });
  const onRemove = (index: number) => onChange({ ...plan, groups: plan.groups.filter((_, at) => at !== index) });
  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
        <span className={fieldLabelClasses}>Groups</span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onChange({ ...plan, groups: [...plan.groups, { template: '', side: 'enemies' }] })}
        >
          <Icons.Plus className="w-3 h-3 mr-1.5" /> Add group
        </Button>
      </div>
      <div className="space-y-2">
        {plan.groups.map((group, index) => (
          <GroupRow
            key={index}
            group={group}
            index={index}
            npcs={npcs}
            lastOne={plan.groups.length < 2}
            onSet={onSet}
            onRemove={onRemove}
          />
        ))}
      </div>
    </div>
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

interface PhaseRowProps {
  phase: SetPiecePhase;
  index: number;
  onText: (index: number, key: PhaseText, value: string) => void;
  onRemove: (index: number) => void;
}

/** One phase: its title, trigger, changes in words and the cue. */
function PhaseRow({ phase, index, onText, onRemove }: PhaseRowProps) {
  return (
    <div className="space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
      <input
        type="text"
        value={phase.title}
        onChange={(e) => onText(index, 'title', e.target.value)}
        aria-label="Phase title"
        maxLength={160}
        className={textBox}
      />
      <input
        type="text"
        value={phase.trigger}
        onChange={(e) => onText(index, 'trigger', e.target.value)}
        aria-label="Trigger"
        maxLength={300}
        className={textBox}
      />
      <textarea
        value={phase.changes}
        onChange={(e) => onText(index, 'changes', e.target.value)}
        aria-label="Changes"
        rows={3}
        maxLength={600}
        className={areaBox}
      />
      <input
        type="text"
        value={phase.cue ?? ''}
        onChange={(e) => onText(index, 'cue', e.target.value)}
        aria-label="Cue"
        maxLength={300}
        className={textBox}
      />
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
        Warden at 60 hp), and call it when it feels right.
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

/** A scene's prepared encounter. Every change writes the whole plan back exactly as stored but for the edit. */
export function EncounterPlanPanel({ plan, sceneTitle, npcs, onChange }: EncounterPlanPanelProps) {
  if (!plan) return <NoEncounter sceneTitle={sceneTitle} onChange={onChange} />;
  return (
    <div className="space-y-6">
      <PlanHeading plan={plan} onChange={onChange} />
      <PlanGroups plan={plan} npcs={npcs} onChange={onChange} />
      <PlanPhases plan={plan} onChange={onChange} />
      <PlanTwists plan={plan} onChange={onChange} />
    </div>
  );
}

interface SceneEncounterTabProps {
  /** The scene editor's open tab: the panel shows only on its own. */
  activeTab: string;
  formData: Scene;
  npcs: NPC[];
  setFormData: React.Dispatch<React.SetStateAction<Scene>>;
  /** The editor's debounced commit (`useDebouncedFieldCommit`), so a write runs inside its document. */
  commit: (field: string, value: unknown) => void;
}

/**
 * The scene editor's Encounter tab: the scene's prepared fight, the whole plan written and
 * debounced like every typed field. Nothing unless the tab is open.
 */
export function SceneEncounterTab({ activeTab, formData, npcs, setFormData, commit }: SceneEncounterTabProps) {
  if (activeTab !== 'encounter') return null;
  const onChange = (encounter: Scene['encounter']) => {
    setFormData((prev) => ({ ...prev, encounter }));
    commit('encounter', encounter);
  };
  return <EncounterPlanPanel plan={formData.encounter} sceneTitle={formData.title} npcs={npcs} onChange={onChange} />;
}
