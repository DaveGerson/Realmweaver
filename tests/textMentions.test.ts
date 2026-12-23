/**
 * SPEC: components/common/textMentions.ts, the sessions and notes that name a record.
 *
 * Read from the text and tags they already hold, so old recaps, old notes and plainly typed names
 * work. A name two records share is claimed by neither.
 */
import { describe, expect, it } from 'vitest';
import { everythingNaming, notesNaming, sessionsNaming } from '../components/common/textMentions';
import type { Campaign, Note, SessionLog, SessionLogEntry } from '../types/index';
import { createDefaultNpc, createDefaultSession } from '../utils/entityUtils';

const person = (id: string, name: string, aliases?: string[]) => ({ ...createDefaultNpc(), id, name, ...(aliases ? { aliases } : {}) });
const night = (n: number, over: Partial<SessionLog>): SessionLog => ({
  ...createDefaultSession(), id: `s${n}`, title: `Session ${n}`, status: 'completed', sessionDate: `2026-01-0${n}`, ...over,
});
const entry = (over: Partial<SessionLogEntry>): SessionLogEntry =>
  ({ id: 'e', timestamp: '2026-01-01T20:00:00Z', content: '', taggedEntityIds: [], type: 'manual', ...over });
const world = (sessionLogs: SessionLog[], npcs = [person('ilsa', 'Ilsa Marren', ['Ilsa']), person('bram', 'Bram Holt')]) => ({
  id: 'c', title: 'The Salt Debt', npcs, locations: [{ id: 'quay', name: 'The Quay' }], factions: [], items: [], adventures: [],
  articles: [], plots: [], notes: [], secrets: [], playerCharacters: [], sessionLogs,
}) as unknown as Campaign;

const labels = (campaign: Campaign, id: string, type = 'npc') =>
  sessionsNaming(campaign, id, type).map(({ name, relationshipLabel }) => `${name}: ${relationshipLabel}`);

describe('sessionsNaming', () => {
  it('claims nothing for a person from words that name a player character too, and keeps what the GM tagged', () => {
    const campaign = {
      ...world([
        night(1, { looseEnds: 'Mira owes the temple 50 gp' }),
        night(2, { structuredNotes: [entry({ content: 'She lit the lamp', taggedEntityIds: ['npc-mira'] })] }),
      ], [person('npc-mira', 'Mira'), person('bram', 'Bram Holt')]),
      playerCharacters: [{ id: 'pc-mira', characterSocial: { characterName: 'Mira' } }, { id: 'new-hero' }],
      notes: [{ id: 'n', title: 'Party', content: 'Mira is a level 4 rogue. Bram Holt is not.' }],
    } as unknown as Campaign;
    expect(labels(campaign, 'npc-mira')).toEqual(['Session 2: Mentioned in']);
    expect(notesNaming(campaign, 'npc-mira', 'npc')).toEqual([]);
    expect(notesNaming(campaign, 'bram', 'npc')).toHaveLength(1);
  });

  it('finds a record named or @-mentioned in a recap, a loose end or a log line, newest first', () => {
    const campaign = world([
      night(1, { recap: 'They met @Ilsa Marren at the ropewalk.' }),
      night(2, { looseEnds: 'Ask ilsa about the bell' }),
      night(3, { structuredNotes: [entry({ content: 'Ilsa sold them a boat' })] }),
      night(4, { recap: 'Nothing but rain.' }),
    ]);
    expect(labels(campaign, 'ilsa')).toEqual(['Session 3: Mentioned in', 'Session 2: Mentioned in', 'Session 1: Mentioned in']);
    expect(sessionsNaming(campaign, 'ilsa', 'npc')[0]).toMatchObject({ id: 's3', entityType: 'session-log' });
    expect(labels(campaign, 'bram')).toEqual([]);
  });

  it('finds a record tagged on a log line that does not say its name, and one the party met', () => {
    const campaign = world([
      night(1, { structuredNotes: [entry({ content: 'She sold them a boat', taggedEntityIds: ['ilsa'] })] }),
      night(2, { structuredNotes: [entry({ type: 'npc-appearance', content: 'Ilsa Marren appeared during this session.', taggedEntityIds: ['ilsa'] })] }),
      night(3, { status: 'active', structuredNotes: [entry({ type: 'scene-transition', stageEvent: 'enter', content: 'Ilsa Marren enters the scene', taggedEntityIds: ['ilsa'] })] }),
    ]);
    expect(labels(campaign, 'ilsa')).toEqual(['Session 3: Met in', 'Session 2: Met in', 'Session 1: Mentioned in']);
  });

  it('says a person was in a fight that ended, without saying the party met them, and that a place was visited', () => {
    const board = { id: 'f', combatants: [{ id: 'row', type: 'npc', npcId: 'bram', name: 'Bram', hp: 0, maxHp: 9 }] } as unknown as SessionLog['encounterLog'][number];
    const move = entry({ type: 'scene-transition', stageEvent: 'move', content: 'Moved to: The Quay', taggedEntityIds: ['quay'] });
    const campaign = world([night(1, { encounterLog: [board], structuredNotes: [move] })]);
    expect(labels(campaign, 'bram')).toEqual(['Session 1: In a fight in']);
    expect(labels(campaign, 'quay', 'location')).toEqual(['Session 1: Visited in']);
  });

  it('says which loose ends are still open, one entry each, on the session that first wrote it', () => {
    const campaign = world([
      night(1, { looseEnds: "Return Ilsa Marren's lamp" }),
      night(2, { looseEnds: "- Return Ilsa Marren's tools\nWho rang the bell?\nIlsa Marren wants her boat back" }),
      night(3, {}),
    ]);
    expect(labels(campaign, 'ilsa')).toEqual([
      "Session 2: Still open: Return Ilsa Marren's tools", 'Session 2: Still open: Ilsa Marren wants her boat back', 'Session 1: Mentioned in',
    ]);
  });

  it('says a person was met in the session where a promise to them still stands', () => {
    const met = entry({ type: 'npc-appearance', content: 'Ilsa Marren appeared during this session.', taggedEntityIds: ['ilsa'] });
    const campaign = world([night(1, { looseEnds: "Return Ilsa Marren's lamp", structuredNotes: [met] })]);
    expect(labels(campaign, 'ilsa')).toEqual(["Session 1: Still open: Return Ilsa Marren's lamp", 'Session 1: Met in']);
  });

  it('gives a name two records share to neither', () => {
    const campaign = world([night(1, { recap: 'Ilsa sang.' })], [person('a', 'Ilsa'), person('b', 'Ilsa')]);
    expect(labels(campaign, 'a')).toEqual([]);
    expect(labels(campaign, 'b')).toEqual([]);
  });

  it('leaves out sessions not played yet, and learning that was taken back', () => {
    const campaign = world([
      night(1, { status: 'planned', recap: 'Ilsa Marren', structuredNotes: [entry({ taggedEntityIds: ['ilsa'] })] }),
      night(2, { structuredNotes: [entry({ type: 'discovery-withdrawn', content: 'Ilsa Marren is the thief', taggedEntityIds: ['ilsa'] })] }),
    ]);
    expect(labels(campaign, 'ilsa')).toEqual([]);
  });

  it('follows a rename, and a place as well as a person', () => {
    const logs = [night(1, { recap: 'Isolde Marren sang on the Quay.' })];
    expect(labels(world(logs), 'ilsa')).toEqual([]);
    expect(labels(world(logs, [person('ilsa', 'Isolde Marren')]), 'ilsa')).toEqual(['Session 1: Mentioned in']);
    expect(labels(world(logs), 'quay', 'location')).toEqual(['Session 1: Mentioned in']);
  });
});

const note = (id: string, title: string, content: string, over: Partial<Note> = {}): Note =>
  ({ id, title, content, tags: [], createdAt: '2026-01-01', lastModified: '2026-01-01', ...over });

describe('notesNaming', () => {
  const names = (campaign: Campaign, id: string) => notesNaming(campaign, id, 'npc').map(({ name }) => name);

  it('finds a record named in plain words in a note or its title, by title', () => {
    const campaign = { ...world([]), notes: [
      note('n1', 'What the witness saw', 'It was bram holt on the stairs.'), note('n2', 'Bram Holt, again', 'He lied.'), note('n3', 'Rain', 'Nothing.'),
    ] };
    expect(names(campaign, 'bram')).toEqual(['Bram Holt, again', 'What the witness saw']);
    expect(names(campaign, 'ilsa')).toEqual([]);
  });

  it('gives a name two records share to neither, and follows an edit of the note', () => {
    const campaign = { ...world([], [person('a', 'Ilsa'), person('b', 'Ilsa'), person('c', 'Odo Pell')]), notes: [note('n', 'Rope', 'Ilsa sold it.')] };
    expect(names(campaign, 'a')).toEqual([]);
    expect(names({ ...campaign, notes: [note('n', 'Rope', 'Odo Pell sold it.')] }, 'c')).toEqual(['Rope']);
  });
});

describe('everythingNaming', () => {
  it('puts sessions first, and in them a promise still open before a newer meeting', () => {
    const met = entry({ type: 'npc-appearance', content: 'Ilsa Marren appeared during this session.', taggedEntityIds: ['ilsa'] });
    const campaign = {
      ...world([night(1, { looseEnds: "Return Ilsa Marren's tools" }), night(2, { looseEnds: "Return Ilsa Marren's tools", structuredNotes: [met] })]),
      articles: [{ id: 'art', title: 'Locks', relatedEntityIds: ['ilsa'] }], notes: [note('n', 'Locksmith', 'Ilsa Marren')],
    } as unknown as Campaign;
    const groups = everythingNaming(campaign, 'ilsa', 'npc');
    expect(Object.keys(groups)).toEqual(['session-log', 'article', 'note']);
    expect(groups['session-log'].map(({ name, relationshipLabel }) => `${name}: ${relationshipLabel}`)).toEqual([
      "Session 1: Still open: Return Ilsa Marren's tools", 'Session 2: Met in',
    ]);
  });

  it('lists a note or session once when a stored tie already does', () => {
    const plot = { id: 'debt', title: 'The Salt Debt', relatedEntityIds: [] };
    const campaign = {
      ...world([night(1, { relatedPlotIds: ['debt'], recap: 'The Salt Debt grew.' }), night(2, { recap: 'The Salt Debt was paid.' })]),
      plots: [plot], notes: [note('n', 'Kept text', 'Ilsa Marren', { madeRecordIds: ['ilsa'] })],
    } as unknown as Campaign;
    const said = (id: string, type: string, group: string) =>
      everythingNaming(campaign, id, type)[group].map(({ name, relationshipLabel }) => `${name}: ${relationshipLabel}`);
    expect(said('debt', 'plot', 'session-log')).toEqual(['Session 1: Tracked in', 'Session 2: Mentioned in']);
    expect(said('ilsa', 'npc', 'note')).toEqual(['Kept text: Made from this text']);
  });
});
