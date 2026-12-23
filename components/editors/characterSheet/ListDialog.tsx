/**
 * The add and edit dialog of one list line (plan S9b): which line, which list, and what Save does
 * to the draft build. `open.id` names the line to edit; without it the dialog adds one, starting
 * from the list's blank values (and `open.preset`, such as the group a feature was added from).
 * The edit is one function of the draft (`utils/build5e/editLists`), applied through `onEdit`, so
 * it lands on the newest draft even if another edit is still waiting to commit.
 */
import React from 'react';
import type { MechanicalBuild, NamedLine } from '../../../types/MechanicalBuild';
import {
  addLine,
  addSingle,
  editLine,
  editSingle,
  type LineFields,
  type LineList,
  type SingleList,
} from '../../../utils/build5e/editLists';
import { LineDialog } from './LineDialog';
import { LIST_FORMS, valuesOf, type FormKind, type FormValues } from './lineForms';
import type { EditBuild } from './useBuildDraft';

export interface OpenLine {
  list: FormKind;
  /** The line to edit; absent: add a new one. */
  id?: string;
  preset?: FormValues;
}

const isSingle = (list: FormKind): list is SingleList => list === 'species' || list === 'background';

/** The line `open` names in the build, or undefined. */
function lineOf(build: MechanicalBuild, open: OpenLine): NamedLine | undefined {
  if (isSingle(open.list)) return build[open.list] ?? undefined;
  return (build[open.list] as readonly NamedLine[]).find((line) => line.id === open.id);
}

export const ListDialog: React.FC<{
  open: OpenLine;
  build: MechanicalBuild;
  onEdit: EditBuild;
  onClose: () => void;
}> = ({ open, build, onEdit, onClose }) => {
  const form = LIST_FORMS[open.list];
  const editing = open.id !== undefined || (isSingle(open.list) && build[open.list] != null);
  const line = editing ? lineOf(build, open) : undefined;
  if (editing && !line) return null;

  const apply = (values: FormValues) => {
    const fields = values as unknown as LineFields<NamedLine>;
    if (isSingle(open.list)) {
      const which = open.list;
      onEdit((b) => (editing ? editSingle(b, which, fields) : addSingle(b, which, fields)));
    } else {
      const list = open.list as LineList;
      const id = open.id;
      // The fields are the list's own; the dialog's field table is the one place that says which.
      onEdit((b) => (id === undefined ? addLine(b, list, fields as never) : editLine(b, list, id, fields as never)));
    }
    onClose();
  };

  return (
    <LineDialog
      title={line ? `Edit ${line.name}` : `Add ${form.noun}`}
      submitLabel={line ? 'Save' : 'Add'}
      fields={form.fields}
      initial={line ? valuesOf(form, line) : { ...form.blank(build), ...open.preset }}
      onSubmit={apply}
      onClose={onClose}
    />
  );
};
