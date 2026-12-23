/**
 * "The senses.": a place's aspects (`Location.aspects`, Lazy DM step 5), two to four short
 * sensory lines a GM can read aloud, lighter than the description. Closed they read as one
 * paragraph; with none, the faint "What do the senses catch?". Open, they are written one to
 * a line, and "Ask the AI to suggest some" adds what the place's own name and description
 * suggest (no typed prompt). The form's rules hold: at most four, none twice, blanks dropped,
 * and none at all is stored as nothing, never as an empty list.
 */
import React, { useRef, useState } from 'react';
import type { Location } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { RecordLine } from '../record/RecordLine';
import { sameValue } from '../record/RecordPutBack';
import { INLINE_ACTION, LINE_FIELD } from '../record/recordStyles';
import type { RecordDraft } from '../record/useRecordDraft';
import { MAX_LOCATION_ASPECTS, dedupeAspects, useLocationAspects } from './useLocationAspects';

interface PlaceSensesProps {
  draft: RecordDraft<Location>;
  isMockMode: boolean;
  campaignContext?: string;
}

/** Edit the sensory lines of an Illustrated place. */
export const PlaceSenses: React.FC<PlaceSensesProps> = (props) => {
  const { draft } = props;
  const place = draft.form;
  const aspects = place.aspects ?? [];
  /** The lines as they are being typed: a half-written line is the reader's until it is saved. */
  const [typed, setTyped] = useState('');
  const openedWith = useRef<string[] | undefined>(place.aspects);
  const { suggest, suggesting, error, cancel } = useLocationAspects(props);
  const save = (text: string) => {
    const list = dedupeAspects(text.split('\n')).slice(0, MAX_LOCATION_ASPECTS);
    draft.write('aspects', list.length ? list : undefined);
  };
  const addSuggestions = async () => {
    const merged = await suggest();
    if (merged) setTyped(merged.join('\n'));
  };

  const full = aspects.length >= MAX_LOCATION_ASPECTS;

  return (
    <RecordLine
      label="The senses"
      empty={aspects.length === 0}
      prompt="What do the senses catch?"
      resetOn={place.id}
      onFieldBlur={draft.flush}
      onOpenChange={(open) => {
        if (open) {
          openedWith.current = place.aspects;
          setTyped(aspects.join('\n'));
        } else {
          draft.flush();
        }
      }}
      putBack={() => {
        const was = openedWith.current;
        return sameValue(was ?? [], place.aspects ?? []) ? undefined : () => draft.writeNow({ aspects: was });
      }}
      field={() => (
        <div className="rw-body-lg">
          <span className="rw-lead-in rw-accent block">The senses.</span>
          <textarea
            aria-label="The senses"
            rows={3}
            value={typed}
            placeholder="A short line for each sense, one to a line"
            className={`${LINE_FIELD} field-sizing-content resize-none`}
            onChange={(event) => {
              setTyped(event.target.value);
              save(event.target.value);
            }}
          />
          <div className="mt-1 flex flex-wrap items-center gap-x-6 text-[1rem] leading-normal">
            <p className="rw-label">One to a line, up to {MAX_LOCATION_ASPECTS}.</p>
            <TextButton size="inline" tone="rubric" underline className={INLINE_ACTION} disabled={suggesting || full} onClick={() => void addSuggestions()}>
              {suggesting ? 'The AI is thinking…' : 'Ask the AI to suggest some'}
            </TextButton>
            {suggesting && (
              <TextButton size="inline" underline className={INLINE_ACTION} onClick={cancel}>
                Cancel
              </TextButton>
            )}
          </div>
          {error && (
            <p role="alert" className="rw-label text-rw-ink">
              {error}
            </p>
          )}
        </div>
      )}
    >
      <p className="rw-body-lg [overflow-wrap:anywhere]">
        <span className="rw-lead-in rw-accent">The senses.</span> {aspects.join(' ')}
      </p>
    </RecordLine>
  );
};
