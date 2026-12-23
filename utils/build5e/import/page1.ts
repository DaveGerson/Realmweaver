/**
 * utils/build5e/import/page1.ts — the sheet's first page: header, XP, abilities, saves, skills,
 * passives, initiative, AC, proficiency bonus, speed, HP maximum, hit dice, senses, defenses, the
 * proficiency lists, the attacks, and the action sections.
 *
 * Two layouts read here, told apart by the first line.
 *
 * - **Labelled** (the spec's: "labels, then values in a fixed order", and the synthetic
 *   manifests): `CHARACTER NAME` first; the labels, then one value line per labelled field in
 *   label order. Proficiency is not printed: a save or skill is proficient when its total
 *   exceeds the modifier by the proficiency bonus, and a skill is half or expertise by the
 *   same arithmetic. Its limits: the value lines are read by position, and a value that fails
 *   its shape check is reported in `missing` without moving on, so every later free-text field
 *   (senses, defenses, the proficiency lists) then reads one line early; a class line that
 *   prints more than the class and its level is read but left unplaced. A real export never
 *   prints this layout, so these limits cost nothing there.
 * - **Positioned** (a real D&D Beyond export): `SPECIES` first; the template's 59 labels, then
 *   the values in print order, each recognised by its shape: the header (the name, which may
 *   wrap onto more lines; class levels and player; species, background and XP on one line, the
 *   XP perhaps wrapped), six score and
 *   modifier pairs, six saves (`• +5` marks a proficient one), defenses (lines that wrap), 18 skill
 *   totals (`P +5 DEX`, `E +7 CHA`; the last four print no ability and the abilities follow the
 *   language list), three passives, senses, `+init AC`, the proficiency bonus, speed, `max --`,
 *   hit dice, `=== ARMOR|WEAPONS|TOOLS|LANGUAGES ===` lists, the action sections, and the attack
 *   rows, which may land anywhere among the action text.
 *
 * Play-time state (current and temporary HP, death saves, heroic inspiration) is not part of the
 * build: a label or a default (`--`, `0`) is boilerplate and any other value is an `other` issue.
 * Every line a parser recognises is claimed in the ledger; the rest is `unplaced`. A field that
 * is not found is listed in `missing` and takes a neutral value. Pure.
 */
import type {
  Ability,
  AttackLine,
  BuildIssue,
  ClassLevelLine,
  NamedLine,
  PrintedTotals,
  ResourceLine,
  SkillKey,
  TextLine,
} from '../../../types/MechanicalBuild';
import type { ProficiencyLevel } from '../../../types/PlayerCharacter';
import { proficiencyBonus as proficiencyBonusFor, SKILL_ABILITY } from '../derive';
import { ABILITIES } from '../readBuild';
import { srdRef } from '../srd';
import { createLedger, lineId, sourceOf, type Claim, type Ledger, type Unplaced } from './accounting';
import { parseActionEntries } from './blocks';
import { parseGenericPage1 } from './genericPage1';
import { LINK_CATEGORIES, linkRef } from './link';
import { splitLines } from './pages';

export type Layout = 'labelled' | 'positioned' | 'generic' | 'unknown';
export type SpeciesBasis = 'labelled' | 'hint' | 'srd' | 'first-word' | 'none';

export interface Page1Options {
  page?: number;
  /** Share the page's ledger with the other parsers; one is made when absent. */
  ledger?: Ledger;
  /** The species name a `=== X SPECIES TRAITS ===` heading on a later page prints; splits the header's species/background line. */
  speciesHint?: string;
}

export interface Page1Result {
  layout: Layout;
  identity: { characterName: string; playerName: string };
  /** The header's value lines as printed, so later pages that repeat the header can be recognised. */
  headerLines: string[];
  /** The XP as the header prints it, without the parentheses a real export puts round it (`Milestone`, `1,000`). */
  xp?: string;
  classes: ClassLevelLine[];
  species: NamedLine | null;
  background: NamedLine | null;
  speciesBasis: SpeciesBasis;
  abilities: Record<Ability, number>;
  saves: Record<Ability, boolean>;
  skills: Record<SkillKey, ProficiencyLevel>;
  hpMax: number;
  ac: number;
  speed: string;
  hitDice: string;
  senses: string[];
  defenses: string[];
  proficiencies: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  attacks: AttackLine[];
  /** Entries of the action sections (a real export's), filed as group `other`. */
  features: TextLine[];
  resources: ResourceLine[];
  printed: PrintedTotals;
  /** Play-time values that are not defaults, as `other` issues. */
  issues: BuildIssue[];
  /** Fields not found, by name: identity, classes, species, background, abilities, saves, skills, passives, initiative, ac, proficiencyBonus, speed, hpMax, hitDice. */
  missing: string[];
  claims: Claim[];
  unplaced: Unplaced[];
}

export const SKILL_ORDER: readonly SkillKey[] = [
  'acrobatics',
  'animal_handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight_of_hand',
  'stealth',
  'survival',
];

const ABILITY_CODE: Record<string, Ability> = { STR: 'str', DEX: 'dex', CON: 'con', INT: 'int', WIS: 'wis', CHA: 'cha' };
const COPYRIGHT = /^TM & © \d{4} Wizards of the Coast LLC\./;

/** The labels D&D Beyond prints at the top of a real export's first page, in its order. */
export const POSITIONED_LABELS: readonly string[] = [
  'SPECIES',
  'CLASS & LEVEL PLAYER NAME',
  'CHARACTER NAME EXPERIENCE POINTS',
  'BACKGROUND',
  'PASSIVE PERCEPTION',
  'SENSES WEAPON ATTACKS & CANTRIPS',
  'NAME HIT DAMAGE/TYPE',
  'INITIATIVE',
  'STRENGTH',
  'DEXTERITY',
  'CONSTITUTION',
  'INTELLIGENCE',
  'WISDOM',
  'CHARISMA',
  'SAVING THROWS',
  'SKILLS',
  'PASSIVE INSIGHT',
  'PASSIVE INVESTIGATION',
  'Strength',
  'Dexterity',
  'Constitution',
  'Intelligence',
  'Wisdom',
  'Charisma',
  'Acrobatics',
  'Animal Handling',
  'Arcana',
  'Athletics',
  'Deception',
  'History',
  'Insight',
  'Intimidation',
  'Investigation',
  'Medicine',
  'Nature',
  'Perception',
  'Performance',
  'Persuasion',
  'Religion',
  'Sleight of Hand',
  'Stealth',
  'Survival',
  'Saving Throw Modifiers',
  'NOTES',
  'ACTIONS',
  'HEROIC INSPIRATION',
  'PROFICIENCIES & TRAINING',
  'DEFENSES DEATH SAVES',
  'HIT DICE',
  'Total SUCCESSES',
  'FAILURES',
  'HIT POINTS',
  'Max HP Current HP Temp HP',
  'SPEED',
  'ARMOR',
  'CLASS',
  'TM & © 2018 Wizards of the Coast LLC. ©2018 D&D Beyond | All Rights Reserved. Permission is granted to photo copy this document for personal use.',
  'PROFICIENCY BONUS',
  'ABILITY SAVE DC',
];

const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
const SKILL_LABELS: Record<SkillKey, string> = {
  acrobatics: 'Acrobatics (DEX)',
  animal_handling: 'Animal Handling (WIS)',
  arcana: 'Arcana (INT)',
  athletics: 'Athletics (STR)',
  deception: 'Deception (CHA)',
  history: 'History (INT)',
  insight: 'Insight (WIS)',
  intimidation: 'Intimidation (CHA)',
  investigation: 'Investigation (INT)',
  medicine: 'Medicine (WIS)',
  nature: 'Nature (INT)',
  perception: 'Perception (WIS)',
  performance: 'Performance (CHA)',
  persuasion: 'Persuasion (CHA)',
  religion: 'Religion (INT)',
  sleight_of_hand: 'Sleight of Hand (DEX)',
  stealth: 'Stealth (DEX)',
  survival: 'Survival (WIS)',
};

/** The labels of the spec's layout, in order; the value of each labelled field follows them in this order. */
const LABELLED_LABELS: readonly string[] = [
  'CHARACTER NAME',
  'PLAYER NAME',
  'BACKGROUND',
  'SPECIES',
  'CLASS & LEVEL',
  'SUBCLASS',
  'EXPERIENCE POINTS',
  'PROFICIENCY BONUS',
  'ARMOR CLASS',
  'INITIATIVE',
  'SPEED',
  'HIT POINTS MAX',
  'CURRENT HIT POINTS',
  'TEMPORARY HIT POINTS',
  'HIT DICE',
  'DEATH SAVE SUCCESSES',
  'DEATH SAVE FAILURES',
  'HEROIC INSPIRATION',
  'ABILITY SCORES',
  'STRENGTH',
  'DEXTERITY',
  'CONSTITUTION',
  'INTELLIGENCE',
  'WISDOM',
  'CHARISMA',
  'SAVING THROWS',
  ...ABILITIES.map((a) => ABILITY_NAMES[a]),
  'SKILLS',
  ...SKILL_ORDER.map((k) => SKILL_LABELS[k]),
  'PASSIVE PERCEPTION',
  'PASSIVE INVESTIGATION',
  'PASSIVE INSIGHT',
  'SENSES',
  'DEFENSES',
  'EQUIPMENT TRAINING & PROFICIENCIES',
  'ARMOR TRAINING',
  'WEAPON PROFICIENCIES',
  'TOOL PROFICIENCIES',
  'LANGUAGES',
  'WEAPONS & DAMAGE CANTRIPS',
  'NAME ATK BONUS / SAVE DC DAMAGE & TYPE NOTES',
  'CONDITIONS',
];

const POSITIONED_SET = new Set(POSITIONED_LABELS);
const LABELLED_SET = new Set(LABELLED_LABELS);

// ---- attack rows ----------------------------------------------------------------------------

const DAMAGE_TYPES = 'Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder';
const DICE = String.raw`\d+(?:d\d+)?(?:[+-]\d+)?`;
const ATTACK_ROW = new RegExp(
  String.raw`^(.+?) ([+-]\d+|(?:STR|DEX|CON|INT|WIS|CHA) \d+) (${DICE}(?: (?:${DAMAGE_TYPES}))?(?: \+${DICE} (?:${DAMAGE_TYPES}))*)(?:,? (.+))?$`,
);

export interface ParsedAttack {
  name: string;
  toHit: string;
  damage: string;
  notes: string;
}

const HAS_DICE = /\d+d\d+/;
const HAS_DAMAGE_TYPE = new RegExp(`\\b(?:${DAMAGE_TYPES})\\b`);
// Lower-case words a title never ends in. A name that does is prose cut at a number
// ("Your damage increases by +2 1d4 ..."), not an attack.
const FUNCTION_WORDS = new Set([
  'a', 'an', 'the', 'of', 'by', 'to', 'for', 'and', 'or', 'on', 'in', 'with', 'at', 'from', 'as', 'is', 'are', 'be',
  'that', 'this', 'it', 'its', 'you', 'your', 'per', 'than', 'if', 'up', 'into',
]);

/**
 * An attack row: `Name +6 1d8+3 Slashing Versatile (1d10), Sap`, or a save-based one
 * (`Name DEX 13 3d6 Fire V/S`). The damage column is the dice, the damage type and any extra
 * `+2d6 Piercing`; what follows is the notes. Null for a line that is not an attack row: the
 * damage column must hold dice (`2d8`) or a damage type (`4 Bludgeoning`), so a bare number is no
 * damage, and a name that ends in a lower-case function word is prose.
 */
export function parseAttackRow(line: string): ParsedAttack | null {
  const match = ATTACK_ROW.exec(line);
  if (!match) return null;
  const [, name, toHit, damage, notes] = match;
  if (!HAS_DICE.test(damage) && !HAS_DAMAGE_TYPE.test(damage)) return null;
  if (FUNCTION_WORDS.has(name.slice(name.lastIndexOf(' ') + 1))) return null;
  return { name, toHit, damage, notes: notes ?? '' };
}

export function attackLine(page: number, line: number, row: ParsedAttack): AttackLine {
  const out: AttackLine = { id: lineId('attack', page, line), source: sourceOf(page, line), ...row };
  const ref = linkRef(undefined, row.name, LINK_CATEGORIES.attacks);
  if (ref !== undefined) out.ref = ref;
  return out;
}

// ---- small readers --------------------------------------------------------------------------

const SCORE = /^\d{1,2}$/;
const SIGNED = /^[+-]\d+$/;
const SAVE_TOKEN = /^(?:(•) )?([+-]\d+)$/;
const SKILL_TOKEN = /^(?:([PEH]) )?([+-]\d+)(?: (STR|DEX|CON|INT|WIS|CHA))?$/;
const SKILL_WITH_ABILITY = /^(?:[PEH] )?[+-]\d+ (?:STR|DEX|CON|INT|WIS|CHA)$/;
const INIT_AC = /^([+-]\d+) (\d+)$/;
const PROFICIENCY_BONUS = /^\+(\d+)$/;
const SPEED = /^\d+ ft\./;
const HIT_POINTS = /^(\d+) (--|\d+)$/;
const HIT_DICE = /^\d+d\d+(?: \+ \d+d\d+)*$/;
const CLASS_LINE = /^([A-Za-z][A-Za-z' -]*? \d{1,2}(?: \/ [A-Za-z][A-Za-z' -]*? \d{1,2})*)(?: (.+))?$/;
const XP_TRAIL = /\s*\(((?:Milestone|[\d,]+(?:\s*\/\s*[\d,]+)?))\)$/i;
/** An XP on a line of its own: the same text in parentheses. */
const XP_LINE = /^\((.*)\)$/;
const HEADING = /^=== (.+) ===$/;
const DEFENSE_START = /^(?:Resistances?|Immunit(?:y|ies)|Vulnerabilit(?:y|ies)|Advantage|Disadvantage)\b/;
const COMMA_NAMES = new Set(['Hand', 'Heavy', 'Light']);

export const signedNumber = (text: string): number => Number(text.replace(/^\+/, ''));

/** Split a printed list on commas, keeping a name that holds one (`Crossbow, Hand`). */
export function splitList(text: string): string[] {
  const parts = text
    .split(/,\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === 'Crossbow' && i + 1 < parts.length && COMMA_NAMES.has(parts[i + 1])) {
      out.push(`${parts[i]}, ${parts[i + 1]}`);
      i++;
    } else out.push(parts[i]);
  }
  return out;
}

function groupDefenses(texts: readonly string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    if (out.length === 0 || DEFENSE_START.test(text)) out.push(text);
    else out[out.length - 1] = `${out[out.length - 1]} ${text}`;
  }
  return out;
}

export function neutralResult(): Page1Result {
  const abilities = {} as Record<Ability, number>;
  const saves = {} as Record<Ability, boolean>;
  for (const a of ABILITIES) {
    abilities[a] = 10;
    saves[a] = false;
  }
  const skills = {} as Record<SkillKey, ProficiencyLevel>;
  for (const k of SKILL_ORDER) skills[k] = 'none';
  return {
    layout: 'unknown',
    identity: { characterName: '', playerName: '' },
    headerLines: [],
    classes: [],
    species: null,
    background: null,
    speciesBasis: 'none',
    abilities,
    saves,
    skills,
    hpMax: 0,
    ac: 0,
    speed: '',
    hitDice: '',
    senses: [],
    defenses: [],
    proficiencies: { armor: [], weapons: [], tools: [], languages: [] },
    attacks: [],
    features: [],
    resources: [],
    printed: { abilityMods: {}, saves: {}, skills: {}, passives: {}, casting: [] },
    issues: [],
    missing: [],
    claims: [],
    unplaced: [],
  };
}

interface Ctx {
  lines: readonly string[];
  ledger: Ledger;
  page: number;
  result: Page1Result;
  hint: string | undefined;
  /** Skills whose total printed no ability: their abilities print later, as bare codes, in this order. */
  bareSkills: SkillKey[];
}

const text = (ctx: Ctx, line: number): string => ctx.lines[line - 1];
const inRange = (ctx: Ctx, line: number): boolean => line >= 1 && line <= ctx.lines.length;
const take = (ctx: Ctx, line: number, disposition: 'build' | 'boilerplate' = 'build'): void => ctx.ledger.claim(line, disposition);

function classLines(ctx: Ctx, line: number, classPart: string, subclasses: readonly string[]): ClassLevelLine[] {
  return classPart.split(' / ').map((entry, k) => {
    const split = /^(.+) (\d{1,2})$/.exec(entry) as RegExpExecArray;
    const out: ClassLevelLine = {
      id: lineId('class', ctx.page, line, k + 1),
      source: sourceOf(ctx.page, line),
      name: split[1],
      level: Number(split[2]),
    };
    if (subclasses[k]) out.subclass = subclasses[k];
    const ref = linkRef(undefined, out.name, LINK_CATEGORIES.classes);
    if (ref !== undefined) out.ref = ref;
    return out;
  });
}

function namedLine(ctx: Ctx, list: 'species' | 'background', line: number, name: string): NamedLine {
  const out: NamedLine = { id: lineId(list, ctx.page, line), source: sourceOf(ctx.page, line), name };
  const ref = linkRef(undefined, name, LINK_CATEGORIES[list]);
  if (ref !== undefined) out.ref = ref;
  return out;
}

function playTimeIssue(ctx: Ctx, line: number, path: string, label: string, value: string): void {
  ctx.result.issues.push({
    id: lineId('issue', ctx.page, line),
    kind: 'other',
    category: 'unsupported_rule',
    path: `playTime.${path}`,
    detail: `${label} prints "${value}". Play-time state is not part of the build, so this value is not stored.`,
    source: sourceOf(ctx.page, line),
    status: 'open',
  });
}

/** Claim a play-time value: a default is boilerplate, anything else is build and an issue. */
function playTime(ctx: Ctx, line: number, path: string, label: string, value: string, isDefault: boolean): void {
  if (isDefault) take(ctx, line, 'boilerplate');
  else {
    take(ctx, line);
    playTimeIssue(ctx, line, path, label, value);
  }
}

/** The proficiency level a total implies over its modifier, for a sheet that does not print one. */
export function levelFromTotal(total: number, mod: number, bonus: number): ProficiencyLevel {
  const delta = total - mod;
  if (bonus < 1) return 'none';
  if (delta === bonus * 2) return 'expertise';
  if (delta === bonus) return 'proficient';
  if (delta === Math.floor(bonus / 2) && delta > 0) return 'half';
  return 'none';
}

/** The species and the background from one `Species Background (XP)` line. */
function splitSpeciesBackground(
  rest: string,
  hint: string | undefined,
): { species: string; background: string; basis: SpeciesBasis } {
  if (hint && rest.toLowerCase() === hint.toLowerCase()) return { species: rest, background: '', basis: 'hint' };
  if (hint && rest.toLowerCase().startsWith(`${hint.toLowerCase()} `)) {
    return { species: rest.slice(0, hint.length), background: rest.slice(hint.length + 1), basis: 'hint' };
  }
  const words = rest.split(' ');
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    if (srdRef('species', words.slice(0, n).join(' ')) !== undefined) {
      return { species: words.slice(0, n).join(' '), background: words.slice(n).join(' '), basis: 'srd' };
    }
  }
  return { species: words[0] ?? '', background: words.slice(1).join(' '), basis: 'first-word' };
}

// ---- the positioned layout -------------------------------------------------------------------

function isAbilityPairs(ctx: Ctx, line: number): boolean {
  if (line + 11 > ctx.lines.length) return false;
  for (let k = 0; k < 6; k++) {
    if (!SCORE.test(text(ctx, line + 2 * k)) || !SIGNED.test(text(ctx, line + 2 * k + 1))) return false;
  }
  return true;
}

/** The first line at or after `from`, within `limit` lines, that matches `pattern`; 0 when none. */
function seek(ctx: Ctx, pattern: RegExp, from: number, limit: number): number {
  for (let line = from; line <= Math.min(ctx.lines.length, from + limit); line++) {
    if (!ctx.ledger.isClaimed(line) && pattern.test(text(ctx, line))) return line;
  }
  return 0;
}

/**
 * Which of the header lines is the class line (an index into `header`): the first, after at least
 * one name line and before the last (the species line follows it), that reads as class levels. A
 * line made only of SRD classes wins over an earlier one that merely has the shape (a name that
 * wraps at a number). With none, the usual place, the second line, so its failure is reported.
 */
function findClassLine(ctx: Ctx, header: readonly number[]): number {
  let shaped = -1;
  for (let k = 1; k + 1 < header.length; k++) {
    const match = CLASS_LINE.exec(text(ctx, header[k]));
    if (!match) continue;
    const allSrd = match[1].split(' / ').every((entry) => srdRef('class', entry.replace(/ \d{1,2}$/, '')) !== undefined);
    if (allSrd) return k;
    if (shaped < 0) shaped = k;
  }
  return shaped >= 0 ? shaped : 1;
}

function parsePositioned(ctx: Ctx, zoneEnd: number): void {
  const { result } = ctx;
  const n = ctx.lines.length;
  const printed = result.printed;
  let cursor = zoneEnd + 1;

  // Header: everything before the first run of six score and modifier pairs.
  let abilityStart = 0;
  for (let line = cursor; line <= n; line++) {
    if (isAbilityPairs(ctx, line)) {
      abilityStart = line;
      break;
    }
  }
  if (abilityStart === 0) result.missing.push('abilities');
  const header: number[] = [];
  for (let line = cursor; line < (abilityStart || cursor); line++) header.push(line);
  if (header.length >= 3) {
    // The name may wrap onto several lines; the class line is the one that reads as class levels.
    const k = findClassLine(ctx, header);
    const nameLines = header.slice(0, k);
    const classAt = header[k];
    const speciesAt = header[k + 1];
    const classMatch = CLASS_LINE.exec(text(ctx, classAt));
    result.identity.characterName = nameLines.map((line) => text(ctx, line)).join(' ');
    for (const line of nameLines) take(ctx, line);
    if (classMatch) {
      result.identity.playerName = classMatch[2] ?? '';
      result.classes = classLines(ctx, classAt, classMatch[1], []);
      take(ctx, classAt);
    } else result.missing.push('classes');
    let speciesLine = text(ctx, speciesAt);
    const xpMatch = XP_TRAIL.exec(speciesLine);
    if (xpMatch) {
      result.xp = xpMatch[1];
      speciesLine = speciesLine.slice(0, speciesLine.length - xpMatch[0].length);
    }
    const split = splitSpeciesBackground(speciesLine, ctx.hint);
    result.species = split.species ? namedLine(ctx, 'species', speciesAt, split.species) : null;
    result.background = split.background ? namedLine(ctx, 'background', speciesAt, split.background) : null;
    result.speciesBasis = split.basis;
    if (split.basis === 'first-word' && split.background !== '') {
      // Neither a species heading nor an SRD species name settled it, so the first word is a guess; say so.
      result.issues.push({
        id: lineId('speciessplit', ctx.page, speciesAt),
        kind: 'other',
        category: 'source_missing',
        path: 'sheet.species',
        detail:
          `The sheet prints the species and the background on one line (${speciesLine}) and nothing on it shows where the species ends, so the split is a guess: ` +
          `species "${split.species}", background "${split.background}". Check both on the Sheet tab.`,
        source: sourceOf(ctx.page, speciesAt),
        status: 'open',
      });
    }
    take(ctx, speciesAt);
    const xpAt = header[k + 2];
    const xpLine = xpAt === undefined ? null : XP_LINE.exec(text(ctx, xpAt));
    if (xpAt !== undefined && xpLine) {
      result.xp = xpLine[1];
      take(ctx, xpAt);
    }
    result.headerLines = header.filter((line) => ctx.ledger.isClaimed(line)).map((line) => text(ctx, line));
  } else {
    result.missing.push('identity', 'classes');
  }
  if (result.species === null) result.missing.push('species');
  if (result.background === null) result.missing.push('background');

  if (abilityStart === 0) {
    parsePositionedTail(ctx, cursor);
    return;
  }

  // Abilities and saves.
  ABILITIES.forEach((ability, k) => {
    const scoreAt = abilityStart + 2 * k;
    result.abilities[ability] = Number(text(ctx, scoreAt));
    printed.abilityMods[ability] = signedNumber(text(ctx, scoreAt + 1));
    take(ctx, scoreAt);
    take(ctx, scoreAt + 1);
  });
  cursor = abilityStart + 12;
  const saveTokens = ABILITIES.map((_, k) => (inRange(ctx, cursor + k) ? SAVE_TOKEN.exec(text(ctx, cursor + k)) : null));
  if (saveTokens.every((token) => token !== null)) {
    ABILITIES.forEach((ability, k) => {
      const token = saveTokens[k] as RegExpExecArray;
      result.saves[ability] = token[1] === '•';
      printed.saves[ability] = signedNumber(token[2]);
      take(ctx, cursor + k);
    });
    cursor += 6;
  } else result.missing.push('saves');

  // Defenses, up to the first skill total that prints an ability.
  const skillStart = seek(ctx, SKILL_WITH_ABILITY, cursor, n);
  if (skillStart > 0) {
    const defenseLines: string[] = [];
    for (let line = cursor; line < skillStart; line++) {
      defenseLines.push(text(ctx, line));
      take(ctx, line);
    }
    result.defenses = groupDefenses(defenseLines);
    cursor = skillStart;
  }
  const skillTokens = SKILL_ORDER.map((_, k) => (inRange(ctx, cursor + k) ? SKILL_TOKEN.exec(text(ctx, cursor + k)) : null));
  if (skillStart > 0 && skillTokens.every((token) => token !== null)) {
    SKILL_ORDER.forEach((skill, k) => {
      const token = skillTokens[k] as RegExpExecArray;
      result.skills[skill] = token[1] === 'E' ? 'expertise' : token[1] === 'P' ? 'proficient' : token[1] === 'H' ? 'half' : 'none';
      printed.skills[skill] = signedNumber(token[2]);
      if (token[3] === undefined) ctx.bareSkills.push(skill);
      take(ctx, cursor + k);
    });
    cursor += 18;
  } else result.missing.push('skills');

  // Passives (Perception, Insight, Investigation), senses, initiative and AC.
  const passives = [0, 1, 2].map((k) => (inRange(ctx, cursor + k) && /^\d+$/.test(text(ctx, cursor + k)) ? Number(text(ctx, cursor + k)) : null));
  if (passives.every((value) => value !== null)) {
    printed.passives = { perception: passives[0] as number, insight: passives[1] as number, investigation: passives[2] as number };
    for (let k = 0; k < 3; k++) take(ctx, cursor + k);
    cursor += 3;
  } else result.missing.push('passives');

  const initAt = seek(ctx, INIT_AC, cursor, 12);
  if (initAt > 0) {
    const senseLines: string[] = [];
    for (let line = cursor; line < initAt; line++) {
      senseLines.push(text(ctx, line));
      take(ctx, line);
    }
    result.senses.push(...sensesOf(senseLines));
    const match = INIT_AC.exec(text(ctx, initAt)) as RegExpExecArray;
    printed.initiative = signedNumber(match[1]);
    result.ac = Number(match[2]);
    printed.ac = result.ac;
    take(ctx, initAt);
    cursor = initAt + 1;
  } else result.missing.push('initiative', 'ac');

  const pbAt = seek(ctx, PROFICIENCY_BONUS, cursor, 2);
  if (pbAt > 0) {
    printed.proficiencyBonus = Number(PROFICIENCY_BONUS.exec(text(ctx, pbAt))?.[1]);
    take(ctx, pbAt);
    cursor = pbAt + 1;
  } else result.missing.push('proficiencyBonus');

  const speedLines: string[] = [];
  while (inRange(ctx, cursor) && SPEED.test(text(ctx, cursor))) {
    speedLines.push(text(ctx, cursor));
    take(ctx, cursor);
    cursor++;
  }
  if (speedLines.length > 0) result.speed = speedLines.join(', ');
  else result.missing.push('speed');

  const hpAt = seek(ctx, HIT_POINTS, cursor, 2);
  if (hpAt > 0) {
    const match = HIT_POINTS.exec(text(ctx, hpAt)) as RegExpExecArray;
    result.hpMax = Number(match[1]);
    take(ctx, hpAt);
    // The sheet prints a second value beside the maximum on the same line; it is play-time state.
    if (match[2] !== '--' && match[2] !== '0') playTimeIssue(ctx, hpAt, 'hp', 'Hit Points', match[2]);
    cursor = hpAt + 1;
  } else result.missing.push('hpMax');

  const diceAt = seek(ctx, HIT_DICE, cursor, 2);
  if (diceAt > 0) {
    result.hitDice = text(ctx, diceAt);
    take(ctx, diceAt);
    cursor = diceAt + 1;
  } else result.missing.push('hitDice');

  parsePositionedTail(ctx, cursor);
}

/**
 * The senses of the lines the positioned layout prints between the passive scores and initiative. A sense
 * ends in its range (`60 ft.`) or a closing bracket, so a line that follows one that does not, or that starts
 * with a digit, a bracket or a lower-case letter, is the rest of a sense the page wrapped (`Blindsight` over
 * `10 ft.`); a line that follows a finished sense is a sense of its own. Ruled out: joining every line, which
 * would merge senses the page prints one to a line.
 */
function sensesOf(lines: readonly string[]): string[] {
  const joined: string[] = [];
  for (const line of lines) {
    const previous = joined[joined.length - 1];
    if (previous !== undefined && (!/(?:ft\.|\))$/.test(previous) || /^[\d(a-z]/.test(line))) joined[joined.length - 1] = `${previous} ${line}`;
    else joined.push(line);
  }
  return joined.flatMap((sense) => sense.split(/,\s*/)).filter(Boolean);
}

const TITLE_CASE = (heading: string): string =>
  heading
    .toLowerCase()
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

/** After the hit dice: attack rows, the proficiency lists, the action sections. */
function parsePositionedTail(ctx: Ctx, from: number): void {
  const { result, ledger } = ctx;
  const n = ctx.lines.length;

  // The abilities of the skills whose totals printed none: bare codes, one per such skill, in order.
  let bare = 0;
  for (let line = from; line <= n && bare < ctx.bareSkills.length; line++) {
    if (!ledger.isClaimed(line) && ABILITY_CODE[text(ctx, line)] !== undefined) {
      take(ctx, line);
      bare++;
    }
  }

  // Attack rows can land anywhere in the tail, among the action text.
  for (let line = from; line <= n; line++) {
    if (ledger.isClaimed(line)) continue;
    const row = parseAttackRow(text(ctx, line));
    if (row) {
      result.attacks.push(attackLine(ctx.page, line, row));
      take(ctx, line);
    }
  }

  const headings: number[] = [];
  for (let line = from; line <= n; line++) if (!ledger.isClaimed(line) && HEADING.test(text(ctx, line))) headings.push(line);

  headings.forEach((at, k) => {
    const end = (headings[k + 1] ?? n + 1) - 1;
    const title = (HEADING.exec(text(ctx, at)) as RegExpExecArray)[1];
    const list = { ARMOR: 'armor', WEAPONS: 'weapons', TOOLS: 'tools', LANGUAGES: 'languages' }[title] as
      | 'armor'
      | 'weapons'
      | 'tools'
      | 'languages'
      | undefined;
    if (list) {
      take(ctx, at, 'boilerplate');
      const body: string[] = [];
      for (let line = at + 1; line <= end; line++) {
        if (ledger.isClaimed(line)) continue;
        body.push(text(ctx, line));
        take(ctx, line);
      }
      result.proficiencies[list] = splitList(body.join(' '));
    } else if (['ACTIONS', 'BONUS ACTIONS', 'REACTIONS', 'SPECIAL'].includes(title)) {
      take(ctx, at, 'boilerplate');
      const entries = parseActionEntries(ledger, at + 1, end, { sectionName: TITLE_CASE(title) });
      result.features.push(...entries.features);
      result.resources.push(...entries.resources);
    }
  });
}

// ---- the labelled layout ---------------------------------------------------------------------

function parseLabelled(ctx: Ctx, zoneEnd: number): void {
  const { result } = ctx;
  const printed = result.printed;
  const n = ctx.lines.length;
  let cursor = zoneEnd + 1;

  /** Read the next value line if it matches; otherwise record the field as missing and read nothing. */
  function next(field: string, pattern?: RegExp): { line: number; text: string; match: RegExpExecArray | null } | null {
    if (cursor > n) {
      result.missing.push(field);
      return null;
    }
    const value = text(ctx, cursor);
    const match = pattern ? pattern.exec(value) : null;
    if (pattern && !match) {
      result.missing.push(field);
      return null;
    }
    return { line: cursor++, text: value, match };
  }

  const name = next('characterName');
  const player = next('playerName');
  const background = next('background');
  const species = next('species');
  const classLevel = next('classes', CLASS_LINE);
  const subclass = next('subclass');
  const xp = next('xp');
  const pb = next('proficiencyBonus', PROFICIENCY_BONUS);
  const ac = next('ac', /^\d+$/);
  const initiative = next('initiative', SIGNED);
  const speed = next('speed');
  const hp = next('hpMax', /^\d+$/);
  const currentHp = next('currentHp', /^(?:--|\d+)$/);
  const tempHp = next('temporaryHp', /^(?:--|\d+)$/);
  const hitDice = next('hitDice', HIT_DICE);
  const deathSuccesses = next('deathSaveSuccesses', /^\d+$/);
  const deathFailures = next('deathSaveFailures', /^\d+$/);
  const inspiration = next('heroicInspiration', /^\d+$/);

  if (name) {
    result.identity.characterName = name.text;
    take(ctx, name.line);
  }
  if (player) {
    result.identity.playerName = player.text;
    take(ctx, player.line);
  }
  if (background) {
    result.background = namedLine(ctx, 'background', background.line, background.text);
    take(ctx, background.line);
  }
  if (species) {
    result.species = namedLine(ctx, 'species', species.line, species.text);
    result.speciesBasis = 'labelled';
    take(ctx, species.line);
  }
  if (classLevel?.match) {
    const subs = subclass ? subclass.text.split(' / ') : [];
    result.classes = classLines(ctx, classLevel.line, classLevel.match[1], subs);
    // A class line that prints more than the class and its level is not the spec's: the classes
    // are read, but the line is not claimed, so its extra text is listed instead of dropped.
    if (classLevel.match[2]) result.missing.push('classes');
    else take(ctx, classLevel.line);
  }
  if (subclass) take(ctx, subclass.line);
  if (xp) {
    result.xp = xp.text;
    take(ctx, xp.line);
  }
  if (pb?.match) {
    printed.proficiencyBonus = Number(pb.match[1]);
    take(ctx, pb.line);
  }
  if (ac) {
    result.ac = Number(ac.text);
    printed.ac = result.ac;
    take(ctx, ac.line);
  }
  if (initiative) {
    printed.initiative = signedNumber(initiative.text);
    take(ctx, initiative.line);
  }
  if (speed) {
    result.speed = speed.text;
    take(ctx, speed.line);
  }
  if (hp) {
    result.hpMax = Number(hp.text);
    take(ctx, hp.line);
  }
  if (hitDice) {
    result.hitDice = hitDice.text;
    take(ctx, hitDice.line);
  }
  for (const [item, path, label] of [
    [currentHp, 'currentHp', 'Current hit points'],
    [tempHp, 'tempHp', 'Temporary hit points'],
    [deathSuccesses, 'deathSaveSuccesses', 'Death save successes'],
    [deathFailures, 'deathSaveFailures', 'Death save failures'],
    [inspiration, 'heroicInspiration', 'Heroic inspiration'],
  ] as const) {
    if (item) playTime(ctx, item.line, path, label, item.text, item.text === '--' || Number(item.text) === 0);
  }

  const modAt: Partial<Record<Ability, number>> = {};
  let abilitiesOk = true;
  for (const ability of ABILITIES) {
    const mod = next(`abilityMod.${ability}`, SIGNED);
    const score = next(`abilityScore.${ability}`, SCORE);
    if (mod && score) {
      result.abilities[ability] = Number(score.text);
      printed.abilityMods[ability] = signedNumber(mod.text);
      modAt[ability] = signedNumber(mod.text);
      take(ctx, mod.line);
      take(ctx, score.line);
    } else abilitiesOk = false;
  }
  if (!abilitiesOk) result.missing.push('abilities');

  const bonus = printed.proficiencyBonus ?? proficiencyBonusFor(result.classes.reduce((sum, c) => sum + c.level, 0));
  for (const ability of ABILITIES) {
    const save = next(`save.${ability}`, SIGNED);
    if (!save) {
      if (!result.missing.includes('saves')) result.missing.push('saves');
      continue;
    }
    printed.saves[ability] = signedNumber(save.text);
    result.saves[ability] = bonus > 0 && printed.saves[ability] - (modAt[ability] ?? 0) === bonus;
    take(ctx, save.line);
  }
  for (const skill of SKILL_ORDER) {
    const total = next(`skill.${skill}`, SIGNED);
    if (!total) {
      if (!result.missing.includes('skills')) result.missing.push('skills');
      continue;
    }
    printed.skills[skill] = signedNumber(total.text);
    result.skills[skill] = levelFromTotal(printed.skills[skill], modAt[SKILL_ABILITY[skill]] ?? 0, bonus);
    take(ctx, total.line);
  }

  const passiveNames = ['perception', 'investigation', 'insight'] as const;
  const passives: PrintedTotals['passives'] = {};
  for (const key of passiveNames) {
    const value = next(`passive.${key}`, /^\d+$/);
    if (value) {
      passives[key] = Number(value.text);
      take(ctx, value.line);
    } else if (!result.missing.includes('passives')) result.missing.push('passives');
  }
  printed.passives = passives;

  const senses = next('senses');
  if (senses) {
    result.senses = senses.text.split(/,\s*/).filter(Boolean);
    take(ctx, senses.line);
  }
  const defenses = next('defenses');
  if (defenses) {
    result.defenses = defenses.text.split(/,\s*/).filter(Boolean);
    take(ctx, defenses.line);
  }
  for (const list of ['armor', 'weapons', 'tools', 'languages'] as const) {
    const value = next(`proficiencies.${list}`);
    if (value) {
      result.proficiencies[list] = splitList(value.text);
      take(ctx, value.line);
    }
  }

  for (let line = cursor; line <= n; line++) {
    const row = parseAttackRow(text(ctx, line));
    if (row) {
      result.attacks.push(attackLine(ctx.page, line, row));
      take(ctx, line);
    }
  }
  if (result.classes.length === 0 && !result.missing.includes('classes')) result.missing.push('classes');
}

// ---- entry point -----------------------------------------------------------------------------

function labelZone(lines: readonly string[], labels: ReadonlySet<string>, from = 0): number {
  let end = from;
  while (end < lines.length && (labels.has(lines[end]) || COPYRIGHT.test(lines[end]))) end++;
  return end;
}

/** Parse page 1. Claims what it recognises in `options.ledger` (or its own) and reports the rest as unplaced. */
export function parsePage1(pageText: string, options: Page1Options = {}): Page1Result {
  const lines = splitLines(pageText);
  const page = options.page ?? options.ledger?.page ?? 1;
  const ledger = options.ledger ?? createLedger(page, lines);
  const result = neutralResult();
  const ctx: Ctx = { lines, ledger, page, result, hint: options.speciesHint, bareSkills: [] };

  // The first label decides the layout. Blank lines before it say nothing (they are boilerplate, and no line
  // number moves); a byte order mark and trailing spaces are gone already (`splitLines`).
  let lead = 0;
  while (lead < lines.length && lines[lead] === '') lead++;

  if (lines[lead] === 'CHARACTER NAME' && lines[lead + 1] === 'PLAYER NAME') {
    result.layout = 'labelled';
    const zoneEnd = labelZone(lines, LABELLED_SET, lead);
    ledger.claimRange(1, zoneEnd, 'boilerplate');
    parseLabelled(ctx, zoneEnd);
  } else if (lines[lead] === 'SPECIES') {
    result.layout = 'positioned';
    const zoneEnd = labelZone(lines, POSITIONED_SET, lead);
    ledger.claimRange(1, zoneEnd, 'boilerplate');
    parsePositioned(ctx, zoneEnd);
  } else if (!parseGenericPage1(lines, page, ledger, result)) {
    result.missing.push('identity', 'classes', 'species', 'background', 'abilities', 'saves', 'skills', 'passives', 'initiative', 'ac', 'proficiencyBonus', 'speed', 'hpMax', 'hitDice');
  }

  result.unplaced = ledger.unclaimed();
  result.claims = ledger.claims();
  return result;
}

