/**
 * Choosing records by name. `RecordPickerField` is the whole control: a heading, the button that opens the list, and
 * the chosen records as chips. Use it wherever a GM ties records to something; the caller keeps what is chosen.
 *
 *   <RecordPickerField heading="Who and what this is about" action="Add a tie" records={offered}
 *     isChosen={record => ids.includes(record.id)} onToggle={record => toggle(record.id)} empty="Nobody yet." />
 *
 * The list stays open while the GM ticks one record after another; Done, Escape or a press elsewhere closes it.
 * `RecordPicker` is that list alone, for a button that is not beside its chips. Its parent is the box it hangs from.
 *
 * On the illustrated page give `look="page"`: the page's own colours, and the list takes a row of its own under the
 * heading, since nothing lies over that page. The chips are the laptop form's, so there `showChosen` says what is chosen.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { Button } from '@/components/common/Button';
import { fieldLabelClasses } from '@/components/common/fieldStyles';
import { Icons } from '@/components/common/Icons';
import { ruledInputClasses, TextButton } from '@/components/common/page';
import {
  FOCUS_RING, RecordChip, nameShown, type Navigate, type PickableRecord, type PickableType,
} from '@/components/common/RecordChip';
import { inputBaseClasses } from '@/components/common/Textarea';
import { getEntityTypeConfig } from '@/utils/entityUtils';
import { answersTo } from '@/utils/recordLabels';

export type { PickableRecord };

/** The laptop's form, or the illustrated page. */
type PickerLook = 'form' | 'page';

/** The order of the groups. A kind not named here follows them. */
const GROUP_ORDER: PickableType[] = ['npc', 'player-character', 'location', 'zone', 'faction', 'plot', 'item', 'article', 'secret'];

/** Group-heading tints, same accents (static map). */
const HEADING_CLASSES: Partial<Record<PickableType, string>> = {
  npc: 'text-amber-300',
  'player-character': 'text-teal-300',
  location: 'text-emerald-300',
  faction: 'text-violet-300',
  plot: 'text-yellow-300',
  item: 'text-sky-300',
  article: 'text-cyan-300',
  secret: 'text-fuchsia-300',
};

/** A lead is a secret in the model, and a lead on the page. A zone is always one of the place on the page. */
const OWN_HEADINGS: Partial<Record<PickableType, string>> = { secret: 'Leads', zone: 'Zones here' };
const headingOf = (kind: PickableType) => OWN_HEADINGS[kind] ?? getEntityTypeConfig(kind)?.label ?? kind;

const recordKey = ({ type, id }: PickableRecord) => `${type}/${id}`;

/**
 * Where a list hangs: under its row, from the row's right end, where the button is, and never wider than the row, so
 * it opens inward and cannot scroll the page sideways.
 */
export const PICKER_POSITION = 'absolute right-0 top-full z-50 mt-1 w-64 max-w-full';

/** What the list is drawn with, in each look (static map). */
const LIST = {
  form: {
    box: `${PICKER_POSITION} rounded-xl border border-white/10 bg-slate-900 shadow-float`,
    none: 'p-3 text-xs text-slate-300',
    top: 'border-b border-white/[0.06] p-2',
    search: `${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`,
    line: 'px-2 py-2 text-xs italic text-slate-400',
    row: `md:min-h-8 pointer-coarse:min-h-10 ${FOCUS_RING}`,
    chosen: 'bg-amber-400/[0.08] text-amber-100 hover:bg-amber-400/[0.12]',
    free: 'text-slate-300 hover:bg-white/[0.05] hover:text-slate-100',
    tick: 'text-amber-300',
    foot: 'border-t border-white/[0.06] p-1.5',
  },
  page: {
    box: 'w-full basis-full rounded-lg border border-rw-rule',
    none: 'p-3 rw-label',
    top: 'px-3 pt-1',
    search: `${ruledInputClasses} h-11 text-[1rem]`,
    line: 'px-2 py-2 rw-label',
    row: 'pointer-coarse:min-h-11 text-rw-ink underline-offset-4 hover:underline',
    chosen: 'font-semibold',
    free: '',
    tick: 'text-rw-ink',
    foot: 'border-t border-rw-rule px-3',
  },
};

/** The one press at the list's foot. */
const CloseList: React.FC<{ look: PickerLook; autoFocus?: boolean; onPress: () => void; children: string }> = ({
  look, onPress, ...button
}) => (look === 'page'
  ? <TextButton underline onClick={onPress} {...button} />
  : <Button variant="ghost" size="sm" onClick={onPress} {...button} />);

/** The records that answer the words typed, by kind, each kind A to Z. */
function groupsFor<R extends PickableRecord>(records: readonly R[], search: string) {
  const typed = search.trim().toLowerCase();
  const byKind = new Map<string, R[]>();
  for (const record of records) {
    if (!answersTo(record, typed) && !record.type.includes(typed)) continue;
    byKind.set(record.type, [...(byKind.get(record.type) ?? []), record]);
  }
  return [...new Set<string>([...GROUP_ORDER, ...byKind.keys()])]
    .filter(kind => byKind.has(kind))
    .map(kind => ({
      kind: kind as PickableType,
      found: byKind.get(kind)!.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

function PickerRow({ name, chosen, look, onPress }: { name: string; chosen: boolean; look: PickerLook; onPress: () => void }) {
  const classes = LIST[look];
  return (
    <button
      type="button"
      onClick={onPress}
      aria-pressed={chosen}
      className={twMerge(
        'flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm transition-colors',
        classes.row,
        chosen ? classes.chosen : classes.free,
      )}
    >
      {chosen
        ? <Icons.Check className={`h-3.5 w-3.5 flex-shrink-0 ${classes.tick}`} aria-hidden="true" />
        : <span className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />}
      <span className="truncate">{name}</span>
    </button>
  );
}

interface RecordPickerProps<R extends PickableRecord> {
  records: readonly R[];
  isChosen: (record: R) => boolean;
  onToggle: (record: R) => void;
  /**
   * Called when the list should close. `restoreFocus` is true for the keyboard (Escape, Done) and false for a press
   * elsewhere, which must not have the focus taken from under it.
   */
  onClose: (restoreFocus: boolean) => void;
  /** The button that opened the list, whose own press is not a press elsewhere. */
  triggerRef: React.RefObject<HTMLElement | null>;
  placeholder?: string;
  /** Said when there is no record to offer. */
  nothing?: string;
  look?: PickerLook;
}

/** The searchable list of records, grouped by kind. */
export function RecordPicker<R extends PickableRecord>({
  records, isChosen, onToggle, onClose, triggerRef, placeholder = 'Search entities...',
  nothing = 'Nothing to choose yet. Make a person, a place, a faction or an item first.', look = 'form',
}: RecordPickerProps<R>) {
  const classes = LIST[look];
  const [search, setSearch] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(true);
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      onClose(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [onClose, triggerRef]);

  const groups = useMemo(() => groupsFor(records, search), [records, search]);

  if (records.length === 0) {
    return (
      <div ref={popoverRef} className={`${classes.box} space-y-2 ${classes.none}`}>
        <p>{nothing}</p>
        <CloseList look={look} autoFocus onPress={() => onClose(true)}>Close</CloseList>
      </div>
    );
  }

  return (
    <div ref={popoverRef} className={`${classes.box} flex max-h-72 flex-col overflow-hidden`}>
      <div className={`flex-shrink-0 ${classes.top}`}>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder.replace(/\W+$/, '')}
          className={classes.search}
          autoFocus
        />
      </div>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-1">
        {groups.length === 0 && <p className={classes.line}>No results.</p>}
        {groups.map(({ kind, found }) => (
          <div key={kind} className="mb-1">
            <p className={look === 'page' ? 'px-2 pt-2 rw-label' : twMerge('px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]', HEADING_CLASSES[kind] ?? 'text-slate-400')}>
              {headingOf(kind)}
            </p>
            {found.map(record => (
              <PickerRow key={recordKey(record)} name={nameShown(record)} chosen={isChosen(record)} look={look} onPress={() => onToggle(record)} />
            ))}
          </div>
        ))}
      </div>

      <div className={`flex flex-shrink-0 justify-end ${classes.foot}`}>
        <CloseList look={look} onPress={() => onClose(true)}>Done</CloseList>
      </div>
    </div>
  );
}

interface RecordPickerFieldProps<R extends PickableRecord> {
  heading: string;
  /** The words on the button that opens the list. */
  action: string;
  records: readonly R[];
  isChosen: (record: R) => boolean;
  onToggle: (record: R) => void;
  onNavigate?: Navigate;
  placeholder?: string;
  /** Said while nothing is chosen. */
  empty?: string;
  nothing?: string;
  /** One record is chosen, not several: choosing it closes the list. */
  one?: boolean;
  /** The list starts open, for a thing just made that is waiting to be tied. */
  startOpen?: boolean;
  /** Given, stands in place of the chips and `empty`. It is handed the way to take one out, which keeps the focus. */
  showChosen?: (remove: (record: R) => void) => React.ReactNode;
  look?: PickerLook;
}

/** The button that opens the list, and closes it. */
const ListToggle: React.FC<{
  look: PickerLook; ref: React.Ref<HTMLButtonElement>; open: boolean; onPress: () => void; children: string;
}> = ({ look, ref, open, onPress, children }) => (look === 'page' ? (
  <TextButton ref={ref} underline aria-expanded={open} onClick={onPress}>{children}</TextButton>
) : (
  <button
    type="button"
    ref={ref}
    onClick={onPress}
    aria-expanded={open}
    className={`inline-flex min-h-10 flex-shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-amber-300 transition-colors hover:bg-white/[0.05] hover:text-amber-200 md:min-h-7 pointer-coarse:min-h-10 ${FOCUS_RING}`}
  >
    <Icons.Link className="h-3.5 w-3.5" aria-hidden="true" />
    {children}
  </button>
));

/** The heading, the button that opens the list, and what is chosen so far. */
export function RecordPickerField<R extends PickableRecord>({
  heading, action, records, isChosen, onToggle, onNavigate, placeholder, empty, nothing, one, startOpen = false, showChosen,
  look = 'form',
}: RecordPickerFieldProps<R>) {
  const [open, setOpen] = useState(startOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);
  // The button that was pressed goes with its chip, so the focus moves to the one that brings it back.
  const remove = (record: R) => {
    onToggle(record);
    triggerRef.current?.focus();
  };
  const toggle = (record: R) => {
    onToggle(record);
    if (one) close(true);
  };
  const chosen = records.filter(isChosen);

  return (
    <div>
      {/* The row is the list's positioning box. Escape closes the list first, then the dialog round it. */}
      <div
        className={`relative flex items-center justify-between gap-2 ${look === 'page' ? 'flex-wrap' : 'mb-1.5'}`}
        onKeyDown={event => {
          if (event.key !== 'Escape' || !open) return;
          event.preventDefault();
          event.stopPropagation();
          close(true);
        }}
      >
        <p className={look === 'page' ? 'rw-label' : fieldLabelClasses}>{heading}</p>
        <ListToggle look={look} ref={triggerRef} open={open} onPress={() => setOpen(prev => !prev)}>{action}</ListToggle>
        {open && (
          <RecordPicker
            records={records} isChosen={isChosen} onToggle={toggle} onClose={close} triggerRef={triggerRef}
            placeholder={placeholder} nothing={nothing} look={look}
          />
        )}
      </div>

      {showChosen?.(remove)}
      {!showChosen && chosen.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chosen.map(record => <RecordChip key={recordKey(record)} record={record} onRemove={remove} onNavigate={onNavigate} />)}
        </div>
      )}
      {!showChosen && chosen.length === 0 && empty && <p className="text-xs italic text-slate-400">{empty}</p>}
    </div>
  );
}
