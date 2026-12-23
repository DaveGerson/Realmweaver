import { describe, expect, it } from 'vitest';
import {
  createStoryProfile,
  createStoryTie,
  foldCharacterStoryProfile,
  readStoryProfile,
  storyProfileSeedOmissions,
} from '../utils/storyProfile';

describe('structured PC story profile', () => {
  it('starts with an explicit private normalized profile when requested', () => {
    expect(createStoryProfile({ background: 'Sailor', ideals: 'Freedom', bonds: 'The crew', flaws: 'A wager' })).toEqual({
      version: 1,
      background: 'Sailor',
      origin: '',
      ideals: 'Freedom',
      bonds: 'The crew',
      flaws: 'A wager',
      sharedWithDm: false,
      ties: [],
    });
  });

  it('does not silently truncate over-limit legacy social fields during explicit initialization', () => {
    const social = { background: 'x'.repeat(2001), ideals: 'Freedom', bonds: 'y'.repeat(2001) };
    const initialized = createStoryProfile(social);
    expect(initialized.background).toBe('');
    expect(initialized.ideals).toBe('Freedom');
    expect(initialized.bonds).toBe('');
    expect(storyProfileSeedOmissions(social)).toEqual(['background', 'bonds']);
  });

  it('keeps absent profiles absent and creates stable-id authored ties on demand', () => {
    expect(readStoryProfile(undefined)).toBeUndefined();
    const tie = createStoryTie();
    expect(tie.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(tie).toMatchObject({ label: '', relationship: '', note: '', sharedWithDm: false });
  });

  it('reads exact local and Lore references while rejecting ambiguous or malformed refs', () => {
    const base = createStoryProfile();
    const one = createStoryTie();
    one.label = 'Mira';
    one.localEntityId = 'npc-mira';
    const two = createStoryTie();
    two.loreRef = { snapshotHash: 'a'.repeat(64), entityId: 'setting:Sharn' };
    expect(readStoryProfile({ ...base, ties: [one, two] })).toEqual({ ...base, ties: [one, two] });
    expect(readStoryProfile({ ...base, ties: [{ ...one, loreRef: two.loreRef }] })).toBeUndefined();
    expect(readStoryProfile({ ...base, ties: [{ ...one, localEntityId: 'npc-mira', loreRef: { snapshotHash: 'a'.repeat(64), entityId: 'x' } }] })).toBeUndefined();
    expect(readStoryProfile({ ...base, ties: [{ ...one, id: 'bad id' }] })).toBeUndefined();
    expect(readStoryProfile({ ...base, ties: [{ ...one, localEntityId: ' npc-mira ' }] })).toBeUndefined();
    expect(readStoryProfile({ ...base, ties: [{ ...one, localEntityId: 'npc\u0000mira' }] })).toBeUndefined();
    expect(readStoryProfile({ ...base, ties: [{ ...one, localEntityId: 'npc\ud800mira' }] })).toBeUndefined();
    for (const snapshotHash of [['a'.repeat(64)], { value: 'a'.repeat(64) }]) {
      const loreTie = { ...one, loreRef: { snapshotHash, entityId: 'entity-a' } };
      delete loreTie.localEntityId;
      expect(readStoryProfile({
        ...base,
        ties: [loreTie],
      })).toBeUndefined();
    }
    const paddedLoreTie = { ...one, loreRef: { snapshotHash: 'a'.repeat(64), entityId: ' entity-a ' } };
    delete paddedLoreTie.localEntityId;
    expect(readStoryProfile({
      ...base,
      ties: [paddedLoreTie],
    })).toBeUndefined();
    expect(readStoryProfile({ ...base, extra: true })).toBeUndefined();
  });

  it('rejects duplicate IDs and out-of-bound fields without silently truncating', () => {
    const tie = createStoryTie();
    const profile = createStoryProfile();
    expect(readStoryProfile({ ...profile, ties: [tie, { ...tie }] })).toBeUndefined();
    expect(readStoryProfile({ ...profile, origin: 'x'.repeat(201) })).toBeUndefined();
    expect(readStoryProfile({ ...profile, ties: Array.from({ length: 21 }, () => createStoryTie()) })).toBeUndefined();
  });

  describe('the imported story fields (step 1)', () => {
    const LONG = ['personality', 'appearance', 'allies', 'backstory', 'notes'] as const;

    it.each(LONG)('accepts %s at 10,000 characters and refuses one more', (field) => {
      const profile = createStoryProfile();
      expect(readStoryProfile({ ...profile, [field]: 'x'.repeat(10_000) })?.[field]).toHaveLength(10_000);
      expect(readStoryProfile({ ...profile, [field]: 'x'.repeat(10_001) })).toBeUndefined();
    });

    it('accepts details at 1,000 characters and refuses one more', () => {
      const profile = createStoryProfile();
      expect(readStoryProfile({ ...profile, details: 'Lawful good; the Silver Flame' })?.details).toBe('Lawful good; the Silver Flame');
      expect(readStoryProfile({ ...profile, details: 'x'.repeat(1_000) })?.details).toHaveLength(1_000);
      expect(readStoryProfile({ ...profile, details: 'x'.repeat(1_001) })).toBeUndefined();
    });

    it('counts characters, not UTF-16 units', () => {
      const profile = createStoryProfile();
      expect(readStoryProfile({ ...profile, details: '\u{1F409}'.repeat(1_000) })?.details).toBeDefined();
    });

    it('refuses a story field that is not text', () => {
      const profile = createStoryProfile();
      expect(readStoryProfile({ ...profile, backstory: 7 })).toBeUndefined();
      expect(readStoryProfile({ ...profile, details: null })).toBeUndefined();
    });

    it('keeps an absent story field absent', () => {
      const read = readStoryProfile(createStoryProfile())!;
      for (const field of [...LONG, 'details']) expect(read).not.toHaveProperty(field);
    });

    it('reads every story field it is given', () => {
      const fields = { personality: 'Wry', appearance: 'Tall', allies: 'The guild', backstory: 'Born at sea', notes: 'Owes a debt', details: 'Neutral' };
      expect(readStoryProfile({ ...createStoryProfile(), ...fields })).toEqual({ ...createStoryProfile(), ...fields });
    });

    it('folds mechanical background and positioned-import notes into background and backstory', () => {
      const folded = foldCharacterStoryProfile({
        mechanicalBuild: {
          background: { name: 'Criminal', text: '' },
          features: [
            { id: 'f-bg', name: 'Alert', group: 'background', source: 'Criminal', text: 'Always watching the exits.' },
          ],
        } as never,
        storyProfile: {
          ...createStoryProfile(),
          appearance: 'Silver hair',
          details: 'Chaotic Neutral',
          notes: 'Fled the dockside syndicate with the ledger.',
        },
      });
      expect(folded?.background).toBe('Criminal\nAlert: Always watching the exits.');
      expect(folded?.backstory).toBe('Fled the dockside syndicate with the ledger.');
    });
  });
});
