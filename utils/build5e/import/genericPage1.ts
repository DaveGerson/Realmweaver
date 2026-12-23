/**
 * utils/build5e/import/genericPage1.ts — page 1 parser for non-D&D Beyond 5.5e character PDFs.
 *
 * Handles standard 5.5e / 5e character sheet text produced by `pdftotext -raw`, including the
 * official Wizards of the Coast 2024/2014 fillable PDFs and generic key-value, tabular, or
 * section-based character sheets. Leaves non-page-1 sections (features, inventory, spells, story)
 * unclaimed so `genericPages.ts` can read them uniformly across all pages. Pure.
 */
import type { Ability, AttackLine, ClassLevelLine, SkillKey } from '../../../types/MechanicalBuild';
import type { ProficiencyLevel } from '../../../types/PlayerCharacter';
import { abilityMod, proficiencyBonus as proficiencyBonusFor, SKILL_ABILITY } from '../derive';
import { ABILITIES, SKILL_KEYS } from '../readBuild';
import { srdRef } from '../srd';
import { lineId, sourceOf, type Ledger } from './accounting';
import { LINK_CATEGORIES, linkRef } from './link';
import { levelFromTotal, parseAttackRow, signedNumber, splitList, type Page1Result } from './page1';

type Disposition = 'build' | 'boilerplate';
type Page1Section = 'body' | 'saves' | 'skills' | 'armor' | 'weapons' | 'tools' | 'languages' | 'attacks' | 'deferred';

const ABILITY_ALIASES: Readonly<Record<string, Ability>> = {
  str: 'str', strength: 'str',
  dex: 'dex', dexterity: 'dex',
  con: 'con', constitution: 'con',
  int: 'int', intelligence: 'int',
  wis: 'wis', wisdom: 'wis',
  cha: 'cha', charisma: 'cha',
};

const SKILL_ALIASES: ReadonlyMap<string, SkillKey> = new Map(
  SKILL_KEYS.map((key) => [key.replace(/_/g, ' '), key]),
);

const KNOWN_CLASSES = [
  'Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin',
  'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard', 'Artificer',
] as const;

const KNOWN_CLASS_PATTERN = KNOWN_CLASSES.join('|');
const DAMAGE_TYPES = 'Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder';
const DICE = String.raw`\d+(?:d\d+)?(?:[+-]\d+)?`;

const normHeading = (raw: string): string =>
  raw.trim().replace(/^===+\s*|\s*===+$/g, '').replace(/^#+\s*/, '').replace(/^\*\*|\*\*$/g, '').replace(/:$/, '').replace(/\s+/g, ' ').toUpperCase();

const isBlank = (line: string): boolean => line.trim() === '';
const isRuleOrPage = (line: string): boolean =>
  /^[-=_*]{3,}$/.test(line.trim()) || /^page\s+\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(line.trim());

const DEFERRED_HEADINGS = new Set([
  'CLASS FEATURES', 'SPECIES TRAITS', 'RACIAL TRAITS', 'BACKGROUND FEATURES', 'BACKGROUND TRAITS',
  'FEATS', 'FEATURES', 'FEATURES & TRAITS', 'ADDITIONAL FEATURES & TRAITS', 'TRAITS', 'RESOURCES',
  'ACTIONS', 'BONUS ACTIONS', 'REACTIONS', 'SPECIAL', 'LEGENDARY ACTIONS',
  'EQUIPMENT', 'INVENTORY', 'GEAR', 'POSSESSIONS', 'TREASURE', 'ADDITIONAL EQUIPMENT', 'COINS', 'CURRENCY',
  'MAGIC ITEM ATTUNEMENT', 'ATTUNED MAGIC ITEMS',
  'SPELLCASTING', 'SPELLS', 'CANTRIPS & PREPARED SPELLS', 'KNOWN SPELLS', 'PREPARED SPELLS', 'SPELL SLOTS',
  'APPEARANCE', 'CHARACTER APPEARANCE', 'BACKSTORY', 'CHARACTER BACKSTORY', 'BACKSTORY & PERSONALITY',
  'PERSONALITY', 'PERSONALITY TRAITS', 'IDEALS', 'BONDS', 'FLAWS', 'ALLIES & ORGANIZATIONS', 'ALLIES',
  'ADDITIONAL NOTES', 'NOTES',
]);

const SECTION_TRANSITIONS: Readonly<Record<string, Page1Section>> = {
  'SAVING THROWS': 'saves', SAVES: 'saves',
  SKILLS: 'skills',
  'ARMOR TRAINING': 'armor', 'ARMOR PROFICIENCIES': 'armor', ARMOR: 'armor',
  WEAPONS: 'weapons', 'WEAPON PROFICIENCIES': 'weapons',
  TOOLS: 'tools', 'TOOL PROFICIENCIES': 'tools',
  LANGUAGES: 'languages',
  ATTACKS: 'attacks', 'ATTACKS & SPELLCASTING': 'attacks', 'WEAPONS & DAMAGE CANTRIPS': 'attacks',
  'ABILITY SCORES': 'body', ABILITIES: 'body', SENSES: 'body', DEFENSES: 'body',
  COMBAT: 'body', PROFICIENCIES: 'body', 'PROFICIENCIES & TRAINING': 'body',
  'EQUIPMENT TRAINING & PROFICIENCIES': 'body', 'OTHER PROFICIENCIES & LANGUAGES': 'body',
};

const BOILERPLATE_LABELS = new Set([
  'MODIFIER', 'SCORE', 'SAVING THROWS', 'SKILLS', 'SHIELD', 'DEATH SAVES', 'SUCCESSES', 'FAILURES',
  'HEROIC INSPIRATION', 'INSPIRATION', 'NAME ATK BONUS / DC DAMAGE & TYPE NOTES',
  'NAME ATK BONUS DAMAGE/TYPE', 'NAME HIT DAMAGE/TYPE', 'NAME ATK / DC DAMAGE NOTES',
  'EQUIPMENT TRAINING & PROFICIENCIES', 'OTHER PROFICIENCIES & LANGUAGES', 'CONDITIONS',
]);

const VALUE_LABELS = new Set([
  'CHARACTER NAME', 'PLAYER NAME', 'BACKGROUND', 'SPECIES', 'RACE', 'SIZE', 'CLASS', 'CLASS & LEVEL',
  'SUBCLASS', 'LEVEL', 'XP', 'EXPERIENCE POINTS', 'ARMOR CLASS', 'AC', 'HIT POINTS', 'HIT POINT MAXIMUM',
  'MAX HP', 'MAX', 'CURRENT HIT POINTS', 'CURRENT', 'TEMPORARY HIT POINTS', 'TEMP', 'HIT DICE', 'SPENT',
  'PROFICIENCY BONUS', 'INITIATIVE', 'SPEED', 'PASSIVE PERCEPTION', 'PASSIVE WISDOM (PERCEPTION)',
  'PASSIVE INSIGHT', 'PASSIVE INVESTIGATION', 'SENSES', 'DEFENSES', 'ARMOR TRAINING',
  'ARMOR PROFICIENCIES', 'WEAPONS', 'WEAPON PROFICIENCIES', 'TOOLS', 'TOOL PROFICIENCIES', 'LANGUAGES',
]);

const ARMOR_WORDS: Readonly<Record<string, string>> = {
  light: 'Light Armor', 'light armor': 'Light Armor',
  medium: 'Medium Armor', 'medium armor': 'Medium Armor',
  heavy: 'Heavy Armor', 'heavy armor': 'Heavy Armor',
  shields: 'Shields', shield: 'Shields',
};

const isAnyLabel = (raw: string): boolean => {
  const h = normHeading(raw);
  return (
    DEFERRED_HEADINGS.has(h) ||
    Object.hasOwn(SECTION_TRANSITIONS, h) ||
    BOILERPLATE_LABELS.has(h) ||
    VALUE_LABELS.has(h) ||
    ABILITY_ALIASES[h.toLowerCase()] !== undefined ||
    SKILL_ALIASES.has(h.toLowerCase()) ||
    h === 'SAVING THROW'
  );
};

function parseProficiencyMarker(token: string): ProficiencyLevel | null {
  const clean = token.trim();
  if (/^(?:E|\(E\)|\[E\]|Expertise)$/i.test(clean)) return 'expertise';
  if (/^(?:H|\(H\)|\[H\]|Half)$/i.test(clean)) return 'half';
  if (/^(?:P|\(P\)|\[P\]|•|●|✓|✔|×|\[x\]|\[X\]|X|Proficient)$/i.test(clean)) return 'proficient';
  if (/^(?:○|\[ \])$/.test(clean)) return 'none';
  return null;
}

interface ParsedClassEntry { name: string; level: number; subclass?: string }

function makeClassLine(page: number, line: number, entry: ParsedClassEntry, ordinal: number): ClassLevelLine {
  const out: ClassLevelLine = { id: lineId('class', page, line, ordinal), source: sourceOf(page, line), name: entry.name, level: entry.level };
  if (entry.subclass) out.subclass = entry.subclass;
  const ref = linkRef(undefined, out.name, LINK_CATEGORIES.classes);
  if (ref !== undefined) out.ref = ref;
  return out;
}

function parseSingleClassEntry(part: string): ParsedClassEntry | null {
  const tail = /^([A-Za-z][A-Za-z' -]*?)\s+(\d{1,2})(?:\s*\(([^)]+)\))?$/.exec(part);
  if (tail) return { name: tail[1].trim(), level: Number(tail[2]), ...(tail[3] ? { subclass: tail[3].trim() } : {}) };
  const mid = /^([A-Za-z][A-Za-z' -]*?)\s*\(([^)]+)\)\s+(\d{1,2})$/.exec(part);
  if (mid) return { name: mid[1].trim(), level: Number(mid[3]), subclass: mid[2].trim() };
  const lead = /^Level\s+(\d{1,2})\s+([A-Za-z][A-Za-z' -]*?)(?:\s*\(([^)]+)\))?$/i.exec(part);
  if (lead) return { name: lead[2].trim(), level: Number(lead[1]), ...(lead[3] ? { subclass: lead[3].trim() } : {}) };
  return null;
}

function parseClassEntries(text: string): ParsedClassEntry[] {
  return text
    .split(/\s*[/,;]\s*/)
    .map((p) => parseSingleClassEntry(p.trim()))
    .filter((entry): entry is ParsedClassEntry => entry !== null && entry.level >= 1 && entry.level <= 20);
}

const COLON_ATTACK_RE = new RegExp(
  String.raw`^([^:]+?):\s*([+-]\d+|(?:STR|DEX|CON|INT|WIS|CHA)\s+\d+)(?:\s+to\s+hit)?\s*,\s*(${DICE}(?:\s+(?:${DAMAGE_TYPES}))?(?:\s*\+\s*${DICE}(?:\s+(?:${DAMAGE_TYPES}))?)*)(?:[;,]\s*(.+)|\s+\(([^)]+)\))?$`,
  'i',
);
const PAREN_ATTACK_RE = new RegExp(
  String.raw`^(.+?)\s*\(\s*([+-]\d+|(?:STR|DEX|CON|INT|WIS|CHA)\s+\d+)(?:\s+to\s+hit)?\s*,\s*(${DICE}(?:\s+(?:${DAMAGE_TYPES}))?)\s*\)(?:\s*[-—–,;]\s*(.+))?$`,
  'i',
);

function parseGenericAttack(raw: string): { name: string; toHit: string; damage: string; notes: string } | null {
  const ddb = parseAttackRow(raw);
  if (ddb) return ddb;
  if (raw.includes('|') && !raw.trim().startsWith('|')) {
    const cols = raw.split('|').map((c) => c.trim()).filter(Boolean);
    if (cols.length >= 3) {
      const fromCols = parseAttackRow(`${cols[0]} ${cols[1]} ${cols[2]}${cols.length > 3 ? ` ${cols.slice(3).join(', ')}` : ''}`);
      if (fromCols) return fromCols;
    }
  }
  const colon = COLON_ATTACK_RE.exec(raw.trim());
  if (colon) return { name: colon[1].trim(), toHit: colon[2].toUpperCase(), damage: colon[3].trim(), notes: (colon[4] ?? colon[5] ?? '').trim() };
  const paren = PAREN_ATTACK_RE.exec(raw.trim());
  if (paren) return { name: paren[1].trim(), toHit: paren[2].toUpperCase(), damage: paren[3].trim(), notes: (paren[4] ?? '').trim() };
  return null;
}

function makeAttack(page: number, line: number, row: { name: string; toHit: string; damage: string; notes: string }): AttackLine {
  const out: AttackLine = { id: lineId('attack', page, line), source: sourceOf(page, line), ...row };
  const ref = linkRef(undefined, row.name, LINK_CATEGORIES.attacks);
  if (ref !== undefined) out.ref = ref;
  return out;
}

const SUMMARY_CLASS_RE = new RegExp(
  `^(?:Level\\s+(\\d{1,2})\\s+)?(?:(.+?)\\s+)?(${KNOWN_CLASS_PATTERN})(?:\\s+(\\d{1,2}))?(?:\\s*\\(([^)]+)\\))?(?:\\s+(\\d{1,2}))?$`,
  'i',
);

function assignSummarySegment(seg: string, page: number, lineNum: number, result: Page1Result): void {
  const speciesRef = srdRef('species', seg);
  if (result.species === null && speciesRef !== undefined) {
    result.species = { id: lineId('species', page, lineNum), source: sourceOf(page, lineNum), name: seg, ref: speciesRef };
    result.speciesBasis = 'srd';
    return;
  }
  const bgRef = srdRef('background', seg);
  if (result.background === null && bgRef !== undefined) {
    result.background = { id: lineId('background', page, lineNum), source: sourceOf(page, lineNum), name: seg, ref: bgRef };
    return;
  }
  if (result.species === null) {
    const ref = linkRef(undefined, seg, LINK_CATEGORIES.species);
    result.species = { id: lineId('species', page, lineNum), source: sourceOf(page, lineNum), name: seg, ...(ref ? { ref } : {}) };
    result.speciesBasis = 'labelled';
    return;
  }
  if (result.background === null) {
    const ref = linkRef(undefined, seg, LINK_CATEGORIES.background);
    result.background = { id: lineId('background', page, lineNum), source: sourceOf(page, lineNum), name: seg, ...(ref ? { ref } : {}) };
  }
}

function tryMultiClassSegment(seg: string, page: number, lineNum: number, result: Page1Result): boolean {
  const multi = parseClassEntries(seg);
  const valid = multi.length > 0 && multi.every((e) => srdRef('class', e.name) !== undefined || /^Artificer$/i.test(e.name));
  if (!valid) return false;
  result.classes.push(...multi.map((e, k) => makeClassLine(page, lineNum, e, k + 1)));
  return true;
}

function assignSummarySpecies(speciesName: string | undefined, page: number, lineNum: number, result: Page1Result): void {
  if (!speciesName || result.species !== null) return;
  const ref = linkRef(undefined, speciesName, LINK_CATEGORIES.species);
  result.species = { id: lineId('species', page, lineNum), source: sourceOf(page, lineNum), name: speciesName, ...(ref ? { ref } : {}) };
  result.speciesBasis = ref ? 'srd' : 'labelled';
}

function trySingleSummaryClassSegment(seg: string, page: number, lineNum: number, result: Page1Result): boolean {
  const m = SUMMARY_CLASS_RE.exec(seg);
  const level = m ? Number(m[1] ?? m[4] ?? m[6]) : 0;
  if (!m || !Number.isFinite(level) || level < 1 || level > 20) return false;
  const className = m[3].charAt(0).toUpperCase() + m[3].slice(1).toLowerCase();
  const subclass = m[5]?.trim();
  result.classes.push(makeClassLine(page, lineNum, { name: className, level, ...(subclass ? { subclass } : {}) }, result.classes.length + 1));
  assignSummarySpecies(m[2]?.trim(), page, lineNum, result);
  return true;
}

function trySummaryClassSegment(seg: string, page: number, lineNum: number, result: Page1Result): boolean {
  return tryMultiClassSegment(seg, page, lineNum, result) || trySingleSummaryClassSegment(seg, page, lineNum, result);
}

function parseSummaryLine(lineText: string, page: number, lineNum: number, result: Page1Result): boolean {
  const segments = lineText.split(/\s*[|•]\s*/).map((s) => s.trim()).filter(Boolean);
  let matchedClass = false;
  const remaining: string[] = [];

  for (const seg of segments) {
    if (trySummaryClassSegment(seg, page, lineNum, result)) matchedClass = true;
    else remaining.push(seg);
  }
  if (!matchedClass) return false;
  for (const seg of remaining) assignSummarySegment(seg, page, lineNum, result);
  return true;
}

interface GenericState {
  lines: readonly string[];
  page: number;
  result: Page1Result;
  claims: Map<number, Disposition>;
  foundAbilities: Set<Ability>;
  explicitSaveMarkers: boolean;
  explicitSkillMarkers: boolean;
  pendingClassText: { text: string; line: number } | null;
  pendingLevel: { level: number; line: number } | null;
  pendingSubclass: { text: string; line: number } | null;
  pendingLabel: string | null;
  section: Page1Section;
  activeAbility: Ability | null;
  pendingMarker: ProficiencyLevel | null;
  hpContext: 'none' | 'max' | 'current' | 'temp';
  hdContext: 'none' | 'max' | 'spent';
  unlabelledTopLines: number[];
}

function claimLine(s: GenericState, line: number, disp: Disposition = 'build'): void {
  if (!s.claims.has(line)) s.claims.set(line, disp);
}

function addPlayTimeIssue(s: GenericState, lineNum: number, path: string, label: string, val: string): void {
  s.result.issues.push({
    id: lineId('issue', s.page, lineNum),
    kind: 'other',
    category: 'unsupported_rule',
    path: `playTime.${path}`,
    detail: `${label} prints "${val}". Play-time state is not part of the build, so this value is not stored.`,
    source: sourceOf(s.page, lineNum),
    status: 'open',
  });
}

function nextNonBlankLine(lines: readonly string[], from: number): number | null {
  for (let l = from + 1; l <= lines.length; l++) if (!isBlank(lines[l - 1])) return l;
  return null;
}

function parseSavingThrowsSummary(val: string, lineNum: number, s: GenericState): boolean {
  const parsed: { ab: Ability; total: number; hasMark: boolean }[] = [];
  for (const entry of val.split(/,\s*/)) {
    const m = /^(?:([•●✓✔PEH]|\[[xXPEH]\])\s+)?([A-Za-z]+)\s+([+-]\d+)(?:\s*\(([PEH]|Proficient)\))?$/i.exec(entry.trim());
    const ab = m ? ABILITY_ALIASES[m[2].toLowerCase()] : undefined;
    if (m && ab) parsed.push({ ab, total: signedNumber(m[3]), hasMark: Boolean(m[1] || m[4]) });
  }
  if (parsed.length === 0) return false;
  const sparse = parsed.length <= 4;
  for (const item of parsed) {
    if (item.hasMark || sparse) {
      s.result.saves[item.ab] = true;
      s.explicitSaveMarkers = true;
    }
    s.result.printed.saves[item.ab] = item.total;
  }
  claimLine(s, lineNum);
  return true;
}

function parseSkillSummaryEntry(entry: string): { skill: SkillKey; total: number; mark: ProficiencyLevel | null } | null {
  const m = /^(?:([•●✓✔PEH]|\[[xXPEH]\])\s+)?([A-Za-z ]+?)\s+([+-]\d+)(?:\s*\((E|H|P|Expertise|Half|Proficient)\))?$/i.exec(entry.trim());
  const skill = m ? SKILL_ALIASES.get(m[2].trim().toLowerCase()) : undefined;
  if (!m || !skill) return null;
  const mark = m[1] ? parseProficiencyMarker(m[1]) : m[4] ? parseProficiencyMarker(m[4]) : null;
  return { skill, total: signedNumber(m[3]), mark };
}

function parseSkillsSummary(val: string, lineNum: number, s: GenericState): boolean {
  const parsed = val.split(/,\s*/).map(parseSkillSummaryEntry).filter((item): item is NonNullable<typeof item> => item !== null);
  if (parsed.length === 0) return false;
  const sparse = parsed.length < 12;
  for (const item of parsed) {
    if (item.mark !== null || sparse) {
      s.result.skills[item.skill] = item.mark ?? 'proficient';
      s.explicitSkillMarkers = true;
    }
    s.result.printed.skills[item.skill] = item.total;
  }
  claimLine(s, lineNum);
  return true;
}

type KvHandler = (val: string, lineNum: number, s: GenericState, rawKey: string) => boolean;

const KV_HANDLERS: Readonly<Record<string, KvHandler>> = {
  'CHARACTER NAME': (val, line, s) => { s.result.identity.characterName = val; claimLine(s, line); return true; },
  NAME: (val, line, s) => { s.result.identity.characterName = val; claimLine(s, line); return true; },
  'PLAYER NAME': (val, line, s) => { s.result.identity.playerName = val; claimLine(s, line); return true; },
  PLAYER: (val, line, s) => { s.result.identity.playerName = val; claimLine(s, line); return true; },
  SPECIES: (val, line, s) => {
    const ref = linkRef(undefined, val, LINK_CATEGORIES.species);
    s.result.species = { id: lineId('species', s.page, line), source: sourceOf(s.page, line), name: val, ...(ref ? { ref } : {}) };
    s.result.speciesBasis = 'labelled';
    claimLine(s, line);
    return true;
  },
  BACKGROUND: (val, line, s) => {
    const ref = linkRef(undefined, val, LINK_CATEGORIES.background);
    s.result.background = { id: lineId('background', s.page, line), source: sourceOf(s.page, line), name: val, ...(ref ? { ref } : {}) };
    claimLine(s, line);
    return true;
  },
  XP: (val, line, s) => { s.result.xp = val; claimLine(s, line); return true; },
  SIZE: (val, line, s) => {
    if (!/^(?:Tiny|Small|Medium|Large|Huge|Gargantuan)$/i.test(val)) return false;
    claimLine(s, line, 'boilerplate');
    return true;
  },
  'CLASS & LEVEL': (val, line, s) => {
    const parsed = parseClassEntries(val);
    if (parsed.length > 0) s.result.classes.push(...parsed.map((e, k) => makeClassLine(s.page, line, e, k + 1)));
    else s.pendingClassText = { text: val, line };
    claimLine(s, line);
    return true;
  },
  LEVEL: (val, line, s) => {
    const n = Number(val);
    if (!Number.isInteger(n) || n < 1 || n > 20) return false;
    s.pendingLevel = { level: n, line };
    claimLine(s, line);
    return true;
  },
  SUBCLASS: (val, line, s) => { s.pendingSubclass = { text: val, line }; claimLine(s, line); return true; },
  'ARMOR CLASS': (val, line, s) => {
    const m = /^(\d+)/.exec(val);
    if (!m) return false;
    s.result.ac = Number(m[1]);
    s.result.printed.ac = s.result.ac;
    claimLine(s, line);
    return true;
  },
  'HIT POINTS': (val, line, s) => {
    const slash = /^(\d+)\s*\/\s*(\d+)/.exec(val);
    const m = slash ?? /^(\d+)/.exec(val);
    if (!m) return false;
    s.result.hpMax = Number(slash ? slash[2] : m[1]);
    if (slash && slash[1] !== slash[2]) addPlayTimeIssue(s, line, 'currentHp', 'Current Hit Points', slash[1]);
    claimLine(s, line);
    return true;
  },
  'CURRENT HIT POINTS': (val, line, s) => {
    const isDefault = val === '--' || Number(val) === 0 || Number(val) === s.result.hpMax;
    if (!isDefault) addPlayTimeIssue(s, line, 'currentHp', 'Current Hit Points', val);
    claimLine(s, line, val === '--' || Number(val) === 0 ? 'boilerplate' : 'build');
    return true;
  },
  'TEMPORARY HIT POINTS': (val, line, s) => {
    const isDefault = val === '--' || Number(val) === 0;
    if (!isDefault) addPlayTimeIssue(s, line, 'tempHp', 'Temporary Hit Points', val);
    claimLine(s, line, isDefault ? 'boilerplate' : 'build');
    return true;
  },
  'HIT DICE': (val, line, s) => {
    const m = /(\d+d\d+(?:\s*\+\s*\d+d\d+)*)/i.exec(val);
    if (!m) return false;
    s.result.hitDice = m[1].replace(/\s*\+\s*/g, ' + ');
    claimLine(s, line);
    return true;
  },
  INITIATIVE: (val, line, s) => {
    const m = /^([+-]?\d+)/.exec(val);
    if (!m) return false;
    s.result.printed.initiative = signedNumber(m[1]);
    claimLine(s, line);
    return true;
  },
  SPEED: (val, line, s) => { s.result.speed = val; claimLine(s, line); return true; },
  'PROFICIENCY BONUS': (val, line, s) => {
    const m = /^\+?(\d+)/.exec(val);
    if (!m) return false;
    s.result.printed.proficiencyBonus = Number(m[1]);
    claimLine(s, line);
    return true;
  },
  'PASSIVE PERCEPTION': (val, line, s) => {
    const m = /^(\d+)/.exec(val);
    if (!m) return false;
    s.result.printed.passives.perception = Number(m[1]);
    claimLine(s, line);
    return true;
  },
  'PASSIVE INVESTIGATION': (val, line, s) => {
    const m = /^(\d+)/.exec(val);
    if (!m) return false;
    s.result.printed.passives.investigation = Number(m[1]);
    claimLine(s, line);
    return true;
  },
  'PASSIVE INSIGHT': (val, line, s) => {
    const m = /^(\d+)/.exec(val);
    if (!m) return false;
    s.result.printed.passives.insight = Number(m[1]);
    claimLine(s, line);
    return true;
  },
  SENSES: (val, line, s) => {
    for (const part of val.split(/,\s*/).filter(Boolean)) {
      const pp = /^Passive Perception\s+(\d+)$/i.exec(part);
      if (pp) s.result.printed.passives.perception = Number(pp[1]);
      else if (!/^none$/i.test(part) && part !== '--') s.result.senses.push(part);
    }
    claimLine(s, line);
    return true;
  },
  DEFENSES: (val, line, s, rawKey) => {
    const prefix = normHeading(rawKey) === 'DEFENSES' ? '' : `${rawKey.trim()}: `;
    for (const part of val.split(/;\s*/).map((p) => p.trim()).filter(Boolean)) {
      if (!/^none$/i.test(part) && part !== '--') s.result.defenses.push(prefix ? `${prefix}${part}` : part);
    }
    claimLine(s, line);
    return true;
  },
  'SAVING THROWS': (val, line, s) => parseSavingThrowsSummary(val, line, s),
  SKILLS: (val, line, s) => parseSkillsSummary(val, line, s),
  ARMOR: (val, line, s) => { s.result.proficiencies.armor.push(...splitList(val)); claimLine(s, line); return true; },
  WEAPONS: (val, line, s) => { s.result.proficiencies.weapons.push(...splitList(val)); claimLine(s, line); return true; },
  TOOLS: (val, line, s) => { s.result.proficiencies.tools.push(...splitList(val)); claimLine(s, line); return true; },
  LANGUAGES: (val, line, s) => { s.result.proficiencies.languages.push(...splitList(val)); claimLine(s, line); return true; },
  PROFICIENCIES: (val, line, s) => {
    for (const seg of val.split(/;\s*/)) {
      const sub = /^([A-Za-z ]+?):\s*(.+)$/.exec(seg.trim());
      if (sub && applyKeyValue(sub[1], sub[2], line, s)) continue;
      s.result.proficiencies.weapons.push(...splitList(seg.trim()));
    }
    claimLine(s, line);
    return true;
  },
};

const KV_ALIASES: Readonly<Record<string, string>> = {
  RACE: 'SPECIES',
  EXPERIENCE: 'XP',
  'EXPERIENCE POINTS': 'XP',
  CLASS: 'CLASS & LEVEL',
  AC: 'ARMOR CLASS',
  HP: 'HIT POINTS',
  'MAX HP': 'HIT POINTS',
  'HP MAX': 'HIT POINTS',
  'HIT POINT MAXIMUM': 'HIT POINTS',
  'CURRENT HP': 'CURRENT HIT POINTS',
  'TEMP HP': 'TEMPORARY HIT POINTS',
  HD: 'HIT DICE',
  INIT: 'INITIATIVE',
  PB: 'PROFICIENCY BONUS',
  'PASSIVE WISDOM (PERCEPTION)': 'PASSIVE PERCEPTION',
  RESISTANCES: 'DEFENSES',
  'DAMAGE RESISTANCES': 'DEFENSES',
  IMMUNITIES: 'DEFENSES',
  'DAMAGE IMMUNITIES': 'DEFENSES',
  VULNERABILITIES: 'DEFENSES',
  'DAMAGE VULNERABILITIES': 'DEFENSES',
  'CONDITION IMMUNITIES': 'DEFENSES',
  SAVES: 'SAVING THROWS',
  'ARMOR TRAINING': 'ARMOR',
  'ARMOR PROFICIENCIES': 'ARMOR',
  'WEAPON PROFICIENCIES': 'WEAPONS',
  'TOOL PROFICIENCIES': 'TOOLS',
  'OTHER PROFICIENCIES & LANGUAGES': 'PROFICIENCIES',
};

function applyKeyValue(rawKey: string, rawVal: string, lineNum: number, s: GenericState): boolean {
  const val = rawVal.trim();
  if (!val) return false;
  const key = normHeading(rawKey);
  const canonical = KV_ALIASES[key] ?? key;
  const handler = KV_HANDLERS[canonical];
  if (handler) return handler(val, lineNum, s, rawKey);

  const ab = ABILITY_ALIASES[key.toLowerCase()];
  if (!ab) return false;
  const m = /^(\d{1,2})(?:\s*\(\s*([+-]\d+)\s*\)|\s+([+-]\d+))?$/.exec(val);
  const score = m ? Number(m[1]) : 0;
  if (!m || score < 1 || score > 30) return false;
  s.result.abilities[ab] = score;
  s.foundAbilities.add(ab);
  if (m[2] ?? m[3]) s.result.printed.abilityMods[ab] = signedNumber(m[2] ?? m[3]);
  claimLine(s, lineNum);
  return true;
}

function tryAbilityTable(s: GenericState, line: number, raw: string): number | null {
  const headers = raw.split(/\s+/).map((tok) => ABILITY_ALIASES[tok.toLowerCase()]);
  if (headers.length < 4 || !headers.every((a): a is Ability => a !== undefined)) return null;
  const next = nextNonBlankLine(s.lines, line);
  if (next === null) return null;
  const pairs = [...s.lines[next - 1].trim().matchAll(/(\d{1,2})(?:\s*\(\s*([+-]\d+)\s*\))?/g)];
  if (pairs.length < headers.length) return null;
  claimLine(s, line, 'boilerplate');
  claimLine(s, next);
  headers.forEach((ab, idx) => {
    const score = Number(pairs[idx][1]);
    if (score >= 1 && score <= 30) {
      s.result.abilities[ab] = score;
      s.foundAbilities.add(ab);
      if (pairs[idx][2]) s.result.printed.abilityMods[ab] = signedNumber(pairs[idx][2]);
    }
  });
  const modRow = nextNonBlankLine(s.lines, next);
  if (modRow !== null) {
    const mods = s.lines[modRow - 1].trim().split(/\s+/);
    if (mods.length === headers.length && mods.every((m) => /^[+-]\d+$/.test(m))) {
      headers.forEach((ab, idx) => { s.result.printed.abilityMods[ab] = signedNumber(mods[idx]); });
      claimLine(s, modRow);
      return modRow;
    }
  }
  return next;
}

const INLINE_ABILITIES_RE = /\b(STR|STRENGTH|DEX|DEXTERITY|CON|CONSTITUTION|INT|INTELLIGENCE|WIS|WISDOM|CHA|CHARISMA)\s*:?\s*(\d{1,2})(?:\s*\(\s*([+-]\d+)\s*\)|\s+([+-]\d+))?(?=\s|$|[,;|])/gi;

function tryInlineAbilities(s: GenericState, line: number, raw: string): boolean {
  const matches = [...raw.matchAll(INLINE_ABILITIES_RE)];
  if (matches.length < 2) return false;
  let any = false;
  for (const m of matches) {
    const ab = ABILITY_ALIASES[m[1].toLowerCase()];
    const score = Number(m[2]);
    if (ab && score >= 1 && score <= 30) {
      s.result.abilities[ab] = score;
      s.foundAbilities.add(ab);
      if (m[3] ?? m[4]) s.result.printed.abilityMods[ab] = signedNumber(m[3] ?? m[4]);
      any = true;
    }
  }
  if (any) claimLine(s, line);
  return any;
}

function tryPipeMultiField(s: GenericState, line: number, raw: string): boolean {
  if (!raw.includes('|') || raw.startsWith('|')) return false;
  const segments = raw.split(/\s*\|\s*/).map((seg) => seg.trim()).filter(Boolean);
  if (segments.filter((seg) => /^[A-Za-z][A-Za-z &/]+:\s*.+$/.test(seg)).length < 2) return false;
  let handled = 0;
  for (const seg of segments) {
    const kv = /^([^:]+):\s*(.+)$/.exec(seg);
    if (kv && applyKeyValue(kv[1], kv[2], line, s)) handled++;
  }
  return handled > 0;
}

function tryArmorSectionLine(s: GenericState, line: number, raw: string): boolean {
  const m = /^(?:([•●✓✔PEH○]|\[[xXPEH ]\])\s+)?(.+)$/.exec(raw);
  const armorName = m ? ARMOR_WORDS[m[2].trim().toLowerCase()] : undefined;
  if (!m || !armorName) return false;
  const mark = m[1] ? parseProficiencyMarker(m[1]) : s.pendingMarker;
  s.pendingMarker = null;
  if (mark !== 'none') s.result.proficiencies.armor.push(armorName);
  claimLine(s, line, mark === 'none' ? 'boilerplate' : 'build');
  return true;
}

const PROFICIENCY_SECTIONS = new Set(['armor', 'weapons', 'tools', 'languages']);

function tryProficiencySectionLine(s: GenericState, line: number, raw: string): boolean {
  if (s.section === 'armor' && tryArmorSectionLine(s, line, raw)) return true;
  if (!PROFICIENCY_SECTIONS.has(s.section) || isAnyLabel(raw)) return false;
  const target = s.section as 'armor' | 'weapons' | 'tools' | 'languages';
  s.result.proficiencies[target].push(...splitList(raw));
  claimLine(s, line);
  return true;
}

function tryPendingAbilitySignedValue(s: GenericState, line: number, raw: string, ab: Ability): boolean {
  const signedMark = /^(?:([•●✓✔PEH○]|\[[xXPEH ]\])\s*)?([+-]\d+)$/.exec(raw);
  if (!signedMark || s.pendingLabel === null) return false;
  const mark = signedMark[1] ? parseProficiencyMarker(signedMark[1]) : s.pendingMarker;
  if (s.pendingLabel === 'SAVING THROW') {
    s.pendingMarker = null;
    if (mark && mark !== 'none') { s.result.saves[ab] = true; s.explicitSaveMarkers = true; }
    s.result.printed.saves[ab] = signedNumber(signedMark[2]);
    s.pendingLabel = null;
    claimLine(s, line);
    return true;
  }
  if (s.pendingLabel.startsWith('SKILL:')) {
    const skillKey = s.pendingLabel.slice(6) as SkillKey;
    s.pendingMarker = null;
    if (mark && mark !== 'none') { s.result.skills[skillKey] = mark; s.explicitSkillMarkers = true; }
    s.result.printed.skills[skillKey] = signedNumber(signedMark[2]);
    s.pendingLabel = null;
    claimLine(s, line);
    return true;
  }
  return false;
}

function tryAbilityScoreOrMod(s: GenericState, line: number, raw: string, ab: Ability): boolean {
  if (s.pendingLabel !== 'SCORE' && /^[+-]\d+$/.test(raw) && !Object.hasOwn(s.result.printed.abilityMods, ab)) {
    s.result.printed.abilityMods[ab] = signedNumber(raw);
    s.pendingLabel = null;
    claimLine(s, line);
    return true;
  }
  if (/^\d{1,2}$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 30 && !s.foundAbilities.has(ab)) {
    s.result.abilities[ab] = Number(raw);
    s.foundAbilities.add(ab);
    s.pendingLabel = null;
    claimLine(s, line);
    return true;
  }
  return false;
}

function tryAbilityBlockLine(s: GenericState, line: number, raw: string, heading: string): boolean {
  const ab = s.activeAbility;
  if (ab === null) return false;
  if (heading === 'MODIFIER' || heading === 'SCORE' || heading === 'SAVING THROW') {
    s.pendingLabel = heading;
    claimLine(s, line, 'boilerplate');
    return true;
  }
  const skillUnderAb = SKILL_ALIASES.get(heading.toLowerCase());
  if (skillUnderAb) {
    s.pendingLabel = `SKILL:${skillUnderAb}`;
    claimLine(s, line, 'boilerplate');
    return true;
  }
  return tryPendingAbilitySignedValue(s, line, raw, ab) || tryAbilityScoreOrMod(s, line, raw, ab);
}

const SAVE_LINE_PREFIX = /^(?:([•●✓✔PEH○]|\[[xXPEH ]\])\s+)?([A-Za-z]+)\s+([+-]\d+)(?:\s*([•●✓✔PEH]|\[[xXPEH]\]|\((?:P|Proficient)\)))?$/i;
const SAVE_LINE_REV = /^(?:([•●✓✔PEH○]|\[[xXPEH ]\])\s+)?([+-]\d+)\s+([A-Za-z]+)$/i;
const SKILL_LINE_PREFIX = /^(?:([•●✓✔PEH○]|\[[xXPEH ]\])\s+)?([A-Za-z ]+?)(?:\s*\((?:STR|DEX|CON|INT|WIS|CHA)\))?\s+([+-]\d+)(?:\s*([•●✓✔PEH]|\[[xXPEH]\]|\((?:P|E|H|Expertise|Half|Proficient)\)))?$/i;
const SKILL_LINE_REV = /^(?:([•●✓✔PEH○]|\[[xXPEH ]\])\s+)?([+-]\d+)\s+([A-Za-z ]+?)(?:\s*\((?:STR|DEX|CON|INT|WIS|CHA)\))?$/i;

function parseNameNumMatch(m: RegExpExecArray | null, s: GenericState): { name: string; num: number; mark: ProficiencyLevel | null } | null {
  if (!m) return null;
  const rev = /^[+-]\d+$/.test(m[2]);
  const name = (rev ? m[3] : m[2]).trim().toLowerCase();
  const num = signedNumber(rev ? m[2] : m[3]);
  const mark = m[1] ? parseProficiencyMarker(m[1]) : m[4] ? parseProficiencyMarker(m[4]) : s.pendingMarker;
  return { name, num, mark };
}

function trySaveLine(s: GenericState, line: number, raw: string): boolean {
  const saveM = SAVE_LINE_PREFIX.exec(raw) ?? SAVE_LINE_REV.exec(raw);
  if (!saveM || (s.section !== 'saves' && !saveM[1] && !saveM[4])) return false;
  const parsed = parseNameNumMatch(saveM, s);
  const ab = parsed ? ABILITY_ALIASES[parsed.name] : undefined;
  if (!parsed || !ab) return false;
  s.pendingMarker = null;
  if (parsed.mark && parsed.mark !== 'none') { s.result.saves[ab] = true; s.explicitSaveMarkers = true; }
  s.result.printed.saves[ab] = parsed.num;
  claimLine(s, line);
  return true;
}

function trySkillLine(s: GenericState, line: number, raw: string): boolean {
  const parsed = parseNameNumMatch(SKILL_LINE_PREFIX.exec(raw) ?? SKILL_LINE_REV.exec(raw), s);
  const skillKey = parsed ? SKILL_ALIASES.get(parsed.name) : undefined;
  if (!parsed || !skillKey) return false;
  s.pendingMarker = null;
  if (parsed.mark && parsed.mark !== 'none') { s.result.skills[skillKey] = parsed.mark; s.explicitSkillMarkers = true; }
  s.result.printed.skills[skillKey] = parsed.num;
  claimLine(s, line);
  return true;
}

function trySaveOrSkillLine(s: GenericState, line: number, raw: string): boolean {
  return trySaveLine(s, line, raw) || trySkillLine(s, line, raw);
}

const HP_SUBLABELS: Record<string, string> = {
  MAX: 'HIT POINT MAXIMUM',
  CURRENT: 'CURRENT HIT POINTS',
  TEMP: 'TEMPORARY HIT POINTS',
};

const HD_SUBLABELS: Record<string, string> = {
  MAX: 'HIT DICE',
  SPENT: 'SPENT HIT DICE',
};

function tryHpOrHdLabel(s: GenericState, line: number, heading: string): boolean {
  let matched: string | null = null;
  if (heading === 'HIT POINTS') { s.hpContext = 'max'; s.hdContext = 'none'; matched = 'HIT POINTS'; }
  else if (heading === 'HIT DICE') { s.hdContext = 'max'; s.hpContext = 'none'; matched = 'HIT DICE'; }
  else if (s.hpContext !== 'none' && Object.hasOwn(HP_SUBLABELS, heading)) matched = HP_SUBLABELS[heading];
  else if (s.hdContext !== 'none' && Object.hasOwn(HD_SUBLABELS, heading)) matched = HD_SUBLABELS[heading];
  if (matched === null) return false;
  s.pendingLabel = matched;
  claimLine(s, line, 'boilerplate');
  return true;
}

function tryGenericHeaderOrTable(s: GenericState, line: number, raw: string, heading: string): number | null {
  if (DEFERRED_HEADINGS.has(heading)) {
    s.section = 'deferred'; s.activeAbility = null; s.pendingLabel = null; s.hpContext = 'none'; s.hdContext = 'none';
    return line;
  }
  if (s.section === 'deferred') {
    if (!Object.hasOwn(SECTION_TRANSITIONS, heading)) return line;
    s.section = 'body';
  }
  const tableEnd = tryAbilityTable(s, line, raw);
  if (tableEnd !== null) return tableEnd;
  if (tryInlineAbilities(s, line, raw) || tryPipeMultiField(s, line, raw)) return line;
  if (Object.hasOwn(SECTION_TRANSITIONS, heading)) {
    s.section = SECTION_TRANSITIONS[heading]; s.activeAbility = null; s.pendingLabel = null;
    claimLine(s, line, 'boilerplate');
    return line;
  }
  return null;
}

function tryGenericFieldOrLabel(s: GenericState, line: number, raw: string, heading: string): boolean {
  const loneMarker = parseProficiencyMarker(raw);
  if (loneMarker !== null) { s.pendingMarker = loneMarker; claimLine(s, line, 'boilerplate'); return true; }
  if (tryProficiencySectionLine(s, line, raw)) return true;
  const kv = /^([A-Za-z][A-Za-z &/()-]{1,35}):\s*(.+)$/.exec(raw);
  if (kv && applyKeyValue(kv[1], kv[2], line, s)) { s.pendingLabel = null; s.pendingMarker = null; return true; }
  const abHeader = ABILITY_ALIASES[heading.toLowerCase()];
  if (abHeader && s.section !== 'saves') {
    s.activeAbility = abHeader; s.pendingLabel = null; s.pendingMarker = null; s.hpContext = 'none'; s.hdContext = 'none';
    claimLine(s, line, 'boilerplate');
    return true;
  }
  return tryAbilityBlockLine(s, line, raw, heading) || trySaveOrSkillLine(s, line, raw) || tryHpOrHdLabel(s, line, heading);
}

function tryLabelOrPendingValue(s: GenericState, line: number, raw: string, heading: string): boolean {
  if (VALUE_LABELS.has(heading)) { s.pendingLabel = heading; claimLine(s, line, 'boilerplate'); return true; }
  if (BOILERPLATE_LABELS.has(heading)) { s.pendingLabel = null; claimLine(s, line, 'boilerplate'); return true; }
  if (s.pendingLabel === null) return false;
  const label = s.pendingLabel;
  s.pendingLabel = null;
  if (label === 'SPENT HIT DICE') { claimLine(s, line, raw === '--' || raw === '0' ? 'boilerplate' : 'build'); return true; }
  return applyKeyValue(label, raw, line, s);
}

function tryUnlabelledOrSummaryLine(s: GenericState, line: number, raw: string): void {
  const atk = parseGenericAttack(raw);
  if (atk) { s.result.attacks.push(makeAttack(s.page, line, atk)); claimLine(s, line); return; }
  if (s.result.classes.length === 0 && parseSummaryLine(raw, s.page, line, s.result)) { claimLine(s, line); return; }
  if (s.result.identity.characterName === '' && s.foundAbilities.size === 0 && line <= 6 && !isAnyLabel(raw)) s.unlabelledTopLines.push(line);
}

function processGenericLine(s: GenericState, line: number): number {
  const raw = s.lines[line - 1].trim();
  if (isBlank(raw) || isRuleOrPage(raw)) { claimLine(s, line, 'boilerplate'); return line; }

  const heading = normHeading(raw);
  const headerEnd = tryGenericHeaderOrTable(s, line, raw, heading);
  if (headerEnd !== null) return headerEnd;
  if (tryGenericFieldOrLabel(s, line, raw, heading) || tryLabelOrPendingValue(s, line, raw, heading)) return line;
  tryUnlabelledOrSummaryLine(s, line, raw);
  return line;
}

function applyPendingClassesAndName(s: GenericState): void {
  const { result } = s;
  if (result.classes.length === 0 && s.pendingClassText !== null) {
    const level = s.pendingLevel?.level ?? 1;
    const names = s.pendingClassText.text.split(/\s*\/\s*/).map((n) => n.trim()).filter(Boolean);
    const subs = s.pendingSubclass ? s.pendingSubclass.text.split(/\s*\/\s*/).map((n) => n.trim()) : [];
    names.forEach((name, k) => {
      result.classes.push(makeClassLine(s.page, s.pendingClassText!.line, { name, level: k === 0 ? level : 1, ...(subs[k] ? { subclass: subs[k] } : {}) }, k + 1));
    });
  } else if (s.pendingSubclass !== null && result.classes.length > 0) {
    const subs = s.pendingSubclass.text.split(/\s*\/\s*/).map((n) => n.trim());
    result.classes.forEach((cls, k) => { if (!cls.subclass && subs[k]) cls.subclass = subs[k]; });
  }
  if (result.identity.characterName === '' && s.unlabelledTopLines.length > 0) {
    const nameLine = s.unlabelledTopLines[0];
    result.identity.characterName = s.lines[nameLine - 1].trim();
    claimLine(s, nameLine);
  }
}

function inferSavesFromTotals(result: Page1Result, bonus: number): void {
  for (const ab of ABILITIES) {
    const total = result.printed.saves[ab];
    if (total !== undefined && !result.saves[ab]) result.saves[ab] = total - (result.printed.abilityMods[ab] ?? abilityMod(result.abilities[ab])) === bonus;
  }
}

function inferSkillsFromTotals(result: Page1Result, bonus: number): void {
  for (const skill of SKILL_KEYS) {
    const total = result.printed.skills[skill];
    if (total !== undefined && result.skills[skill] === 'none') {
      result.skills[skill] = levelFromTotal(total, result.printed.abilityMods[SKILL_ABILITY[skill]] ?? abilityMod(result.abilities[SKILL_ABILITY[skill]]), bonus);
    }
  }
}

function inferProficienciesFromTotals(s: GenericState): void {
  const { result } = s;
  const totalLvl = result.classes.reduce((sum, c) => sum + c.level, 0);
  const bonus = result.printed.proficiencyBonus ?? (totalLvl > 0 ? proficiencyBonusFor(totalLvl) : 0);
  if (bonus <= 0) return;
  if (!s.explicitSaveMarkers) inferSavesFromTotals(result, bonus);
  if (!s.explicitSkillMarkers) inferSkillsFromTotals(result, bonus);
}

function collectMissingPage1Fields(s: GenericState): void {
  const { result } = s;
  const missingChecks: [boolean, string][] = [
    [!result.identity.characterName, 'characterName'],
    [result.classes.length === 0, 'classes'],
    [result.species === null, 'species'],
    [result.background === null, 'background'],
    [s.foundAbilities.size < 6, 'abilities'],
    [Object.keys(result.printed.saves).length === 0 && !ABILITIES.some((a) => result.saves[a]), 'saves'],
    [Object.keys(result.printed.skills).length === 0 && !SKILL_KEYS.some((k) => result.skills[k] !== 'none'), 'skills'],
    [Object.keys(result.printed.passives).length === 0, 'passives'],
    [result.printed.initiative === undefined, 'initiative'],
    [result.ac <= 0, 'ac'],
    [result.printed.proficiencyBonus === undefined, 'proficiencyBonus'],
    [!result.speed, 'speed'],
    [result.hpMax <= 0, 'hpMax'],
    [!result.hitDice, 'hitDice'],
  ];
  for (const [isMissing, key] of missingChecks) if (isMissing) result.missing.push(key);
}

function finalizeGenericPage1(s: GenericState, ledger: Ledger): boolean {
  const { result } = s;
  applyPendingClassesAndName(s);
  if (s.foundAbilities.size < 4 || (result.classes.length === 0 && (result.ac <= 0 || result.hpMax <= 0))) return false;
  inferProficienciesFromTotals(s);
  collectMissingPage1Fields(s);
  for (const [lineNum, disp] of s.claims) ledger.claimIfFree(lineNum, disp);
  result.layout = 'generic';
  return true;
}

/**
 * Parse page 1 as a generic non-DDB 5.5e character sheet. Returns true and commits claims to `ledger`
 * only if the page contains clear 5.5e sheet structure; otherwise leaves `ledger` untouched.
 */
export function parseGenericPage1(lines: readonly string[], page: number, ledger: Ledger, result: Page1Result): boolean {
  const s: GenericState = {
    lines, page, result, claims: new Map(), foundAbilities: new Set(),
    explicitSaveMarkers: false, explicitSkillMarkers: false,
    pendingClassText: null, pendingLevel: null, pendingSubclass: null, pendingLabel: null,
    section: 'body', activeAbility: null, pendingMarker: null, hpContext: 'none', hdContext: 'none',
    unlabelledTopLines: [],
  };
  for (let line = 1; line <= lines.length; line++) line = processGenericLine(s, line);
  return finalizeGenericPage1(s, ledger);
}
