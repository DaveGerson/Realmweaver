/**
 * A place's points of interest (`Location.pointsOfInterest`):
 * each is a paragraph that starts with its name, then what is noticed there; under it, as
 * smaller lines, what can be tried there and what a closer look finds, and the passive
 * Perception that notices it. Every one of those is a line of its own: a double click opens
 * it. With no point of interest yet, the faint "What is worth a closer look?".
 *
 * A point's own line opens as its name and what is noticed, with the ways to add to it: "Add
 * something to try" (the form's Player Actions) and "Add something to find out" (the form's
 * Investigation Checks). The numbers are the GM's own; nothing here decides a check.
 */
import React, { useRef, useState } from 'react';
import type { Location, PoiInteraction, PointOfInterest } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { newId } from '@/utils/newId';
import { RecordLine, composing } from '../record/RecordLine';
import { INLINE_ACTION, SMALL_AREA, SMALL_FIELD } from '../record/recordStyles';
import type { RecordDraft } from '../record/useRecordDraft';
import { useRows, type Rows } from '../record/useRows';

interface PlacePointsProps {
  draft: RecordDraft<Location>;
}

type SubList = 'interactions' | 'investigationChecks';

/** The page's words for the two lists a point of interest keeps. */
const SUB_WORDS: Record<SubList, { label: string; what: string; whatHint: string; outcome: string; outcomeHint: string; add: string }> = {
  interactions: {
    label: 'Something to try',
    what: 'What is tried?',
    whatHint: 'Pulling the lever',
    outcome: 'What happens?',
    outcomeHint: 'A secret door grinds open.',
    add: 'Add something to try',
  },
  investigationChecks: {
    label: 'Something to find out',
    what: 'What check, or what closer look?',
    whatHint: 'DC 12 Investigation',
    outcome: 'What does it find?',
    outcomeHint: 'The runes are of ancient Dwarven origin.',
    add: 'Add something to find out',
  },
};

// An AI draft or an import can leave a field out: every read here takes "missing" as "empty".
const blankPoint = (point: PointOfInterest) =>
  !(point.name ?? '').trim() && !(point.description ?? '').trim() && (point.interactions ?? []).length === 0 && (point.investigationChecks ?? []).length === 0;
const blankSub = (item: PoiInteraction) => !(item.description ?? '').trim() && !(item.outcome ?? '').trim();

/** "Lighting the wick" then ":" unless the words already end a clause. */
const asLead = (text: string) => {
  const words = text.trim();
  return /[:.!?]$/.test(words) ? words : `${words}:`;
};

interface SubLinesProps {
  point: PointOfInterest;
  list: SubList;
  rows: Rows<PoiInteraction>;
}

/** One of a point's two lists, as smaller lines under it. */
const SubLines: React.FC<SubLinesProps> = ({ point, list, rows }) => {
  const words = SUB_WORDS[list];
  const items = Array.isArray(point[list]) ? point[list] : [];
  return (
    <>
      {items.map((item) => (
        <RecordLine
          key={item.id}
          label={`${words.label} at ${point.name || 'this point of interest'}: ${item.description || 'not written yet'}`}
          className="pl-8"
          {...rows.line(item, blankSub)}
          field={(line) => (
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="rw-label">{words.what}</span>
                <input
                  type="text"
                  value={item.description ?? ''}
                  placeholder={words.whatHint}
                  className={SMALL_FIELD}
                  onChange={(event) => rows.change(item.id, { description: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="rw-label">{words.outcome}</span>
                <textarea
                  rows={2}
                  value={item.outcome ?? ''}
                  placeholder={words.outcomeHint}
                  className={SMALL_AREA}
                  onChange={(event) => rows.change(item.id, { outcome: event.target.value })}
                />
              </label>
              <div className="flex flex-wrap gap-x-6">
                <TextButton tone="ink" underline onClick={line.close}>
                  Done
                </TextButton>
                <TextButton aria-label={`Remove: ${item.description || words.label}`} onClick={() => rows.remove(item.id)}>
                  Remove it
                </TextButton>
              </div>
            </div>
          )}
        >
          <p className="text-[1rem] leading-[1.6] [overflow-wrap:anywhere]">
            {(item.description ?? '').trim() && <span className="italic text-rw-soft">{asLead(item.description)}</span>} {item.outcome}
          </p>
        </RecordLine>
      ))}
    </>
  );
};

interface PlacePointProps {
  point: PointOfInterest;
  pointRows: Rows<PointOfInterest>;
  /** Save one of this point's two lists: typed (`now` false) or finished. */
  writeSub: (list: SubList, next: PoiInteraction[], now: boolean) => void;
  flush: () => void;
  /** The place the point is in: its lines' `resetOn`. */
  placeId: string;
}

const PlacePoint: React.FC<PlacePointProps> = ({ point, pointRows, writeSub, flush, placeId }) => {
  const tries = useRows<PoiInteraction>(
    Array.isArray(point.interactions) ? point.interactions : [],
    (next) => writeSub('interactions', next, false),
    (next) => writeSub('interactions', next, true),
    flush,
    placeId,
  );
  const checks = useRows<PoiInteraction>(
    Array.isArray(point.investigationChecks) ? point.investigationChecks : [],
    (next) => writeSub('investigationChecks', next, false),
    (next) => writeSub('investigationChecks', next, true),
    flush,
    placeId,
  );
  const name = (point.name ?? '').trim() || 'A point of interest';
  const blankRow = (): PoiInteraction => ({ id: newId(), description: '', outcome: '' });
  /** The number the "Noticed at" line held when it opened: what "Put it back" restores. */
  const noticedBefore = useRef(point.passivePerceptionDC);
  /**
   * The number as it is being typed. The box may stand empty while a new number is typed; only
   * a number is saved, and a box left empty reads as the default 10 once the line closes.
   */
  const [noticedTyped, setNoticedTyped] = useState<string | null>(null);

  return (
    <div
      // Both lists share the point's box: a removed line leaves the reader on the point itself.
      ref={(box) => {
        tries.boxRef.current = box;
        checks.boxRef.current = box;
      }}
      className="flex flex-col gap-1.5"
    >
      <RecordLine
        label={`Point of interest: ${name}`}
        {...pointRows.line(point, blankPoint)}
        field={(line) => (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="rw-label">What is it called?</span>
              <input
                type="text"
                value={point.name ?? ''}
                // An instruction, never a name: an example name reads as one already typed.
                placeholder="Give it a name"
                className={SMALL_FIELD}
                onChange={(event) => pointRows.change(point.id, { name: event.target.value })}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="rw-label">What is noticed there? (to read aloud)</span>
              <textarea
                rows={2}
                value={point.description ?? ''}
                placeholder="What the party sees when they notice it."
                className={SMALL_AREA}
                onChange={(event) => pointRows.change(point.id, { description: event.target.value })}
              />
            </label>
            <div className="flex flex-wrap gap-x-6">
              <TextButton tone="ink" underline onClick={line.close}>
                Done
              </TextButton>
              <TextButton onClick={() => tries.add(blankRow())}>{SUB_WORDS.interactions.add}</TextButton>
              <TextButton onClick={() => checks.add(blankRow())}>{SUB_WORDS.investigationChecks.add}</TextButton>
              <TextButton aria-label={`Remove the point of interest ${name}`} onClick={() => pointRows.remove(point.id)}>
                Remove it
              </TextButton>
            </div>
          </div>
        )}
      >
        <p className="rw-body-lg [overflow-wrap:anywhere]">
          <span className="rw-lead-in rw-accent">{/[.!?]$/.test(name) ? name : `${name}.`}</span> {point.description}
        </p>
      </RecordLine>
      <SubLines point={point} list="interactions" rows={tries} />
      <SubLines point={point} list="investigationChecks" rows={checks} />
      <RecordLine
        label={`Noticed at ${name}: a passive Perception of ${point.passivePerceptionDC ?? 10}`}
        className="pl-8"
        resetOn={placeId}
        onOpenChange={(open) => {
          if (open) {
            noticedBefore.current = point.passivePerceptionDC;
            setNoticedTyped(String(point.passivePerceptionDC ?? 10));
            return;
          }
          if (!Number.isFinite(parseInt(noticedTyped ?? '', 10))) pointRows.change(point.id, { passivePerceptionDC: 10 });
          setNoticedTyped(null);
          flush();
        }}
        putBack={() => {
          const was = noticedBefore.current;
          if (was === point.passivePerceptionDC) return undefined;
          return () => {
            pointRows.change(point.id, { passivePerceptionDC: was });
            flush();
          };
        }}
        field={(line) => (
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">Noticed at a passive Perception of</span>
            <input
              type="number"
              inputMode="numeric"
              value={noticedTyped ?? String(point.passivePerceptionDC ?? 10)}
              className={`${SMALL_FIELD} w-24 [font-variant-numeric:lining-nums]`}
              onChange={(event) => {
                setNoticedTyped(event.target.value);
                const typed = parseInt(event.target.value, 10);
                if (Number.isFinite(typed)) pointRows.change(point.id, { passivePerceptionDC: typed });
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
                event.preventDefault();
                line.close();
              }}
            />
          </label>
        )}
      >
        <p className="rw-label">Noticed at a passive Perception of {point.passivePerceptionDC ?? 10}.</p>
      </RecordLine>
    </div>
  );
};

export const PlacePoints: React.FC<PlacePointsProps> = ({ draft }) => {
  const points = Array.isArray(draft.form.pointsOfInterest) ? draft.form.pointsOfInterest : [];
  const rows = useRows<PointOfInterest>(
    points,
    (next) => draft.write('pointsOfInterest', next),
    (next) => draft.writeNow({ pointsOfInterest: next }),
    draft.flush,
    draft.form.id,
  );
  const add = () => rows.add({ id: newId(), name: '', passivePerceptionDC: 10, description: '', investigationChecks: [], interactions: [] });
  const writeSub = (pointId: string) => (list: SubList, next: PoiInteraction[], now: boolean) => {
    const changed = points.map((point) => (point.id === pointId ? { ...point, [list]: next } : point));
    if (now) draft.writeNow({ pointsOfInterest: changed });
    else draft.write('pointsOfInterest', changed);
  };

  return (
    <div ref={rows.boxRef} className="flex flex-col gap-[22px]">
      {points.length === 0 ? (
        <RecordLine label="Points of interest" empty prompt="What is worth a closer look?" onOpenChange={(open) => open && add()} field={() => null} />
      ) : (
        <>
          {points.map((point) => (
            <PlacePoint key={point.id} point={point} pointRows={rows} writeSub={writeSub(point.id)} flush={draft.flush} placeId={draft.form.id} />
          ))}
          <div>
            <TextButton size="inline" className={INLINE_ACTION} data-row-add onClick={add}>
              Add a point of interest
            </TextButton>
          </div>
        </>
      )}
    </div>
  );
};
