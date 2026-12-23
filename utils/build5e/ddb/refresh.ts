import type { MechanicalBuild, StoryProfile } from '../../../types/index';
import { STORY_FIELD_LIMITS } from '../../storyProfile';
import { XP_MAX } from '../editSheet';
import { compareImportedXp } from '../importPlan';
import { preparedCaster } from '../issueActions';
import { normName } from '../srd';
import { addMissingCounters } from './counters';
import { asNumber, asString, numericId, object, records, stripHtml, type RawObj } from './helpers';
import { refreshInventory } from './inventory';
import { refreshSpells } from './spells';

/** The target sheet and a public response or local export to preview. */
export interface DdbSource {
  build: MechanicalBuild;
  name: string;
  input: unknown;
  requestedId?: string;
  story?: StoryProfile;
}

/** Only the proposed sheet, optional story and their human-readable differences. */
export interface DdbReview {
  build: MechanicalBuild;
  story?: StoryProfile;
  /** A preparation decision needs an accepted, explicit D&D Beyond class choice. */
  confirmedSpellIds?: ReadonlySet<string>;
  changes: string[];
  warnings: string[];
}

function checkIds(raw: unknown, requested?: string, linked?: string) {
  const id = numericId(raw);
  const present = [raw, requested, linked].filter(value => value !== undefined);
  if (present.some(value => !numericId(value))) {
    throw new Error('The character ID is invalid. Check the link or JSON file.');
  }
  if ((requested && id !== requested) || (linked && id !== linked)) {
    throw new Error('The character ID does not match this sheet. Check the link or JSON file.');
  }
}

function character({ build, name, input, requestedId }: DdbSource) {
  const envelope = object(input);
  const data = object(envelope.data ?? envelope);
  const incoming = normName(asString(data.name));
  if (envelope.success === false || !incoming || !records(data.classes).length) {
    throw new Error('Choose D&D Beyond v5 character JSON with a name and classes.');
  }
  checkIds(data.id, requestedId, build.ddbCharacterId);
  if (!build.ddbCharacterId && incoming !== normName(name)) {
    throw new Error('The character name does not match. Check the sheet before linking it.');
  }
  return data;
}

function fillStory(profile: StoryProfile, data: RawObj, changes: string[], warnings: string[]) {
  const traits = object(data.traits);
  const notes = object(data.notes);
  const story = { ...profile };
  const fields = {
    ideals: traits.ideals, bonds: traits.bonds, flaws: traits.flaws, personality: traits.personalityTraits,
    appearance: traits.appearance, allies: notes.allies, backstory: notes.backstory,
  };
  for (const key of Object.keys(fields) as Array<keyof typeof fields>) {
    if (story[key]?.trim()) continue;
    const value = stripHtml(asString(fields[key]));
    if (!value) continue;
    if (Array.from(value).length > STORY_FIELD_LIMITS[key]) {
      warnings.push('Skipped ' + key + ' because it exceeds the story field limit.');
      continue;
    }
    story[key] = value;
    story.sharedWithDm = true;
    changes.push('Fill ' + key + ' — ' + value);
  }
  return story;
}

function refreshXp(build: MechanicalBuild, data: RawObj, changes: string[], warnings: string[]) {
  const xp = asNumber(data.currentXp);
  if (xp == null || xp < 0 || xp > XP_MAX || !Number.isInteger(xp)) return;
  const comparison = compareImportedXp(build.xp, xp);
  if (comparison === 'keep') {
    warnings.push('Kept local XP. D&D Beyond reports ' + xp + '.');
    return;
  }
  if (comparison === 'same') return;
  changes.push('XP  ' + (build.xp ?? 'unset') + ' → ' + xp);
  build.xp = xp;
}

function settlePreparation(build: MechanicalBuild, confirmed: Set<string>, changes: string[]) {
  build.issues = build.issues.map((issue) => {
    if (issue.kind !== 'prepared' || issue.status !== 'open') return issue;
    const caster = preparedCaster(build, issue);
    if (!caster || !confirmed.has(normName(caster.className))) return issue;
    changes.push('Confirm prepared ' + caster.className + ' spells');
    return { ...issue, status: 'settled' };
  });
}

function matchesClasses(rows: RawObj[], saved: MechanicalBuild['classes']): boolean {
  if (rows.length !== saved.length) return false;
  const remaining = [...saved];
  for (const cls of rows) {
    const name = normName(asString(object(cls.definition).name));
    const index = remaining.findIndex((row) => normName(row.name) === name && row.level === cls.level);
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  return true;
}

/** Only this error permits comparing a matched identity without offering changes. */
export class DdbClassMismatch extends Error {}

/** A one-way supplement. Read only the agreed fields, keep totals from the PDF,
 * never keep raw JSON or URLs, never run a background refresh. */
export function planDdbRefresh(source: DdbSource): DdbReview {
  const data = character(source);
  const build = { ...source.build };
  const changes: string[] = [];
  const warnings: string[] = [];
  if (!matchesClasses(records(data.classes), build.classes)) {
    throw new DdbClassMismatch('Class or level differs. Update this sheet with a current PDF before refreshing.');
  }
  if (source.requestedId && !build.ddbCharacterId) {
    build.ddbCharacterId = source.requestedId;
    changes.push('Link this public character for future refreshes');
  }
  if (normName(asString(data.name)) !== normName(source.name)) warnings.push('Kept the local name for this linked character.');
  refreshXp(build, data, changes, warnings);
  const { spells, confirmed, confirmedSpellIds } = refreshSpells(build.spells, data, changes, warnings);
  build.spells = spells;
  settlePreparation(build, confirmed, changes);
  build.inventory = refreshInventory(build.inventory, data, changes, warnings);
  addMissingCounters(build, data, changes, warnings);
  const story = source.story && fillStory(source.story, data, changes, warnings);
  return { build, changes, confirmedSpellIds, warnings: [...new Set(warnings)], ...(story ? { story } : {}) };
}
