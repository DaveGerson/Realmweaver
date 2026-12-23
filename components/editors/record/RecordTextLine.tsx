/**
 * RecordTextLine: one text field of a record, as a line of its page.
 *
 * How to use it. Give it the page's draft (`useRecordDraft`), the field's name, what the line
 * is called, and the question that stands in for it while it is empty:
 *
 *   <RecordTextLine draft={draft} field="voiceNotes" label="How they sound"
 *     lead="How they sound." prompt="How do they sound?" />
 *   <RecordTextLine draft={draft} field="description" label="Description" textClass="rw-lede"
 *     prompt="What do they look like?" mentions onNavigate={onNavigate} reworkAs="description" />
 *
 * What it does. Closed, it is a paragraph: the italic `lead`, then the words, with the names
 * of people and places as links when `mentions` is set. Open (a double click; see
 * `RecordLine`), it is one ruled field holding the same words; `mentions` makes that field the
 * `@` one. Every keystroke goes to the draft, so it is saved without the line being closed;
 * Escape closes it and keeps the words, and the line's "Put it back" restores the words it held
 * when it opened. `reworkAs` adds "Ask the AI to
 * rework this" under the open field, when the page has set a `RecordReworkScope` around it.
 */
import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { MentionInput } from '@/components/common/MentionInput';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { RecordLine, composing } from './RecordLine';
import { RecordRework, type ReworkContext } from './RecordRework';
import { RecordLinkedText } from './RecordLink';
import { LINE_FIELD } from './recordStyles';
import type { RecordDraft } from './useRecordDraft';

/** What the lines of one page share about the AI: who the record is, and the line the page has asked it to rework. */
export interface ReworkScope extends ReworkContext {
  /** Set by the page's own "Ask the AI to rework…": the field to open, and a count so asking twice opens twice. */
  ask: { field: string; count: number } | null;
}

const ReworkScopeContext = createContext<ReworkScope | null>(null);

/** Put one around a page's lines to give each `reworkAs` line its AI. Without it no line offers one. */
export const RecordReworkScope = ReworkScopeContext.Provider;
export const useReworkScope = () => useContext(ReworkScopeContext);

/** The rework state one line keeps: whether the page asked for it, and when that was answered. */
export function useAskedRework(field: string | undefined, onAsked: () => void): { scope: ReworkScope | null; asking: boolean; done: () => void } {
  const scope = useReworkScope();
  const [asking, setAsking] = useState(false);
  const answered = useRef(0);
  const count = scope?.ask && field && scope.ask.field === field ? scope.ask.count : 0;
  useEffect(() => {
    if (count === 0 || count === answered.current) return;
    answered.current = count;
    setAsking(true);
    onAsked();
    // `onAsked` opens the line; it is the caller's newest each time the page asks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  return { scope, asking, done: () => setAsking(false) };
}

type Tracked = { id: string; mentionedEntityIds?: string[] };

interface RecordTextLineProps<T extends Tracked> {
  draft: RecordDraft<T>;
  /** A text field of the record. */
  field: keyof T & string;
  /** What the line is ("How they sound"): the field's name for a screen reader, and its Change button's. */
  label: string;
  /** The faint question that stands in for the line while it has no words. */
  prompt: string;
  /** The open box's own hint, when it should say more than the question (what a voice is made of). */
  hint?: string;
  /** The italic words that open the line once it has words ("How they sound."). */
  lead?: string;
  /** The line's type style: `rw-body-lg` (the default), `rw-lede`, `rw-small`… */
  textClass?: string;
  /** The prompt's type style, when a question should not be set as large as the words (a title, a quote). */
  promptClass?: string;
  /** The closed line's element. A title passes its heading. */
  as?: 'p' | 'h1' | 'h2' | 'blockquote';
  /** One line of text: Enter finishes it. */
  singleLine?: boolean;
  /** `@` mentions while typing, and names as links when closed. */
  mentions?: boolean;
  /** Where a pressed name goes. Without it names are plain words. */
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  /** Offer the AI's rework, under this stored field's name ("description"). */
  reworkAs?: string;
  /** How the words read when closed, when not exactly as stored (a quote in its marks). */
  read?: (value: string) => React.ReactNode;
  /** Classes for the line's box: its place in the page. */
  className?: string;
}

export function RecordTextLine<T extends Tracked>({
  draft,
  field,
  label,
  prompt,
  hint,
  lead,
  textClass = 'rw-body-lg',
  promptClass,
  as: Tag = 'p',
  singleLine = false,
  mentions = false,
  onNavigate,
  reworkAs,
  read,
  className,
}: RecordTextLineProps<T>): React.ReactElement {
  const stored = (draft.form as Record<string, unknown>)[field];
  const value = typeof stored === 'string' ? stored : '';
  const [open, setOpen] = useState(false);
  /** The field's own id: two pages side by side (a draft beside a saved record) never share one. */
  const fieldId = useId();
  /** The words the line held when it opened: what “Put it back” restores. */
  const openedWith = useRef(value);
  const { scope, asking, done } = useAskedRework(reworkAs, () => {
    openedWith.current = value;
    setOpen(true);
  });

  // Another record in the same place: its line starts closed.
  const [shownFor, setShownFor] = useState(draft.form.id);
  if (shownFor !== draft.form.id) {
    setShownFor(draft.form.id);
    setOpen(false);
  }

  const write = (next: string) => draft.write(field, next as T[typeof field]);

  // Open, the lead-in stays where it was: at the start of the first line, with the field's
  // words beginning after it. So the line that opens is as tall as the line that was read,
  // and nothing under it moves. The field's first line is indented by the lead-in's width.
  const leadRef = useRef<HTMLSpanElement>(null);
  const [leadWidth, setLeadWidth] = useState(0);
  useLayoutEffect(() => {
    if (open && leadRef.current) setLeadWidth(leadRef.current.getBoundingClientRect().width);
  }, [open, lead]);
  /** The field's classes: the page's ruled line, its first line starting after the lead-in. */
  const fieldClass = lead ? `${LINE_FIELD} [text-indent:var(--rw-lead-indent,0px)]` : LINE_FIELD;

  return (
    <RecordLine
      label={label}
      empty={value.trim() === ''}
      prompt={prompt}
      promptClassName={promptClass ?? textClass}
      open={open}
      onOpenChange={(next) => {
        if (next) openedWith.current = value;
        else {
          draft.flush();
          done();
        }
        setOpen(next);
      }}
      putBack={() => {
        const was = openedWith.current;
        return value !== was ? () => draft.writeNow({ [field]: was } as Partial<T>) : undefined;
      }}
      onFieldBlur={draft.flush}
      resetOn={draft.form.id}
      className={className}
      field={(line) => (
        <div className={twMerge(textClass, 'relative')} style={{ '--rw-lead-indent': `${leadWidth}px` } as React.CSSProperties}>
          {lead && (
            <span ref={leadRef} aria-hidden="true" className="rw-lead-in rw-accent pointer-events-none absolute left-0 top-0 whitespace-pre">
              {`${lead} `}
            </span>
          )}
          {mentions ? (
            <MentionInput
              look="page"
              id={fieldId}
              aria-label={label}
              value={value}
              onChange={write}
              onMentionedIdsChange={draft.onMentionedIds(field)}
              initialMentions={draft.mentionCandidates}
              placeholder={`${hint ?? prompt} Type @ to name someone.`}
              rows={3}
              singleLine={singleLine}
              onEnterSubmit={singleLine ? line.close : undefined}
              textareaClassName={fieldClass}
            />
          ) : singleLine ? (
            <input
              type="text"
              id={fieldId}
              aria-label={label}
              placeholder={hint ?? prompt}
              value={value}
              // No height of its own: it takes the line height of the words it replaces.
              className={fieldClass}
              onChange={(event) => write(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
                event.preventDefault();
                line.close();
              }}
            />
          ) : (
            <textarea
              id={fieldId}
              aria-label={label}
              placeholder={hint ?? prompt}
              rows={3}
              value={value}
              className={twMerge(fieldClass, 'field-sizing-content resize-none')}
              onChange={(event) => write(event.target.value)}
            />
          )}
          {reworkAs && scope && (
            <RecordRework
              {...scope}
              label={label}
              fieldName={reworkAs}
              value={value}
              startAsking={asking}
              onKeep={(next) => {
                // "Put it back" afterwards restores the words from before the line opened, the AI's included.
                draft.writeNow({ [field]: next } as Partial<T>);
              }}
            />
          )}
        </div>
      )}
    >
      <Tag className={twMerge(textClass, 'whitespace-pre-wrap [overflow-wrap:anywhere] pointer-coarse:min-h-11')}>
        {lead && <span className="rw-lead-in rw-accent">{lead}</span>}
        {lead && ' '}
        {read ? read(value) : mentions && onNavigate ? <RecordLinkedText text={value} onNavigate={onNavigate} /> : value}
      </Tag>
    </RecordLine>
  );
}
