/**
 * useRows: a list on a record (its ties, the ways on from a place, what has happened) whose
 * rows are each a line of the page.
 *
 * How to use it. Hand it the list as the draft holds it and how to save it, then spread
 * `line(row, isBlank)` onto each row's `RecordLine`:
 *
 *   const rows = useRows(draft.form.connections ?? [], (next) => draft.write('connections', next),
 *     (next) => draft.writeNow({ connections: next }), draft.flush, draft.form.id);
 *   …
 *   <div ref={rows.boxRef}>
 *     {list.map((row) => <RecordLine key={row.id} {...rows.line(row, (r) => !r.description)} field={…} />)}
 *     <TextButton data-row-add onClick={() => rows.add({ id: newId(), … })}>Add a way on</TextButton>
 *   </div>
 *
 * What it does. A row being typed in is saved like any typed text (`change`). A new row opens
 * at once; a row closed with nothing in it is not kept. Removing a row puts the reader on the
 * list's "add" control (the element marked `data-row-add`), never on the bare page. When a row
 * closes changed, `putBack` lets the reader put back what that row held before (or take a new
 * row away again); emptying an existing row offers it back in the page's foot.
 */
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { sameValue, usePutBackScope } from './RecordPutBack';

interface RowLine {
  defaultOpen: boolean;
  /** The record the row belongs to: two records can share a row's id, and a row is no change across them. */
  resetOn: unknown;
  onOpenChange: (open: boolean) => void;
  putBack: () => (() => void) | undefined;
  onFieldBlur: () => void;
}

export interface Rows<R extends { id: string }> {
  /** Put this on the element that holds the rows and their "add" control. */
  boxRef: React.RefObject<HTMLDivElement | null>;
  /** A row being typed in. Given a function, it is handed the row as it is now. */
  change: (id: string, changes: Partial<R> | ((row: R) => Partial<R>)) => void;
  /** A new row, which opens at once. */
  add: (row: R) => void;
  /**
   * A new row that took a while to come (an upload). It opens like any other while the reader is still at the list's
   * "add" control, or nowhere. A reader who has gone on to another line keeps it, and its way back: the row lands closed.
   */
  addLate: (row: R) => void;
  /** Take a row away. Answers how to put it back. */
  remove: (id: string) => () => void;
  /** The `RecordLine` props that make a row behave as above. `isBlank` says when a row holds nothing. */
  line: (row: R, isBlank: (row: R) => boolean) => RowLine;
}

export function useRows<R extends { id: string }>(
  rows: readonly R[],
  write: (next: R[]) => void,
  writeNow: (next: R[]) => void,
  flush: () => void,
  /** The record the list belongs to (`draft.form.id`): handed to each row's `RecordLine` as its `resetOn`. */
  resetOn?: unknown,
  /** What of a row is changed elsewhere than in its line, so the line's way back leaves it as it is now. */
  elsewhere: (row: R) => Partial<R> = () => ({}),
): Rows<R> {
  /** The row the reader has just added: it starts open. */
  const [added, setAdded] = useState<string | null>(null);
  /** The list as it was when a row opened: what "Put it back" restores the row from. */
  const before = useRef<R[] | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const scope = usePutBackScope();
  const listKey = useId();
  // The newest list and savers, for a way back pressed later, after other rows have changed.
  const latest = useRef({ rows, write, writeNow });
  useLayoutEffect(() => {
    latest.current = { rows, write, writeNow };
  });

  /** Put `old` back in the newest list: in its place, or where it stood when it is gone. */
  const restoreRow = (id: string, old: R | undefined, index: number) => () => {
    const now = latest.current.rows;
    if (!old) {
      // The row was new: putting it back takes it away, and the reader lands on the list's "add".
      latest.current.writeNow(now.filter((row) => row.id !== id));
      focusAdd();
    } else if (now.some((row) => row.id === id)) {
      latest.current.writeNow(now.map((row) => (row.id === id ? { ...old, ...elsewhere(row) } : row)));
    }
    else latest.current.writeNow([...now.slice(0, index), old, ...now.slice(index)]);
  };

  const without = (id: string) => rows.filter((row) => row.id !== id);
  /** A row went away under the reader: they land on the list's "add" (or its prompt), not the bare page. */
  const focusAdd = () => {
    // The "add" first, wherever it stands; only a list with none (an empty one: its prompt) falls back.
    const go = () =>
      (boxRef.current?.querySelector<HTMLElement>('[data-row-add]') ?? boxRef.current?.querySelector<HTMLElement>('[data-record-line] button'))?.focus();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
    else go();
  };

  const add = (row: R) => {
    before.current = [...rows];
    setAdded(row.id);
    write([...rows, row]);
  };

  const handleClosedRow = (row: R, isBlank: (candidate: R) => boolean) => {
    setAdded(null);
    if (!isBlank(row)) {
      flush();
      return;
    }
    writeNow(without(row.id));
    focusAdd();
    // A row that held words and was emptied: its line is gone, so the foot offers it back.
    const index = before.current?.findIndex((was) => was.id === row.id) ?? -1;
    const old = index >= 0 ? before.current?.[index] : undefined;
    if (old && !isBlank(old) && scope) {
      scope.make({ key: `${listKey}:${row.id}`, label: 'the line you emptied', restore: restoreRow(row.id, old, index), inFoot: true });
    }
  };

  return {
    boxRef,
    change: (id, changes) => {
      const changed = (row: R) => ({ ...row, ...(typeof changes === 'function' ? changes(row) : changes) });
      latest.current.write(latest.current.rows.map((row) => (row.id === id ? changed(row) : row)));
    },
    add,
    addLate: (row) => {
      const at = document.activeElement;
      const waiting = !at || at === document.body || (at.closest('[data-row-add]') && boxRef.current?.contains(at));
      if (waiting) add(row);
      else write([...rows, row]);
    },
    remove: (id) => {
      const index = rows.findIndex((row) => row.id === id);
      writeNow(without(id));
      focusAdd();
      return restoreRow(id, rows[index], index);
    },
    line: (row, isBlank) => ({
      defaultOpen: row.id === added,
      resetOn,
      onOpenChange: (open) => {
        if (open) {
          before.current = [...rows];
          return;
        }
        handleClosedRow(row, isBlank);
      },
      putBack: () => {
        const was = before.current;
        if (!was) return undefined;
        const index = was.findIndex((item) => item.id === row.id);
        const old = index >= 0 ? was[index] : undefined;
        if (old && sameValue({ ...old, ...elsewhere(row) }, row)) return undefined;
        return restoreRow(row.id, old, index);
      },
      onFieldBlur: flush,
    }),
  };
}
