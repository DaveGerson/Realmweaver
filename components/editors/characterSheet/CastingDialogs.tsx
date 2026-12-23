/**
 * The add and edit dialogs of a casting line and of a spell slot line (review batch B2): which
 * line, and what Save does to the draft build (`utils/build5e/editSheet`). They are the same
 * `LineDialog` the list tabs use, with the fields of `CASTING_FORM` and `SLOT_FORM`. `id` names the
 * line to edit; without it the dialog adds one. The edit is one function of the draft, applied
 * through `onEdit`, so it lands on the newest draft even if another edit is still waiting to commit.
 */
import React from 'react';
import type { Ability, MechanicalBuild } from '../../../types/MechanicalBuild';
import { addCasting, addSlot, editCasting, editSlot } from '../../../utils/build5e/editSheet';
import { LineDialog } from './LineDialog';
import { CASTING_FORM, SLOT_FORM, valuesOf, type FormValues } from './lineForms';
import { ordinal } from './sheetParts';
import type { EditBuild } from './useBuildDraft';

interface DialogProps {
  /** The line to edit; absent: add a new one. */
  id?: string;
  build: MechanicalBuild;
  onEdit: EditBuild;
  onClose: () => void;
}

export const CastingDialog: React.FC<DialogProps> = ({ id, build, onEdit, onClose }) => {
  const line = id === undefined ? undefined : build.casting.find((candidate) => candidate.id === id);
  if (id !== undefined && !line) return null;
  const apply = (values: FormValues) => {
    const fields = { className: String(values.className), ability: values.ability as Ability };
    onEdit((b) => (id === undefined ? addCasting(b, fields) : editCasting(b, id, fields)));
    onClose();
  };
  return (
    <LineDialog
      title={line ? `Edit ${line.className}` : `Add ${CASTING_FORM.noun}`}
      submitLabel={line ? 'Save' : 'Add'}
      fields={CASTING_FORM.fields}
      initial={line ? valuesOf(CASTING_FORM, line) : CASTING_FORM.blank(build)}
      onSubmit={apply}
      onClose={onClose}
    />
  );
};

/** What a slot line is called: "1st level" for ordinary slots, the same under "pact slots" for pact magic. */
export const slotName = (slot: { level: number }): string => `${ordinal(slot.level)} level`;

export const SlotDialog: React.FC<DialogProps> = ({ id, build, onEdit, onClose }) => {
  const line = id === undefined ? undefined : build.slots.find((candidate) => candidate.id === id);
  if (id !== undefined && !line) return null;
  const apply = (values: FormValues) => {
    const fields = { level: Number(values.level), max: Number(values.max), pact: values.pact === true };
    onEdit((b) => (id === undefined ? addSlot(b, fields) : editSlot(b, id, fields)));
    onClose();
  };
  return (
    <LineDialog
      title={line ? `Edit ${line.pact ? 'pact slots' : SLOT_FORM.noun} ${slotName(line)}` : `Add ${SLOT_FORM.noun}`}
      submitLabel={line ? 'Save' : 'Add'}
      fields={SLOT_FORM.fields}
      initial={line ? valuesOf(SLOT_FORM, line) : SLOT_FORM.blank(build)}
      onSubmit={apply}
      onClose={onClose}
    />
  );
};
