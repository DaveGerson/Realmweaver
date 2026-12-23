/**
 * One of a place's pictures with its pins: which place, person, faction, item or zone lies where on it.
 *
 * Read, the picture has a numbered mark at each pin, and a list with the same numbers says all that the marks do: what
 * each is called, what it marks (a press opens it) and where it lies. "Edit pins" puts the same picture and list in a
 * panel where a press on the picture adds a pin there. A pin moves by dragging it, by the arrow keys, or by the two
 * boxes in its row, so nobody has to see the picture or drag on it.
 *
 * Every pin is the GM's alone. Each part takes the look of the page it stands on: the laptop's form, or the paper and
 * ink of the page a phone or tablet shows.
 */
import React, { useId, useMemo, useRef, useState } from 'react';
import type { Location, PicturePin, PlacePicture } from '@/types/index';
import { Button } from '@/components/common/Button';
import { GmOnlyChip } from '@/components/common/GmOnlyChip';
import { Icons } from '@/components/common/Icons';
import { PanelButton, type PanelLook as Look } from '@/components/common/PanelButton';
import { PictureUpload } from '@/components/common/PictureUpload';
import { RecordPickerField, type PickableRecord } from '@/components/common/RecordPicker';
import { inputBaseClasses } from '@/components/common/Textarea';
import { fieldLabelClasses } from '@/components/common/fieldStyles';
import { TextButton } from '@/components/common/page';
import { askForZone } from '@/hooks/useAskedZone';
import { sceneLinkRecords, type SceneLinkRoster } from '@/services/linking/sceneLinks';
import { newId } from '@/utils/newId';
import { PINNED_RECORDS, pinName, pinSpot, pinWhere } from '@/utils/pins';
import { placeZones } from '@/utils/placeZones';
import { useRecordPicture } from '@/components/common/useRecordPicture';
import { RecordLink, type Navigate } from '../record/RecordLink';
import { INLINE_ACTION, SMALL_FIELD } from '../record/recordStyles';
import { ClassicRecordLink } from './ClassicRecordLink';

type PinnedRecord = PickableRecord & { type: NonNullable<PicturePin['target']>['type'] };
type Spot = Pick<PicturePin, 'x' | 'y'>;

/** A pin with what the GM reads of it. */
interface ShownPin {
  pin: PicturePin;
  number: number;
  name: string;
  /** What it marks, while that is there. */
  marks?: PinnedRecord;
  /** It marks something this campaign no longer has. */
  gone: boolean;
}

const UNNAMED = 'Unnamed pin';
const MISSING = "This picture is missing or can't be read. Press “Change the picture” to add it again.";
const MIDDLE: Spot = { x: 50, y: 50 };

/** What a pin on this place's pictures can mark: no player character, since a world, which has none, can take the place up. */
export function usePinnable({ zones }: Location, roster: SceneLinkRoster | undefined): PinnedRecord[] {
  const records = useMemo(() => (roster ? sceneLinkRecords(roster) : []).flatMap(({ type, ...record }) => {
    const kind = PINNED_RECORDS.find((known) => known === type);
    return kind ? [{ ...record, type: kind }] : [];
  }), [roster]);
  return useMemo(
    () => [...placeZones({ zones }).map(({ id, label }) => ({ type: 'zone' as const, id, name: label })), ...records],
    [zones, records],
  );
}

function shownPins(pins: readonly PicturePin[], pinnable: readonly PinnedRecord[]): ShownPin[] {
  const recordOf = ({ type, id }: NonNullable<PicturePin['target']>) =>
    pinnable.find((record) => record.type === type && record.id === id);
  return pins.map((pin, index) => {
    const marks = pin.target && recordOf(pin.target);
    const name = pinName(pin, (target) => recordOf(target)?.name) ?? (pin.label || UNNAMED);
    return { pin, number: index + 1, name, marks, gone: Boolean(pin.target) && !marks };
  });
}

/** A mark's own ground and rim, so that it reads on any picture. The chosen one is the other way round. */
const MARKS = {
  page: { plain: 'border-rw-paper bg-rw-ink text-rw-paper', chosen: 'border-rw-ink bg-rw-paper text-rw-ink' },
  form: { plain: 'border-amber-100 bg-slate-950 text-amber-100', chosen: 'border-amber-100 bg-amber-300 text-slate-950' },
};

/** The number on the picture and in the list: the same on both, so one finds the other. */
const Mark: React.FC<{ number: number; chosen?: boolean; look: Look }> = ({ number, chosen, look }) => (
  <span
    aria-hidden="true"
    className={`grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold not-italic shadow-md ${MARKS[look][chosen ? 'chosen' : 'plain']}`}
  >
    {number}
  </span>
);

/** Whole, and no larger than it is: the box round it is the picture's own, which is what a pin's percentages are of. */
const PICTURE_BOX = 'relative mx-auto w-fit max-w-full';
const PICTURE = 'block h-auto max-h-[70vh] max-w-full';
const PICTURE_FRAMES = { page: 'border-rw-rule bg-rw-plate', form: 'border-white/10 bg-slate-950' };
const placedAt = ({ x, y }: Spot): React.CSSProperties => ({ left: `${x}%`, top: `${y}%` });

/** The words and lines of the panel the pins are changed in (static map). */
const PANEL_WORDS = {
  page: {
    heading: 'rw-body font-semibold',
    label: 'rw-label',
    hint: 'rw-label',
    waiting: 'rw-label',
    line: 'rw-body',
    press: 'rw-body underline-offset-4 hover:underline',
    field: SMALL_FIELD,
    row: 'border-rw-rule',
    rule: 'border-rw-rule',
    tick: 'accent-rw-rubric',
    ring: '', // the page draws its own
  },
  form: {
    heading: 'text-sm font-semibold text-slate-100',
    label: fieldLabelClasses,
    hint: 'text-xs text-slate-400',
    waiting: 'text-sm text-amber-200',
    line: 'text-sm text-slate-200',
    press: 'text-sm text-slate-200 hover:bg-white/[0.04]',
    field: `${inputBaseClasses} w-full px-3 py-2 text-sm`,
    row: 'border-white/[0.07] bg-white/[0.02]',
    rule: 'border-white/[0.07]',
    tick: 'accent-amber-400',
    ring: 'focus-visible:outline-2 focus-visible:outline-amber-300',
  },
};

/** The picture as it reads: a press opens it full size. */
const ReadPicture: React.FC<{ url: string; name: string; onError: () => void; shown: ShownPin[]; look: Look }> = ({
  url, name, onError, shown, look,
}) => (
  <a
    href={url}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={`Open full size: ${name}`}
    // With pins there is room round the picture for a mark on its very edge, as there is where they are changed.
    className={`block overflow-hidden rounded-xl border ${PICTURE_FRAMES[look]} ${shown.length > 0 ? 'p-3' : ''}`}
  >
    <span className={`block ${PICTURE_BOX}`}>
      <img src={url} alt={name} onError={onError} className={PICTURE} />
      {shown.map(({ pin, number }) => (
        <span key={pin.id} style={placedAt(pin)} className="pointer-events-none absolute -translate-1/2">
          <Mark number={number} look={look} />
        </span>
      ))}
    </span>
  </a>
);

/** What a pin marks, by name. A press opens its card, or a zone at the battlefield. */
const Marked: React.FC<{ marks: PinnedRecord; placeId: string; look: Look; onNavigate?: Navigate }> = ({
  marks: { type, id, name }, placeId, look, onNavigate,
}) => {
  const words = name || 'Unnamed record';
  if (type === 'zone') {
    const go = () => askForZone(placeId, id);
    return look === 'page'
      ? <TextButton size="inline" underline className={INLINE_ACTION} aria-label={`Show the zone ${words}`} onClick={go}>{words}</TextButton>
      : <Button type="button" variant="ghost" size="sm" aria-label={`Show the zone ${words}`} onClick={go}>{words}</Button>;
  }
  if (!onNavigate) return <>{words}</>;
  return look === 'page'
    ? <RecordLink type={type} id={id} onNavigate={onNavigate}>{words}</RecordLink>
    : <ClassicRecordLink type={type} id={id} onNavigate={onNavigate}>{words}</ClassicRecordLink>;
};

const LIST_WORDS = { page: { line: 'rw-body', more: 'rw-label' }, form: { line: 'text-sm text-slate-200', more: 'text-xs text-slate-400' } };

/** All that the marks on the picture say, in words. */
const PinList: React.FC<{ shown: ShownPin[]; placeId: string; look: Look; name: string; onNavigate?: Navigate }> = ({
  shown, placeId, look, name, onNavigate,
}) => (
  <ol aria-label={`Pins on ${name}`} className="flex flex-col gap-1.5">
    {shown.map(({ pin, number, marks, gone }) => (
      <li key={pin.id} value={number} className={`flex items-start gap-2 ${LIST_WORDS[look].line}`}>
        <Mark number={number} look={look} />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {pin.label || (!marks && UNNAMED)}
          {pin.label && marks && ': '}
          {marks && <Marked marks={marks} placeId={placeId} look={look} onNavigate={onNavigate} />}{' '}
          <span className={LIST_WORDS[look].more}>
            ({[
              pinWhere(pin),
              gone && 'what it marked is gone',
              pin.playersMaySee && 'players may see it',
              pin.playerLabel && `players read “${pin.playerLabel}”`,
            ].filter(Boolean).join('; ')})
          </span>
        </span>
      </li>
    ))}
  </ol>
);

/** How far a pointer moves before a press on a pin is a drag. */
const DRAG_FROM = 4;

/** Dragging a pin: `held` is where it is meanwhile, and `onMove` hears once, where it was let go. */
function usePinDrag(boxRef: React.RefObject<HTMLElement | null>, onMove: (id: string, spot: Spot) => void) {
  const grip = useRef<{ from: { x: number; y: number }; pin: Spot; spot?: Spot } | null>(null);
  const [held, setHeld] = useState<(Spot & { id: string }) | null>(null);
  const end = () => {
    grip.current = null;
    setHeld(null);
  };
  const handlers = (pin: PicturePin) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      grip.current = { from: { x: event.clientX, y: event.clientY }, pin: { x: pin.x, y: pin.y } };
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const box = boxRef.current?.getBoundingClientRect();
      const now = grip.current;
      if (!now || !box?.width || !box.height) return;
      const [across, down] = [event.clientX - now.from.x, event.clientY - now.from.y];
      if (!now.spot && Math.hypot(across, down) < DRAG_FROM) return;
      now.spot = pinSpot(now.pin.x + (100 * across) / box.width, now.pin.y + (100 * down) / box.height);
      setHeld({ id: pin.id, ...now.spot });
    },
    onPointerUp: () => {
      const spot = grip.current?.spot;
      end();
      if (spot) onMove(pin.id, spot);
    },
    onPointerCancel: end,
  });
  return { held, handlers };
}

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

interface PinSurfaceProps {
  url: string;
  name: string;
  onError: () => void;
  shown: ShownPin[];
  chosen: string | null;
  onAdd: (spot?: Spot) => void;
  onChoose: (id: string) => void;
  onMove: (id: string, spot: Spot) => void;
  look: Look;
}

/** The picture to pin on: a press on it adds a pin there, and each pin is a button that moves. */
const PinSurface: React.FC<PinSurfaceProps> = ({ url, name, onError, shown, chosen, onAdd, onChoose, onMove, look }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const { held, handlers } = usePinDrag(boxRef, onMove);
  const [moved, setMoved] = useState('');
  const add = (event: React.MouseEvent) => {
    const box = boxRef.current?.getBoundingClientRect();
    // A press from the keyboard is nowhere on the picture.
    if (event.detail === 0 || !box?.width || !box.height) onAdd();
    else onAdd(pinSpot((100 * (event.clientX - box.left)) / box.width, (100 * (event.clientY - box.top)) / box.height));
  };
  const nudge = (event: React.KeyboardEvent, { pin, name: called }: ShownPin) => {
    const way = ARROWS[event.key];
    if (!way) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const spot = pinSpot(pin.x + way[0] * step, pin.y + way[1] * step);
    onMove(pin.id, spot);
    setMoved(`${called}: ${spot.x}% from the left, ${spot.y}% from the top`);
  };
  return (
    <div className={`rounded-xl border p-3 ${PICTURE_FRAMES[look]}`}>
      <div ref={boxRef} className={PICTURE_BOX}>
        <button
          type="button"
          aria-label={`Put a pin on ${name}`}
          onClick={add}
          className={`block max-w-full cursor-crosshair ${PANEL_WORDS[look].ring}`}
        >
          <img src={url} alt="" onError={onError} draggable={false} className={PICTURE} />
        </button>
        {shown.map((row) => (
          <button
            key={row.pin.id}
            type="button"
            aria-label={`Pin ${row.number}: ${row.name}, ${pinWhere(row.pin)}`}
            aria-pressed={chosen === row.pin.id}
            title={row.name}
            style={placedAt(held?.id === row.pin.id ? held : row.pin)}
            className={`absolute grid size-8 -translate-1/2 cursor-grab touch-none place-items-center rounded-full pointer-coarse:size-11 ${PANEL_WORDS[look].ring} ${chosen === row.pin.id ? 'z-10' : ''}`}
            onClick={() => onChoose(row.pin.id)}
            onKeyDown={(event) => nudge(event, row)}
            {...handlers(row.pin)}
          >
            <Mark number={row.number} chosen={chosen === row.pin.id} look={look} />
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">{moved}</p>
    </div>
  );
};

/** One of a pin's two distances. What is typed stands until the box is left, so it can be emptied on the way. */
const SpotBox: React.FC<{ label: string; value: number; onSet: (value: number) => void; look: Look }> = ({ label, value, onSet, look }) => {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1">
      <span className={PANEL_WORDS[look].label}>{label}</span>
      <input
        type="number"
        min={0}
        max={100}
        step="any"
        value={typed ?? value}
        className={PANEL_WORDS[look].field}
        onChange={(event) => {
          setTyped(event.target.value);
          if (event.target.value.trim() && Number.isFinite(Number(event.target.value))) onSet(Number(event.target.value));
        }}
        onBlur={() => setTyped(null)}
      />
    </label>
  );
};

interface PinFieldsProps {
  row: ShownPin;
  pinnable: PinnedRecord[];
  placeId: string;
  /** Just put on the picture, so the list of what it can mark is open. */
  fresh: boolean;
  onNavigate?: Navigate;
  onChange: (changes: Partial<PicturePin>) => void;
  onRemove: () => void;
  look: Look;
}

/** What a pin says, and to whom. */
const PinFields: React.FC<PinFieldsProps> = ({
  row: { pin, name, marks, gone }, pinnable, fresh, onNavigate, onChange, onRemove, placeId, look,
}) => {
  const words = PANEL_WORDS[look];
  const nothing = gone ? 'What it marked is gone.' : 'Nothing yet. A name alone will do.';
  const isMarked = ({ type, id }: PinnedRecord) => pin.target?.type === type && pin.target.id === id;
  const hintId = useId();
  return (
    <div className={`space-y-3 border-t p-3 ${words.rule}`}>
      <RecordPickerField
        heading="What it marks"
        action={marks ? 'Change' : 'Choose'}
        placeholder="Find by name..."
        records={pinnable}
        isChosen={isMarked}
        onToggle={(record) => onChange({ target: isMarked(record) ? undefined : { type: record.type, id: record.id } })}
        onNavigate={onNavigate}
        empty={nothing}
        one
        startOpen={fresh}
        look={look}
        showChosen={look === 'page' ? (takeOut) => (marks ? (
          <div className="flex flex-wrap items-center gap-x-4 rw-body">
            <span className="min-w-0 [overflow-wrap:anywhere]"><Marked marks={marks} placeId={placeId} look={look} onNavigate={onNavigate} /></span>
            <TextButton underline aria-label={`Remove ${marks.name || 'Unnamed record'}`} onClick={() => takeOut(marks)}>Remove</TextButton>
          </div>
        ) : <p className="rw-label">{nothing}</p>) : undefined}
      />
      <label className="flex flex-col gap-1">
        <span className={words.label}>Name on the picture</span>
        <input
          type="text"
          value={pin.label}
          placeholder={marks?.name || 'The sunken bridge'}
          className={words.field}
          onChange={(event) => onChange({ label: event.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={words.label}>Name for players, if it differs</span>
        <input
          type="text"
          value={pin.playerLabel ?? ''}
          placeholder="A ruined tower"
          className={words.field}
          onChange={(event) => onChange({ playerLabel: event.target.value || undefined })}
        />
      </label>
      <div>
        <label className={`flex min-h-10 items-center gap-2 pointer-coarse:min-h-11 ${words.line}`}>
          <input
            type="checkbox"
            checked={pin.playersMaySee}
            aria-describedby={hintId}
            className={`size-5 ${words.tick}`}
            onChange={(event) => onChange({ playersMaySee: event.target.checked })}
          />
          Players may see this pin
        </label>
        <p id={hintId} className={words.hint}>They see nothing of this picture until you share it, and later changes only when you share them too.</p>
      </div>
      <div className="flex gap-3">
        <SpotBox look={look} label="From left (%)" value={pin.x} onSet={(x) => onChange(pinSpot(x, pin.y))} />
        <SpotBox look={look} label="From top (%)" value={pin.y} onSet={(y) => onChange(pinSpot(pin.x, y))} />
      </div>
      <PanelButton look={look} variant="ghost" aria-label={`Remove the pin: ${name}`} onClick={onRemove}>Remove pin</PanelButton>
    </div>
  );
};

/** A free spot near the middle, for a pin that was not pressed onto the picture. */
const freeSpot = (pins: readonly PicturePin[]): Spot =>
  Array.from({ length: 10 }, (_, step) => ({ x: 50 + step * 4, y: 50 + step * 4 }))
    .find((spot) => !pins.some((pin) => pin.x === spot.x && pin.y === spot.y)) ?? MIDDLE;

/** How the pins of one picture are changed. */
export interface PinEdits {
  /** Writes the picture's pins, from the ones it has now. */
  change: (next: (pins: PicturePin[]) => PicturePin[]) => void;
  /** Takes one away, and offers it back. */
  remove: (id: string) => void;
}

interface PinPanelProps {
  picture: { url: string; onError: () => void } | null;
  /** The picture's caption, or what it is. */
  name: string;
  /** Said where the picture would be. */
  waiting: string;
  shown: ShownPin[];
  /** The pins as they are typed: a read one holds its words trimmed, which would eat the space between two. */
  typed: readonly PicturePin[];
  pinnable: PinnedRecord[];
  edits: PinEdits;
  placeId: string;
  look: Look;
  onNavigate?: Navigate;
}

const PinPanel: React.FC<PinPanelProps> = ({
  picture, name: pictureName, waiting, shown, typed, pinnable, edits, placeId, look, onNavigate,
}) => {
  const words = PANEL_WORDS[look];
  const [chosen, setChosen] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const add = (spot?: Spot) => {
    const pin: PicturePin = { id: newId(), label: '', ...(spot ?? freeSpot(shown.map((row) => row.pin))), playersMaySee: false };
    edits.change((pins) => [...pins, pin]);
    setChosen(pin.id);
    setFresh(pin.id);
  };
  const choose = (id: string | null) => {
    setChosen(id);
    setFresh(null);
  };
  const changePin = (id: string, changes: Partial<PicturePin>) =>
    edits.change((pins) => pins.map((pin) => (pin?.id === id ? { ...pin, ...changes } : pin)));
  const remove = (id: string) => {
    edits.remove(id);
    addRef.current?.focus(); // the row goes, and the button in it
  };
  const asTyped = (row: ShownPin): ShownPin => {
    const was = typed.find((pin) => pin?.id === row.pin.id);
    return { ...row, pin: { ...row.pin, label: was?.label ?? '', playerLabel: was?.playerLabel } };
  };
  return (
    <div className="@container space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className={words.heading}>Pins</h4>
        <GmOnlyChip look={look} />
      </div>
      <p className={words.hint}>
        Press the picture where a pin goes. Drag a pin to move it, or use its arrow keys, with Shift for longer steps.
      </p>
      <div className="grid gap-4 @min-[46rem]:grid-cols-[minmax(0,1fr)_19rem]">
        {picture
          ? <PinSurface {...picture} name={pictureName} shown={shown} chosen={chosen} onAdd={add} onChoose={choose} onMove={changePin} look={look} />
          : <p role="status" className={words.waiting}>{waiting}</p>}
        <div className="space-y-2">
          <ol aria-label={`Pins on ${pictureName}`} className="space-y-2">
            {shown.map((row) => {
              const { pin, number, name } = row;
              const open = chosen === pin.id;
              return (
                <li key={pin.id} value={number} className={`rounded-xl border ${words.row}`}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => choose(open ? null : pin.id)}
                    className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left ${words.press} ${words.ring}`}
                  >
                    <Mark number={number} chosen={open} look={look} />
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
                    <span className={words.hint}>{pinWhere(pin)}</span>
                  </button>
                  {open && (
                    <PinFields
                      row={asTyped(row)}
                      pinnable={pinnable}
                      placeId={placeId}
                      look={look}
                      fresh={fresh === pin.id}
                      onNavigate={onNavigate}
                      onChange={(changes) => changePin(pin.id, changes)}
                      onRemove={() => remove(pin.id)}
                    />
                  )}
                </li>
              );
            })}
          </ol>
          <PanelButton look={look} variant="secondary" ref={addRef} onClick={() => add()}>
            {look === 'form' && <Icons.Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />} Add a pin
          </PanelButton>
        </div>
      </div>
    </div>
  );
};

interface PinnedPictureProps {
  picture: PlacePicture;
  /** Its caption, or what it is. */
  name: string;
  placeId: string;
  look: Look;
  pinnable: PinnedRecord[];
  typed: readonly PicturePin[];
  edits: PinEdits;
  /** Puts another picture in its place. The pins stay. */
  onSwap: (url: string) => void;
  onNavigate?: Navigate;
  /** What stands right under the picture: what it is, and its caption. */
  children: React.ReactNode;
}

const PANEL = {
  page: 'w-full min-w-0 rounded-lg border border-rw-rule p-3',
  form: 'min-w-0',
};

/** The picture as it reads, or why it is not there. */
const PictureOrWords: React.FC<{ picture: { url: string; onError: () => void } | null; name: string; waiting: string; shown: ShownPin[]; look: Look }> = ({
  picture, name, waiting, shown, look,
}) => (picture
  ? <ReadPicture {...picture} name={name} shown={shown} look={look} />
  : <p role="status" className={PANEL_WORDS[look].waiting}>{waiting}</p>);

/** Opens the pins, and closes them. */
const PinsToggle: React.FC<{ look: Look; open: boolean; any: boolean; name: string; controls: string; onPress: () => void }> = ({
  look, open, any, name, controls, onPress,
}) => {
  const closed = any ? 'Edit pins' : 'Add pins';
  const words = open ? 'Done with pins' : closed;
  const button = { 'aria-expanded': open, 'aria-controls': controls, 'aria-label': `${words}: ${name}`, onClick: onPress };
  return look === 'page'
    ? <TextButton underline {...button}>{words}</TextButton>
    : <Button type="button" variant="secondary" size="sm" {...button}>{words}</Button>;
};

/** The picture, what is said of it, its pins in words, and the ways to change both. */
export const PinnedPicture: React.FC<PinnedPictureProps> = ({
  picture, name, placeId, look, pinnable, typed, edits, onSwap, onNavigate, children,
}) => {
  const { url, missing, onError } = useRecordPicture(picture.url);
  const [editing, setEditing] = useState(false);
  const panelId = useId();
  const shown = shownPins(picture.pins ?? [], pinnable);
  const seen = url ? { url, onError } : null;
  const waiting = missing ? MISSING : 'Loading the picture…';
  return (
    <>
      {!editing && <PictureOrWords picture={seen} name={name} waiting={waiting} shown={shown} look={look} />}
      <div id={panelId} hidden={!editing} className={PANEL[look]}>
        {editing && (
          <PinPanel
            picture={seen} name={name} waiting={waiting} shown={shown} typed={typed} pinnable={pinnable} edits={edits}
            placeId={placeId} look={look} onNavigate={onNavigate}
          />
        )}
      </div>
      {children}
      {!editing && shown.length > 0 && (
        <PinList shown={shown} placeId={placeId} look={look} name={name} onNavigate={onNavigate} />
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <PinsToggle
          look={look} open={editing} any={shown.length > 0} name={name} controls={panelId}
          onPress={() => setEditing(!editing)}
        />
        <PictureUpload look={look === 'page' ? 'page' : 'classic'} forPlace recordId={placeId} label="Change the picture" about={name} onSaved={onSwap} />
      </div>
    </>
  );
};

/** For the World Graph's region maps (`visualizers/PlaceMap.tsx`). */
export { PICTURE_BOX };
