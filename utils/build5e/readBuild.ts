/**
 * utils/build5e/readBuild.ts — the one way the page reads a stored `mechanicalBuild`.
 *
 * The host stores a PC's build as it is given and never checks it (step 1 spec, "The model"),
 * so a stored build may be anything. `readBuild` answers null unless the value is a
 * `rw.pc-build-5e/1` build with its core fields (`classes` a list, all six `abilities` finite
 * numbers); everything else reads defensively into a whole `MechanicalBuild`:
 *
 * - a missing or malformed list reads `[]`, a missing number `0`, a missing text `''`;
 * - a list element that is not a line (not an object, or no string `id`) is dropped, and so is a
 *   casting line whose ability is unknown and a line whose `id` an earlier line of the same list
 *   has (later slices key edits and graph line nodes by it); the rest is kept in order;
 * - an unknown enum reads as its safe default (a skill `none`, a feature group `other`, a spell
 *   `listed`, a recharge `other`, an issue `other` / `source_missing` / `open`);
 * - an optional field (`source`, `ref`, `book`, `edited`, `subclass`, `proposal`, `xp`, the
 *   `imported` stamp, the printed totals) is kept only when it has its type.
 *
 * The result is a fresh object: nothing in it is shared with the value it was given. Pure.
 */
import { srdSpellLevel } from './srd';
import type { ProficiencyLevel } from '../../types/PlayerCharacter';
import type {
  Ability,
  AttackLine,
  BuildIssue,
  BuildLine,
  CastingLine,
  CheckDismissal,
  ClassLevelLine,
  CounterRecharge,
  CustomCounter,
  GapCategory,
  InventoryLine,
  MechanicalBuild,
  NamedLine,
  PrintedTotals,
  ResourceLine,
  SkillKey,
  SlotLine,
  SpellLine,
  TextLine,
} from '../../types/MechanicalBuild';

export const BUILD_FORMAT = 'rw.pc-build-5e/1';

export const ABILITIES: readonly Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const SKILL_SET: Record<SkillKey, true> = {
  acrobatics: true,
  animal_handling: true,
  arcana: true,
  athletics: true,
  deception: true,
  history: true,
  insight: true,
  intimidation: true,
  investigation: true,
  medicine: true,
  nature: true,
  perception: true,
  performance: true,
  persuasion: true,
  religion: true,
  sleight_of_hand: true,
  stealth: true,
  survival: true,
};
export const SKILL_KEYS = Object.keys(SKILL_SET) as SkillKey[];

const PROFICIENCY_LEVELS: readonly ProficiencyLevel[] = ['none', 'half', 'proficient', 'expertise'];
const TEXT_GROUPS: readonly TextLine['group'][] = ['class', 'species', 'background', 'feat', 'other'];
const SPELL_STATES: readonly SpellLine['state'][] = ['always', 'prepared', 'listed'];
const RECHARGES: readonly ResourceLine['recharge'][] = ['short', 'long', 'other'];
const COUNTER_RECHARGES: readonly CounterRecharge[] = ['short', 'long', 'none'];
const ISSUE_KINDS: readonly BuildIssue['kind'][] = ['manifest-gap', 'unplaced', 'prepared', 'other'];
const ISSUE_STATUSES: readonly BuildIssue['status'][] = ['open', 'settled'];
const GAP_CATEGORIES: readonly GapCategory[] = [
  'source_missing',
  'choice_missing',
  'edition_ambiguous',
  'unsupported_rule',
  'interaction_unresolved',
  'source_conflict',
];
const PASSIVES = ['perception', 'insight', 'investigation'] as const;
const PROFICIENCY_LISTS = ['armor', 'weapons', 'tools', 'languages'] as const;
const COINS = ['cp', 'sp', 'ep', 'gp', 'pp'] as const;

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => (isNumber(value) ? value : 0);
const flag = (value: unknown): boolean => value === true;
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/** Each element that `read` accepts, in order, the first line of each id only; a value that is
 * not a list reads empty. */
function lines<T>(value: unknown, read: (raw: Raw & { id: string }) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isObject(item) || typeof item.id !== 'string' || seen.has(item.id)) continue;
    const line = read(item as Raw & { id: string });
    if (line === null) continue;
    seen.add(item.id);
    out.push(line);
  }
  return out;
}

function base(raw: Raw & { id: string }): BuildLine {
  const line: BuildLine = { id: raw.id };
  if (typeof raw.source === 'string') line.source = raw.source;
  if (typeof raw.edited === 'boolean') line.edited = raw.edited;
  if (typeof raw.ref === 'string') line.ref = raw.ref;
  if (typeof raw.book === 'string') line.book = raw.book;
  return line;
}

const named = (raw: Raw & { id: string }): NamedLine => ({ ...base(raw), name: text(raw.name) });

function classLine(raw: Raw & { id: string }): ClassLevelLine {
  const line: ClassLevelLine = { ...named(raw), level: num(raw.level) };
  if (typeof raw.subclass === 'string') line.subclass = raw.subclass;
  return line;
}

const textLine = (raw: Raw & { id: string }): TextLine => ({
  ...named(raw),
  group: oneOf(raw.group, TEXT_GROUPS, 'other'),
  text: text(raw.text),
});

const attackLine = (raw: Raw & { id: string }): AttackLine => ({
  ...named(raw),
  toHit: text(raw.toHit),
  damage: text(raw.damage),
  notes: text(raw.notes),
});

const castingLine = (raw: Raw & { id: string }): CastingLine | null =>
  ABILITIES.includes(raw.ability as Ability)
    ? { ...base(raw), className: text(raw.className), ability: raw.ability as Ability }
    : null;

const slotLine = (raw: Raw & { id: string }): SlotLine => ({
  ...base(raw),
  level: num(raw.level),
  max: num(raw.max),
  pact: flag(raw.pact),
});

const legacySpellBlanks = ['castingTime', 'range', 'components', 'duration', 'saveOrAttack', 'notes'];

function isLegacySpellStub(raw: Raw): boolean {
  return raw.edited === true && !raw.source && !raw.book && Boolean(text(raw.from))
    && SPELL_STATES.some(state => state === raw.state)
    && legacySpellBlanks.every(field => raw[field] === '');
}

function spellLevel(raw: Raw & { id: string }): number {
  const level = num(raw.level);
  if ((raw.level !== 0 && raw.level !== 1) || typeof raw.ref !== 'string' || !isLegacySpellStub(raw)) return level;
  const name = text(raw.name);
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  if (!new RegExp(`^spell-${slug || 'item'}(?:-(?:[2-9]|[1-9][0-9]+))?$`).test(raw.id)) return level;
  return srdSpellLevel(name, raw.ref) ?? level;
}

const spellLine = (raw: Raw & { id: string }): SpellLine => ({
  ...named(raw),
  level: spellLevel(raw),
  from: text(raw.from),
  state: oneOf(raw.state, SPELL_STATES, 'listed'),
  saveOrAttack: text(raw.saveOrAttack),
  castingTime: text(raw.castingTime),
  range: text(raw.range),
  components: text(raw.components),
  duration: text(raw.duration),
  notes: text(raw.notes),
});

const resourceLine = (raw: Raw & { id: string }): ResourceLine => ({
  ...named(raw),
  max: num(raw.max),
  recharge: oneOf(raw.recharge, RECHARGES, 'other'),
  note: text(raw.note),
});

const inventoryLine = (raw: Raw & { id: string }): InventoryLine => ({
  ...named(raw),
  quantity: num(raw.quantity),
  weight: text(raw.weight),
  equipped: flag(raw.equipped),
  attuned: flag(raw.attuned),
  storyItem: flag(raw.storyItem),
});

function counterLine(raw: Raw & { id: string }): CustomCounter | null {
  if (raw.id.trim() === '') return null;
  const current = isNumber(raw.current) ? Math.max(0, Math.trunc(raw.current)) : 0;
  const out: CustomCounter = {
    id: raw.id,
    name: text(raw.name),
    current,
  };
  if (typeof raw.note === 'string') out.note = raw.note;
  if (isNumber(raw.max) && raw.max >= 0) out.max = Math.trunc(raw.max);
  if (COUNTER_RECHARGES.includes(raw.recharge as CounterRecharge)) {
    out.recharge = raw.recharge as CounterRecharge;
  }
  return out;
}

function readXp(value: unknown): number | string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  return undefined;
}

function issue(raw: Raw & { id: string }): BuildIssue {
  const found: BuildIssue = {
    id: raw.id,
    kind: oneOf(raw.kind, ISSUE_KINDS, 'other'),
    category: oneOf(raw.category, GAP_CATEGORIES, 'source_missing'),
    path: text(raw.path),
    detail: text(raw.detail),
    status: oneOf(raw.status, ISSUE_STATUSES, 'open'),
  };
  if (typeof raw.source === 'string') found.source = raw.source;
  if (typeof raw.proposal === 'string') found.proposal = raw.proposal;
  return found;
}

function single(value: unknown): NamedLine | null {
  return isObject(value) && typeof value.id === 'string' ? named(value as Raw & { id: string }) : null;
}

/** The finite numbers of `value` under `keys`, and nothing else. */
function numbersAt<K extends string>(value: unknown, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  if (!isObject(value)) return out;
  for (const key of keys) if (isNumber(value[key])) out[key] = value[key];
  return out;
}

function printed(value: unknown): PrintedTotals {
  const raw = isObject(value) ? value : {};
  const totals: PrintedTotals = {
    abilityMods: numbersAt(raw.abilityMods, ABILITIES),
    saves: numbersAt(raw.saves, ABILITIES),
    skills: numbersAt(raw.skills, SKILL_KEYS),
    passives: numbersAt(raw.passives, PASSIVES),
    casting: [],
  };
  for (const key of ['initiative', 'proficiencyBonus', 'ac'] as const) {
    if (isNumber(raw[key])) totals[key] = raw[key];
  }
  if (Array.isArray(raw.casting)) {
    for (const item of raw.casting) {
      if (!isObject(item)) continue;
      totals.casting.push({ className: text(item.className), ...numbersAt(item, ['saveDc', 'attackBonus'] as const) });
    }
  }
  return totals;
}

function dismissals(value: unknown): CheckDismissal[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is Raw =>
        isObject(item) && typeof item.check === 'string' && isNumber(item.printed) && isNumber(item.computed),
    )
    .map((item) => ({ check: item.check as string, printed: item.printed as number, computed: item.computed as number }));
}

function imported(value: unknown): MechanicalBuild['imported'] {
  if (!isObject(value)) return undefined;
  const { manifestId, fileName, sha256, at } = value;
  if ([manifestId, fileName, sha256, at].some((part) => typeof part !== 'string')) return undefined;
  return { manifestId: manifestId as string, fileName: fileName as string, sha256: sha256 as string, at: at as string };
}

function attachOptionalFields(build: MechanicalBuild, raw: Raw): MechanicalBuild {
  const stamp = imported(raw.imported);
  if (stamp) build.imported = stamp;
  const xp = readXp(raw.xp);
  if (xp !== undefined) build.xp = xp;
  if (typeof raw.ddbCharacterId === 'string' && /^[1-9][0-9]{0,14}$/.test(raw.ddbCharacterId)) {
    build.ddbCharacterId = raw.ddbCharacterId;
  }
  if (Array.isArray(raw.counters)) build.counters = lines(raw.counters, counterLine);
  return build;
}

/** A stored build read whole, or null when `raw` is not a `rw.pc-build-5e/1` build. */
export function readBuild(raw: unknown): MechanicalBuild | null {
  if (!isObject(raw) || raw.format !== BUILD_FORMAT || !Array.isArray(raw.classes) || !isObject(raw.abilities)) {
    return null;
  }
  const rawAbilities = raw.abilities;
  if (!ABILITIES.every((ability) => isNumber(rawAbilities[ability]))) return null;

  const saves = isObject(raw.saves) ? raw.saves : {};
  const skills = isObject(raw.skills) ? raw.skills : {};
  const proficiencies = isObject(raw.proficiencies) ? raw.proficiencies : {};
  const currency = isObject(raw.currency) ? raw.currency : {};

  const build: MechanicalBuild = {
    format: BUILD_FORMAT,
    classes: lines(raw.classes, classLine),
    species: single(raw.species),
    background: single(raw.background),
    abilities: Object.fromEntries(ABILITIES.map((a) => [a, rawAbilities[a] as number])) as Record<Ability, number>,
    saves: Object.fromEntries(ABILITIES.map((a) => [a, flag(saves[a])])) as Record<Ability, boolean>,
    skills: Object.fromEntries(
      SKILL_KEYS.map((skill) => [skill, oneOf(skills[skill], PROFICIENCY_LEVELS, 'none')]),
    ) as Record<SkillKey, ProficiencyLevel>,
    hpMax: num(raw.hpMax),
    ac: num(raw.ac),
    speed: text(raw.speed),
    hitDice: text(raw.hitDice),
    senses: strings(raw.senses),
    defenses: strings(raw.defenses),
    proficiencies: Object.fromEntries(
      PROFICIENCY_LISTS.map((list) => [list, strings(proficiencies[list])]),
    ) as MechanicalBuild['proficiencies'],
    features: lines(raw.features, textLine),
    attacks: lines(raw.attacks, attackLine),
    casting: lines(raw.casting, castingLine),
    slots: lines(raw.slots, slotLine),
    spells: lines(raw.spells, spellLine),
    resources: lines(raw.resources, resourceLine),
    inventory: lines(raw.inventory, inventoryLine),
    currency: Object.fromEntries(COINS.map((coin) => [coin, num(currency[coin])])) as MechanicalBuild['currency'],
    printed: printed(raw.printed),
    issues: lines(raw.issues, issue),
    dismissedChecks: dismissals(raw.dismissedChecks),
  };
  return attachOptionalFields(build, raw);
}

const LINE_LISTS = ['classes', 'features', 'attacks', 'casting', 'slots', 'spells', 'resources', 'inventory', 'issues', 'counters'] as const;
const TEXT_LISTS = ['senses', 'defenses'] as const;

/**
 * How many lines of a stored build `readBuild` leaves out of the copy it gives back, so the sheet
 * can say so before an edit saves that copy over the stored one (the draft starts from `readBuild`'s
 * output, and the first edit commits all of it). It is the stored lists' lengths minus the read
 * lists' lengths: a line with no id or a repeated one, an element that is not a line, a casting line
 * whose ability is unknown, a text that is not text in a senses, defenses or proficiency list, and a
 * species or background that is there but cannot be read. Absent things are not counted (no species,
 * a missing or malformed list), and neither is a key `readBuild` does not know. 0 for a value
 * `readBuild` does not read at all. Pure; `readBuild`'s own answer is unchanged.
 */
export function unreadLines(raw: unknown): number {
  const read = readBuild(raw);
  if (!read || !isObject(raw)) return 0;
  const shortfall = (given: unknown, kept: readonly unknown[] | undefined): number =>
    Array.isArray(given) && Array.isArray(kept) ? Math.max(0, given.length - kept.length) : 0;

  let count = 0;
  for (const key of LINE_LISTS) count += shortfall(raw[key], read[key]);
  for (const key of TEXT_LISTS) count += shortfall(raw[key], read[key]);
  const proficiencies = isObject(raw.proficiencies) ? raw.proficiencies : {};
  for (const list of PROFICIENCY_LISTS) count += shortfall(proficiencies[list], read.proficiencies[list]);
  for (const key of ['species', 'background'] as const) {
    if (raw[key] !== undefined && raw[key] !== null && read[key] === null) count += 1;
  }
  return count;
}
