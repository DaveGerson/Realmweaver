/**
 * "What can be found.": a place's loot (`Location.loot`), each thing a sentence, with the
 * point of interest it is found at when it has one. With none, the faint "What can be found?".
 * A thing opens as what it is and where it is found, and offers "Draw a point of interest from
 * it": the AI writes a point of interest for that thing (`generatePoiFromLoot`), which is
 * added to the place with the thing found at it, with a "Cancel" while it works (`useDrawnPoint`).
 */
import React from 'react';
import type { Location, LootItem, PointOfInterest } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { newId } from '@/utils/newId';
import { RecordLine, composing } from '../record/RecordLine';
import { INLINE_ACTION, SMALL_FIELD, midSentence } from '../record/recordStyles';
import type { RecordDraft } from '../record/useRecordDraft';
import { useRows, type Rows } from '../record/useRows';
import { useDrawnPoint } from './useDrawnPoint';

interface PlaceFindsProps {
  draft: RecordDraft<Location>;
  isMockMode: boolean;
  /** The campaign's context, so the point the AI draws fits the world (`buildCampaignContext`). */
  campaignContext?: string;
}

const blankFind = (item: LootItem) => !item.description.trim();

interface PlaceFindRowProps {
  item: LootItem;
  points: readonly PointOfInterest[];
  rows: Rows<LootItem>;
  drawingFor: string | null;
  onDrawPoint: (item: LootItem) => void;
}

/** One loot item row inside PlaceFinds. */
const PlaceFindRow: React.FC<PlaceFindRowProps> = ({ item, points, rows, drawingFor, onDrawPoint }) => {
  const at = points.find((point) => point.id === item.pointOfInterestId);
  const words = item.description || 'not written yet';
  return (
    <RecordLine
      label={`Something to find: ${words}`}
      className="pl-8"
      {...rows.line(item, blankFind)}
      field={(line) => (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">What is it?</span>
            <input
              type="text"
              value={item.description}
              placeholder="200 gp, a potion of healing"
              className={SMALL_FIELD}
              onChange={(event) => rows.change(item.id, { description: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
                event.preventDefault();
                line.close();
              }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">Where is it found?</span>
            <select
              value={at ? item.pointOfInterestId : ''}
              className={SMALL_FIELD}
              onChange={(event) => rows.change(item.id, { pointOfInterestId: event.target.value || undefined })}
            >
              <option value="">Anywhere in the place</option>
              {points.map((point) => (
                <option key={point.id} value={point.id}>
                  {point.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-x-6">
            <TextButton tone="ink" underline onClick={line.close}>
              Done
            </TextButton>
            <TextButton
              tone="rubric"
              underline
              disabled={drawingFor !== null || !item.description}
              aria-label={`Draw a point of interest from ${words}`}
              onClick={() => onDrawPoint(item)}
            >
              {drawingFor === item.id ? 'The AI is drawing it…' : 'Draw a point of interest from it'}
            </TextButton>
            <TextButton aria-label={`Remove what can be found: ${words}`} onClick={() => rows.remove(item.id)}>
              Remove it
            </TextButton>
          </div>
        </div>
      )}
    >
      <p className="rw-body [overflow-wrap:anywhere]">
        {item.description}
        {at && <span className="italic text-rw-soft"> (at {midSentence(at.name)})</span>}
      </p>
    </RecordLine>
  );
};

export const PlaceFinds: React.FC<PlaceFindsProps> = ({ draft, isMockMode, campaignContext }) => {
  const place = draft.form;
  const loot = Array.isArray(place.loot) ? place.loot : [];
  const points = Array.isArray(place.pointsOfInterest) ? place.pointsOfInterest : [];
  const rows = useRows<LootItem>(
    loot,
    (next) => draft.write('loot', next),
    (next) => draft.writeNow({ loot: next }),
    draft.flush,
    draft.form.id,
  );
  const { draw, stop, drawingFor, error } = useDrawnPoint({ draft, isMockMode, campaignContext });

  const add = () => rows.add({ id: newId(), description: '', pointOfInterestId: undefined });

  return (
    <div ref={rows.boxRef}>
      {loot.length === 0 ? (
        <RecordLine label="What can be found" empty prompt="What can be found?" onOpenChange={(open) => open && add()} field={() => null} />
      ) : (
        <section aria-label="What can be found" className="flex flex-col gap-1.5">
          <p className="rw-body-lg">
            <span className="rw-lead-in rw-accent">What can be found.</span>
          </p>
          {error && (
            <p role="alert" className="rw-label pl-8 text-rw-ink">
              {error}
            </p>
          )}
          {drawingFor && (
            <p role="status" className="rw-label flex flex-wrap items-center gap-x-4 pl-8">
              The AI is drawing a point of interest.
              <TextButton size="inline" underline className={INLINE_ACTION} onClick={stop}>
                Cancel
              </TextButton>
            </p>
          )}
          {loot.map((item) => (
            <PlaceFindRow
              key={item.id}
              item={item}
              points={points}
              rows={rows}
              drawingFor={drawingFor}
              onDrawPoint={(target) => void draw(target)}
            />
          ))}
          <div className="pl-8">
            <TextButton size="inline" className={INLINE_ACTION} data-row-add onClick={add}>
              Add something to find
            </TextButton>
          </div>
        </section>
      )}
    </div>
  );
};
