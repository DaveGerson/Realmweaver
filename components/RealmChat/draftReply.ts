/**
 * Puts a RealmChat reply's drafts beside the ones on screen. The GM may have edited a draft while the reply was being
 * written: their words stay, and the reply fills the rest.
 *
 */
import { deepEqual } from '@/utils/deepEqual';
import { newId } from '@/utils/newId';
import type { DraftEntity } from '../../types/index';

type Fields = Record<string, unknown>;

const fieldsOf = (draft: DraftEntity) => draft.data as Fields;

/** "a", "a and b", "a, b and c": field names in words. */
export function inWords(fields: string[]): string {
  const words = fields.map((field) => field.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`));
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0];
}

const nameOf = (fields: Fields) => String(fields.name || fields.title || 'this draft');

/** The draft with the reply's fields, except those the GM changed since `before`; and what to tell them, if anything. */
function mergeReply(reply: DraftEntity, now: DraftEntity, before: Fields): { draft: DraftEntity; keptNote?: string; draftNote?: string } {
  const mine = fieldsOf(now);
  const theirs = fieldsOf(reply);
  const edited = Object.keys(mine).filter((field) => !deepEqual(mine[field], before[field]));
  const leftOut = edited.filter((field) => field in theirs && !deepEqual(theirs[field], mine[field]) && !deepEqual(theirs[field], before[field]));
  // `mine` comes first: the AI's schema has no place for some fields, such as aliases, so a reply never sends them back.
  const data = { ...mine, ...theirs, ...Object.fromEntries(edited.map((field) => [field, mine[field]])) };
  const draft = { ...now, data } as DraftEntity;
  if (leftOut.length === 0) return { draft, draftNote: deepEqual(data, mine) ? undefined : 'RealmChat’s answer has updated this draft.' };
  const keptNote = `You changed "${nameOf(mine)}" while RealmChat was answering, so it kept your ${inWords(leftOut)} and left its own version out.`;
  return { draft, keptNote, draftNote: keptNote };
}

/** What a reply did: the drafts now, what to say in the talk, and what to say beside each draft it changed, by id. */
export interface AddedReply {
  drafts: DraftEntity[];
  talkNotes: string[];
  draftNotes: Record<string, string>;
}

/** `asked` is the drafts as they were sent with the question; `shown` is the drafts now. */
export function addReply(replied: DraftEntity[], asked: DraftEntity[], shown: DraftEntity[]): AddedReply {
  const drafts = new Map(shown.map((draft) => [draft.id, draft]));
  const talkNotes: string[] = [];
  const draftNotes: Record<string, string> = {};
  for (const reply of replied) {
    const now = shown.find((draft) => draft.id === reply.id);
    const sent = asked.find((draft) => draft.id === reply.id && draft.type === reply.type);
    if (sent && !now) {
      talkNotes.push(`You had already approved or discarded "${nameOf(fieldsOf(sent))}", so I did not bring it back.`);
    } else if (!now) {
      drafts.set(reply.id, reply);
    } else if (now.type !== reply.type) {
      // The AI gave a new thing an id already in use: show both.
      const id = newId();
      drafts.set(id, { ...reply, id });
    } else {
      const before = (sent?.data ?? now.loaded ?? now.data) as Fields;
      const { draft, keptNote, draftNote } = mergeReply(reply, now, before);
      drafts.set(reply.id, draft);
      if (keptNote) talkNotes.push(keptNote);
      if (draftNote) draftNotes[reply.id] = draftNote;
    }
  }
  return { drafts: [...drafts.values()], talkNotes, draftNotes };
}
