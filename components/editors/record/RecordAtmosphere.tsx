import React, { useId, useRef } from 'react';
import { PAGE_MOODS, PAGE_WEATHERS, PLACE_PLATE_DRAWINGS, type PageAtmosphere } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { readPageAtmosphere } from '@/utils/pageAtmosphere';
import { RecordLine } from './RecordLine';
import { SMALL_FIELD, formatFacetLabel, joinWords } from './recordStyles';
import type { RecordDraft } from './useRecordDraft';

type WithAtmosphere = PageAtmosphere & { id: string; mentionedEntityIds?: string[] };

const FACETS = [
  { key: 'pageMood', label: 'Page mood', short: 'Mood', empty: 'Paper', options: PAGE_MOODS },
  { key: 'pageWeather', label: 'Page weather', short: 'Weather', empty: 'Clear', options: PAGE_WEATHERS },
  { key: 'plateDrawing', label: 'Drawing', short: 'Drawing', empty: 'The usual one', options: PLACE_PLATE_DRAWINGS },
] as const;

interface RecordAtmosphereProps<T extends WithAtmosphere> {
  draft: RecordDraft<T>;
  /** The place above this one, and its look: what an unset part takes. */
  parentName?: string;
  inherited?: PageAtmosphere;
}

/** How this page looks: one quiet line in "Ties and threads" that opens into its three choices. */
export function RecordAtmosphere<T extends WithAtmosphere>({ draft, parentName, inherited }: RecordAtmosphereProps<T>): React.ReactElement {
  const own = readPageAtmosphere(draft.form);
  const baseId = useId();
  const openedWith = useRef(own);
  const taken = FACETS.flatMap(({ key }) => (parentName && !own[key] && inherited?.[key] ? [formatFacetLabel(inherited[key])] : []));
  const chosen = FACETS.flatMap(({ key, short }) => (own[key] ? [`${short}: ${formatFacetLabel(own[key])}`] : []));

  return (
    <RecordLine
      label="Page atmosphere and drawing"
      empty={chosen.length === 0 && taken.length === 0}
      prompt="Atmosphere or drawing?"
      promptClassName="rw-small"
      resetOn={draft.form.id}
      onOpenChange={(open) => {
        if (open) openedWith.current = own;
      }}
      putBack={() => {
        const was = openedWith.current;
        return FACETS.every(({ key }) => was[key] === own[key]) ? undefined : () => draft.writeNow(was as Partial<T>);
      }}
      field={(line) => (
        <div role="group" aria-label="Page atmosphere and drawing" className="flex flex-col gap-2">
          {FACETS.map(({ key, label, empty, options }) => (
            <div key={key} className="flex flex-col gap-0.5">
              <label htmlFor={`${baseId}-${key}`} className="rw-label">{label}</label>
              <select
                id={`${baseId}-${key}`}
                value={own[key] ?? ''}
                className={SMALL_FIELD}
                onChange={(event) => draft.writeNow({ [key]: event.target.value || undefined } as Partial<T>)}
              >
                <option value="">{empty}</option>
                {options.map((option) => <option key={option} value={option}>{formatFacetLabel(option)}</option>)}
              </select>
              {!own[key] && parentName && inherited?.[key] && (
                <p className="rw-label">
                  Takes <span className="rw-accent not-italic">{formatFacetLabel(inherited[key])}</span> from {parentName}.
                </p>
              )}
            </div>
          ))}
          <div>
            <TextButton tone="ink" underline onClick={line.close}>Done</TextButton>
          </div>
        </div>
      )}
    >
      <div data-tie="atmosphere" className="rw-small flex flex-col gap-1">
        {chosen.length > 0 && <p>{`${chosen.join(' · ')}.`}</p>}
        {taken.length > 0 && (
          <p className="text-rw-soft">
            Takes <span className="rw-accent">{joinWords(taken)}</span> from {parentName}.
          </p>
        )}
      </div>
    </RecordLine>
  );
}
