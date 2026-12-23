import type { ClassLevelLine, MechanicalBuild, NamedLine, StoryProfile } from '@/types/index';
import { createStoryProfile } from '../../storyProfile';
import { applyVitals } from './vitals';
import { ddbAttacks } from './attacks';
import { applyGrants } from './grants';
import { LINK_CATEGORIES, linkRef } from '../import/link';
import { BUILD_FORMAT, readBuild } from '../readBuild';
import { normName } from '../srd';
import { classCasting, classSlots } from './classMagic';
import { asNumber, asString, attribution, object, records, type RawObj } from './helpers';
import { initialInventory } from './inventory';
import { activeModifiers, applyTraining, ddbAbilities } from './modifiers';
import { planDdbRefresh } from './refresh';

/** A new proposed PC, separate from saved sheets. Only an explicit link saves the public ID. */
export interface DdbDraft {
  identity: { characterName: string; playerName: string };
  build: MechanicalBuild;
  story: StoryProfile;
  warnings: string[];
}

function origin(def: RawObj, name: string, group: 'classes' | 'species' | 'background') {
  const { book } = attribution(def, name, 'inventory');
  const ref = linkRef(book, name, LINK_CATEGORIES[group]);
  return { ...(book ? { book } : {}), ...(ref ? { ref } : {}) };
}

function named(def: RawObj, group: 'species' | 'background'): NamedLine | null {
  const name = asString(def.fullName) || asString(def.name) || asString(def.baseName);
  if (!name) return null;
  return { name, id: 'ddb-' + group, ...origin(def, name, group) };
}

function readClasses(data: RawObj): ClassLevelLine[] {
  const seen = new Set<string>();
  return records(data.classes).map((row, index) => {
    const def = object(row.definition);
    const name = asString(def.name);
    const level = asNumber(row.level);
    if (!name || !Number.isInteger(level) || level < 1 || level > 20 || seen.has(normName(name))) {
      throw new Error('Each class needs a distinct name and a whole level from 1 to 20.');
    }
    seen.add(normName(name));
    const subclass = asString(object(row.subclassDefinition).name);
    return {
      id: 'ddb-class-' + (index + 1), name, level,
      ...(subclass ? { subclass } : {}), ...origin(def, name, 'classes'),
    };
  });
}

function possessions(data: RawObj, warnings: string[]) {
  const coins = object(data.currencies);
  const currency = Object.fromEntries(['cp', 'sp', 'ep', 'gp', 'pp'].map(coin => {
    const n = asNumber(coins[coin]);
    return [coin, Number.isSafeInteger(n) && n > 0 ? n : 0];
  }));
  const inventory = initialInventory(data, warnings);
  return { currency, inventory };
}

function draftBuild(data: RawObj, warnings: string[]): MechanicalBuild {
  const classes = readClasses(data);
  const mods = activeModifiers(data);
  const build = readBuild({
    format: BUILD_FORMAT, classes, abilities: ddbAbilities(data, mods),
    species: named(object(data.race), 'species'),
    background: named(object(object(data.background).definition), 'background'),
    ...possessions(data, warnings),
  });
  if (!build?.classes.length) throw new Error('Choose D&D Beyond v5 character JSON with a name and classes.');
  applyVitals(data, build, mods, warnings);
  build.casting = classCasting(classes);
  build.slots = classSlots(classes);
  applyTraining(build, mods, data);
  applyGrants(data, build, warnings);
  build.attacks = ddbAttacks(data, build, mods);
  return build;
}

/** Build a fresh 2024 sheet from a public v5 response or the same local JSON export. */
export function createDdbDraft(input: unknown, requestedId?: string): DdbDraft {
  const envelope = object(input);
  const data = object(envelope.data ?? input);
  const name = asString(data.name);
  if (envelope.success === false || !name || !records(data.classes).length) {
    throw new Error('Choose D&D Beyond v5 character JSON with a name and classes.');
  }
  const warnings: string[] = [];
  const build = draftBuild(data, warnings);
  const story = createStoryProfile({ background: build.background?.name });
  const review = planDdbRefresh({ build, name, input, requestedId, story });
  return {
    identity: { characterName: name, playerName: '' }, build: review.build,
    story: review.story, warnings: [...new Set([...warnings, ...review.warnings])],
  };
}
