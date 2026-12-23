import React from 'react';
import { twMerge } from 'tailwind-merge';
import { quietChipClasses } from '@/components/common/fieldStyles';
import type { RosterIds } from '@/utils/sessionRoster';

/** The heading of the same people in the "Add someone" picker. */
export const AS_WRITTEN = 'Also in this scene as written';

/** How many names stand on the Stage before the rest fold into "and 6 more". */
const NAMES_SHOWN = 5;

/**
 * The first press of a double tap only: a pressed name leaves, and the next one slides under the finger. A press on
 * another name counts from one again, and the keyboard's is 0.
 */
const oncePerTap = (act: () => void) => (event: React.MouseEvent) => {
  if (event.detail <= 1) act();
};

const CHIP = twMerge(quietChipClasses, 'text-[13px] text-slate-300 pointer-coarse:min-h-11');

interface WrittenInSceneProps {
  label?: string;
  records: readonly { id: string; name: string }[];
  /** Whom or what the scene has and does not show, in its order. */
  leftOut: readonly string[] | undefined;
  /** While the picker is open: it lists the same ones. */
  hidden: boolean;
  /** Whoever is on stage already: the scene leaves them out, and the GM brought them on. */
  present?: ReadonlySet<string>;
  onAdd: (id: string) => void;
  /** Opens the picker, which has them all. */
  onMore?: () => void;
}

/**
 * Whoever the scene was written with and does not show, each a tap from the stage. Prep took them off tonight's list,
 * an older session never put them on it, or the party has not met them: the GM knows which.
 */
export const WrittenInScene: React.FC<WrittenInSceneProps> = ({
  label = AS_WRITTEN, records, leftOut, hidden, present, onAdd, onMore,
}) => {
  const waiting = (leftOut ?? []).flatMap(id => records.find(record => record.id === id && !present?.has(id)) ?? []);
  if (hidden || waiting.length === 0) return null;
  const shown = onMore && waiting.length > NAMES_SHOWN + 1 ? waiting.slice(0, NAMES_SHOWN) : waiting;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-slate-400">{label}:</span>
      {shown.map(({ id, name }) => (
        <button key={id} type="button" onClick={oncePerTap(() => onAdd(id))} className={twMerge(CHIP, 'font-serif')}>+ {name}</button>
      ))}
      {onMore && shown.length < waiting.length && (
        <button type="button" onClick={oncePerTap(onMore)} className={CHIP}>and {waiting.length - shown.length} more</button>
      )}
    </div>
  );
};

interface PlaceAsWrittenProps {
  places: WrittenInSceneProps['records'];
  leftOut: RosterIds | undefined;
  hidden: boolean;
  /** Where the party is, linked or only named. */
  here: string | undefined;
  onChoose: (locationId: string) => void;
}

/** The place the scene was written at, when tonight's list leaves it out and the party is nowhere yet. */
export const PlaceAsWritten: React.FC<PlaceAsWrittenProps> = ({ places, leftOut, hidden, here, onChoose }) => (
  <WrittenInScene
    label="This scene is written at" records={places} leftOut={leftOut?.locationIds}
    hidden={hidden || Boolean(here?.trim())} onAdd={onChoose}
  />
);
