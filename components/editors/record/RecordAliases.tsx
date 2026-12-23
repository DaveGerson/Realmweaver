/**
 * RecordAliases: the other names a record goes by, as one line under its name.
 *
 * How to use it:
 *
 *   <RecordAliases draft={draft} primaryName={draft.form.name} />
 *
 * What it does. Closed it reads "Also known as Brand and the Seneschal."; with none, the faint
 * "Any other names?". Open, it is one ruled line of names with commas between them. The same
 * rules as the form's alias field apply (`normalizeEntityAliases`): at most five, forty
 * characters each, none twice, never the record's own name; none at all is stored as nothing.
 */
import React, { useRef, useState } from 'react';
import { MAX_ENTITY_ALIASES, normalizeEntityAliases } from '@/components/editors/EntityAliasesField';
import { RecordLine, composing } from './RecordLine';
import { sameValue } from './RecordPutBack';
import { LINE_FIELD, joinWords } from './recordStyles';
import type { RecordDraft } from './useRecordDraft';

type WithAliases = { id: string; aliases?: string[]; mentionedEntityIds?: string[] };

interface RecordAliasesProps<T extends WithAliases> {
  draft: RecordDraft<T>;
  /** The record's own name, which is never one of its other names. */
  primaryName: string;
}

export function RecordAliases<T extends WithAliases>({ draft, primaryName }: RecordAliasesProps<T>): React.ReactElement {
  const aliases = (draft.form.aliases ?? []).filter((alias) => typeof alias === 'string' && alias.trim() !== '');
  /** The line as it is being typed: commas and half-written names are the reader's until it closes. */
  const [typed, setTyped] = useState('');
  const openedWith = useRef<string[] | undefined>(draft.form.aliases);

  const save = (text: string) => {
    const next = normalizeEntityAliases(text.split(','), primaryName);
    draft.write('aliases', next as T['aliases']);
  };

  return (
    <RecordLine
      label="Other names"
      empty={aliases.length === 0}
      prompt="Any other names?"
      promptClassName="rw-quiet"
      resetOn={draft.form.id}
      onFieldBlur={draft.flush}
      onOpenChange={(open) => {
        if (open) {
          openedWith.current = draft.form.aliases;
          setTyped(aliases.join(', '));
        } else {
          draft.flush();
        }
      }}
      putBack={() => {
        const was = openedWith.current;
        return sameValue(was ?? [], draft.form.aliases ?? []) ? undefined : () => draft.writeNow({ aliases: was } as Partial<T>);
      }}
      field={(line) => (
        <div className="rw-quiet not-italic text-rw-ink">
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">Also known as (up to {MAX_ENTITY_ALIASES} names, with commas between them)</span>
            <input
              type="text"
              aria-label="Other names"
              value={typed}
              placeholder="Brand, the Seneschal"
              className={`${LINE_FIELD} text-[1rem]`}
              onChange={(event) => {
                setTyped(event.target.value);
                save(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
                event.preventDefault();
                line.close();
              }}
            />
          </label>
        </div>
      )}
    >
      <p className="rw-quiet [overflow-wrap:anywhere]">Also known as {joinWords(aliases)}.</p>
    </RecordLine>
  );
}
