/**
 * RecordChoiceLine: a fact of a record that is one choice from a list (its faction, the place
 * it sits in), as a line of its page.
 *
 * How to use it. Give it the chosen id, the list, and the sentence the choice reads as:
 *
 *   <RecordChoiceLine label="Faction" prompt="Which faction?" value={npc.factionId}
 *     options={factions} onChoose={(id) => draft.writeNow({ factionId: id })}>
 *     <p>Leads <TieLink … />.</p>
 *   </RecordChoiceLine>
 *
 * What it does. Closed, it is the sentence (`children`), or the `prompt` while nothing is
 * chosen. Open (a double click; see `RecordLine`), it is one ruled list to choose from, with
 * "None" first. A choice is saved as it is made; "Put it back" restores the earlier one.
 */
import React, { useId, useRef } from 'react';
import { RecordLine, composing } from './RecordLine';
import { SMALL_FIELD } from './recordStyles';

interface RecordChoiceLineProps {
  /** What the line is ("Faction"): the list's name for a screen reader, and its Change button's. */
  label: string;
  /** The faint question while nothing is chosen ("Which faction?"). */
  prompt: string;
  /** The chosen id, if any. */
  value: string | undefined;
  options: ReadonlyArray<{ id: string; name: string }>;
  onChoose: (id: string | undefined) => void;
  /** The sentence the choice reads as. */
  children: React.ReactNode;
  /** The sentence's (and the prompt's) type style. */
  textClass?: string;
  /** The record's id: the line closes itself when the page shows another record. */
  resetOn?: unknown;
  className?: string;
}

export const RecordChoiceLine: React.FC<RecordChoiceLineProps> = ({
  label,
  prompt,
  value,
  options,
  onChoose,
  children,
  textClass = 'rw-small',
  resetOn,
  className,
}) => {
  const openedWith = useRef(value);
  const fieldId = useId();
  // An id that names nothing in the list (a record removed elsewhere) reads as no choice.
  const known = value !== undefined && options.some((option) => option.id === value);

  return (
    <RecordLine
      label={label}
      empty={!known}
      prompt={prompt}
      promptClassName={textClass}
      resetOn={resetOn}
      className={className}
      onOpenChange={(open) => {
        if (open) openedWith.current = value;
      }}
      putBack={() => {
        const was = openedWith.current;
        return value !== was ? () => onChoose(was) : undefined;
      }}
      field={(line) => (
        <div className="flex flex-col gap-0.5">
          <label htmlFor={fieldId} className="rw-label">
            {label}
          </label>
          <select
            id={fieldId}
            value={known ? value : ''}
            className={SMALL_FIELD}
            onChange={(event) => onChoose(event.target.value || undefined)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || composing(event)) return;
              event.preventDefault();
              line.close();
            }}
          >
            <option value="">None</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </div>
      )}
    >
      <div className={textClass}>{children}</div>
    </RecordLine>
  );
};
