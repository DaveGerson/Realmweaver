/**
 * tests/build5e/importPlan.test.ts — what an accepted manifest draft writes (step 1, S10).
 *
 * The pure part of the import flow: the new character a draft makes, the complete `characterSocial`
 * and `storyProfile` an update sends (the store's patch is shallow, so a partial object would wipe
 * the rest), the story filled only where empty unless the owner ticks "replace story" (review
 * focus 5), and the one-megabyte record the host refuses. Drafts come from `importManifest` over
 * the synthetic manifests, so nothing here is private.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  RECORD_MAX_BYTES,
  newCharacterFromDraft,
  recordBytes,
  replacedEditedLines,
  replacesBuild,
  storyUnreadable,
  updateFromDraft,
} from '../../utils/build5e/importPlan';
import { dismissCheck } from '../../utils/build5e/checks';
import { acceptIssue, setSpellPrepared, settleIssue } from '../../utils/build5e/issueActions';
import { importManifest, type ManifestDraft } from '../../utils/build5e/import';
import { readStoryProfile } from '../../utils/storyProfile';
import { createDefaultPlayerCharacter } from '../../utils/entityUtils';
import type { PlayerCharacter, StoryProfile } from '../../types/index';
import { SYNTHETIC_CASTER_MANIFEST } from '../fixtures/build5e/syntheticManifests';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

let draft: ManifestDraft;

beforeEach(() => {
  const result = importManifest(SYNTHETIC_CASTER_MANIFEST);
  if ('error' in result) throw new Error(result.error);
  draft = result;
});

function existing(patch: Partial<PlayerCharacter> = {}): PlayerCharacter {
  const base = createDefaultPlayerCharacter();
  return {
    ...base,
    id: 'pc-existing',
    playerName: 'Alex',
    characterSocial: { ...base.characterSocial, characterName: 'Mira Venn', background: 'Sailor', personality: 'Legacy text' },
    ...patch,
  };
}

function profile(patch: Partial<StoryProfile> = {}): StoryProfile {
  return { version: 1, background: '', origin: '', ideals: '', bonds: '', flaws: '', sharedWithDm: false, ties: [], ...patch };
}

describe('newCharacterFromDraft', () => {
  it('takes the names, the build and the story, and leaves the legacy statistics at their defaults', () => {
    const made = newCharacterFromDraft(draft);
    expect(made.playerName).toBe(draft.identity.playerName);
    expect(made.characterSocial.characterName).toBe(draft.identity.characterName);
    expect(made.mechanicalBuild).toBe(draft.build);
    expect(made.storyProfile).toEqual(draft.story);
    expect(made.storyProfile?.sharedWithDm).toBe(true);
    expect(made.characterStatistics).toEqual(createDefaultPlayerCharacter().characterStatistics);
    expect(made.characterSocial).toEqual({ ...createDefaultPlayerCharacter().characterSocial, characterName: draft.identity.characterName });
  });

  it('leaves a name the manifest does not give blank, never the placeholder', () => {
    const made = newCharacterFromDraft({ ...draft, identity: { characterName: 'Mira Venn', playerName: '' } });
    expect(made.playerName).toBe('');
  });
});

describe('replacesBuild', () => {
  it('is true for a character that holds any build, even one the page cannot read, and false for one without', () => {
    expect(replacesBuild(existing())).toBe(false);
    expect(replacesBuild(existing({ mechanicalBuild: sheetBuild() }))).toBe(true);
    expect(replacesBuild(existing({ mechanicalBuild: { format: 'something-else' } as never }))).toBe(true);
  });
});

describe('updateFromDraft: story filled only where empty', () => {
  it('keeps what is written, fills what is empty, and keeps the ties as they are', () => {
    const tie = { id: 'tie-1', label: 'Old friend', relationship: 'ally', note: '', sharedWithDm: false, localEntityId: 'npc-1' };
    const pc = existing({ storyProfile: profile({ ideals: 'Mine to keep', origin: 'Harbor town', ties: [tie] }) });
    const patch = updateFromDraft(pc, draft, { replaceStory: false });
    const story = patch.storyProfile!;
    expect(story.ideals).toBe('Mine to keep');
    expect(story.origin).toBe('Harbor town');
    expect(story.bonds).toBe(draft.story.bonds);
    expect(story.flaws).toBe(draft.story.flaws);
    expect(story.backstory).toBe(draft.story.backstory);
    // The tie keeps its own flag: only the profile's flag follows the import.
    expect(story.ties).toEqual([tie]);
    expect(readStoryProfile(story)).toBeDefined();
  });

  it('shares the profile with the DM when the import fills it, even though it was private (no AI fence)', () => {
    const pc = existing({ storyProfile: profile({ ideals: 'Mine to keep', sharedWithDm: false }) });
    expect(updateFromDraft(pc, draft, { replaceStory: false }).storyProfile!.sharedWithDm).toBe(true);
  });

  it('leaves the share flag alone when the import writes no story text at all', () => {
    // Every field the manifest has text for is already written, so nothing is filled.
    const written: Partial<StoryProfile> = {};
    for (const field of ['background', 'origin', 'ideals', 'bonds', 'flaws', 'personality', 'appearance', 'allies', 'backstory', 'notes', 'details'] as const) {
      written[field] = 'Already written';
    }
    const pc = existing({ storyProfile: profile({ ...written, sharedWithDm: false }) });
    const patch = updateFromDraft(pc, draft, { replaceStory: false });
    expect(patch.storyProfile!.sharedWithDm).toBe(false);
    expect(patch.storyProfile!.ideals).toBe('Already written');
  });

  it('a character with no story takes the draft whole, shared with the DM', () => {
    const patch = updateFromDraft(existing(), draft, { replaceStory: false });
    expect(patch.storyProfile).toEqual(draft.story);
  });

  it('counts a field of only spaces as empty', () => {
    const pc = existing({ storyProfile: profile({ bonds: '   \n ' }) });
    expect(updateFromDraft(pc, draft, { replaceStory: false }).storyProfile!.bonds).toBe(draft.story.bonds);
  });

  it('keeps the names that are set and fills the ones that are empty or the Quick Add placeholder', () => {
    const named = updateFromDraft(existing(), draft, { replaceStory: false });
    expect(named.playerName).toBe('Alex');
    expect(named.characterSocial.characterName).toBe('Mira Venn');

    const blank = createDefaultPlayerCharacter();
    const empty = updateFromDraft(existing({ playerName: 'Unknown Player', characterSocial: blank.characterSocial }), draft, { replaceStory: false });
    expect(empty.playerName).toBe(draft.identity.playerName);
    expect(empty.characterSocial.characterName).toBe(draft.identity.characterName);
  });

  it('sends a complete characterSocial: the legacy text the character already has stays', () => {
    const patch = updateFromDraft(existing(), draft, { replaceStory: false });
    expect(patch.characterSocial.background).toBe('Sailor');
    expect(patch.characterSocial.personality).toBe('Legacy text');
    expect(Object.keys(patch.characterSocial).sort()).toEqual(Object.keys(createDefaultPlayerCharacter().characterSocial).sort());
  });

  it('keeps a story profile the page cannot read as it is: the update has no storyProfile at all', () => {
    const broken = { version: 2, nonsense: true } as unknown as StoryProfile;
    const pc = existing({ storyProfile: broken });
    const patch = updateFromDraft(pc, draft, { replaceStory: false });
    expect('storyProfile' in patch).toBe(false);
    // The rest of the update is unaffected.
    expect(patch.mechanicalBuild).toBe(draft.build);
    expect(patch.characterSocial.characterName).toBe('Mira Venn');
    expect(pc.storyProfile).toBe(broken);
  });

  it('says whether a stored story profile cannot be read: a missing or null one is no story, not a broken one', () => {
    expect(storyUnreadable(existing())).toBe(false);
    expect(storyUnreadable(existing({ storyProfile: null as unknown as StoryProfile }))).toBe(false);
    expect(storyUnreadable(existing({ storyProfile: profile() }))).toBe(false);
    expect(storyUnreadable(existing({ storyProfile: { version: 2, nonsense: true } as unknown as StoryProfile }))).toBe(true);
  });

  it('fills a null story profile as if there were none', () => {
    const patch = updateFromDraft(existing({ storyProfile: null as unknown as StoryProfile }), draft, { replaceStory: false });
    expect(patch.storyProfile).toEqual(draft.story);
  });
});

describe('updateFromDraft: replace story', () => {
  it('writes the manifest’s text over what is written, field by field, and shares it with the DM', () => {
    const tie = { id: 'tie-1', label: 'Old friend', relationship: 'ally', note: '', sharedWithDm: false };
    const pc = existing({ storyProfile: profile({ ideals: 'Mine', origin: 'Harbor town', background: 'Raised at sea', allies: 'My own crew', ties: [tie] }) });
    const patch = updateFromDraft(pc, draft, { replaceStory: true });
    const story = patch.storyProfile!;
    expect(story.ideals).toBe(draft.story.ideals);
    expect(story.bonds).toBe(draft.story.bonds);
    expect(story.backstory).toBe(draft.story.backstory);
    expect(story.sharedWithDm).toBe(true);
    expect(story.ties).toEqual([tie]);
    // What the manifest has no word for stays: the origin and background are not on the sheet at all.
    expect(story.origin).toBe('Harbor town');
    expect(story.background).toBe('Raised at sea');
    expect(readStoryProfile(story)).toBeDefined();
  });

  it('replaces a story profile the page cannot read with the draft’s story, because the owner asked', () => {
    const broken = { version: 2, nonsense: true } as unknown as StoryProfile;
    const patch = updateFromDraft(existing({ storyProfile: broken }), draft, { replaceStory: true });
    expect(patch.storyProfile).toEqual(draft.story);
    expect(readStoryProfile(patch.storyProfile)).toBeDefined();
  });

  it('replaces the names too, but never blanks one', () => {
    const named = updateFromDraft(existing(), draft, { replaceStory: true });
    expect(named.playerName).toBe(draft.identity.playerName);
    expect(named.characterSocial.characterName).toBe(draft.identity.characterName);
    const nameless = { ...draft, identity: { characterName: '', playerName: '' } };
    const kept = updateFromDraft(existing(), nameless, { replaceStory: true });
    expect(kept.playerName).toBe('Alex');
    expect(kept.characterSocial.characterName).toBe('Mira Venn');
  });
});

describe('updateFromDraft: the build', () => {
  it('always carries the draft’s build, and changes nothing it is given', () => {
    const pc = existing({ mechanicalBuild: sheetBuild({ spells: [] }), storyProfile: profile({ ideals: 'Mine' }) });
    const before = JSON.stringify(pc);
    const draftBefore = JSON.stringify(draft);
    const patch = updateFromDraft(pc, draft, { replaceStory: false });
    expect(patch.mechanicalBuild).toBe(draft.build);
    expect(JSON.stringify(pc)).toBe(before);
    expect(JSON.stringify(draft)).toBe(draftBefore);
  });

  it('a re-import keeps the prepared choice', () => {
    const shield = draft.build.spells.find((s) => s.name === 'Shield' && s.from === 'Wizard')!;
    expect(shield.state).toBe('listed');
    const pc = existing({ mechanicalBuild: setSpellPrepared(draft.build, shield.id, true) });
    const before = JSON.stringify(pc);
    const draftBefore = JSON.stringify(draft);

    const patch = updateFromDraft(pc, draft, { replaceStory: false });
    const updatedShield = patch.mechanicalBuild.spells.find((s) => s.name === 'Shield' && s.from === 'Wizard')!;
    expect(updatedShield.state).toBe('prepared');
    expect(updatedShield.edited).toBe(true);
    expect(JSON.stringify(pc)).toBe(before);
    expect(JSON.stringify(draft)).toBe(draftBefore);
  });

  it('…keeps a settled issue', () => {
    const openIssue = draft.build.issues.find((i) => i.status === 'open')!;
    const unplaced = draft.build.issues.find((i) => i.kind === 'unplaced' && i.status === 'open');
    let prior = settleIssue(draft.build, openIssue.id);
    if (unplaced) prior = acceptIssue(prior, unplaced.id);

    const pc = existing({ mechanicalBuild: prior });
    const patch = updateFromDraft(pc, draft, { replaceStory: false });
    const carried = patch.mechanicalBuild.issues.find(
      (i) => i.kind === openIssue.kind && i.path === openIssue.path && i.detail === openIssue.detail,
    )!;
    expect(carried.status).toBe('settled');
    if (unplaced) {
      const carriedUnplaced = patch.mechanicalBuild.issues.find(
        (i) => i.kind === 'unplaced' && i.path === unplaced.path && i.detail === unplaced.detail,
      )!;
      expect(carriedUnplaced.status).toBe('settled');
      expect(patch.mechanicalBuild.features.some((f) => f.group === 'other' && f.text === unplaced.detail)).toBe(true);
    }
  });

  it('…keeps a dismissal', () => {
    const prior = dismissCheck(sheetBuild({ spells: [] }), 'abilityMod:int');
    const pc = existing({ mechanicalBuild: prior });
    const patch = updateFromDraft(pc, draft, { replaceStory: false });
    expect(patch.mechanicalBuild.dismissedChecks).toEqual([{ check: 'abilityMod:int', printed: 4, computed: 3 }]);
  });

  it('counts replaced edited lines without counting preserved prepared choices', () => {
    const shield = draft.build.spells.find((s) => s.name === 'Shield' && s.from === 'Wizard')!;
    const withPrepared = setSpellPrepared(draft.build, shield.id, true);
    const withEditedAttack = {
      ...withPrepared,
      attacks: withPrepared.attacks.map((a, idx) => (idx === 0 ? { ...a, edited: true } : a)),
    };
    const pc = existing({ mechanicalBuild: withEditedAttack });
    expect(replacedEditedLines(pc, draft)).toBe(1);
  });
});

describe('recordBytes', () => {
  it('counts the UTF-8 bytes of the record as compact JSON, the way the host measures it', () => {
    const pc = existing();
    expect(recordBytes(pc)).toBe(new TextEncoder().encode(JSON.stringify(pc)).length);
    expect(recordBytes({ ...pc, playerName: 'é' })).toBe(recordBytes({ ...pc, playerName: 'e' }) + 1);
  });

  it('is below the host’s limit for a whole synthetic character and above it for a huge story', () => {
    expect(RECORD_MAX_BYTES).toBe(1024 * 1024);
    expect(recordBytes({ ...newCharacterFromDraft(draft), id: 'x' })).toBeLessThan(RECORD_MAX_BYTES);
    const huge = { ...existing(), characterSocial: { ...existing().characterSocial, backstory: 'x'.repeat(RECORD_MAX_BYTES) } };
    expect(recordBytes(huge)).toBeGreaterThan(RECORD_MAX_BYTES);
  });
});
