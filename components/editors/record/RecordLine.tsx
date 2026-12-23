/**
 * RecordLine: one line of a record's page that reads as text until the reader opens it.
 *
 * How to use it. Give it the line as it reads (`children`), a `label` saying what the line is,
 * and `field`, which draws the line's field while it is open:
 *
 *   <RecordLine label="How they sound" empty={!voice} prompt="How do they sound?"
 *     field={() => <textarea aria-label="How they sound" … />}>
 *     <p className="rw-body-lg"><span className="rw-lead-in rw-accent">How they sound.</span> {voice}</p>
 *   </RecordLine>
 *
 * Most pages never use it directly: `RecordTextLine` (a text field of the record) and
 * `RecordChoiceLine` (a choice from a list) are built on it. Use it directly for a line whose
 * field is more than one box (a tie, a way on, a point of interest).
 *
 * What it does:
 *   - One click frames the line with a faint dashed rule and says "Double-click to change" on
 *     the rule's lower edge. Nothing on the page moves.
 *   - A double click opens the line: `field` takes the place of `children`. So do Enter or F2
 *     with the line's "Change" button focused; that button is the line's one tab stop.
 *   - On a touch screen there is no double click: the first tap frames the line and the words
 *     on the rule are a "Change" button.
 *   - A line with no words (`empty`) is its `prompt`, faint and italic, and opens on ONE click.
 *   - Leaving the field closes it (and `onFieldBlur` tells the page each time focus leaves a
 *     box, so what was typed is saved at once). Escape closes it too, and KEEPS what was typed,
 *     exactly as leaving does: no key throws words away. Ctrl+Enter (Cmd+Enter) closes it from
 *     any field; a one-line field closes itself on Enter with `line.close()`.
 *   - After Enter or Escape, focus goes back to the line's "Change" button.
 *   - The way back (`RecordPutBack.tsx`): when the line closes, `putBack` says how to restore
 *     what it held when it opened, or nothing when nothing changed. A changed line then has a
 *     quiet "Put it back" on its lower edge until the next change on the page (opening another
 *     line and leaving it unchanged is no change), until it opens again, or
 *     until the page shows another record.
 *
 * This is the shared `EditableLine`'s behaviour and drawing, with what a record needs and that
 * part does not offer: links inside the closed line, any field (mentions, a list, several
 * boxes), a way in by touch, and one click on an empty line.
 */
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import { isFocusVisible, linePressHint, type LineHint as Hint } from '@/components/common/page/lineInput';
import { twMerge } from 'tailwind-merge';
import { PutBackButton, usePutBackScope } from './RecordPutBack';

/**
 * Whether a key belongs to an input method still composing a word (Japanese, Chinese, Korean…):
 * its Enter picks the word and its Escape drops the guess. No line handler acts on it.
 */
export function composing(event: React.KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}

export interface RecordLineHandle {
  /** Close the line, keeping what was written. Focus goes back to the line. */
  close: () => void;
}

interface RecordLineProps {
  /** What the line is ("How they sound"): what its "Change" button is called. */
  label: string;
  /** The line as it reads. */
  children?: React.ReactNode;
  /** The line as its field, while it is open. */
  field: (line: RecordLineHandle) => React.ReactNode;
  /** No words yet: the prompt stands in the line's place and one click opens it. */
  empty?: boolean;
  /** The faint question shown while there are no words ("Ways on from here?"). */
  prompt?: string;
  /** The prompt's type style (it has no paragraph of its own to take one from). */
  promptClassName?: string;
  /** Open, when the page decides (a line the page opens itself). Left out, the line keeps its own state. */
  open?: boolean;
  /** Told each time the line opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Start open (a row the reader has just added). */
  defaultOpen?: boolean;
  /**
   * Asked once each time the line closes: how to put back what the line held when it opened
   * (a function bound to those words), or `undefined` when nothing changed. Given one, the
   * line offers "Put it back" beside itself.
   */
  putBack?: () => (() => void) | undefined;
  /** Focus left a box of the open line (for another box, a button beside it, or the page): save what was typed. */
  onFieldBlur?: () => void;
  /** Keep `children` in the page while the field is open, with the field under them. */
  fieldBelow?: boolean;
  /** The line cannot be opened now (a secret that is covered). */
  locked?: boolean;
  /**
   * Whose line this is (the record's id). A page is not remounted between two records of one
   * kind, so a line that keeps its own open state closes itself when this changes. A row keyed
   * by its own id needs none.
   */
  resetOn?: unknown;
  /** Classes for the line's box: its place in the page. */
  className?: string;
}

/** The words on a hint, however it is shown (the shared EditableLine's). */
const HINT_WORDS = 'select-none text-[0.8125rem] font-normal not-italic leading-[18px] text-rw-soft';
const RULE = 'border-dashed border-rw-soft';

/** What a click inside the line may land on without being a click on the line itself. */
const INSIDE_CONTROL = 'a, button, input, textarea, select, [role="dialog"], [role="listbox"]';

/** Focuses the first form control inside `[data-record-field]` and places text carets at the end. */
function focusFieldAtEnd(container: HTMLDivElement | null): void {
  const region = container?.querySelector<HTMLElement>('[data-record-field]');
  if (!region || region.contains(document.activeElement)) return;
  const box = region.querySelector<HTMLElement>('textarea, input, select');
  box?.focus();
  if (box instanceof HTMLTextAreaElement || (box instanceof HTMLInputElement && box.type === 'text')) {
    box.setSelectionRange(box.value.length, box.value.length);
  }
}

function handleOpenLineKey(event: React.KeyboardEvent<HTMLDivElement>, onClose: (back: boolean) => void): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    onClose(true);
    return;
  }
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    onClose(true);
  }
}

function handleClosedLineKey(
  event: React.KeyboardEvent<HTMLDivElement>,
  locked: boolean,
  hint: Hint,
  onBegin: () => void,
  onClearHint: () => void,
): void {
  if (event.key === 'F2' && !locked) {
    event.preventDefault();
    onBegin();
  } else if (event.key === 'Escape' && hint) {
    onClearHint();
  }
}

interface RecordLineFrameProps {
  label: string;
  hint: Hint;
  changeRef: React.RefObject<HTMLButtonElement | null>;
  offered: (() => void) | null;
  putBackButton: React.ReactNode;
  onBegin: () => void;
  onHintChange: React.Dispatch<React.SetStateAction<Hint>>;
}

/** Dashed hint frame, Change tab-stop button, and optional Put-it-back control on a closed RecordLine. */
const RecordLineFrame: React.FC<RecordLineFrameProps> = ({
  label,
  hint,
  changeRef,
  offered,
  putBackButton,
  onBegin,
  onHintChange,
}) => {
  const framed = hint !== null;
  const asButton = hint === 'touch' || hint === 'keys';
  return (
    <span className="pointer-events-none absolute -inset-2 z-10">
      {framed && <span aria-hidden="true" className={`absolute inset-0 border-x border-t ${RULE}`} />}
      <span className="absolute inset-x-0 bottom-0 flex translate-y-1/2 items-center">
        {framed && <span aria-hidden="true" className={`flex-1 border-t ${RULE}`} />}
        {hint === 'pointer' && (
          <span aria-hidden="true" className={`px-2 italic ${HINT_WORDS}`}>
            Double-click to change
          </span>
        )}
        <button
          ref={changeRef}
          type="button"
          data-line-change
          aria-label={`Change: ${label}`}
          className={twMerge(
            HINT_WORDS,
            'inline-flex items-center px-2 underline underline-offset-4 pointer-coarse:min-h-11 before:absolute before:-inset-x-1 before:-inset-y-3.5 pointer-coarse:before:inset-y-0',
            asButton ? 'pointer-events-auto relative text-rw-ink' : 'absolute right-1.5 opacity-0',
          )}
          onClick={onBegin}
          onFocus={(event) => {
            if (isFocusVisible(event.currentTarget)) onHintChange('keys');
          }}
          onBlur={() => onHintChange((was) => (was === 'keys' ? null : was))}
        >
          {asButton && (hint === 'touch' ? 'Change' : 'Press Enter to change')}
        </button>
        {framed && <span aria-hidden="true" className={`w-1.5 border-t ${RULE}`} />}
        {framed && offered && <span aria-hidden="true" className={`order-first w-1.5 border-t ${RULE}`} />}
        {putBackButton}
      </span>
    </span>
  );
};

interface RecordLineEmptyProps {
  boxRef: React.RefObject<HTMLDivElement | null>;
  promptRef: React.RefObject<HTMLButtonElement | null>;
  label: string;
  prompt?: string;
  promptClassName: string;
  howId: string;
  className?: string;
  putBackAlone: React.ReactNode;
  onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  onBegin: () => void;
}

/** One-click faint prompt rendered when a RecordLine has no content yet. */
const RecordLineEmpty: React.FC<RecordLineEmptyProps> = ({
  boxRef,
  promptRef,
  label,
  prompt,
  promptClassName,
  howId,
  className,
  putBackAlone,
  onKeyDown,
  onBegin,
}) => (
  <div ref={boxRef} data-record-line={label} data-empty="true" className={twMerge('relative', className)} onKeyDown={onKeyDown}>
    <button
      ref={promptRef}
      type="button"
      aria-describedby={howId}
      className={twMerge(
        promptClassName,
        'relative block w-full cursor-text text-left italic text-rw-soft hover:text-rw-ink pointer-coarse:min-h-11 before:absolute before:inset-x-0 before:-inset-y-2 pointer-coarse:before:inset-y-0',
      )}
      onClick={onBegin}
    >
      {prompt}
    </button>
    <span id={howId} className="sr-only">
      {label}: not written yet. Press Enter to write it.
    </span>
    {putBackAlone}
  </div>
);

interface UseLinePutBackArgs {
  open: boolean;
  resetOn: unknown;
  label: string;
  lineKey: string;
  putBack?: () => (() => void) | undefined;
  boxRef: React.RefObject<HTMLDivElement | null>;
  changeRef: React.RefObject<HTMLButtonElement | null>;
  promptRef: React.RefObject<HTMLButtonElement | null>;
  refocus: React.MutableRefObject<boolean>;
}

/** Coordinates per-line / page-scoped Put-it-back offers and focus restoration across open/close transitions. */
function useLinePutBack({
  open,
  resetOn,
  label,
  lineKey,
  putBack,
  boxRef,
  changeRef,
  promptRef,
  refocus,
}: UseLinePutBackArgs) {
  const [ownPutBack, setOwnPutBack] = useState<(() => void) | null>(null);
  const [focusBack, setFocusBack] = useState(0);
  const scope = usePutBackScope();
  const scopeRef = useRef(scope);
  const putBackRef = useRef(putBack);
  useLayoutEffect(() => {
    scopeRef.current = scope;
    putBackRef.current = putBack;
  });

  const wasOpen = useRef(open);
  const openedFor = useRef<unknown>(resetOn);
  const [shownFor, setShownFor] = useState(resetOn);
  if (shownFor !== resetOn) {
    setShownFor(resetOn);
    setOwnPutBack(null);
  }

  const handleClosed = () => {
    const restore = openedFor.current === resetOn ? putBackRef.current?.() : undefined;
    if (restore) {
      if (scopeRef.current) scopeRef.current.make({ key: lineKey, label, restore });
      else setOwnPutBack(() => restore);
    }
    if (refocus.current) {
      refocus.current = false;
      (changeRef.current ?? promptRef.current)?.focus();
    }
  };

  useEffect(() => {
    if (open && !wasOpen.current) {
      openedFor.current = resetOn;
      scopeRef.current?.withdraw(lineKey);
      setOwnPutBack(null);
      focusFieldAtEnd(boxRef.current);
    } else if (!open && wasOpen.current) {
      handleClosed();
    }
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => scopeRef.current?.withdraw(lineKey), [lineKey]);

  useEffect(() => {
    if (focusBack === 0) return;
    (changeRef.current ?? promptRef.current ?? boxRef.current?.querySelector<HTMLElement>('button, a[href]'))?.focus();
  }, [focusBack, boxRef, changeRef, promptRef]);

  const scopeOffer = scope?.offer;
  const offered = scope ? (scopeOffer && scopeOffer.key === lineKey && !scopeOffer.inFoot ? scopeOffer.restore : null) : ownPutBack;

  const putItBack = () => {
    if (!offered) return;
    if (scope) scope.withdraw(lineKey);
    else setOwnPutBack(null);
    offered();
    setFocusBack((n) => n + 1);
  };

  return { offered, putItBack };
}

function buildClosedLineHandlers(args: {
  locked: boolean;
  boxRef: React.RefObject<HTMLDivElement | null>;
  lastPointer: React.MutableRefObject<string | null>;
  onBegin: () => void;
  onHintChange: React.Dispatch<React.SetStateAction<Hint>>;
  onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
}) {
  const { locked, boxRef, lastPointer, onBegin, onHintChange, onKeyDown } = args;
  const inLine = (target: EventTarget | null) => Boolean(boxRef.current?.contains(target as Node));
  return {
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
      lastPointer.current = event.pointerType || null;
    },
    onClick: (event: React.MouseEvent<HTMLDivElement>) => {
      if (locked || !inLine(event.target) || (event.target as HTMLElement).closest(INSIDE_CONTROL)) return;
      if (event.detail === 0) onBegin();
      else onHintChange(linePressHint(event, lastPointer.current));
    },
    onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => {
      if (!inLine(event.target) || (event.target as HTMLElement).closest('[data-line-change], [data-put-back]')) return;
      onBegin();
    },
    onKeyDown,
  };
}

function useRecordLineEffects(
  defaultOpen: boolean,
  hint: Hint,
  setHint: React.Dispatch<React.SetStateAction<Hint>>,
  boxRef: React.RefObject<HTMLDivElement | null>,
): void {
  useEffect(() => {
    if (!defaultOpen) return;
    boxRef.current?.querySelector<HTMLElement>('[data-record-field] textarea, [data-record-field] input, [data-record-field] select')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (hint !== 'pointer' && hint !== 'touch') return;
    const away = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setHint(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [boxRef, hint, setHint]);
}

function renderPutBackControls(offered: (() => void) | null, label: string, putItBack: () => void) {
  if (!offered) return { putBackButton: null, putBackAlone: null };
  const putBackButton = <PutBackButton label={label} onPress={putItBack} className="order-first" />;
  const putBackAlone = (
    <span className="pointer-events-none absolute -inset-2 z-10">
      <span className="absolute inset-x-0 bottom-0 flex translate-y-1/2 items-center">{putBackButton}</span>
    </span>
  );
  return { putBackButton, putBackAlone };
}

function handleRecordLineBlur(
  event: React.FocusEvent<HTMLDivElement>,
  open: boolean,
  boxRef: React.RefObject<HTMLDivElement | null>,
  onFieldBlur: (() => void) | undefined,
  close: (back: boolean) => void,
): void {
  if (!open) return;
  onFieldBlur?.();
  const next = event.relatedTarget as Node | null;
  if (next) {
    if (!boxRef.current?.contains(next)) close(false);
    return;
  }
  window.setTimeout(() => {
    const current = boxRef.current;
    if (current && !current.contains(document.activeElement)) close(false);
  }, 0);
}

export const RecordLine: React.FC<RecordLineProps> = ({
  label,
  children,
  field,
  empty = false,
  prompt,
  promptClassName = 'rw-body-lg',
  open: openProp,
  onOpenChange,
  defaultOpen = false,
  putBack,
  onFieldBlur,
  fieldBelow = false,
  locked = false,
  resetOn,
  className,
}) => {
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const [hint, setHint] = useState<Hint>(null);
  const [shownFor, setShownFor] = useState(resetOn);
  if (shownFor !== resetOn) {
    setShownFor(resetOn);
    setOwnOpen(false);
    setHint(null);
  }
  const open = openProp ?? ownOpen;
  useKeepRecordLayout(open);
  const boxRef = useRef<HTMLDivElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const promptRef = useRef<HTMLButtonElement>(null);
  const lastPointer = useRef<string | null>(null);
  const refocus = useRef(false);
  const howId = useId();
  const lineKey = useId();

  const { offered, putItBack } = useLinePutBack({
    open,
    resetOn,
    label,
    lineKey,
    putBack,
    boxRef,
    changeRef,
    promptRef,
    refocus,
  });

  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOwnOpen(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );

  const begin = useCallback(() => {
    if (locked) return;
    setHint(null);
    setOpen(true);
  }, [locked, setOpen]);

  const close = useCallback(
    (back: boolean) => {
      refocus.current = back;
      setOpen(false);
    },
    [setOpen],
  );

  useRecordLineEffects(defaultOpen, hint, setHint, boxRef);

  const { putBackButton, putBackAlone } = renderPutBackControls(offered, label, putItBack);

  const inLine = (target: EventTarget | null) => Boolean(boxRef.current?.contains(target as Node));

  const onBoxKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!inLine(event.target) || composing(event)) return;
    if (open) handleOpenLineKey(event, close);
    else handleClosedLineKey(event, locked, hint, begin, () => setHint(null));
  };

  const onBoxBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    handleRecordLineBlur(event, open, boxRef, onFieldBlur, close);
  };

  if (open) {
    return (
      <div
        ref={boxRef}
        data-record-line={label}
        data-open="true"
        className={twMerge('relative', className)}
        onKeyDown={onBoxKeyDown}
        onBlur={onBoxBlur}
        onMouseDown={(event) => {
          if ((event.target as HTMLElement).closest('button')) event.preventDefault();
        }}
      >
        {fieldBelow && children}
        <div data-record-field>{field({ close: () => close(true) })}</div>
      </div>
    );
  }

  if (empty) {
    return (
      <RecordLineEmpty
        boxRef={boxRef}
        promptRef={promptRef}
        label={label}
        prompt={prompt}
        promptClassName={promptClassName}
        howId={howId}
        className={className}
        putBackAlone={putBackAlone}
        onKeyDown={onBoxKeyDown}
        onBegin={begin}
      />
    );
  }

  const closedHandlers = buildClosedLineHandlers({
    locked,
    boxRef,
    lastPointer,
    onBegin: begin,
    onHintChange: setHint,
    onKeyDown: onBoxKeyDown,
  });

  return (
    <div
      ref={boxRef}
      data-record-line={label}
      data-hint={hint ?? undefined}
      className={twMerge('relative', locked ? undefined : 'cursor-text', className)}
      {...closedHandlers}
    >
      {children}
      {!locked && (
        <RecordLineFrame
          label={label}
          hint={hint}
          changeRef={changeRef}
          offered={offered}
          putBackButton={putBackButton}
          onBegin={begin}
          onHintChange={setHint}
        />
      )}
      {locked && putBackAlone}
    </div>
  );
};
