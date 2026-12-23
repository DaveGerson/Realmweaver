import type { CharacterSocial, PlayerCharacter, StoryProfile, StoryTie } from '../types/index';
import { newId } from './newId';

/** The story page's other blocks: optional, kept absent when absent (step 1). */
const OPTIONAL_FIELDS = ['personality', 'appearance', 'allies', 'backstory', 'notes', 'details'] as const;
const PROFILE_FIELDS = new Set<string>([
  'version',
  'background',
  'origin',
  'ideals',
  'bonds',
  'flaws',
  'sharedWithDm',
  'ties',
  ...OPTIONAL_FIELDS,
]);
const TIE_FIELDS = new Set([
  'id',
  'label',
  'relationship',
  'note',
  'sharedWithDm',
  'localEntityId',
  'loreRef',
]);
const TIE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SNAPSHOT_HASH = /^[0-9a-f]{64}$/;
const LIMITS = {
  background: 2000,
  origin: 200,
  ideals: 2000,
  bonds: 2000,
  flaws: 2000,
  label: 120,
  relationship: 80,
  note: 1000,
  reference: 200,
  personality: 10_000,
  appearance: 10_000,
  allies: 10_000,
  backstory: 10_000,
  notes: 10_000,
  details: 1_000,
} as const;

/** How many characters each story field holds (the ties' limits are not here); the importer fits a block to its field with these. */
export const STORY_FIELD_LIMITS = {
  background: LIMITS.background,
  origin: LIMITS.origin,
  ideals: LIMITS.ideals,
  bonds: LIMITS.bonds,
  flaws: LIMITS.flaws,
  personality: LIMITS.personality,
  appearance: LIMITS.appearance,
  allies: LIMITS.allies,
  backstory: LIMITS.backstory,
  notes: LIMITS.notes,
  details: LIMITS.details,
} as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function boundedText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && Array.from(value).length <= limit;
}

function exactReferenceId(value: unknown): value is string {
  if (!boundedText(value, LIMITS.reference) || !value.trim() || value.trim() !== value) return false;
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (
      codePoint === undefined ||
      (codePoint < 0x20 && codePoint !== 0x09 && codePoint !== 0x0a) ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff)
    ) {
      return false;
    }
  }
  return true;
}

/** A normalized blank profile is created only after an explicit create/edit action. */
export function createStoryProfile(social?: Partial<CharacterSocial>): StoryProfile {
  return {
    version: 1,
    background: boundedText(social?.background, LIMITS.background) ? social.background : '',
    origin: '',
    ideals: boundedText(social?.ideals, LIMITS.ideals) ? social.ideals : '',
    bonds: boundedText(social?.bonds, LIMITS.bonds) ? social.bonds : '',
    flaws: boundedText(social?.flaws, LIMITS.flaws) ? social.flaws : '',
    sharedWithDm: false,
    ties: [],
  };
}

/** Explicitly report legacy values too long to seed without silently truncating them. */
export function storyProfileSeedOmissions(social?: Partial<CharacterSocial>): string[] {
  if (!social) return [];
  return (['background', 'ideals', 'bonds', 'flaws'] as const).filter(
    (field) => typeof social[field] === 'string' && !boundedText(social[field], LIMITS[field]),
  );
}

/** Validate an imported/stored profile for safe editing without repairing its references. */
export function readStoryProfile(value: unknown): StoryProfile | undefined {
  if (!isObject(value) || Object.keys(value).some((key) => !PROFILE_FIELDS.has(key))) return undefined;
  if (
    value.version !== 1 ||
    typeof value.sharedWithDm !== 'boolean' ||
    !boundedText(value.background, LIMITS.background) ||
    !boundedText(value.origin, LIMITS.origin) ||
    !boundedText(value.ideals, LIMITS.ideals) ||
    !boundedText(value.bonds, LIMITS.bonds) ||
    !boundedText(value.flaws, LIMITS.flaws) ||
    !Array.isArray(value.ties) ||
    value.ties.length > 20
  ) {
    return undefined;
  }
  const optional: Partial<Pick<StoryProfile, (typeof OPTIONAL_FIELDS)[number]>> = {};
  for (const field of OPTIONAL_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(value, field)) continue;
    const text = value[field];
    if (!boundedText(text, LIMITS[field])) return undefined;
    optional[field] = text;
  }

  const ties: StoryTie[] = [];
  const seenIds = new Set<string>();
  for (const raw of value.ties) {
    if (!isObject(raw) || Object.keys(raw).some((key) => !TIE_FIELDS.has(key))) return undefined;
    if (
      typeof raw.id !== 'string' ||
      !TIE_ID.test(raw.id) ||
      seenIds.has(raw.id) ||
      !boundedText(raw.label, LIMITS.label) ||
      !boundedText(raw.relationship, LIMITS.relationship) ||
      !boundedText(raw.note, LIMITS.note) ||
      typeof raw.sharedWithDm !== 'boolean'
    ) {
      return undefined;
    }
    seenIds.add(raw.id);
    const hasLocal = Object.prototype.hasOwnProperty.call(raw, 'localEntityId');
    const hasLore = Object.prototype.hasOwnProperty.call(raw, 'loreRef');
    if (hasLocal && hasLore) return undefined;

    const tie: StoryTie = {
      id: raw.id,
      label: raw.label,
      relationship: raw.relationship,
      note: raw.note,
      sharedWithDm: raw.sharedWithDm,
    };
    if (hasLocal) {
      if (!exactReferenceId(raw.localEntityId)) return undefined;
      tie.localEntityId = raw.localEntityId;
    }
    if (hasLore) {
      if (
        !isObject(raw.loreRef) ||
        Object.keys(raw.loreRef).length !== 2 ||
        typeof raw.loreRef.snapshotHash !== 'string' ||
        !SNAPSHOT_HASH.test(raw.loreRef.snapshotHash) ||
        !exactReferenceId(raw.loreRef.entityId)
      ) {
        return undefined;
      }
      tie.loreRef = {
        snapshotHash: raw.loreRef.snapshotHash,
        entityId: raw.loreRef.entityId,
      };
    }
    ties.push(tie);
  }
  return {
    version: 1,
    background: value.background,
    origin: value.origin,
    ideals: value.ideals,
    bonds: value.bonds,
    flaws: value.flaws,
    ...optional,
    sharedWithDm: value.sharedWithDm,
    ties,
  };
}

export function createStoryTie(): StoryTie {
  return {
    id: newId(),
    label: '',
    relationship: '',
    note: '',
    sharedWithDm: false,
  };
}

/**
 * Folds a character's mechanical/social background and positioned-import backstory (`notes` when
 * personality/ideals/bonds/flaws are empty, or `characterSocial.backstory`) into its story profile
 * when `background` or `backstory` is blank.
 */
export function foldCharacterStoryProfile(
  pc: Partial<PlayerCharacter> | null | undefined,
  profile?: StoryProfile,
): StoryProfile | undefined {
  const valid = readStoryProfile(profile ?? pc?.storyProfile);
  if (!valid) return undefined;
  const out: StoryProfile = { ...valid };

  const notesText = (out.notes ?? '').trim();
  const otherStoryEmpty =
    !(out.personality ?? '').trim() &&
    !out.ideals.trim() &&
    !out.bonds.trim() &&
    !out.flaws.trim();
  const isPositionedImport = Boolean(notesText && otherStoryEmpty);
  const socialBg =
    typeof pc?.characterSocial?.background === 'string' ? pc.characterSocial.background.trim() : '';
  const socialBackstory =
    typeof pc?.characterSocial?.backstory === 'string' ? pc.characterSocial.backstory.trim() : '';

  if (!out.background.trim() && (isPositionedImport || Boolean(socialBg))) {
    const build = pc?.mechanicalBuild;
    const rawBg = build?.background as unknown;
    let head = '';
    if (typeof rawBg === 'string') {
      head = rawBg.trim();
    } else if (isObject(rawBg)) {
      const bgName = typeof rawBg.name === 'string' ? rawBg.name.trim() : '';
      const bgText = typeof rawBg.text === 'string' ? rawBg.text.trim() : '';
      head = bgName && bgText ? `${bgName}: ${bgText}` : bgName || bgText;
    }
    const parts: string[] = head ? [head] : [];
    if (Array.isArray(build?.features)) {
      for (const feat of build.features) {
        if (!feat || feat.group !== 'background') continue;
        const fName = typeof feat.name === 'string' ? feat.name.trim() : '';
        const fText = typeof feat.text === 'string' ? feat.text.trim() : '';
        const line = fName && fText ? `${fName}: ${fText}` : fName || fText;
        if (line && !parts.includes(line)) parts.push(line);
      }
    }
    const foldedBg = parts.join('\n') || socialBg;
    if (foldedBg) {
      out.background = foldedBg.slice(0, LIMITS.background);
    }
  }

  if (!(out.backstory ?? '').trim()) {
    if (isPositionedImport) {
      out.backstory = notesText.slice(0, LIMITS.backstory);
    } else if (socialBackstory) {
      out.backstory = socialBackstory.slice(0, LIMITS.backstory);
    }
  }

  return out;
}
