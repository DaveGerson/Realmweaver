/**
 * utils/build5e/importPlan.ts — what an accepted manifest draft writes (step 1, S10).
 *
 * The import flow's pure core: the new character a `ManifestDraft` makes, and, for an existing
 * character, the complete values an update sends. The store's patch is shallow (`Object.assign`),
 * so an update carries the whole `characterSocial` and `storyProfile` objects, never a part of one.
 *
 * **Story is filled only where empty** (review focus 5). An existing character keeps every story
 * field that has text and takes the manifest's for the ones that are blank; its ties stay as they
 * are. With `replaceStory` the manifest's text goes over what is written, field by field:
 * a field the manifest leaves blank stays, and so do the ties (the sheet has none), so nothing the
 * manifest has no word for is wiped. Whenever the import writes any story text, in either mode,
 * the profile is shared with the DM (the spec's `sharedWithDm: true`; the AI DM is omniscient, so
 * imported text is never fenced off); an import that writes none leaves the flag as it was, and the
 * ties' own flags are never touched. A stored profile the page cannot read is not empty: unless
 * `replaceStory` is on, the update leaves `storyProfile` out and the stored one stays as it is
 * (`storyUnreadable` lets the review say so). The names follow the same rule as the text (set: kept;
 * blank, or Quick Add's placeholder: filled; `replaceStory`: the manifest's, unless it gives none).
 * Re-importing onto a character whose build can be read keeps the owner's prepared spell choices
 * (matched by `name` and `from`), settled issues (matched by `kind`, `path` and `detail`), and
 * dismissed checks. Legacy fields (`characterStatistics`, the rest of `characterSocial`) are
 * never touched. Pure: nothing it is given changes.
 */
import type { CharacterSocial, MechanicalBuild, PlayerCharacter, StoryProfile } from '../../types/index';
import { createDefaultPlayerCharacter } from '../entityUtils';
import { readStoryProfile } from '../storyProfile';
import type { ManifestDraft } from './import';
import { readBuild } from './readBuild';
import { normName } from './srd';

/** The host refuses a record over this many bytes of compact UTF-8 JSON (`world/model.py` `RECORD_MAX_BYTES`, a 413). */
export const RECORD_MAX_BYTES = 1024 * 1024;

/** What Quick Add writes when the player's name is left blank: it counts as no name. */
const PLACEHOLDER_PLAYER = 'Unknown Player';

const STORY_TEXT_FIELDS = [
  'background',
  'origin',
  'ideals',
  'bonds',
  'flaws',
  'personality',
  'appearance',
  'allies',
  'backstory',
  'notes',
  'details',
] as const;

const isBlank = (text: string | undefined): boolean => text === undefined || text.trim() === '';

/** The bytes `record` takes as compact UTF-8 JSON. */
export function recordBytes(record: unknown): number {
  return new TextEncoder().encode(JSON.stringify(record)).length;
}

/** True when `pc` already holds a build (even one the page cannot read): importing onto it replaces that. */
export function replacesBuild(pc: Pick<PlayerCharacter, 'mechanicalBuild'>): boolean {
  return pc.mechanicalBuild !== undefined && pc.mechanicalBuild !== null;
}

/** The new character a draft makes: its names, build and story; every legacy field at its default. */
export function newCharacterFromDraft(draft: Pick<ManifestDraft, 'identity' | 'build' | 'story'>): Omit<PlayerCharacter, 'id'> {
  const defaults = createDefaultPlayerCharacter();
  return {
    ...defaults,
    playerName: draft.identity.playerName,
    characterSocial: { ...defaults.characterSocial, characterName: draft.identity.characterName },
    mechanicalBuild: draft.build,
    storyProfile: { ...draft.story, ties: [...draft.story.ties] },
  };
}

/**
 * The values an update of an existing character sends: each one complete, so the shallow patch loses nothing.
 * `storyProfile` is left out (not `undefined`: the key is absent) when the stored one cannot be read and
 * the owner has not ticked "replace story", so the shallow patch cannot touch it.
 */
export interface DraftUpdate {
  playerName: string;
  characterSocial: CharacterSocial;
  storyProfile?: StoryProfile;
  mechanicalBuild: MechanicalBuild;
}

/**
 * True when `pc` holds a story profile the page cannot read (damaged, or from a newer format). A missing
 * or null profile is no story at all, not a broken one: the draft simply fills it.
 */
export function storyUnreadable(pc: Pick<PlayerCharacter, 'storyProfile'>): boolean {
  return pc.storyProfile !== undefined && pc.storyProfile !== null && readStoryProfile(pc.storyProfile) === undefined;
}

function mergeStory(current: StoryProfile | undefined, draft: StoryProfile, replaceStory: boolean): StoryProfile {
  if (!current) return { ...draft, ties: [...draft.ties] };
  const merged: StoryProfile = { ...current, ties: current.ties.map((tie) => ({ ...tie })) };
  let wrote = false;
  for (const field of STORY_TEXT_FIELDS) {
    const imported = draft[field];
    if (imported === undefined || isBlank(imported)) continue;
    if (replaceStory || isBlank(current[field])) {
      merged[field] = imported;
      wrote = true;
    }
  }
  // Imported story text is the DM's to read (spec: `sharedWithDm: true`, no AI fence), in fill mode too.
  if (wrote) merged.sharedWithDm = true;
  return merged;
}

function mergeName(current: string, imported: string, replaceStory: boolean, placeholder?: string): string {
  if (isBlank(imported)) return current;
  const empty = isBlank(current) || current === placeholder;
  return replaceStory || empty ? imported : current;
}

const sameKey = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A linked import can update only its own character. Never include IDs in the warning. */
export function ddbLinkConflict(current: MechanicalBuild | null, incoming: MechanicalBuild): string {
  if (!current?.ddbCharacterId || !incoming.ddbCharacterId || current.ddbCharacterId === incoming.ddbCharacterId) return '';
  return 'This sheet is linked to a different D&D Beyond character. Choose the matching export or remove the existing link first.';
}

function xpNumber(value: MechanicalBuild['xp']) {
  const text = String(value ?? '').trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\s*xp)?$/i.test(text)) return undefined;
  return Number(text.replace(/,/g, '').replace(/\s*xp$/i, ''));
}

/** A stale export cannot undo earned XP or switch a milestone character to XP levelling. */
export function compareImportedXp(current: MechanicalBuild['xp'], incoming: MechanicalBuild['xp']): 'keep' | 'same' | 'take' {
  if (current === incoming) return 'same';
  if (!String(current ?? '').trim()) return 'take';
  const prior = xpNumber(current);
  const next = xpNumber(incoming);
  if (prior === undefined || next === undefined || next < prior) return 'keep';
  return next === prior ? 'same' : 'take';
}

/** A PDF omits custom counters and sometimes XP and coins. Preserve the player's
 * current uses, even if a supplemental source also describes the same ability. */
export function keepPlayProgress(current: MechanicalBuild | null, incoming: MechanicalBuild): MechanicalBuild {
  if (!current) return incoming;
  const conflict = ddbLinkConflict(current, incoming);
  if (conflict) throw new Error(conflict);
  const patch: Partial<MechanicalBuild> = {};
  if (current.ddbCharacterId) patch.ddbCharacterId = current.ddbCharacterId;
  if (compareImportedXp(current.xp, incoming.xp) === 'keep') patch.xp = current.xp;
  if (Object.values(current.currency).some(Boolean) && !Object.values(incoming.currency).some(Boolean)) {
    patch.currency = { ...current.currency };
  }
  const prior = current.counters ?? [];
  if (prior.length || incoming.counters?.length) {
    const ids = new Set(prior.map((counter) => counter.id));
    const names = new Set([...prior, ...incoming.resources].map((line) => normName(line.name)));
    const additions = incoming.counters?.filter((line) => !ids.has(line.id) && !names.has(normName(line.name))) ?? [];
    patch.counters = [...prior, ...additions];
  }
  return Object.keys(patch).length ? { ...incoming, ...patch } : incoming;
}

/**
 * Counts lines on `pc`'s stored build that were edited on the sheet (`edited: true`) and are
 * replaced by re-importing `draft` (prepared spell toggles that carry over onto `draft` are not
 * counted as lost).
 */
export function replacedEditedLines(pc: Pick<PlayerCharacter, 'mechanicalBuild'>, draft?: ManifestDraft): number {
  const current = readBuild(pc.mechanicalBuild);
  if (!current) return 0;
  const lineGroups: ReadonlyArray<ReadonlyArray<{ edited?: boolean }>> = [
    current.classes,
    current.features,
    current.attacks,
    current.casting,
    current.slots,
    current.resources,
    current.inventory,
    ...(current.species.edited ? [[current.species]] : []),
    ...(current.background.edited ? [[current.background]] : []),
  ];
  let count = 0;
  for (const group of lineGroups) {
    for (const line of group) {
      if (line.edited) count += 1;
    }
  }
  for (const spell of current.spells) {
    if (!spell.edited) continue;
    const keptPrepared =
      draft !== undefined &&
      spell.level >= 1 &&
      spell.state !== 'always' &&
      draft.build.spells.some(
        (s) => s.level >= 1 && s.state !== 'always' && sameKey(s.name, spell.name) && sameKey(s.from, spell.from),
      );
    if (!keptPrepared) count += 1;
  }
  return count;
}

/**
 * Carries the owner's sheet decisions from `current` onto `draft`:
 * - Prepared spell choices (level >= 1, not `always`), matched by `(name, from)`.
 * - Settled issues, matched by `(kind, path, detail)` (and for `prepared` issues, `(kind, path)`).
 *   If an `unplaced` issue was accepted onto `current.features`, its accepted feature line is kept too.
 * - Dismissed checks (`dismissedChecks`), deduplicated by `check`.
 */
function mergeBuild(current: MechanicalBuild | undefined, draft: MechanicalBuild): MechanicalBuild {
  if (!current) return draft;
  draft = keepPlayProgress(current, draft);

  let spellsChanged = false;
  const spells = draft.spells.map((spell) => {
    if (spell.level < 1 || spell.state === 'always') return spell;
    const prior = current.spells.find(
      (s) => s.level >= 1 && s.state !== 'always' && sameKey(s.name, spell.name) && sameKey(s.from, spell.from),
    );
    if (!prior) return spell;
    if (prior.state === 'prepared' && spell.state !== 'prepared') {
      spellsChanged = true;
      return { ...spell, state: 'prepared' as const, ...(prior.edited ? { edited: true } : {}) };
    }
    if (prior.edited && prior.state === 'listed' && spell.state !== 'listed') {
      spellsChanged = true;
      return { ...spell, state: 'listed' as const, edited: true };
    }
    return spell;
  });

  const settledPrior = current.issues.filter((issue) => issue.status === 'settled');
  let issuesChanged = false;
  const acceptedFeatures = [...draft.features];
  let featuresChanged = false;

  const issues = draft.issues.map((issue) => {
    if (issue.status === 'settled') return issue;
    const match = settledPrior.find(
      (prior) =>
        prior.kind === issue.kind &&
        sameKey(prior.path, issue.path) &&
        (prior.detail === issue.detail || issue.kind === 'prepared'),
    );
    if (!match) return issue;
    issuesChanged = true;
    if (issue.kind === 'unplaced') {
      const accepted = current.features.find((f) => f.group === 'other' && f.text === match.detail);
      if (accepted && !acceptedFeatures.some((f) => f.group === 'other' && f.text === accepted.text)) {
        acceptedFeatures.push({ ...accepted });
        featuresChanged = true;
      }
    }
    return { ...issue, status: 'settled' as const };
  });

  const existingChecks = new Set(draft.dismissedChecks.map((d) => d.check));
  const carriedDismissals = current.dismissedChecks
    .filter((d) => !existingChecks.has(d.check))
    .map((d) => ({ ...d }));
  const dismissalsChanged = carriedDismissals.length > 0;

  if (!spellsChanged && !issuesChanged && !featuresChanged && !dismissalsChanged) {
    return draft;
  }

  return {
    ...draft,
    ...(spellsChanged ? { spells } : {}),
    ...(issuesChanged ? { issues } : {}),
    ...(featuresChanged ? { features: acceptedFeatures } : {}),
    ...(dismissalsChanged ? { dismissedChecks: [...draft.dismissedChecks, ...carriedDismissals] } : {}),
  };
}

/** What to send for `pc` when `draft` is imported onto it. See the module comment for the rules. */
export function updateFromDraft(pc: PlayerCharacter, draft: ManifestDraft, options: { replaceStory: boolean }): DraftUpdate {
  const { replaceStory } = options;
  const update: DraftUpdate = {
    playerName: mergeName(pc.playerName ?? '', draft.identity.playerName, replaceStory, PLACEHOLDER_PLAYER),
    characterSocial: {
      ...pc.characterSocial,
      characterName: mergeName(pc.characterSocial?.characterName ?? '', draft.identity.characterName, replaceStory),
    },
    mechanicalBuild: mergeBuild(readBuild(pc.mechanicalBuild), draft.build),
  };
  // A stored profile the page cannot read is not an empty one: it is kept as it is (no key in the update)
  // unless the owner ticked "replace story", when the draft's story goes in whole.
  if (storyUnreadable(pc)) {
    if (replaceStory) update.storyProfile = mergeStory(undefined, draft.story, true);
    return update;
  }
  update.storyProfile = mergeStory(pc.storyProfile ? readStoryProfile(pc.storyProfile) : undefined, draft.story, replaceStory);
  return update;
}
