import React, { useEffect, useId, useRef, useState } from 'react';
import { isFocusVisible, linePressHint, type LineHint as Hint } from './lineInput';
import { twMerge } from 'tailwind-merge';
import { ruledInputClasses } from './RuledField';

interface EditableLineProps {
  /** What the line is ("How she sounds"): the name of its "Change" button, and the field's label. */
  label: string;
  /** The words as they stand. With none (or only spaces and line breaks), the prompt stands in their place. */
  value: string;
  /** The faint question shown while there are no words ("Ways on from here?"). */
  prompt: string;
  /** Called with the new words when the reader finishes and they differ. */
  onChange: (next: string) => void;
  /** The italic words that open the line once it has words ("How she sounds."). */
  lead?: React.ReactNode;
  /**
   * The line as it reads while closed, when that is more than its words: a name in it as a
   * link (`rw-link`), say. Left out, the line reads as `value`. A press on a link or a button in
   * it is that control's own; it does not frame the line.
   */
  children?: React.ReactNode;
  /**
   * No words yet: the prompt stands in the line's place, and one click opens it. Left out, the
   * line is empty when `value` is (or holds only spaces and line breaks), whatever `children` it
   * is given.
   */
  empty?: boolean;
  /** More than one line of text: Enter starts a new line, and Ctrl+Enter or leaving the field finishes. */
  multiline?: boolean;
  /**
   * The line's element: `p` (the default) for a line of its own; `div` for a line inside a block
   * that is already a paragraph's place (a field of a `Spoiler`); `span` for a line inside a
   * sentence ("…weighs 2 lb. What is it worth?").
   */
  as?: 'p' | 'div' | 'span';
  /**
   * Whose line this is (the record's id). An editor is not remounted between two records of
   * one kind, so when this changes an open field closes and its draft is dropped: it was
   * written for the other record.
   */
  resetOn?: unknown;
  /** The line's type style, for the words and the field alike. */
  className?: string;
}

/** The words on a hint, however it is shown. */
const HINT_WORDS = 'select-none text-[0.8125rem] font-normal italic leading-[18px] text-rw-soft';
const RULE = 'border-dashed border-rw-soft';

/** What a press inside the line may land on without being a press on the line itself. */
const INSIDE_CONTROL = 'a, button, input, textarea, select, [role="button"], [role="link"]';

interface EditableOpenFieldProps {
  Line: 'p' | 'div' | 'span';
  boxRef: React.RefObject<HTMLElement | null>;
  fieldRef: React.MutableRefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  label: string;
  prompt: string;
  draft: string;
  lead?: React.ReactNode;
  multiline: boolean;
  className: string;
  onDraftChange: (next: string) => void;
  onFinish: (keep: boolean, back: boolean) => void;
}

/** Renders the active input or textarea when an EditableLine is open. */
const EditableOpenField: React.FC<EditableOpenFieldProps> = ({
  Line,
  boxRef,
  fieldRef,
  label,
  prompt,
  draft,
  lead,
  multiline,
  className,
  onDraftChange,
  onFinish,
}) => {
  const fieldProps = {
    'aria-label': label,
    placeholder: prompt,
    value: draft,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onDraftChange(event.target.value),
    onBlur: () => onFinish(true, false),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onFinish(false, true);
      } else if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        onFinish(true, true);
      }
    },
  };
  return (
    <Line ref={boxRef as React.Ref<never>} data-editable-line={label} data-open="true" className={className}>
      {lead && <span className="rw-lead-in rw-accent">{lead}</span>}
      {multiline ? (
        <textarea
          {...fieldProps}
          ref={(el) => {
            fieldRef.current = el;
          }}
          rows={3}
          className={twMerge(ruledInputClasses, 'field-sizing-content resize-none')}
        />
      ) : (
        <input
          {...fieldProps}
          ref={(el) => {
            fieldRef.current = el;
          }}
          type="text"
          className={twMerge(ruledInputClasses, 'h-11')}
        />
      )}
    </Line>
  );
};

interface EditableEmptyPromptProps {
  Line: 'p' | 'div' | 'span';
  boxRef: React.RefObject<HTMLElement | null>;
  promptRef: React.RefObject<HTMLButtonElement | null>;
  label: string;
  prompt: string;
  howId: string;
  inline: boolean;
  className: string;
  onBegin: () => void;
}

/** Renders the one-click faint prompt button when an EditableLine has no text yet. */
const EditableEmptyPrompt: React.FC<EditableEmptyPromptProps> = ({
  Line,
  boxRef,
  promptRef,
  label,
  prompt,
  howId,
  inline,
  className,
  onBegin,
}) => (
  <Line ref={boxRef as React.Ref<never>} data-editable-line={label} data-empty="true" className={twMerge('relative', className)}>
    <button
      ref={promptRef}
      type="button"
      aria-describedby={howId}
      data-line-prompt=""
      className={twMerge(
        'relative cursor-text text-left italic text-rw-soft hover:text-rw-ink',
        inline ? 'inline' : 'block w-full',
        'pointer-coarse:min-h-11 before:absolute before:inset-x-0 before:-inset-y-2'
      )}
      onClick={onBegin}
      onKeyDown={(event) => {
        if (event.key !== 'F2') return;
        event.preventDefault();
        onBegin();
      }}
    >
      {prompt}
    </button>
    <span id={howId} className="sr-only">
      {label}: not written yet. Press Enter to write it.
    </span>
  </Line>
);

interface EditableFrameOverlayProps {
  hint: Hint;
  label: string;
  changeRef: React.RefObject<HTMLButtonElement | null>;
  onBegin: () => void;
  onHintChange: React.Dispatch<React.SetStateAction<Hint>>;
}

/** Dashed frame and keyboard/touch "Change" button overlaid on the closed EditableLine. */
const EditableFrameOverlay: React.FC<EditableFrameOverlayProps> = ({
  hint,
  label,
  changeRef,
  onBegin,
  onHintChange,
}) => {
  const framed = hint !== null;
  const shown = hint === 'touch' || hint === 'keys';
  return (
    <span className="pointer-events-none absolute -inset-2">
      {framed && <span aria-hidden="true" className={`absolute inset-0 border-x border-t ${RULE}`} />}
      <span className="absolute inset-x-0 bottom-0 flex translate-y-1/2 items-center pointer-coarse:translate-y-0 pointer-coarse:items-end">
        {framed && <span aria-hidden="true" className={`flex-1 border-t ${RULE}`} />}
        {hint === 'pointer' && (
          <span aria-hidden="true" className={`px-2 ${HINT_WORDS}`}>
            Double-click to change
          </span>
        )}
        <button
          ref={changeRef}
          type="button"
          data-line-change=""
          aria-label={`Change: ${label}`}
          aria-description="Press Enter to change it."
          className={twMerge(
            HINT_WORDS,
            'inline-flex items-center px-2 underline underline-offset-4',
            'pointer-coarse:min-h-11 pointer-coarse:items-end',
            shown ? 'pointer-events-auto relative not-italic text-rw-ink' : 'absolute right-1.5 opacity-0'
          )}
          onClick={onBegin}
          onFocus={(event) => {
            if (isFocusVisible(event.currentTarget)) onHintChange('keys');
          }}
          onBlur={() => onHintChange((was) => (was === 'keys' ? null : was))}
        >
          {shown && 'Change'}
        </button>
        {framed && <span aria-hidden="true" className={`w-3.5 border-t ${RULE}`} />}
      </span>
    </span>
  );
};

/**
 * A line of a record that can be changed where it stands. It reads as plain words, and may hold links.
 *
 * - **Pointer:** one click frames the line with a faint dashed rule and says "Double-click to
 *   change" on the rule's lower edge. A double click turns the line into its field. Nothing
 *   else on the page moves.
 * - **Touch:** there is no double click. The first tap frames the line and the words on the
 *   rule are a "Change" button, 44px tall for a finger.
 * - **Keyboard:** the line's one tab stop is that "Change" button ("Change: How she sounds").
 *   Reached by the keyboard it shows "Change" in the rule's gap (its name begins with the words it
 *   shows, and "Press Enter to change it." is its description); Enter, Space or F2 opens the line.
 * - **Open:** Enter (Ctrl+Enter for several lines) or leaving the field keeps the change;
 *   Escape drops it. Focus goes back to the line's button. Taken away while open (the record
 *   changed, the page moved on, a secret was covered again), the draft is dropped, never saved.
 * - **Empty:** a line with no words is a faint prompt in its place, never an empty box, and opens
 *   on one click or tap: there is nothing in it to protect.
 *
 * Its words keep their line breaks. The frame reaches 8px outside the line, so a box that clips
 * its contents needs 16px of room on each side of the text (the mock-ups' article does this).
 * The frame is drawn from rules, with a gap for the words, and paints no ground: a mood's
 * background effect shows through it.
 */
export const EditableLine: React.FC<EditableLineProps> = ({
  label,
  value,
  prompt,
  onChange,
  lead,
  children,
  empty: emptyProp,
  multiline = false,
  as: Line = 'p',
  resetOn,
  className = 'rw-body-lg',
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [hint, setHint] = useState<Hint>(null);
  const boxRef = useRef<HTMLElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const promptRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const lastPointer = useRef<string | null>(null);
  /** True from the moment the field opens until its one ending (Enter, Escape, leaving it, another record). */
  const open = useRef(false);
  const refocus = useRef(false);
  const howId = useId();

  // Another record in the same place on the page: its line starts as words, and a draft written
  // for the other record is dropped, never written into this one.
  const [shownFor, setShownFor] = useState(resetOn);
  if (shownFor !== resetOn) {
    setShownFor(resetOn);
    open.current = false;
    setEditing(false);
    setHint(null);
    setDraft(value);
  }

  useEffect(() => {
    if (editing) {
      const field = fieldRef.current;
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    } else if (refocus.current) {
      refocus.current = false;
      (changeRef.current ?? promptRef.current)?.focus();
    }
  }, [editing]);

  // A press anywhere else takes the frame away again.
  useEffect(() => {
    if (hint !== 'pointer' && hint !== 'touch') return;
    const away = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setHint(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [hint]);

  const begin = () => {
    open.current = true;
    setDraft(value);
    setHint(null);
    setEditing(true);
  };

  /** Ends the edit, once. `keep` saves a change; `back` returns focus to the line (not when the reader left it). */
  const finish = (keep: boolean, back: boolean) => {
    if (!open.current) return;
    open.current = false;
    refocus.current = back;
    setEditing(false);
    if (keep && draft !== value) onChange(draft);
  };

  if (editing) {
    return (
      <EditableOpenField
        Line={Line}
        boxRef={boxRef}
        fieldRef={fieldRef}
        label={label}
        prompt={prompt}
        draft={draft}
        lead={lead}
        multiline={multiline}
        className={className}
        onDraftChange={setDraft}
        onFinish={finish}
      />
    );
  }

  if (emptyProp ?? value.trim() === '') {
    return (
      <EditableEmptyPrompt
        Line={Line}
        boxRef={boxRef}
        promptRef={promptRef}
        label={label}
        prompt={prompt}
        howId={howId}
        inline={Line === 'span'}
        className={className}
        onBegin={begin}
      />
    );
  }

  return (
    <Line
      ref={boxRef as React.Ref<never>}
      data-editable-line={label}
      data-hint={hint ?? undefined}
      className={twMerge('relative cursor-text', className)}
      onPointerDown={(event) => {
        lastPointer.current = event.pointerType || null;
      }}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest(INSIDE_CONTROL)) return;
        if (event.detail === 0) begin();
        else setHint(linePressHint(event, lastPointer.current));
      }}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest(INSIDE_CONTROL)) return;
        begin();
      }}
      onKeyDown={(event) => {
        if (event.key === 'F2') {
          event.preventDefault();
          begin();
        } else if (event.key === 'Escape' && hint) {
          setHint(null);
        }
      }}
    >
      {lead && <span className="rw-lead-in rw-accent">{lead}</span>}
      {lead && ' '}
      <span data-line-words="" className="whitespace-pre-line">
        {children ?? value}
      </span>
      <EditableFrameOverlay hint={hint} label={label} changeRef={changeRef} onBegin={begin} onHintChange={setHint} />
    </Line>
  );
};
