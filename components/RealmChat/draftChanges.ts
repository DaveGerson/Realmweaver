/**
 * What an approved RealmChat draft writes back to a record that is already in the campaign. Open it when approving a
 * chat edit undoes words the GM wrote, or leaves out ones the chat changed.
 *
 */

import { deepEqual } from '@/utils/deepEqual';
import type { Campaign, DraftEntity } from '../../types/index';
import { inWords } from './draftReply';

/** A record's fields by name, whatever kind of record it is. */
type RecordData = Record<string, unknown>;

/** What to save from an approved draft, and what to leave as the GM has it. */
interface DraftChanges {
  /** The fields the chat changed, to save. */
  changes: RecordData;
  /** Fields changed in the draft and, since then, on the record's own page too: the GM has to choose. */
  keptByGm: string[];
}

/**
 * The record a draft is compared with once the chat has answered again. A field it has just rewritten moves on to the
 * words stored now only when those are the words it was sent (`sent`, or the campaign itself when it had no draft).
 * Otherwise it wrote over text it never read, and approving has to ask.
 */
function comparisonAfter(shown: DraftEntity, draft: RecordData, stored: RecordData, sent?: RecordData): RecordData {
  const previous = shown.data as RecordData;
  const next = { ...shown.loaded };
  for (const [field, value] of Object.entries(draft)) {
    if (!deepEqual(value, previous[field]) && deepEqual((sent ?? stored)[field], stored[field])) next[field] = stored[field];
  }
  return next;
}

/**
 * Compares a draft with `loaded`, the words each field was written from (`comparisonAfter`), and with `stored`, the
 * record now. A draft holds every field, so saving it whole would put back old text wherever the GM has been writing
 * meanwhile.
 */
function draftChanges(draft: RecordData, loaded: RecordData, stored: RecordData): DraftChanges {
  const changes: RecordData = {};
  const keptByGm: string[] = [];
  for (const [field, value] of Object.entries(draft)) {
    if (field === 'id' || deepEqual(value, loaded[field]) || deepEqual(value, stored[field])) continue;
    if (deepEqual(stored[field], loaded[field])) changes[field] = value;
    else keptByGm.push(field);
  }
  return { changes, keptByGm };
}

/** The record in the campaign that a draft would change, if there is one. */
export function storedRecord(campaign: Campaign, id: string): RecordData | undefined {
  for (const list of [campaign.npcs, campaign.locations, campaign.factions, campaign.items, campaign.adventures, campaign.articles]) {
    const record = list.find(entry => entry.id === id);
    if (record) return record as unknown as RecordData;
  }
  return undefined;
}

/**
 * A draft about to be sent with a question: every field nobody has changed in the chat gets the words now on the
 * record's page, so the chat writes from those.
 */
export function caughtUp(draft: DraftEntity, campaign: Campaign): DraftEntity {
  const stored = storedRecord(campaign, draft.id);
  const { loaded } = draft;
  if (!stored || !loaded) return draft;
  const words = draft.data as RecordData;
  const untouched = Object.keys({ ...words, ...stored }).filter(field => deepEqual(words[field], loaded[field]));
  const latest = Object.fromEntries(untouched.map(field => [field, stored[field]]));
  return { ...draft, data: { ...words, ...latest }, loaded: { ...loaded, ...latest } } as DraftEntity;
}

/**
 * A draft as a reply left it, with the record its words were written from (`DraftEntity.loaded`). `shown` is the draft
 * before the reply and `sent` the one that went with the question; `campaign` is as it stood when the question was
 * sent. A record the chat edits without the GM loading it first gets the fields the reply left out, so its draft is
 * whole.
 */
export function withLoaded(draft: DraftEntity, shown: DraftEntity | undefined, sent: DraftEntity | undefined, campaign: Campaign): DraftEntity {
  const stored = storedRecord(campaign, draft.id);
  if (!stored) return draft;
  if (!shown?.loaded) return { ...draft, data: { ...stored, ...draft.data }, loaded: stored } as DraftEntity;
  return { ...draft, loaded: comparisonAfter(shown, draft.data as RecordData, stored, sent?.data as RecordData | undefined) };
}

/**
 * What approving a draft of a saved record saves, and what the chat's log and the GM are told. No `log`: nothing to
 * save. `left` is the draft to keep open when the record's page has newer words for a field it changes: it holds both
 * versions apart, so approving it again is the GM's choice to replace them.
 */
export function approvedEdit(draft: DraftEntity, stored: RecordData) {
  const words = draft.data as RecordData;
  const { changes, keptByGm } = draftChanges(words, draft.loaded ?? stored, stored);
  const name = String(changes.name || changes.title || stored.name || stored.title);
  const changed = Object.keys(changes).length > 0;
  const now = { ...stored, ...changes };
  const left = keptByGm.length > 0
    ? {
      ...draft, data: { ...now, ...Object.fromEntries(keptByGm.map(field => [field, words[field]])) }, loaded: now, undecided: keptByGm,
    } as DraftEntity
    : null;
  return { changes, log: changed ? `Updated ${draft.type}: ${name}` : null, note: approvalNote(name, changed, keptByGm), left };
}

/** What approving an edit did, in words: what was saved, and which newer words on the record's page were left alone. */
function approvalNote(name: string, changed: boolean, keptByGm: string[]): string {
  if (keptByGm.length > 0) {
    return `${changed ? `I've updated "${name}" in the campaign.` : `Nothing in "${name}" has changed yet.`} ${choiceNote(keptByGm)}`;
  }
  return changed ? `I've updated "${name}" in the campaign.` : `"${name}" already reads that way, so there was nothing to change.`;
}

const choiceNote = (fields: string[]) =>
  `You changed its ${inWords(fields)} on its own page after this draft was started, so those words stay for now. Approve again to use this draft's version instead.`;

/** The choice an open draft still leaves the GM, until its words and those on the record's page agree. */
export function undecidedNote(draft: DraftEntity, campaign: Campaign): string | undefined {
  const stored = storedRecord(campaign, draft.id);
  const words = draft.data as RecordData;
  const fields = stored ? (draft.undecided ?? []).filter(field => !deepEqual(words[field], stored[field])) : [];
  return fields.length > 0 ? choiceNote(fields) : undefined;
}
