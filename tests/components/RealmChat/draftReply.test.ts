/** What a RealmChat reply changes in a draft the GM edited, or loaded, while it was being written. */
import { describe, expect, it } from 'vitest';
import { addReply } from '../../../components/RealmChat/draftReply';
import type { DraftEntity } from '../../../types/index';

const draft = (data: object, over: object = {}) => ({ id: 'ash', type: 'npc', status: 'draft', data, ...over }) as DraftEntity;

describe('addReply', () => {
  it('takes the reply when the GM changed nothing, and keeps the fields it leaves out', () => {
    const before = draft({ name: 'Ash', traits: 'Calm', aliases: ['Red Tam'] });
    const { drafts, talkNotes, draftNotes } = addReply([draft({ name: 'Ashe', traits: 'Wild' })], [before], [before]);
    expect(drafts).toEqual([draft({ name: 'Ashe', traits: 'Wild', aliases: ['Red Tam'] })]);
    expect(talkNotes).toEqual([]);
    expect(draftNotes).toEqual({ ash: 'RealmChat’s answer has updated this draft.' });
  });

  it('keeps every field the GM changed, and names only those the reply also changed', () => {
    const before = draft({ name: 'Ash', voiceNotes: 'Low', traits: 'Calm', secrets: 'None' });
    const mine = draft({ name: 'Ash', voiceNotes: 'High', traits: 'Proud', secrets: 'Many' });
    const reply = draft({ name: 'Ashe', voiceNotes: 'Hoarse', traits: 'Wild', secrets: 'None' });
    const { drafts, talkNotes, draftNotes } = addReply([reply], [before], [mine]);
    expect(drafts[0].data).toEqual({ name: 'Ashe', voiceNotes: 'High', traits: 'Proud', secrets: 'Many' });
    expect(talkNotes).toEqual(['You changed "Ash" while RealmChat was answering, so it kept your voice notes and traits and left its own version out.']);
    expect(draftNotes.ash).toBe(talkNotes[0]);
  });

  it('compares a record loaded into the chat meanwhile with the record as it was loaded', () => {
    const loaded = { name: 'Ash', voiceNotes: 'Low', traits: 'Calm' };
    const mine = draft({ ...loaded, traits: 'Proud' }, { loaded });
    const { drafts } = addReply([draft({ name: 'Ash', voiceNotes: 'Hoarse', traits: 'Calm' })], [], [mine]);
    expect(drafts[0].data).toMatchObject({ voiceNotes: 'Hoarse', traits: 'Proud' });
  });

  it('adds another kind of record under the id of a draft settled meanwhile', () => {
    const place = draft({ name: 'Ash Wood' }, { type: 'location' });
    expect(addReply([place], [draft({ name: 'Ash' })], [])).toEqual({ drafts: [place], talkNotes: [], draftNotes: {} });
  });

  it('compares with the draft on screen when the reply gives it twice', () => {
    const before = draft({ name: 'Ash' });
    const { drafts, talkNotes } = addReply([draft({ name: 'Ashe' }), draft({ name: 'Asha' })], [before], [before]);
    expect(drafts).toEqual([draft({ name: 'Asha' })]);
    expect(talkNotes).toEqual([]);
  });

  it('shows both when the reply gives another kind of record an id already in use', () => {
    const mine = draft({ name: 'Ash' });
    const { drafts } = addReply([draft({ name: 'Ash Wood' }, { type: 'location' })], [mine], [mine]);
    expect(drafts.map((shown) => shown.data)).toEqual([{ name: 'Ash' }, { name: 'Ash Wood' }]);
    expect(new Set(drafts.map((shown) => shown.id)).size).toBe(2);
  });
});
