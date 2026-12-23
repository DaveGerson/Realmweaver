import React, { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NPC, Campaign, NormalizedStatBlock5e } from '../../types/index';
import type { RoleplayNotes, StatBlock5e, StatFeature, TacticsBrief } from '../../types/StatBlock5e';
import { LEGACY_MAX_HP_KEYS, readStatBlock } from '../../utils/statBlock5e/readStatBlock';
import { readStatBlock as readOlderStatBlock } from '../../utils/mechanicsReaders';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { fieldLabelClasses } from '../common/fieldStyles';
import { useAiRequest } from '../../hooks/useAiRequest';
import { LocalDraftFieldCommitContext, useDebouncedFieldCommit } from '../../hooks/useDebouncedFieldCommit';
import { campaignService } from '../../services/campaignService';
import { generateNpcTactics } from '../../services/aiService';
import { createBlankStatBlock, upgradeLegacyStatBlock } from '../../utils/npcCombatStats';
import { StatBlockFeaturesEditor } from './statBlock/StatBlockFeaturesEditor';
import { StatBlockIdentityAndDefenses } from './statBlock/StatBlockIdentityAndDefenses';

/**
 * The stat tab's body for a named NPC or a creature record: the block as the page's one reader (`readStatBlock`)
 * reads it, with AC and HP, the legendary and lair sections, the tactics brief and the roleplay notes editable, and
 * the button that writes the brief. A save writes the typed `rw.stat-block-5e/1` form (every unparsed entry kept);
 * a block the GM only reads is never rewritten. An older block that reader cannot read shows read-only until the
 * GM builds a new one.
 */

interface StatBlockEditorProps {
  npc: NPC;
  campaign?: Campaign;
  onUpdate: (id: string, updates: Partial<NPC>) => void;
  /** A draft preview: shown and editable in the draft, with no brief button. */
  isPreview?: boolean;
  isMockMode?: boolean;
  campaignContext?: string;
}

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const SPEED_MODES = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;
const BRIEF_REQUIRED = ['wants', 'opening', 'targets', 'signature', 'breaksWhen'] as const;
const BRIEF_OPTIONAL = [
  'protects',
  'whenBloodied',
  'talks',
  'combatRole',
  'positioning',
  'actionLoop',
  'moraleStyle',
  'personalAgenda',
] as const;
const BRIEF_LABELS: Record<(typeof BRIEF_REQUIRED)[number] | (typeof BRIEF_OPTIONAL)[number], string> = {
  wants: 'Wants',
  opening: 'Opening',
  targets: 'Targets',
  signature: 'Signature',
  breaksWhen: 'Breaks when',
  protects: 'Protects',
  whenBloodied: 'When bloodied',
  talks: 'Talks',
  combatRole: 'Role in a fight',
  positioning: 'Where it stands',
  actionLoop: 'Usual turn',
  moraleStyle: 'Morale',
  personalAgenda: 'Personal agenda',
};
const NOTE_FIELDS = [
  ['voice', 'Voice'],
  ['manner', 'Manner'],
  ['wantsAndFears', 'Wants and fears'],
] as const;
const BRIEF_LIMIT = 300;
const NOTE_LIMIT = 600;
const LINES_LIMIT = 12;
const REGIONAL_LIMIT = 2000;

type BriefKey = keyof typeof BRIEF_LABELS;
type LegendaryCount = 'uses' | 'usesInLair' | 'resistance' | 'resistanceInLair';
/** One GM edit: it sets one field to what was typed, so it can be put on any block the record holds. */
type Edit = (next: StatBlock5e) => void;

const signed = (score: number): string => {
  const mod = Math.floor((score - 10) / 2);
  return mod >= 0 ? `+${mod}` : `${mod}`;
};

function speedText(speed: StatBlock5e['speed']): string | null {
  if (!speed) return null;
  const parts = SPEED_MODES.filter((mode) => speed[mode] !== undefined).map((mode) =>
    mode === 'walk' ? `${speed[mode]} ft.` : `${mode} ${speed[mode]} ft.`,
  );
  if (speed.hover) parts.push('hover');
  return parts.length > 0 ? parts.join(', ') : null;
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'Couldn’t write tactics right now. Try again.';
}

const clone = (block: StatBlock5e): StatBlock5e => JSON.parse(JSON.stringify(block)) as StatBlock5e;

/** A GM edit or tactics brief written in the editor turns a table-sync projection into authored canon. */
function promoteTableSyncSource(block: StatBlock5e): StatBlock5e {
  if (block.source?.kind === 'imported' && block.source.ref === 'table-sync') {
    return { ...block, source: { kind: 'authored' } };
  }
  return block;
}

function withEdits(block: StatBlock5e, edits: Iterable<Edit>): StatBlock5e {
  const next = clone(block);
  for (const edit of edits) edit(next);
  return promoteTableSyncSource(next);
}

/** A whole-number box that keeps what the GM is typing; a blank or invalid entry changes nothing unless `optional`. */
const NumberField: React.FC<{
  id: string;
  label: string;
  value: number | undefined;
  low: number;
  high: number;
  optional?: boolean;
  disabled?: boolean;
  onValue: (value: number | undefined) => void;
}> = ({ id, label, value, low, high, optional = false, disabled, onValue }) => {
  const shown = value === undefined ? '' : String(value);
  const [text, setText] = useState(shown);
  useEffect(() => {
    // The record changed under the box (an undo, another tab): show it.
    setText((prev) => {
      const parsed = prev.trim() === '' ? undefined : Number(prev);
      return parsed === value ? prev : shown;
    });
  }, [value, shown]);
  return (
    <div>
      <label htmlFor={id} className={fieldLabelClasses}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={low}
        max={high}
        step={1}
        value={text}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (next.trim() === '') {
            if (optional) onValue(undefined);
            return;
          }
          const number = Number(next);
          if (Number.isInteger(number) && number >= low && number <= high) onValue(number);
        }}
        className={`${inputBaseClasses} mt-1 w-full px-3 py-1.5 font-mono text-sm`}
      />
    </div>
  );
};

const TextBox: React.FC<{
  id: string;
  label: string;
  value: string;
  limit: number;
  rows?: number;
  hint?: string;
  disabled?: boolean;
  onValue: (value: string) => void;
}> = ({ id, label, value, limit, rows = 2, hint, disabled, onValue }) => (
  <div>
    <label htmlFor={id} className={fieldLabelClasses}>
      {label}
    </label>
    <textarea
      id={id}
      value={value}
      rows={rows}
      maxLength={limit}
      disabled={disabled}
      aria-describedby={hint ? `${id}-hint` : undefined}
      onChange={(e) => onValue(e.target.value)}
      className={`${textareaBaseClasses} mt-1 w-full px-3 py-2 text-sm`}
    />
    {hint && (
      <p id={`${id}-hint`} className="mt-1 text-[11px] text-slate-400">
        {hint}
      </p>
    )}
  </div>
);

const FeatureList: React.FC<{ title: string; features: StatFeature[] | undefined }> = ({ title, features }) =>
  features && features.length > 0 ? (
    <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">{title}</h4>
      <ul className="space-y-1.5 text-sm leading-relaxed text-slate-300">
        {features.map((feature, idx) => (
          <li key={`${feature.name}-${idx}`}>
            <span className="font-semibold italic text-slate-100">{feature.name}.</span> {feature.text}
          </li>
        ))}
      </ul>
    </div>
  ) : null;

const signedNumber = (value: number): string => (value >= 0 ? `+${value}` : `${value}`);
const capitalized = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** A term and its value, as the older block's read-only rows show them. */
const ReadOnlyStat: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2">
    <dt className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</dt>
    <dd className="mt-0.5 block font-mono text-sm font-semibold text-slate-100">{children}</dd>
  </div>
);

/** Format a map of numeric modifiers as comma-separated signed labels. */
function formatOlderTotals(values: Record<string, number> | undefined): string {
  if (!values) return '';
  return Object.entries(values)
    .map(([key, value]) => `${capitalized(key)} ${signedNumber(value)}`)
    .join(', ');
}

/** Format read-only spellcasting metadata for an older stored stat block. */
function formatOlderSpellcasting(casting: NormalizedStatBlock5e['spellcasting']): string {
  if (!casting) return '';
  return [
    casting.ability,
    casting.saveDc !== undefined ? `save DC ${casting.saveDc}` : '',
    casting.attackBonus !== undefined ? `${signedNumber(casting.attackBonus)} to hit` : '',
    casting.spells?.length ? `spells: ${casting.spells.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('; ');
}

/** Build label/value rows describing secondary fields on an older stored stat block. */
function buildOlderStatDetails(block: NormalizedStatBlock5e | undefined): Array<[string, string]> {
  const proficiencyBonus = block?.proficiencyBonus;
  const rows: Array<[string, string]> = [
    ['Proficiency bonus', proficiencyBonus !== undefined ? signedNumber(proficiencyBonus) : ''],
    ['Saves', formatOlderTotals(block?.saves)],
    ['Skills', formatOlderTotals(block?.skills)],
    ['Senses', block?.senses ?? ''],
    ['Languages', block?.languages ?? ''],
    ['Spellcasting', formatOlderSpellcasting(block?.spellcasting)],
  ];
  return rows.filter(([, value]) => value !== '');
}

/**
 * A stored block the typed reader cannot read: an old block may have no `name`, or hold `ac` and `hp` as
 * bare numbers. It shows read-only, with a line saying so. Nothing here writes: the stored value stays as it is until the GM builds a new block.
 */
const OlderStatBlock: React.FC<{ block: NormalizedStatBlock5e | undefined; canUpgrade: boolean }> = ({
  block,
  canUpgrade,
}) => {
  const typeLine = [[block?.size, block?.creatureType].filter(Boolean).join(' '), block?.alignment]
    .filter(Boolean)
    .join(', ');
  const abilityRows = ABILITIES.filter((key) => block?.abilities?.[key] !== undefined);
  const details = buildOlderStatDetails(block);

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-xs text-slate-300">
        <Icons.History className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
        <span>
          {canUpgrade
            ? 'Saved in an older shape, shown here read-only. Building a 5.5e stat block replaces it.'
            : 'This block cannot be safely upgraded. It stays read-only. Building a new stat block replaces it.'}
        </span>
      </p>
      {typeLine && <p className="text-xs italic capitalize text-slate-300">{typeLine}</p>}
      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <ReadOnlyStat label="AC">{block?.ac ?? '—'}</ReadOnlyStat>
        <ReadOnlyStat label="HP">
          {block?.hp ?? '—'}
          {block?.hitDice && (
            <span className="ml-1 font-sans text-xs font-normal text-slate-400">({block.hitDice})</span>
          )}
        </ReadOnlyStat>
        <ReadOnlyStat label="CR">
          <span className="text-amber-200">{block?.cr ?? '—'}</span>
        </ReadOnlyStat>
        <ReadOnlyStat label="Speed">
          <span className="font-sans text-xs font-medium text-slate-200">{block?.speed ?? '—'}</span>
        </ReadOnlyStat>
      </dl>

      {abilityRows.length > 0 && (
        <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {abilityRows.map((key) => (
            <div key={key} className="rounded-lg border border-white/[0.06] bg-slate-900/60 px-2 py-1.5 text-center">
              <dt className="block text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                {key.toUpperCase()}
              </dt>
              <dd className="mt-0.5 block font-mono text-xs font-semibold text-slate-100">
                {block?.abilities?.[key]} <span className="text-slate-400">({signed(block?.abilities?.[key] ?? 10)})</span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {details.length > 0 && (
        <dl className="space-y-1 text-xs">
          {details.map(([label, value]) => (
            <div key={label} className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-slate-300">{label}</dt>
              <dd className="text-slate-400">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <FeatureList title="Traits" features={block?.traits} />
      <FeatureList title="Actions" features={block?.actions} />
      <FeatureList title="Bonus Actions" features={block?.bonusActions} />
      <FeatureList title="Reactions" features={block?.reactions} />
      <FeatureList title="Legendary Actions" features={block?.legendaryActions} />
    </div>
  );
};

/** A stored `statBlock` that holds something: a plain object with at least one key. */
const holdsBlock = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;

/** The tactics brief a GM starts by typing in an empty box: the five required texts, blank, written by the GM. */
const blankBrief = (): TacticsBrief => ({
  wants: '',
  opening: '',
  targets: '',
  signature: '',
  breaksWhen: '',
  writtenBy: 'gm',
});

/** An edit of one text of the tactics brief: the brief becomes the GM's, and a brief left blank is no brief. */
function briefEdit(key: BriefKey, value: string): Edit {
  return (next) => {
    const brief: TacticsBrief = next.tactics ?? blankBrief();
    const fields = brief as unknown as Record<string, unknown>;
    if ((BRIEF_REQUIRED as readonly string[]).includes(key) || value !== '') fields[key] = value;
    else delete fields[key];
    brief.writtenBy = 'gm';
    // Every text blank is no brief.
    const blank = [...BRIEF_REQUIRED, ...BRIEF_OPTIONAL].every((field) => !(brief[field] ?? '').trim());
    if (blank) delete next.tactics;
    else next.tactics = brief;
  };
}

/** An edit of one roleplay note; notes left empty are none. */
function noteEdit(key: keyof RoleplayNotes, value: string | string[]): Edit {
  return (next) => {
    const notes: Record<string, unknown> = { ...(next.roleplay ?? {}) };
    const empty = Array.isArray(value) ? value.length === 0 : value === '';
    if (empty) delete notes[key];
    else notes[key] = value;
    if (Object.keys(notes).length === 0) delete next.roleplay;
    else next.roleplay = notes as RoleplayNotes;
  };
}

/** An edit of one legendary count; a blank count is one the block does not state. */
function countEdit(key: LegendaryCount, value: number | undefined): Edit {
  return (next) => {
    if (!next.legendary) return;
    if (value === undefined) delete next.legendary[key];
    else next.legendary[key] = value;
  };
}

/** An edit of the lair's regional effects. */
function regionalEdit(value: string): Edit {
  return (next) => {
    const lair = { ...(next.lair ?? {}) };
    if (value === '') delete lair.regionalEffects;
    else lair.regionalEffects = value;
    next.lair = lair;
  };
}

/** One GM edit, by the field it sets: `change(field, edit)`. */
type Change = (field: string, edit: Edit) => void;

/** A field's id under this editor's own prefix (`useId`), so two editors on a page never share one. */
const fieldIdOf = (prefix: string, name: string): string => `${prefix}-${name}`;

interface StatBlockDraft {
  /** The block the editor shows: the record's, with the GM's edits on it while the record holds that block. */
  block: StatBlock5e | null;
  change: Change;
  /** Writes what the debounced commit holds now. */
  flush: () => void;
  /** Shows and writes a block the GM did not type (a written brief) on top of what the GM has. */
  land: (docId: string, targetId: string, make: (current: StatBlock5e) => StatBlock5e) => void;
  /** Replaces or creates the NPC's structured statBlock immediately. */
  replace: (next: StatBlock5e) => void;
}

/**
 * The editor's view of the record's block and the GM's edits on it. The record is the truth: a different block there
 * (an undo, another tab, the Build button, our own commit) ends the view, and edits the debounced commit still holds
 * go on the new block.
 */
function useStatBlockDraft(npc: NPC, onUpdate: StatBlockEditorProps['onUpdate']): StatBlockDraft {
  const read = useMemo(() => readStatBlock(npc.statBlock), [npc.statBlock]);
  const [draft, setDraft] = useState<{ id: string; base: unknown; block: StatBlock5e } | null>(null);
  const block = draft && draft.id === npc.id && draft.base === npc.statBlock ? draft.block : read;
  const blockRef = useRef(block);
  blockRef.current = block;
  const statBlockRef = useRef<unknown>(npc.statBlock);
  statBlockRef.current = npc.statBlock;
  // The GM's edits that the debounced commit holds and the record does not have yet: one setter per field, with the
  // record and the document they were typed in. A draft preview writes each keystroke at once, so it holds none.
  const localDraft = useContext(LocalDraftFieldCommitContext);
  const unsavedRef = useRef<{ id: string; doc: string | null; edits: Map<string, Edit> } | null>(null);
  const { commit, flush } = useDebouncedFieldCommit<NPC>(npc.id, (id, updates) => {
    // A write carries the latest block, so it holds every edit kept for its record.
    if (unsavedRef.current?.id === id) unsavedRef.current = null;
    onUpdate(id, updates);
  });

  // The record's block changed while edits were still held (the Build button's answer, another tab, an undo): put
  // them on the block the record holds now and commit that, so the pending write never puts the old block back and
  // the boxes keep what the GM typed. Edits typed in another document stay with it, as the commit keeps them.
  useLayoutEffect(() => {
    const unsaved = unsavedRef.current;
    if (!unsaved || unsaved.id !== npc.id || unsaved.doc !== campaignService.getState().activeCampaignId) return;
    if (!read) {
      // No block to put them on: the record's own value replaces the pending block.
      unsavedRef.current = null;
      commit('statBlock', npc.statBlock);
      return;
    }
    const next = withEdits(read, unsaved.edits.values());
    blockRef.current = next;
    setDraft({ id: npc.id, base: npc.statBlock, block: next });
    commit('statBlock', next);
    // Only a new block in the record runs this; `read` follows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [npc.id, npc.statBlock]);

  /** Put one edit on a copy of the block as the GM has it now, show it at once, commit it (debounced) and keep it. */
  const change: Change = (field, edit) => {
    const current = blockRef.current;
    if (!current) return;
    const next = withEdits(current, [edit]);
    blockRef.current = next;
    setDraft({ id: npc.id, base: npc.statBlock, block: next });
    // The commit goes first: in another document it first writes what that document held, and that clears the list.
    commit('statBlock', next);
    if (localDraft) return;
    const doc = campaignService.getState().activeCampaignId;
    const held = unsavedRef.current;
    const unsaved =
      held && held.id === npc.id && held.doc === doc ? held : { id: npc.id, doc, edits: new Map<string, Edit>() };
    unsaved.edits.delete(field); // a field's latest edit goes last
    unsaved.edits.set(field, edit);
    unsavedRef.current = unsaved;
  };

  const land: StatBlockDraft['land'] = (docId, targetId, make) => {
    // What the GM typed before the answer lands goes first, then the answer goes on top of it.
    flush();
    const current = blockRef.current;
    if (!current) return;
    const next = promoteTableSyncSource(make(current));
    blockRef.current = next;
    setDraft({ id: targetId, base: statBlockRef.current, block: next });
    campaignService.inDocument(docId, () => onUpdate(targetId, { statBlock: next }));
  };

  const replace: StatBlockDraft['replace'] = (next) => {
    flush();
    unsavedRef.current = null;
    blockRef.current = next;
    setDraft({ id: npc.id, base: statBlockRef.current, block: next });
    onUpdate(npc.id, { statBlock: next });
  };

  return { block, change, flush, land, replace };
}

/** The block's numbers: its type line, AC and HP (editable), CR, speed and ability scores. */
function StatNumbers({ block, prefix, change }: { block: StatBlock5e; prefix: string; change: Change }) {
  const speed = speedText(block.speed);
  const typeLine = [[block.size, block.creatureType].filter(Boolean).join(' '), block.alignment]
    .filter(Boolean)
    .join(', ');
  const abilityRows = ABILITIES.filter((key) => block.abilities?.[key] !== undefined);
  const onAc = (value: number | undefined) => {
    if (value !== undefined) change('ac.value', (next) => void (next.ac = { ...(next.ac ?? {}), value }));
  };
  const onHp = (value: number | undefined) => {
    if (value !== undefined) change('hp.average', (next) => void (next.hp = { ...(next.hp ?? {}), average: value }));
  };
  return (
    <>
      {typeLine && <p className="text-xs italic capitalize text-slate-300">{typeLine}</p>}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div>
          <NumberField id={fieldIdOf(prefix, 'ac')} label="AC" value={block.ac?.value} low={0} high={40} onValue={onAc} />
          {block.ac?.text && <p className="mt-1 text-[11px] text-slate-400">{block.ac.text}</p>}
        </div>
        <div>
          <NumberField id={fieldIdOf(prefix, 'hp')} label="HP" value={block.hp?.average} low={0} high={100000} onValue={onHp} />
          {block.hp?.formula && <p className="mt-1 text-[11px] text-slate-400">{block.hp.formula}</p>}
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">CR</span>
          <span className="mt-0.5 block font-mono text-sm font-semibold text-amber-200">{block.cr ?? '—'}</span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">Speed</span>
          <span className="mt-0.5 block text-xs font-medium text-slate-200">{speed ?? '—'}</span>
        </div>
      </div>

      {abilityRows.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {abilityRows.map((key) => (
            <div key={key} className="rounded-lg border border-white/[0.06] bg-slate-900/60 px-2 py-1.5 text-center">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                {key.toUpperCase()}
              </span>
              <span className="mt-0.5 block font-mono text-xs font-semibold text-slate-100">
                {block.abilities?.[key]} <span className="text-slate-400">({signed(block.abilities?.[key] ?? 10)})</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

const LEGENDARY_COUNTS = [
  ['uses', 'Legendary action uses'],
  ['usesInLair', 'Uses in lair'],
  ['resistance', 'Legendary resistance'],
  ['resistanceInLair', 'Resistance in lair'],
] as const;

/** The legendary section the 2024 way: the counts the block states (blank when it states none) and its actions. */
function LegendarySection({ block, prefix, change }: { block: StatBlock5e; prefix: string; change: Change }) {
  if (!block.legendary) return null;
  return (
    <div className="space-y-3 border-t border-white/[0.06] pt-3">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">Legendary</h4>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {LEGENDARY_COUNTS.map(([key, label]) => (
          <NumberField
            key={key}
            id={fieldIdOf(prefix, key)}
            label={label}
            value={block.legendary?.[key]}
            low={0}
            high={10}
            optional
            onValue={(value) => change(`legendary.${key}`, countEdit(key, value))}
          />
        ))}
      </div>
      <FeatureList title="Legendary Actions" features={block.legendary.actions} />
    </div>
  );
}

/** The lair: its regional effects (editable) and a 2014 list of lair actions as text. */
function LairSection({ block, prefix, change }: { block: StatBlock5e; prefix: string; change: Change }) {
  if (!block.lair) return null;
  return (
    <div className="space-y-3 border-t border-white/[0.06] pt-3">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">Lair</h4>
      <TextBox
        id={fieldIdOf(prefix, 'regional')}
        label="Regional effects"
        value={block.lair.regionalEffects ?? ''}
        limit={REGIONAL_LIMIT}
        rows={3}
        onValue={(value) => change('lair.regionalEffects', regionalEdit(value))}
      />
      <FeatureList title="Lair Actions" features={block.lair.lairActions} />
    </div>
  );
}

// The combat compiler understands these older names too. An alias can conflict with a
// recorded number, but only the original editor's ac and hp entries qualify for Restore.
const defenseKeys = {
  ac: new Set(['ac', 'armorClass', 'armor_class']),
  hp: new Set(['hp', ...LEGACY_MAX_HP_KEYS]),
};

/** Older editors put scalar defenses in unparsed. Only the twin reader can validate a candidate. */
function savedNumber(block: StatBlock5e, key: 'ac' | 'hp'): number | undefined {
  if (block[key]) return undefined;
  const entries = block.unparsed?.filter((entry) => defenseKeys[key].has(entry.key));
  if (entries?.length !== 1 || entries[0].key !== key) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(entries[0].text);
  } catch {
    return undefined;
  }
  if (typeof value !== 'number') return undefined;
  const parsed = readStatBlock({ format: block.format, name: block.name, [key]: value });
  return key === 'ac' ? parsed?.ac?.value : parsed?.hp?.average;
}

/** Restore only the number the GM reviewed, even if a pending edit lands on a newer record. */
function SavedNumbers({ block, change }: { block: StatBlock5e; change: Change }) {
  const ac = savedNumber(block, 'ac');
  const hp = savedNumber(block, 'hp');
  if (ac === undefined && hp === undefined) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
      <p>Review numbers from an earlier save. Restoring a value keeps the original entry below.</p>
      {ac !== undefined && (
        <Button type="button" variant="secondary" size="sm" onClick={() => change('ac.value', (next) => {
          if (savedNumber(next, 'ac') === ac) next.ac = { value: ac };
        })}>Restore AC {ac}</Button>
      )}
      {hp !== undefined && (
        <Button type="button" variant="secondary" size="sm" onClick={() => change('hp.average', (next) => {
          if (savedNumber(next, 'hp') === hp) next.hp = { average: hp };
        })}>Restore HP {hp}</Button>
      )}
    </div>
  );
}

/** What no parser read, kept as written for the GM's ruling; nothing when the block holds none. */
function UnparsedEntries({ entries }: { entries: StatBlock5e['unparsed'] }) {
  if (!entries || entries.length === 0) return null;
  return (
    <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">
        Entries the builder could not read
      </h4>
      <p className="text-[11px] text-slate-400">Kept as written, for you to rule on when one comes up.</p>
      <ul className="space-y-1.5 text-xs text-slate-300">
        {entries.map((entry, idx) => (
          <li key={`${entry.key}-${idx}`}>
            <span className="font-mono font-semibold text-slate-100">{entry.key}</span>{' '}
            <span className="break-words font-mono text-slate-400">{entry.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface WriteBriefButtonProps {
  loading: boolean;
  disabled: boolean;
  onWrite: () => void;
  onCancel: () => void;
}

/** "Write tactics", with a Cancel while it is being written. */
function WriteBriefButton({ loading, disabled, onWrite, onCancel }: WriteBriefButtonProps) {
  return (
    <div className="flex items-center gap-2">
      {loading && (
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      )}
      <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onWrite}>
        {loading ? (
          <>
            <Icons.Loader className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Writing…
          </>
        ) : (
          <>
            <Icons.Sparkles className="mr-1.5 h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            Write tactics
          </>
        )}
      </Button>
    </div>
  );
}

interface TacticsBriefSectionProps {
  brief: TacticsBrief | undefined;
  prefix: string;
  change: Change;
  /** The button, or nothing in a draft preview. */
  button: React.ReactNode;
  error: string | null;
}

/** The tactics brief as editable text, who wrote it, and the button that writes it. */
function TacticsBriefSection({ brief, prefix, change, button, error }: TacticsBriefSectionProps) {
  return (
    <section aria-label="Tactics brief" className="space-y-3 border-t border-white/[0.06] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">
          Tactics brief
          {brief && <span className="ml-2 font-normal normal-case text-slate-400">written by {brief.writtenBy}</span>}
        </h4>
        {button}
      </div>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-400/25 bg-red-500/[0.08] px-3 py-2 text-xs text-red-200"
        >
          <Icons.AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {([...BRIEF_REQUIRED, ...BRIEF_OPTIONAL] as BriefKey[]).map((key) => (
          <TextBox
            key={key}
            id={fieldIdOf(prefix, `brief-${key}`)}
            label={BRIEF_LABELS[key]}
            value={brief?.[key] ?? ''}
            limit={BRIEF_LIMIT}
            onValue={(value) => change(`tactics.${key}`, briefEdit(key, value))}
          />
        ))}
      </div>
    </section>
  );
}

/** The lines box's rows as the notes keep them: at most twelve, none for an empty box. */
function linesOf(value: string): string[] {
  const lines = value.split('\n').slice(0, LINES_LIMIT);
  return lines.length === 1 && lines[0] === '' ? [] : lines;
}

/** The roleplay notes as editable text; a named NPC's own voice notes are read beside them. */
function RoleplaySection({ notes, named, prefix, change }: { notes: RoleplayNotes | undefined; named: boolean; prefix: string; change: Change }) {
  const setNote = (key: keyof RoleplayNotes, value: string | string[]) => change(`roleplay.${key}`, noteEdit(key, value));
  return (
    <section aria-label="Roleplay notes" className="space-y-3 border-t border-white/[0.06] pt-3">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">Roleplay notes</h4>
      {named && (
        <p className="text-xs text-slate-400">
          The record’s own voice notes, example quote, motives and traits are read too; these boxes only add to them.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {NOTE_FIELDS.map(([key, label]) => (
          <TextBox
            key={key}
            id={fieldIdOf(prefix, `note-${key}`)}
            label={label}
            value={notes?.[key] ?? ''}
            limit={NOTE_LIMIT}
            onValue={(value) => setNote(key, value)}
          />
        ))}
        <TextBox
          id={fieldIdOf(prefix, 'note-never')}
          label="Never"
          value={notes?.never ?? ''}
          limit={NOTE_LIMIT}
          onValue={(value) => setNote('never', value)}
        />
        <TextBox
          id={fieldIdOf(prefix, 'note-lines')}
          label="Lines"
          value={(notes?.lines ?? []).join('\n')}
          limit={NOTE_LIMIT * 2}
          rows={3}
          hint="One line of speech per row."
          onValue={(value) => setNote('lines', linesOf(value))}
        />
      </div>
    </section>
  );
}

/** A record with no block the typed reader reads: the older block read-only when it holds one, else what to do. */
function NoTypedBlock({
  statBlock,
  npcName,
  isPreview,
  onReplace,
}: {
  statBlock: unknown;
  npcName: string;
  isPreview: boolean;
  onReplace: (next: StatBlock5e) => void;
}) {
  // A block the typed reader cannot read is still the record's block, and the table still plays it: show it.
  if (holdsBlock(statBlock)) {
    const upgraded = upgradeLegacyStatBlock(statBlock, npcName);
    return (
      <div className="space-y-3">
        <OlderStatBlock block={readOlderStatBlock(statBlock)} canUpgrade={upgraded !== null} />
        {!isPreview && upgraded && (
          <Button type="button" variant="secondary" size="sm" onClick={() => onReplace(upgraded)}>
            Upgrade to editable 5.5e stat block
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs italic text-slate-400">
        No structured 5.5e stat block saved yet. Click “Build 5.5e Stat Block” to draft one from this
        record’s notes and lore.
      </p>
      {!isPreview && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onReplace(createBlankStatBlock(npcName))}
        >
          Create blank 5.5e stat block
        </Button>
      )}
    </div>
  );
}

export function StatBlockEditor({ npc, campaign, onUpdate, isPreview = false, isMockMode = false, campaignContext }: StatBlockEditorProps) {
  const prefix = useId();
  const { block, change, land, replace } = useStatBlockDraft(npc, onUpdate);
  const briefReq = useAiRequest<TacticsBrief>();
  const [briefErrorId, setBriefErrorId] = useState<string | null>(null);

  // Another record under the same mounted editor: stop a brief still being written for the last one.
  useEffect(() => {
    briefReq.cancel();
    setBriefErrorId(null);
  }, [npc.id, briefReq.cancel]);

  const handleWriteBrief = async () => {
    if (!campaign || isPreview || !block || briefReq.isLoading) return;
    const docId = campaign.id;
    const targetId = npc.id;
    setBriefErrorId(targetId);
    const outcome = await briefReq.run((signal) => generateNpcTactics(npc, block, isMockMode, campaignContext, signal));
    if (outcome.status !== 'success') return;
    land(docId, targetId, (current) => ({ ...clone(current), tactics: outcome.data }));
  };

  if (!block) {
    return (
      <NoTypedBlock
        statBlock={npc.statBlock}
        npcName={npc.name}
        isPreview={isPreview}
        onReplace={replace}
      />
    );
  }

  const briefError = briefErrorId === npc.id && briefReq.error ? describeError(briefReq.error) : null;
  const button = isPreview ? null : (
    <WriteBriefButton
      loading={briefReq.isLoading}
      disabled={!campaign || briefReq.isLoading}
      onWrite={() => void handleWriteBrief()}
      onCancel={briefReq.cancel}
    />
  );

  return (
    <div className="space-y-4">
      <StatNumbers block={block} prefix={prefix} change={change} />
      {!isPreview && <SavedNumbers block={block} change={change} />}
      <StatBlockIdentityAndDefenses block={block} onPatch={change} disabled={isPreview} />
      <StatBlockFeaturesEditor block={block} onPatch={change} disabled={isPreview} />
      <FeatureList title="Traits" features={block.traits} />
      <FeatureList title="Actions" features={block.actions} />
      <FeatureList title="Bonus Actions" features={block.bonusActions} />
      <FeatureList title="Reactions" features={block.reactions} />
      <LegendarySection block={block} prefix={prefix} change={change} />
      <LairSection block={block} prefix={prefix} change={change} />
      <UnparsedEntries entries={block.unparsed} />
      <TacticsBriefSection brief={block.tactics} prefix={prefix} change={change} button={button} error={briefError} />
      <RoleplaySection notes={block.roleplay} named={npc.kind !== 'creature'} prefix={prefix} change={change} />
    </div>
  );
}
