/**
 * The sheet's first tab: classes, species and background; the combat numbers; the six abilities
 * with their saves; the 18 skills; passives, senses and defenses; proficiencies. Every number is
 * the build's own formula (`utils/build5e/derive`); where the PDF printed a different total the
 * "PDF +n" mark sits beside it and the Decisions tab lists it. A total the owner dismissed there
 * keeps its mark, as "PDF +n (accepted)": the PDF's number is the one play uses.
 *
 * Editable (plan S9a): the six scores, save and skill proficiency, armor class, hit points, speed,
 * hit dice and experience, senses, defenses and the four proficiency lists. Initiative, the
 * proficiency bonus, modifiers, saves, skills and passives are results, so they are not fields.
 * Every edit goes to the sheet's draft build through `onEdit`. Classes, species and background are
 * edited in `ClassesPanel` (plan S9b), with the same dialog as the other lists.
 */
import React, { useId, useMemo } from 'react';
import type { ProficiencyLevel } from '../../../types/PlayerCharacter';
import type { Ability, MechanicalBuild, SkillKey } from '../../../types/MechanicalBuild';
import { computed, PASSIVE_SKILLS, SKILL_ABILITY } from '../../../utils/build5e/derive';
import { printedMarks } from '../../../utils/build5e/checks';
import {
  setAbilityScore,
  setCombatNumber,
  setCombatText,
  setProficiencyList,
  setSaveProficiency,
  setSkillLevel,
  setTextList,
  type ProficiencyKind,
} from '../../../utils/build5e/editSheet';
import { ABILITY_ABBR, ABILITY_NAME, skillLabel } from '../../../utils/build5e/labels';
import { ABILITIES, SKILL_KEYS } from '../../../utils/build5e/readBuild';
import { LABEL, PdfMark, Panel, signed } from './sheetParts';
import { ClassesPanel } from './ClassesPanel';
import { CustomCountersPanel } from './CustomCountersPanel';
import { inputBaseClasses } from '../../common/Textarea';
import { ListField, NumberField, TextField } from './sheetFields';
import type { EditBuild } from './useBuildDraft';

/** The experience a character needs for each level, from level 1. */
const XP_THRESHOLDS = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000,
  85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
];

function describeXp(xp: MechanicalBuild['xp'], classes: MechanicalBuild['classes']): string | null {
  if (typeof xp !== 'number' || !(xp >= 0)) return null;
  const total = classes.reduce((sum, line) => sum + (line.level || 0), 0);
  // A sheet with no class yet is read by its experience alone.
  const level = total >= 1 ? total : XP_THRESHOLDS.filter((needed) => xp >= needed).length;
  if (level >= XP_THRESHOLDS.length) return 'Max level (20)';
  const remaining = XP_THRESHOLDS[level] - xp;
  return remaining <= 0 ? `Ready for Lv ${level + 1}` : `${remaining.toLocaleString('en-US')} to Lv ${level + 1}`;
}

const SKILL_LEVELS: { value: ProficiencyLevel; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'half', label: 'Half' },
  { value: 'proficient', label: 'Proficient' },
  { value: 'expertise', label: 'Expertise' },
];

/** The ink a skill's level is read in; the word is always there too. */
const LEVEL_INK: Record<ProficiencyLevel, string> = {
  none: 'text-slate-400',
  half: 'text-slate-200',
  proficient: 'text-teal-200',
  expertise: 'text-amber-200',
};

/** A computed combat number: no field, because the formula gives it. */
const Stat: React.FC<{ label: string; children: React.ReactNode; mark?: React.ReactNode }> = ({ label, children, mark }) => (
  <div className="rounded-lg border border-white/[0.07] bg-slate-950/50 px-3 py-2">
    <dt className={LABEL}>{label}</dt>
    <dd className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-50">
      {children}
      {mark ? <span className="ml-2">{mark}</span> : null}
    </dd>
  </div>
);

/** A combat number the owner edits: a visible label for the field it names. */
const FieldStat: React.FC<{ label: string; id: string; children: React.ReactNode }> = ({ label, id, children }) => (
  <div className="rounded-lg border border-white/[0.07] bg-slate-950/50 px-3 py-2">
    <dt><label htmlFor={id} className={LABEL}>{label}</label></dt>
    <dd className="mt-1">{children}</dd>
  </div>
);

const ExperienceFieldStat: React.FC<{
  uid: string;
  build: MechanicalBuild;
  onEdit: EditBuild;
}> = ({ uid, build, onEdit }) => {
  const xpHint = useMemo(() => describeXp(build.xp, build.classes), [build.xp, build.classes]);
  return (
    <FieldStat label="Experience" id={`${uid}-xp`}>
      <TextField
        id={`${uid}-xp`}
        value={build.xp === undefined ? '' : String(build.xp)}
        className="w-full"
        onCommit={(value) => onEdit((b) => setCombatText(b, 'xp', value))}
      />
      {xpHint && (
        <p className="mt-1 text-[11px] tabular-nums text-slate-400">{xpHint}</p>
      )}
    </FieldStat>
  );
};

export interface SheetTabProps {
  build: MechanicalBuild;
  onEdit: EditBuild;
}

type MarkFn = (check: string, plain?: boolean) => React.ReactNode;

const CombatPanel: React.FC<{
  uid: string;
  build: MechanicalBuild;
  initiative: number;
  proficiencyBonus: number;
  mark: MarkFn;
  onEdit: EditBuild;
}> = ({ uid, build, initiative, proficiencyBonus, mark, onEdit }) => (
  <Panel title="Combat">
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <FieldStat label="Armor class" id={`${uid}-ac`}>
        <NumberField
          id={`${uid}-ac`}
          value={build.ac}
          min={0}
          max={99}
          className="w-full text-lg font-semibold"
          onCommit={(value) => onEdit((b) => setCombatNumber(b, 'ac', value))}
        />
      </FieldStat>
      <FieldStat label="Hit point maximum" id={`${uid}-hp`}>
        <NumberField
          id={`${uid}-hp`}
          value={build.hpMax}
          min={0}
          max={9999}
          className="w-full text-lg font-semibold"
          onCommit={(value) => onEdit((b) => setCombatNumber(b, 'hpMax', value))}
        />
      </FieldStat>
      <FieldStat label="Speed" id={`${uid}-speed`}>
        <TextField
          id={`${uid}-speed`}
          value={build.speed}
          className="w-full"
          onCommit={(value) => onEdit((b) => setCombatText(b, 'speed', value))}
        />
      </FieldStat>
      <Stat label="Initiative" mark={mark('initiative')}>{signed(initiative)}</Stat>
      <Stat label="Proficiency bonus" mark={mark('proficiencyBonus')}>{signed(proficiencyBonus)}</Stat>
      <FieldStat label="Hit dice" id={`${uid}-hitdice`}>
        <TextField
          id={`${uid}-hitdice`}
          value={build.hitDice}
          className="w-full"
          onCommit={(value) => onEdit((b) => setCombatText(b, 'hitDice', value))}
        />
      </FieldStat>
      <ExperienceFieldStat uid={uid} build={build} onEdit={onEdit} />
    </dl>
  </Panel>
);

const AbilitiesPanel: React.FC<{
  build: MechanicalBuild;
  abilityMods: Record<Ability, number>;
  saves: Record<Ability, number>;
  mark: MarkFn;
  onEdit: EditBuild;
}> = ({ build, abilityMods, saves, mark, onEdit }) => (
  <Panel title="Ability scores">
    <div className="grid grid-cols-2 gap-2.5 text-center sm:grid-cols-3">
      {ABILITIES.map((ability: Ability) => (
        <div
          key={ability}
          data-ability={ability}
          className="rounded-lg border border-white/[0.07] bg-slate-950/50 px-1.5 py-2"
        >
          <div className={LABEL}>{ABILITY_ABBR[ability]}</div>
          <NumberField
            aria-label={`${ABILITY_NAME[ability]} score`}
            value={build.abilities[ability]}
            min={1}
            max={30}
            className="mt-0.5 w-16 text-xl font-semibold text-slate-50"
            onCommit={(value) => onEdit((b) => setAbilityScore(b, ability, value))}
          />
          <div className="mt-1 font-mono text-sm tabular-nums text-amber-300">{signed(abilityMods[ability])}</div>
          <div className="min-h-4">{mark(`abilityMod:${ability}`)}</div>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-white/[0.06] pt-1.5 text-xs text-slate-300">
            <span className="font-mono tabular-nums">Save {signed(saves[ability])}</span>
            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-400">
              <input
                type="checkbox"
                aria-label={`${ABILITY_NAME[ability]} saving throw proficiency`}
                checked={build.saves[ability]}
                onChange={(event) => onEdit((b) => setSaveProficiency(b, ability, event.target.checked))}
              />
              <span>proficient</span>
            </label>
            {mark(`save:${ability}`)}
          </div>
        </div>
      ))}
    </div>
  </Panel>
);

const SkillsPanel: React.FC<{
  build: MechanicalBuild;
  skills: Record<SkillKey, number>;
  mark: MarkFn;
  onEdit: EditBuild;
}> = ({ build, skills, mark, onEdit }) => (
  <Panel title="Skills">
    <ul className="space-y-0.5 text-sm">
      {SKILL_KEYS.map((key: SkillKey) => {
        const level = build.skills[key];
        return (
          <li key={key} className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 hover:bg-white/[0.03]">
            <span className="min-w-0 text-slate-300">
              <span>{skillLabel(key)}</span>{' '}
              <span className="text-[11px] uppercase text-slate-500">{ABILITY_ABBR[SKILL_ABILITY[key]]}</span>
            </span>
            <span className="flex flex-shrink-0 items-center gap-2">
              {mark(`skill:${key}`)}
              <select
                aria-label={`${skillLabel(key)} proficiency`}
                value={level}
                className={`${inputBaseClasses} px-1.5 py-0.5 text-xs font-semibold ${LEVEL_INK[level]}`}
                onChange={(event) => onEdit((b) => setSkillLevel(b, key, event.target.value as ProficiencyLevel))}
              >
                {SKILL_LEVELS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <span className="w-8 text-right font-mono tabular-nums text-slate-100">{signed(skills[key])}</span>
            </span>
          </li>
        );
      })}
    </ul>
  </Panel>
);

export const SheetTab: React.FC<SheetTabProps> = ({ build, onEdit }) => {
  const uid = useId();
  const now = useMemo(() => computed(build), [build]);
  // Every printed total that differs from its formula, a dismissed one too (shown as accepted).
  const printed = useMemo(() => printedMarks(build), [build]);
  const mark: MarkFn = (check, plain = false) => {
    const found = printed.get(check);
    return found === undefined ? null : <PdfMark printed={found.printed} plain={plain} accepted={found.accepted} />;
  };
  const listField = (field: 'senses' | 'defenses', label: string) => (
    <div>
      <label htmlFor={`${uid}-${field}`} className={LABEL}>{label}</label>
      <ListField
        id={`${uid}-${field}`}
        className="mt-1 w-full"
        items={build[field]}
        onCommit={(items) => onEdit((b) => setTextList(b, field, items))}
      />
    </div>
  );
  const proficiencyField = (kind: ProficiencyKind, label: string) => (
    <div>
      <label htmlFor={`${uid}-${kind}`} className={LABEL}>{label}</label>
      <ListField
        id={`${uid}-${kind}`}
        className="mt-1 w-full"
        items={build.proficiencies[kind]}
        onCommit={(items) => onEdit((b) => setProficiencyList(b, kind, items))}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <CombatPanel
        uid={uid}
        build={build}
        initiative={now.initiative}
        proficiencyBonus={now.proficiencyBonus}
        mark={mark}
        onEdit={onEdit}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <AbilitiesPanel
            build={build}
            abilityMods={now.abilityMods}
            saves={now.saves}
            mark={mark}
            onEdit={onEdit}
          />
          <ClassesPanel build={build} onEdit={onEdit} />
        </div>

        <SkillsPanel build={build} skills={now.skills} mark={mark} onEdit={onEdit} />

        <div className="space-y-6">
          <Panel title="Senses and defenses" description="Write one item to a line.">
            <dl className="space-y-1.5 text-sm">
              {PASSIVE_SKILLS.map((key) => {
                const pdf = mark(`passive:${key}`, true);
                return (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <dt className="text-slate-300">Passive {skillLabel(key)}</dt>
                    <dd className="font-mono tabular-nums text-slate-100">
                      {now.passives[key]}
                      {pdf ? <span className="ml-2">{pdf}</span> : null}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {listField('senses', 'Senses')}
              {listField('defenses', 'Defenses')}
            </div>
          </Panel>

          <Panel title="Proficiencies" description="Write one item to a line.">
            <div className="space-y-3">
              {proficiencyField('armor', 'Armor')}
              {proficiencyField('weapons', 'Weapons')}
              {proficiencyField('tools', 'Tools')}
              {proficiencyField('languages', 'Languages')}
            </div>
          </Panel>

          <CustomCountersPanel build={build} onEdit={onEdit} />
        </div>
      </div>
    </div>
  );
};
