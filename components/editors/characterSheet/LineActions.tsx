/**
 * The buttons of an editable list (plan S9b): "Add spell" above it, and at the end of each line
 * edit, which opens the line's dialog, and remove, which asks first. The line's buttons are icon
 * buttons named for the line, so a screen reader hears "Edit spell Fire Bolt" (the kind, because a
 * feature and a resource can share a name); `hint` tells apart two lines of one name (a spell
 * printed twice). `subject` is how the confirmation names the line when its name alone would not
 * read as a thing (`1st level` for a slot line); it defaults to the name. Below `md` each button
 * is at least 40px square (`PHONE_TARGET`).
 *
 * Removing a line takes the button the owner pressed out of the page, so focus is put somewhere
 * it can carry on from, never left to fall to the page: the same button of the next row of the
 * list (the one before it when it was the last), else the list's "Add" button (`AddLineButton`
 * marks itself `data-add-line="<noun>"`; `addNoun` says which one when it is not this line's noun,
 * as a pact slot's is "spell slots").
 */
import React, { useRef } from 'react';
import { flushSync } from 'react-dom';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { PHONE_TARGET } from './sheetParts';

/** The list elements a row is a direct child of: a table body, a `ul` or `ol`, the sheet's `dl`. */
const LIST_TAGS = new Set(['TBODY', 'UL', 'OL', 'DL']);

/** The Remove button of the row after this button's row in its list (else the row before it), or null when it is alone. */
function neighbourRemove(button: HTMLElement): HTMLElement | null {
  let row: HTMLElement | null = button;
  while (row && !(row.parentElement && LIST_TAGS.has(row.parentElement.tagName))) row = row.parentElement;
  if (!row) return null;
  for (const near of [row.nextElementSibling, row.previousElementSibling]) {
    const found = near?.querySelector<HTMLElement>('button[aria-label^="Remove "]');
    if (found) return found;
  }
  return null;
}

export const LineActions: React.FC<{
  /** What the line is called in the confirmation: "attack", "spell". */
  noun: string;
  name: string;
  hint?: string;
  subject?: string;
  /** The noun of the list's "Add" button when it is not `noun`. */
  addNoun?: string;
  onEdit: () => void;
  onRemove: () => void;
}> = ({ noun, name, hint, subject, addNoun = noun, onEdit, onRemove }) => {
  const { confirm } = useConfirmDialog();
  const removeButton = useRef<HTMLButtonElement>(null);
  const label = `${noun} ${name}${hint ? ` (${hint})` : ''}`;

  const askRemove = async () => {
    const yes = await confirm(
      `Remove ${noun}`,
      `Remove ${subject ?? name} from this character's sheet? The line is deleted. It is not kept anywhere else.`,
      { variant: 'danger', confirmLabel: 'Remove' },
    );
    if (!yes) return;
    // Found before the line goes, while its row is still in the page; the row is gone the moment
    // the removal has rendered, and that is when focus must already have somewhere to land.
    const next = removeButton.current ? neighbourRemove(removeButton.current) : null;
    flushSync(onRemove);
    (next?.isConnected ? next : document.querySelector<HTMLElement>(`[data-add-line="${addNoun}"]`))?.focus();
  };

  return (
    <span className="inline-flex flex-shrink-0 items-center gap-0.5">
      <Button variant="icon" aria-label={`Edit ${label}`} title={`Edit ${label}`} className={PHONE_TARGET} onClick={onEdit}>
        <Icons.Edit className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button ref={removeButton} variant="icon" aria-label={`Remove ${label}`} title={`Remove ${label}`} className={PHONE_TARGET} onClick={askRemove}>
        <Icons.Trash className="h-4 w-4" aria-hidden="true" />
      </Button>
    </span>
  );
};

/** The button above a list that opens the dialog for a new line; `noun` is the one its lines' `LineActions` name (where focus goes after the last is removed). */
export const AddLineButton: React.FC<{ label: string; noun: string; onClick: () => void }> = ({ label, noun, onClick }) => (
  <Button variant="secondary" size="sm" className={PHONE_TARGET} data-add-line={noun} onClick={onClick}>
    <Icons.Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
    {label}
  </Button>
);
