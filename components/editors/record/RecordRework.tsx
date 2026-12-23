/**
 * RecordRework: "Ask the AI to rework this", under a line's open field.
 *
 * How to use it. Put it inside the field of a `RecordLine` (a `RecordTextLine` does it when it
 * is given `rework`), with what the AI needs to know and what to do with the words it writes:
 *
 *   <RecordRework label="Description" fieldName="description" value={text} entityId={npc.id}
 *     entityType="NPC" entityContext={context} isMockMode={isMockMode} onKeep={(next) => …} />
 *
 * What it does. It is the per-field rework the form's sparkle button had, in the page's words:
 * one text link; pressed, a ruled line for an optional steer and "Rework it"; then the AI's
 * words, shown under the field and not yet in it, with "Keep it" and "Leave it as it was".
 * Nothing is written until "Keep it". The request is `RegenerateButton`'s own
 * (`regenerateField`), run through `useAiRequest`: closing the line, another record or leaving
 * the page drops an answer still on its way.
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import { QuietLine, TextButton } from '@/components/common/page';
import { regenerateField } from '@/components/common/RegenerateButton';
import { useAiRequest } from '@/hooks/useAiRequest';
import { INLINE_ACTION, SMALL_FIELD } from './recordStyles';
import { composing } from './RecordLine';

export interface ReworkContext {
  /** The record the field belongs to. */
  entityId: string;
  /** "NPC", "Location": what the AI is told the record is. */
  entityType: string;
  /** The record in a few lines (`buildEntityContext`). */
  entityContext: string;
  isMockMode: boolean;
  campaignContext?: string;
}

interface RecordReworkProps extends ReworkContext {
  /** What the line is, for the group's name ("Description"). */
  label: string;
  /** The stored field's name, as the AI is told it ("description"). */
  fieldName: string;
  /** The words as they stand. */
  value: string;
  /** The reader kept the AI's words. */
  onKeep: (next: string) => void;
  /** Start with the steer line showing (the page's "Ask the AI to rework…" opened this line). */
  startAsking?: boolean;
}

type Stage = 'idle' | 'asking' | 'writing' | 'shown';

export const RecordRework: React.FC<RecordReworkProps> = ({
  label,
  fieldName,
  value,
  onKeep,
  startAsking = false,
  entityId,
  entityType,
  entityContext,
  isMockMode,
  campaignContext,
}) => {
  const [stage, setStage] = useState<Stage>(startAsking ? 'asking' : 'idle');
  useKeepRecordLayout(stage !== 'idle');
  const [steer, setSteer] = useState('');
  const [written, setWritten] = useState('');
  const [failed, setFailed] = useState(false);
  const request = useAiRequest<string>();
  const { cancel } = request;
  const boxRef = useRef<HTMLDivElement>(null);
  const steerId = useId();

  // Another record in the same place on the page: whatever is here is the last one's.
  const shownFor = useRef(entityId);
  useLayoutEffect(() => {
    if (shownFor.current === entityId) return;
    shownFor.current = entityId;
    cancel();
    setStage('idle');
    setSteer('');
    setWritten('');
    setFailed(false);
  }, [entityId, cancel]);

  // Each step puts the reader on its first control: the one they pressed is gone.
  const stageShown = useRef(stage);
  useEffect(() => {
    if (stageShown.current === stage) return;
    stageShown.current = stage;
    const box = boxRef.current;
    if (!box) return;
    const target =
      stage === 'asking'
        ? box.querySelector<HTMLElement>('input')
        : stage === 'idle'
          ? // Done with the AI: back in the line's own field.
            box.closest('[data-record-field]')?.querySelector<HTMLElement>('textarea, input, select') ?? box.querySelector<HTMLElement>('button')
          : box.querySelector<HTMLElement>('button');
    target?.focus();
  }, [stage]);

  // Opened by the page's own "Ask the AI…": the steer line takes the reader.
  useEffect(() => {
    if (startAsking) boxRef.current?.querySelector<HTMLElement>('input')?.focus();
    // Only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rework = async () => {
    setStage('writing');
    setFailed(false);
    const outcome = await request.run(signal =>
      regenerateField({ fieldName, currentValue: value, entityType, entityContext, isMockMode, campaignContext, instruction: steer, signal }),
    );
    // Stopped, another record, or the line closed: the answer is nobody's.
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      console.error('[RecordRework] The rework failed:', outcome.error);
      setFailed(true);
      setStage('asking');
      return;
    }
    setWritten(outcome.data);
    setStage('shown');
  };

  const leave = () => {
    cancel();
    setStage('idle');
    setSteer('');
    setWritten('');
    setFailed(false);
  };

  return (
    <div
      ref={boxRef}
      role="group"
      aria-label={`Rework with the AI: ${label}`}
      className="mt-1 flex flex-col gap-1 text-[1rem] not-italic leading-normal"
      onKeyDown={(event) => {
        // Escape here leaves the AI and stays in the line: the line's own Escape would close it.
        if (event.key !== 'Escape' || stage === 'idle' || composing(event)) return;
        event.preventDefault();
        event.stopPropagation();
        leave();
      }}
    >
      {stage === 'idle' && (
        <div>
          <TextButton size="inline" tone="rubric" underline className={INLINE_ACTION} onClick={() => setStage('asking')}>
            Ask the AI to rework this
          </TextButton>
        </div>
      )}

      {failed && (
        <p role="alert" className="rw-label">
          The AI could not rework this. Try again.
        </p>
      )}

      {stage === 'asking' && (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
          <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
            <label htmlFor={steerId} className="rw-label">
              Anything to steer it? (optional)
            </label>
            <input
              id={steerId}
              type="text"
              placeholder="Make it more sinister"
              value={steer}
              className={SMALL_FIELD}
              onChange={(event) => setSteer(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
                event.preventDefault();
                void rework();
              }}
            />
          </div>
          <TextButton tone="ink" underline onClick={() => void rework()}>
            Rework it
          </TextButton>
          <TextButton onClick={leave}>Never mind</TextButton>
        </div>
      )}

      {stage === 'writing' && (
        <QuietLine
          action={
            <TextButton size="inline" underline className={INLINE_ACTION} onClick={leave}>
              Stop
            </TextButton>
          }
        >
          <span role="status">The AI is reworking this…</span>
        </QuietLine>
      )}

      {stage === 'shown' && (
        <>
          <p className="rw-label">The AI suggests, in place of the words above:</p>
          <p className="rw-body whitespace-pre-wrap">
            <span className="bg-rw-plate box-decoration-clone px-1.5">{written}</span>
          </p>
          <div className="flex flex-wrap gap-x-6">
            <TextButton
              tone="ink"
              underline
              onClick={() => {
                onKeep(written);
                leave();
              }}
            >
              Keep it
            </TextButton>
            <TextButton onClick={leave}>Leave it as it was</TextButton>
          </div>
        </>
      )}
    </div>
  );
};
