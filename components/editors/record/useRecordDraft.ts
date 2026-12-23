/**
 * useRecordDraft: a record's page keeps what is being typed here, and saves it.
 *
 * How to use it. Call it once at the top of a record's page with the record, the store's
 * `onUpdate(id, changes)` and the names of the fields that take `@` mentions:
 *
 *   const draft = useRecordDraft({ record: npc, onUpdate, campaign, mentionFields: ['description'] });
 *
 * Then read the record from `draft.form` and change it only through:
 *   - `draft.write(field, value)` for anything being typed (text, or a list one of whose rows is
 *     being typed in). The page shows it at once; the store gets it a moment later, and always
 *     before the page shows another record, closes, or the tab goes away (`useDebouncedFieldCommit`).
 *   - `draft.writeNow(changes)` for a finished change: a choice from a list, a row added or
 *     removed, text the AI wrote and the reader kept.
 *   - `draft.flush()` when a line closes, so the store is current the moment it reads as text again.
 *   - `draft.hold(changes)` for the rare change the caller saves itself (an answer that belongs
 *     to a named document): the page shows it; nothing is written.
 *
 * `RecordTextLine` and `RecordChoiceLine` take the draft and a field name and do this themselves.
 * A page is not remounted between two records of one kind, so nothing here is kept per mount:
 * the form follows the record it is handed, field by field (`reconcileEntityFormData`), and a
 * late write for the previous record never lands on the next one.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Campaign } from '@/types/index';
import { reconcileEntityFormData } from '@/utils/formReconciliation';
import { useDebouncedFieldCommit } from '@/hooks/useDebouncedFieldCommit';
import {
  findMentionedIdsInText,
  resolveMentionCandidates,
  type MentionCandidate,
} from '@/components/common/MentionInput';

interface MentionTracked {
  id: string;
  mentionedEntityIds?: string[];
}

interface UseRecordDraftOptions<T extends MentionTracked> {
  record: T;
  onUpdate: (id: string, changes: Partial<T>) => void;
  /** The open document, to resolve the names the record already mentions. */
  campaign?: Campaign;
  /** The text fields that take `@` mentions. A stable array (a module constant). */
  mentionFields?: ReadonlyArray<keyof T & string>;
}

export interface RecordDraft<T extends MentionTracked> {
  /** The record as the page shows it: what is stored, with what is being typed on top. */
  form: T;
  /** Something being typed: shown at once, saved a moment later and always before the page moves on. */
  write: <K extends keyof T & string>(field: K, value: T[K]) => void;
  /** A finished change: shown and saved at once. */
  writeNow: (changes: Partial<T>) => void;
  /** Save now whatever `write` is still holding. */
  flush: () => void;
  /** Show a change the caller saves itself. Nothing is written. */
  hold: (changes: Partial<T>) => void;
  /** The names this record already mentions, to seed a `MentionInput`. */
  mentionCandidates: MentionCandidate[];
  /** A `MentionInput`'s `onMentionedIdsChange` for one field: keeps `mentionedEntityIds` the union of every field's. */
  onMentionedIds: (field: string) => (ids: string[]) => void;
}

const NO_FIELDS: readonly string[] = [];
const idsKey = (byField: Record<string, string[]>) =>
  Array.from(new Set(Object.values(byField).flat())).sort().join(String.fromCharCode(0));

export function useRecordDraft<T extends MentionTracked>({
  record,
  onUpdate,
  campaign,
  mentionFields = NO_FIELDS as ReadonlyArray<keyof T & string>,
}: UseRecordDraftOptions<T>): RecordDraft<T> {
  const [form, setForm] = useState(record);
  // The record last reconciled against. A new one is merged in before anything is painted, so
  // the page never shows one record's typed text under another record's name.
  const [seen, setSeen] = useState(record);
  if (seen !== record) {
    setSeen(record);
    setForm((prev) => reconcileEntityFormData(prev, seen, record));
  }

  const { commit, flush } = useDebouncedFieldCommit<T>(record.id, onUpdate);
  const id = record.id;

  const write = useCallback(
    <K extends keyof T & string>(field: K, value: T[K]) => {
      setForm((prev) => (prev.id === id ? ({ ...prev, [field]: value } as T) : prev));
      commit(field, value);
    },
    [commit, id],
  );

  const writeNow = useCallback(
    (changes: Partial<T>) => {
      // Typed text still waiting goes first: it must never land on top of this change.
      flush();
      setForm((prev) => (prev.id === id ? { ...prev, ...changes } : prev));
      onUpdate(id, changes);
    },
    [flush, id, onUpdate],
  );

  const hold = useCallback(
    (changes: Partial<T>) => setForm((prev) => (prev.id === id ? { ...prev, ...changes } : prev)),
    [id],
  );

  // --- @ mentions, across every field that takes them ---
  const mentionCandidates = useMemo(
    () => resolveMentionCandidates(campaign, record.mentionedEntityIds),
    [campaign, record.mentionedEntityIds],
  );
  const seedIds = (): Record<string, string[]> => {
    const byField: Record<string, string[]> = {};
    for (const field of mentionFields) {
      const text = (record as Record<string, unknown>)[field];
      byField[field] = findMentionedIdsInText(typeof text === 'string' ? text : '', mentionCandidates);
    }
    return byField;
  };
  // Each field's ids, in a ref: nothing renders from them, and the merged set must be written
  // to the store from an event, never from inside a state updater (StrictMode runs those twice).
  const idsByField = useRef<Record<string, string[]>>(null as unknown as Record<string, string[]>);
  if (idsByField.current === null) idsByField.current = seedIds();
  // The merged set last written: a `MentionInput` reports on every keystroke, changed or not.
  const lastKey = useRef<string>(idsKey(idsByField.current));
  // Another record under the same mounted page: start again from its own text. Keyed on the id
  // alone, so a recomputed candidate list does not drop mentions made in this sitting.
  useEffect(() => {
    idsByField.current = seedIds();
    lastKey.current = idsKey(idsByField.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const onMentionedIds = useCallback(
    (field: string) => (ids: string[]) => {
      const next = { ...idsByField.current, [field]: ids };
      idsByField.current = next;
      const merged = Array.from(new Set(Object.values(next).flat()));
      const key = merged.slice().sort().join(String.fromCharCode(0));
      if (key === lastKey.current) return;
      lastKey.current = key;
      setForm((prev) => (prev.id === id ? { ...prev, mentionedEntityIds: merged } : prev));
      onUpdate(id, { mentionedEntityIds: merged } as Partial<T>);
    },
    [id, onUpdate],
  );

  return { form, write, writeNow, flush, hold, mentionCandidates, onMentionedIds };
}
