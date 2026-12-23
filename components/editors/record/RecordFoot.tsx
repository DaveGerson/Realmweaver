/**
 * RecordFoot: the last line of a record's page.
 *
 * How to use it. Put the page's few actions inside, most wanted first, as `TextButton`s:
 *
 *   <RecordFoot askAi={{ label: 'Ask the AI to rework them', lines, onAsk }}>
 *     <TextButton onClick={remove}>Delete</TextButton>
 *   </RecordFoot>
 *
 * What it does. On the left it says how a line is changed ("Double-click a
 * line to change it."; on a touch screen, how that is done by touch; and always, from the
 * keyboard). On the right are the page's actions as words. `askAi` adds the AI's door in the
 * rubric: pressed, it asks which line and hands the answer to `onAsk`, and the page opens that
 * line with the AI's steer line under it (`RecordReworkScope`). A preview passes no Delete and
 * nothing a draft cannot do. When the page's latest change took a line away (a row emptied),
 * the foot offers it back.
 */
import React, { useEffect, useRef, useState } from 'react';
import { TextButton } from '@/components/common/page';
import { usePutBackScope } from './RecordPutBack';

export interface AskAiLine {
  /** The stored field the AI reworks. */
  field: string;
  /** What the line is, in the page's words ("What they want"). */
  label: string;
}

interface RecordFootProps {
  /** The AI's door: its words, the lines it can rework, and what to do with the reader's pick. */
  askAi?: { label: string; lines: readonly AskAiLine[]; onAsk: (field: string) => void };
  /** The page's other actions, as `TextButton`s. */
  children?: React.ReactNode;
  /** What an action opens in place, under the foot's line (the words for "Add a person here"). */
  below?: React.ReactNode;
}

export const RecordFoot: React.FC<RecordFootProps> = ({ askAi, children, below }) => {
  const [choosing, setChoosing] = useState(false);
  const askRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  const footRef = useRef<HTMLElement>(null);
  const putBack = usePutBackScope();
  const footOffer = putBack?.offer?.inFoot ? putBack.offer : null;

  useEffect(() => {
    if (choosing) listRef.current?.querySelector<HTMLElement>('button')?.focus();
    else if (back.current) {
      back.current = false;
      askRef.current?.focus();
    }
  }, [choosing]);

  return (
    <footer ref={footRef} className="flex flex-col gap-2 border-t border-rw-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="rw-label">
          <span className="pointer-coarse:hidden">Double-click a line to change it.</span>
          <span className="hidden pointer-coarse:inline">Tap a line, then “Change”, to change it.</span>{' '}
          <span data-foot-keys>From the keyboard, Tab to a line and press Enter.</span>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {footOffer && (
            <TextButton
              underline
              className="pointer-coarse:min-h-11"
              onClick={() => {
                putBack?.withdraw(footOffer.key);
                footOffer.restore();
                // The button goes with the offer: the reader stays in the foot.
                requestAnimationFrame(() => footRef.current?.querySelector<HTMLElement>('button')?.focus());
              }}
            >
              {`Put back ${footOffer.label}`}
            </TextButton>
          )}
          {askAi && !choosing && (
            <TextButton
              ref={askRef}
              tone="rubric"
              className="rounded-lg border border-rw-rule bg-rw-paper/80 px-3 hover:border-rw-rubric hover:bg-rw-plate"
              onClick={() => setChoosing(true)}
            >
              {askAi.label}
            </TextButton>
          )}
          {children}
        </div>
      </div>
      {askAi && choosing && (
        <div
          ref={listRef}
          role="group"
          aria-label="Which line should the AI rework?"
          className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-rw-rule bg-rw-paper/75 px-3.5 py-2"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            back.current = true;
            setChoosing(false);
          }}
        >
          <p className="rw-label">Which line should the AI rework?</p>
          {askAi.lines.map((line) => (
            <TextButton
              key={line.field}
              tone="ink"
              underline
              onClick={() => {
                setChoosing(false);
                askAi.onAsk(line.field);
              }}
            >
              {line.label}
            </TextButton>
          ))}
          <TextButton
            onClick={() => {
              back.current = true;
              setChoosing(false);
            }}
          >
            Never mind
          </TextButton>
        </div>
      )}
      {below}
    </footer>
  );
};
