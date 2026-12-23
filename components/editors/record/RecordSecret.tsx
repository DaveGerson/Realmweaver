/**
 * RecordSecret: a record's GM-only text, as the page's spoiler, that can be changed in place.
 *
 * How to use it. Give it the page's draft and the secret's field:
 *
 *   <RecordSecret draft={draft} field="secrets" lead="What they hide." label="What they hide"
 *     prompt="What do they hide?" onNavigate={onNavigate} reworkAs="secrets" />
 *
 * What it does (the owner's pick UI-13). The words are the shared `Spoiler`: covered each time
 * the page opens and each time it shows another record, opened with "Open it", covered again
 * with "Cover it again"; while covered they are not in the page. Opened, the words are a line
 * like any other: one click frames it, a double click turns it into its field. The field stands
 * under the spoiler's lead-in, and covering the spoiler closes it. A secret with no words yet
 * is a faint prompt that opens on one click, and stays open to read once it has been written.
 */
import React, { useEffect, useRef, useState } from 'react';
import { MentionInput } from '@/components/common/MentionInput';
import { Spoiler } from '@/components/common/page';
import { RecordLine } from './RecordLine';
import { RecordRework } from './RecordRework';
import { useAskedRework } from './RecordTextLine';
import { RecordLinkedText } from './RecordLink';
import { LINE_FIELD } from './recordStyles';
import type { Navigate } from './RecordTies';
import type { RecordDraft } from './useRecordDraft';

type Tracked = { id: string; mentionedEntityIds?: string[] };

interface RecordSecretProps<T extends Tracked> {
  draft: RecordDraft<T>;
  /** The GM-only text field. */
  field: keyof T & string;
  /** The italic words that stay in view while it is covered ("What they hide."). They must give nothing away. */
  lead: string;
  /** What the line is ("What they hide"). */
  label: string;
  /** The faint question while there is no secret ("What do they hide?"). */
  prompt: string;
  onNavigate?: Navigate;
  /** Offer the AI's rework, under this stored field's name. */
  reworkAs?: string;
}

/** Tells the page whether the spoiler is open: it is only in the page while the secret is. */
const Uncovered: React.FC<{ onChange: (shown: boolean) => void }> = ({ onChange }) => {
  useEffect(() => {
    onChange(true);
    return () => onChange(false);
    // `onChange` is a state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
};

export function RecordSecret<T extends Tracked>({ draft, field, lead, label, prompt, onNavigate, reworkAs }: RecordSecretProps<T>): React.ReactElement {
  const stored = (draft.form as Record<string, unknown>)[field];
  const value = typeof stored === 'string' ? stored : '';
  const recordId = draft.form.id;
  const [open, setOpen] = useState(false);
  const [uncovered, setUncovered] = useState(false);
  /** The record whose secret the GM has asked to see without pressing "Open it": they wrote it, or sent the AI to it. */
  const [shownFor, setShownFor] = useState<string | null>(null);
  const openedWith = useRef(value);
  const { scope, asking, done } = useAskedRework(reworkAs, () => {
    openedWith.current = value;
    setShownFor(recordId);
    setOpen(true);
  });

  // Another record in the same place: its secret starts covered and its line closed.
  const [seenId, setSeenId] = useState(recordId);
  if (seenId !== recordId) {
    setSeenId(recordId);
    setOpen(false);
    setUncovered(false);
  }

  const write = (next: string) => draft.write(field, next as T[typeof field]);
  const empty = value.trim() === '';
  const asked = shownFor === recordId;

  // "Cover it again" (seen as the spoiler going from open to covered between two paints, so a
  // development double-mount is not mistaken for it): it is no longer asked for, and the field
  // goes with the words.
  const wasUncovered = useRef(false);
  useEffect(() => {
    if (wasUncovered.current && !uncovered) {
      setShownFor(null);
      if (open && !empty) {
        draft.flush();
        done();
        setOpen(false);
      }
    }
    wasUncovered.current = uncovered;
    // Only the spoiler's own change matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uncovered]);

  return (
    <RecordLine
      label={label}
      empty={empty}
      prompt={prompt}
      open={open}
      // Covered, the line is the spoiler's own "Open it" and nothing else.
      locked={!empty && !uncovered && !asked}
      fieldBelow={!empty || asked}
      onOpenChange={(next) => {
        if (next) {
          openedWith.current = value;
          // Written here and now: it stays open to read once the field closes.
          if (empty) setShownFor(recordId);
        } else {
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
      resetOn={recordId}
      field={() => (
        <div className="rw-body-lg">
          {empty && !asked && <span className="rw-lead-in rw-accent block">{lead}</span>}
          <MentionInput
            look="page"
            aria-label={label}
            value={value}
            onChange={write}
            onMentionedIdsChange={draft.onMentionedIds(field)}
            initialMentions={draft.mentionCandidates}
            placeholder={`${prompt} Type @ to name someone.`}
            rows={3}
            textareaClassName={LINE_FIELD}
          />
          {reworkAs && scope && (
            <RecordRework
              {...scope}
              label={label}
              fieldName={reworkAs}
              value={value}
              startAsking={asking}
              onKeep={(next) => {
                draft.writeNow({ [field]: next } as Partial<T>);
              }}
            />
          )}
        </div>
      )}
    >
      {(!empty || asked) && (
        // Remounted when the GM asks to see it, so it starts open then and covered otherwise.
        <Spoiler key={asked ? 'asked' : 'covered'} lead={lead} resetOn={recordId} defaultOpen={asked}>
          <Uncovered onChange={setUncovered} />
          {open ? (
            // The words are in the field below; the spoiler's tinted box closes to nothing.
            <span className="-mx-1.5 inline-block w-0" />
          ) : onNavigate ? (
            <RecordLinkedText text={value} onNavigate={onNavigate} />
          ) : (
            value
          )}
        </Spoiler>
      )}
    </RecordLine>
  );
}
