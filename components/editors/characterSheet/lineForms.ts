/**
 * What the sheet's line dialog asks for, per list (plan S9b): the fields of each kind of line, with
 * their labels and limits, and the values a new line starts from. The keys are the build line's
 * own (`utils/build5e/editLists` takes the values as they are); the bookkeeping (`id`, `source`,
 * `edited`, `ref`) is never asked for. Plain data: the dialog and the tests read it.
 */
import type { BuildLine, MechanicalBuild } from '../../../types/MechanicalBuild';
import type { LineList, SingleList } from '../../../utils/build5e/editLists';
import { SLOT_COUNTS, SLOT_LEVELS } from '../../../utils/build5e/editSheet';
import { ABILITY_NAME } from '../../../utils/build5e/labels';
import { ABILITIES } from '../../../utils/build5e/readBuild';

export type FormValue = string | number | boolean;
export type FormValues = Record<string, FormValue>;

export type FieldDef =
  | { kind: 'text'; key: string; label: string; required?: boolean }
  | { kind: 'multiline'; key: string; label: string }
  | { kind: 'number'; key: string; label: string; min: number; max: number }
  | { kind: 'select'; key: string; label: string; options: readonly { value: string; label: string }[] }
  | { kind: 'check'; key: string; label: string };

export type FormKind = LineList | SingleList;

export interface ListForm {
  /** What one line is called in a title: "Add attack", "Remove spell". */
  noun: string;
  fields: readonly FieldDef[];
  /** The values a new line starts from. */
  blank: (build: MechanicalBuild) => FormValues;
}

const name: FieldDef = { kind: 'text', key: 'name', label: 'Name', required: true };
const book: FieldDef = { kind: 'text', key: 'book', label: 'Book' };

export const GROUP_OPTIONS = [
  { value: 'class', label: 'Class' },
  { value: 'species', label: 'Species' },
  { value: 'background', label: 'Background' },
  { value: 'feat', label: 'Feat' },
  { value: 'other', label: 'Other' },
] as const;

export const LIST_FORMS: Record<FormKind, ListForm> = {
  classes: {
    noun: 'class',
    fields: [name, { kind: 'text', key: 'subclass', label: 'Subclass' }, { kind: 'number', key: 'level', label: 'Level', min: 1, max: 20 }, book],
    blank: () => ({ name: '', subclass: '', level: 1, book: '' }),
  },
  species: { noun: 'species', fields: [name, book], blank: () => ({ name: '', book: '' }) },
  background: { noun: 'background', fields: [name, book], blank: () => ({ name: '', book: '' }) },
  features: {
    noun: 'feature',
    fields: [
      name,
      { kind: 'select', key: 'group', label: 'Group', options: GROUP_OPTIONS },
      { kind: 'multiline', key: 'text', label: 'Text' },
      book,
    ],
    blank: () => ({ name: '', group: 'other', text: '', book: '' }),
  },
  attacks: {
    noun: 'attack',
    fields: [
      name,
      { kind: 'text', key: 'toHit', label: 'To hit' },
      { kind: 'text', key: 'damage', label: 'Damage' },
      { kind: 'text', key: 'notes', label: 'Notes' },
    ],
    blank: () => ({ name: '', toHit: '', damage: '', notes: '' }),
  },
  spells: {
    noun: 'spell',
    fields: [
      name,
      { kind: 'number', key: 'level', label: 'Level', min: 0, max: 9 },
      {
        kind: 'select',
        key: 'state',
        label: 'Held',
        options: [
          { value: 'always', label: 'Always prepared' },
          { value: 'prepared', label: 'Prepared' },
          { value: 'listed', label: 'Listed' },
        ],
      },
      { kind: 'text', key: 'from', label: 'From' },
      { kind: 'text', key: 'saveOrAttack', label: 'Save / attack' },
      { kind: 'text', key: 'castingTime', label: 'Casting time' },
      { kind: 'text', key: 'range', label: 'Range' },
      { kind: 'text', key: 'components', label: 'Components' },
      { kind: 'text', key: 'duration', label: 'Duration' },
      { kind: 'text', key: 'notes', label: 'Notes' },
      book,
    ],
    blank: (build) => ({
      name: '', level: 1, state: 'prepared', from: build.casting[0]?.className ?? '', saveOrAttack: '',
      castingTime: '', range: '', components: '', duration: '', notes: '', book: '',
    }),
  },
  resources: {
    noun: 'resource',
    fields: [
      name,
      { kind: 'number', key: 'max', label: 'Maximum', min: 0, max: 999 },
      {
        kind: 'select',
        key: 'recharge',
        label: 'Recharges on',
        options: [
          { value: 'short', label: 'Short rest' },
          { value: 'long', label: 'Long rest' },
          { value: 'other', label: 'Other' },
        ],
      },
      { kind: 'text', key: 'note', label: 'Note' },
    ],
    blank: () => ({ name: '', max: 1, recharge: 'long', note: '' }),
  },
  inventory: {
    noun: 'item',
    fields: [
      name,
      { kind: 'number', key: 'quantity', label: 'Quantity', min: 0, max: 9999 },
      { kind: 'text', key: 'weight', label: 'Weight' },
      { kind: 'check', key: 'equipped', label: 'Equipped' },
      { kind: 'check', key: 'attuned', label: 'Attuned' },
    ],
    blank: () => ({ name: '', quantity: 1, weight: '', equipped: false, attuned: false }),
  },
};

/** A casting line (review batch B2): the class and the ability it casts with. Its dialog is `CastingDialogs`. */
export const CASTING_FORM: ListForm = {
  noun: 'casting class',
  fields: [
    { kind: 'text', key: 'className', label: 'Class', required: true },
    { kind: 'select', key: 'ability', label: 'Ability', options: ABILITIES.map((ability) => ({ value: ability, label: ABILITY_NAME[ability] })) },
  ],
  blank: () => ({ className: '', ability: 'int' }),
};

/** A slot line (review batch B2): the spell level, how many slots, and whether they are pact magic slots. */
export const SLOT_FORM: ListForm = {
  noun: 'spell slots',
  fields: [
    { kind: 'number', key: 'level', label: 'Level', min: SLOT_LEVELS.min, max: SLOT_LEVELS.max },
    { kind: 'number', key: 'max', label: 'Slots', min: SLOT_COUNTS.min, max: SLOT_COUNTS.max },
    { kind: 'check', key: 'pact', label: 'Pact magic slots' },
  ],
  blank: () => ({ level: 1, max: 1, pact: false }),
};

/** The values of `line` for the fields of `form`; a field the line lacks reads empty (a check: off). */
export function valuesOf(form: ListForm, line: BuildLine): FormValues {
  const record = line as unknown as Record<string, unknown>;
  const out: FormValues = {};
  for (const field of form.fields) {
    const value = record[field.key];
    if (field.kind === 'check') out[field.key] = value === true;
    else if (field.kind === 'number') out[field.key] = typeof value === 'number' ? value : 0;
    else out[field.key] = typeof value === 'string' ? value : '';
  }
  return out;
}
