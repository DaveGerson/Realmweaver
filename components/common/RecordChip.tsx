/** One record chosen from a `RecordPicker`, as a chip: its name, which can open its quick card, and the way to take it out. */
import { twMerge } from 'tailwind-merge';
import { EntityLink } from '@/components/common/EntityLink';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { Icons } from '@/components/common/Icons';

/** What the list can offer. A zone is a part of a place, with no quick card of its own. */
export type PickableType = QuickCardEntityType | 'zone';

/** A record the list can offer. */
export interface PickableRecord {
  type: PickableType;
  id: string;
  name: string;
  /** Other names it is found by. */
  aliases?: string[];
}

/** Goes to a record. */
export type Navigate = (entityType: QuickCardEntityType, entityId: string) => void;

/** The laptop form's focus ring. */
export const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';

/** Chip tints, per ENTITY_TYPE_CONFIG accent (static map). */
const CHIP_CLASSES: Partial<Record<PickableType, string>> = {
  npc: 'border-amber-400/25 bg-amber-400/10 text-amber-200',
  'player-character': 'border-teal-400/25 bg-teal-400/10 text-teal-200',
  location: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200',
  faction: 'border-violet-400/25 bg-violet-400/10 text-violet-200',
  plot: 'border-yellow-400/25 bg-yellow-400/10 text-yellow-200',
  item: 'border-sky-400/25 bg-sky-400/10 text-sky-200',
  article: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200',
  secret: 'border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-200',
};
const CHIP_FALLBACK = 'border-white/[0.08] bg-white/[0.05] text-slate-300';

/** What a record is called where it is chosen. */
export const nameShown = ({ name }: PickableRecord) => name || 'Unnamed record';

interface RecordChipProps<R extends PickableRecord> {
  record: R;
  onRemove?: (record: R) => void;
  /** Given, the name opens the record's quick card. */
  onNavigate?: Navigate;
}

/** One chosen record. */
export function RecordChip<R extends PickableRecord>({ record, onRemove, onNavigate }: RecordChipProps<R>) {
  const name = nameShown(record);
  return (
    <span
      className={twMerge(
        'inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pl-2 text-[11px] font-medium',
        onRemove ? 'pr-0.5' : 'pr-2',
        CHIP_CLASSES[record.type] ?? CHIP_FALLBACK,
      )}
    >
      {onNavigate && record.type !== 'zone' ? (
        <EntityLink
          entityType={record.type}
          entityId={record.id}
          label={name}
          onNavigate={onNavigate}
          className="max-w-[12rem] truncate text-inherit hover:text-inherit pointer-coarse:min-h-10"
        />
      ) : (
        <span className="max-w-[12rem] truncate">{name}</span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(record)}
          className={`inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full opacity-70 transition-opacity hover:bg-white/10 hover:opacity-100 pointer-coarse:h-10 pointer-coarse:w-10 ${FOCUS_RING}`}
          aria-label={`Remove ${name}`}
        >
          <Icons.X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
