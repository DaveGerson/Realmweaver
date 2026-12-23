/**
 * "Ways on from here.": a place's connections (`Location.connections`), each a sentence ("To
 * the Reed Marsh: a causeway through the reeds."), and the places that name this one as a way
 * on ("Reached from Saltmere: …"), which are read here and changed on their own page. With
 * neither, the faint "Ways on from here?". A way on opens as where it leads and what it is like.
 */
import React from 'react';
import type { Location, LocationConnection } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { newId } from '@/utils/newId';
import { RecordLine, composing } from '../record/RecordLine';
import { TieLink, type Navigate } from '../record/RecordTies';
import { INLINE_ACTION, SMALL_FIELD, midSentence } from '../record/recordStyles';
import type { RecordDraft } from '../record/useRecordDraft';
import { useRows } from '../record/useRows';

interface PlaceWaysOnProps {
  draft: RecordDraft<Location>;
  allLocations: Location[];
  onNavigate?: Navigate;
}

const blankWay = (way: LocationConnection) => !way.targetLocationId && !way.description.trim();

export const PlaceWaysOn: React.FC<PlaceWaysOnProps> = ({ draft, allLocations, onNavigate }) => {
  const place = draft.form;
  const ways = Array.isArray(place.connections) ? place.connections : [];
  const rows = useRows<LocationConnection>(
    ways,
    (next) => draft.write('connections', next),
    (next) => draft.writeNow({ connections: next }),
    draft.flush,
    draft.form.id,
  );
  const others = allLocations.filter((other) => other.id !== place.id);
  const reachedFrom = others.filter((other) => other.connections?.some((way) => way.targetLocationId === place.id));
  const add = () => rows.add({ id: newId(), targetLocationId: '', description: '' });

  return (
    <div ref={rows.boxRef}>
      {ways.length === 0 && reachedFrom.length === 0 ? (
        <RecordLine label="Ways on from here" empty prompt="Ways on from here?" onOpenChange={(open) => open && add()} field={() => null} />
      ) : (
        <section aria-label="Ways on from here" className="flex flex-col gap-1.5">
          <p className="rw-body-lg">
            <span className="rw-lead-in rw-accent">Ways on from here.</span>
          </p>
          {ways.map((way) => {
            const target = others.find((other) => other.id === way.targetLocationId);
            const where = target ? midSentence(target.name) : 'a place not yet chosen';
            return (
              <RecordLine
                key={way.id}
                label={`Way on: to ${where}`}
                className="pl-8"
                {...rows.line(way, blankWay)}
                field={(line) => (
                  <div className="flex flex-col gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="rw-label">Where does it lead?</span>
                      <select
                        value={way.targetLocationId}
                        className={SMALL_FIELD}
                        onChange={(event) => rows.change(way.id, { targetLocationId: event.target.value })}
                      >
                        <option value="">No place chosen yet</option>
                        {others.map((other) => (
                          <option key={other.id} value={other.id}>
                            {other.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="rw-label">What is the way like?</span>
                      <input
                        type="text"
                        value={way.description}
                        placeholder="A causeway through the reeds"
                        className={SMALL_FIELD}
                        onChange={(event) => rows.change(way.id, { description: event.target.value })}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
                          event.preventDefault();
                          line.close();
                        }}
                      />
                    </label>
                    <div className="flex flex-wrap gap-x-6">
                      <TextButton tone="ink" underline onClick={line.close}>
                        Done
                      </TextButton>
                      <TextButton aria-label={`Remove the way on to ${where}`} onClick={() => rows.remove(way.id)}>
                        Remove this way on
                      </TextButton>
                    </div>
                  </div>
                )}
              >
                <p className="rw-body [overflow-wrap:anywhere]">
                  To {target ? <TieLink type="location" id={target.id} name={target.name} onNavigate={onNavigate} /> : where}
                  {way.description.trim() ? `: ${way.description.trim()}` : '.'}
                </p>
              </RecordLine>
            );
          })}
          {reachedFrom.map((other) => {
            const words = (other.connections ?? [])
              .filter((way) => way.targetLocationId === place.id && way.description.trim())
              .map((way) => way.description.trim())
              .join('; ');
            return (
              <p key={other.id} className="rw-body pl-8 [overflow-wrap:anywhere]">
                Reached from <TieLink type="location" id={other.id} name={other.name} onNavigate={onNavigate} />
                {words ? `: ${words}` : '.'}
              </p>
            );
          })}
          <div className="pl-8">
            <TextButton size="inline" className={INLINE_ACTION} data-row-add onClick={add}>
              Add a way on
            </TextButton>
          </div>
        </section>
      )}
    </div>
  );
};
