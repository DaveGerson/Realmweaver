/**
 * utils/build5e/editSheet.ts — the edits the sheet makes to a build outside its lists of named
 * lines (plan S9a, and review batch B2): ability scores, save and skill proficiency, armor class
 * and hit points, speed, hit dice and experience, senses, defenses and the four proficiency lists
 * (S9a); coin, the casting lines, the spell slots and the totals the PDF printed (B2). Every field
 * the game plays from can be corrected here or in `utils/build5e/editLists`.
 *
 * Every edit answers a new build and leaves the one given alone: the store freezes what it
 * keeps, and the sheet applies each edit to its latest draft, never to the stored build, so two
 * quick edits both land (`components/editors/characterSheet/useBuildDraft`). A value outside its
 * range, or one that is not a whole number, is refused: the same build comes back. The build
 * format is unchanged; a line the owner changes keeps its `id` and `source` and gets
 * `edited: true`, a line the owner adds has no `source` (as in `editLists`). Pure.
 */
import type { ProficiencyLevel } from '../../types/PlayerCharacter';
import type {
  Ability,
  CastingLine,
  CounterRecharge,
  CustomCounter,
  MechanicalBuild,
  PrintedTotals,
  SkillKey,
  SlotLine,
} from '../../types/MechanicalBuild';
import { PASSIVE_SKILLS } from './derive';
import { nextLineId } from './editLists';
import { ABILITIES, SKILL_KEYS } from './readBuild';

export type ProficiencyKind = keyof MechanicalBuild['proficiencies'];

/**
 * A whole number typed in a field, or null when the text is not one or falls outside
 * `min`..`max`. The sheet keeps what was typed and commits only what this accepts.
 */
export function parseScore(text: string, min: number, max: number): number | null {
  const trimmed = text.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

export function setAbilityScore(build: MechanicalBuild, ability: Ability, score: number): MechanicalBuild {
  return { ...build, abilities: { ...build.abilities, [ability]: score } };
}

export function setSaveProficiency(build: MechanicalBuild, ability: Ability, proficient: boolean): MechanicalBuild {
  return { ...build, saves: { ...build.saves, [ability]: proficient } };
}

export function setSkillLevel(build: MechanicalBuild, skill: SkillKey, level: ProficiencyLevel): MechanicalBuild {
  return { ...build, skills: { ...build.skills, [skill]: level } };
}

/**
 * Armor class or the hit point maximum. A corrected armor class also replaces the printed one when the build
 * holds it (the importer writes the PDF's number to both), so a reader of either gets the owner's number; a build
 * that printed none gains none.
 */
export function setCombatNumber(build: MechanicalBuild, field: 'ac' | 'hpMax', value: number): MechanicalBuild {
  if (field === 'ac' && build.printed.ac !== undefined) return { ...build, ac: value, printed: { ...build.printed, ac: value } };
  return { ...build, [field]: value };
}

export const XP_MAX = 9_999_999;

/** Experience is optional: an empty text removes it, pure whole digits store a number, and text like "Milestone" stays text. */
export function setCombatText(build: MechanicalBuild, field: 'speed' | 'hitDice' | 'xp', value: string): MechanicalBuild {
  if (field === 'xp') {
    if (value === '') {
      const { xp: _removed, ...rest } = build;
      return rest;
    }
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= XP_MAX) {
        return { ...build, xp: parsed };
      }
    }
  }
  return { ...build, [field]: value };
}

export function setTextList(build: MechanicalBuild, field: 'senses' | 'defenses', items: string[]): MechanicalBuild {
  return { ...build, [field]: items };
}

export function setProficiencyList(build: MechanicalBuild, kind: ProficiencyKind, items: string[]): MechanicalBuild {
  return { ...build, proficiencies: { ...build.proficiencies, [kind]: items } };
}

// ---- coin ----------------------------------------------------------------------------------

export const COINS = ['cp', 'sp', 'ep', 'gp', 'pp'] as const;
export type Coin = (typeof COINS)[number];
/** The most of one coin a sheet holds. */
export const COIN_MAX = 999_999;

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

/** The build with `amount` of `coin` (0 to `COIN_MAX`, whole); the same build for any other amount or coin, or when it is the amount held. */
export function setCurrency(build: MechanicalBuild, coin: Coin, amount: number): MechanicalBuild {
  if (!COINS.includes(coin) || !isWhole(amount, 0, COIN_MAX) || build.currency[coin] === amount) return build;
  return { ...build, currency: { ...build.currency, [coin]: amount } };
}

// ---- casting lines -------------------------------------------------------------------------

export interface CastingFields {
  className: string;
  ability: Ability;
}

const isAbility = (value: unknown): value is Ability => typeof value === 'string' && (ABILITIES as readonly string[]).includes(value);
const sameClass = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The build with a casting line at the end: a class name (trimmed, not blank) and the ability it casts with. Refused otherwise. */
export function addCasting(build: MechanicalBuild, fields: CastingFields): MechanicalBuild {
  const className = typeof fields.className === 'string' ? fields.className.trim() : '';
  if (className === '' || !isAbility(fields.ability)) return build;
  const line: CastingLine = { id: nextLineId(build.casting, 'casting'), className, ability: fields.ability, edited: true };
  return { ...build, casting: [...build.casting, line] };
}

/**
 * Everything else that goes by a casting class's name follows its rename (the build holds no id for
 * the join), so the class keeps its checks and its picker:
 * - the printed casting row (`printed.casting`, joined to a line by class name, `utils/build5e/checks`),
 * - the class's "choose prepared spells" issue (its `path` is `spells.<class name>`),
 * - the spells the class lists (their `from` is the class name, which is what the picker offers).
 *
 * Those three are changed because the owner renamed the line, not edited by hand, so none is marked
 * `edited`. While another casting line still goes by the old name, the old name keeps its row, issue
 * and spells, and the new name gets a copy of the row.
 */
function followRename(build: MechanicalBuild, oldName: string, newName: string, renamedId: string): MechanicalBuild {
  const stays = build.casting.some((line) => line.id !== renamedId && sameClass(line.className, oldName));
  const rows = build.printed.casting;
  const row = rows.find((candidate) => sameClass(candidate.className, oldName));
  let printedRows = rows;
  if (row) {
    if (!stays) printedRows = rows.map((candidate) => (sameClass(candidate.className, oldName) ? { ...candidate, className: newName } : candidate));
    else if (!rows.some((candidate) => sameClass(candidate.className, newName))) printedRows = [...rows, { ...row, className: newName }];
  }
  let next = printedRows === rows ? build : { ...build, printed: { ...build.printed, casting: printedRows } };
  if (stays) return next;

  const path = `spells.${newName}`;
  const asked = (issuePath: string): boolean => {
    const named = /^spells\.(.+)$/i.exec(issuePath.trim());
    return named !== null && sameClass(named[1], oldName);
  };
  if (build.issues.some((issue) => issue.kind === 'prepared' && asked(issue.path))) {
    next = { ...next, issues: build.issues.map((issue) => (issue.kind === 'prepared' && asked(issue.path) ? { ...issue, path } : issue)) };
  }
  if (build.spells.some((spell) => sameClass(spell.from, oldName))) {
    next = { ...next, spells: build.spells.map((spell) => (sameClass(spell.from, oldName) ? { ...spell, from: newName } : spell)) };
  }
  return next;
}

/**
 * The casting line with that id, its class name (trimmed, not blank) and ability changed; the line
 * keeps its `id` and `source` and is marked edited. A rename carries the printed row, the prepared
 * issue and the class's spells with it (`followRename`). A missing line, a field that is not valid
 * or an edit that changes nothing gives the same build back.
 */
export function editCasting(build: MechanicalBuild, id: string, patch: Partial<CastingFields>): MechanicalBuild {
  const at = build.casting.findIndex((line) => line.id === id);
  if (at < 0) return build;
  const line = build.casting[at];
  const className = patch.className === undefined ? line.className : typeof patch.className === 'string' ? patch.className.trim() : '';
  const ability = patch.ability === undefined ? line.ability : patch.ability;
  if (className === '' || !isAbility(ability)) return build;
  if (className === line.className && ability === line.ability) return build;
  const changed = { ...build, casting: build.casting.map((candidate, i) => (i === at ? { ...candidate, className, ability, edited: true } : candidate)) };
  return className === line.className ? changed : followRename(changed, line.className, className, id);
}

/** The build without the casting line with that id; unchanged when there is none. Its printed row, issue and spells stay as they were. */
export function removeCasting(build: MechanicalBuild, id: string): MechanicalBuild {
  return build.casting.some((line) => line.id === id) ? { ...build, casting: build.casting.filter((line) => line.id !== id) } : build;
}

// ---- spell slots ---------------------------------------------------------------------------

export interface SlotFields {
  level: number;
  max: number;
  pact: boolean;
}

export const SLOT_LEVELS = { min: 1, max: 9 } as const;
export const SLOT_COUNTS = { min: 0, max: 9 } as const;

const slotOk = (fields: Partial<SlotFields>): boolean =>
  (fields.level === undefined || isWhole(fields.level, SLOT_LEVELS.min, SLOT_LEVELS.max)) &&
  (fields.max === undefined || isWhole(fields.max, SLOT_COUNTS.min, SLOT_COUNTS.max)) &&
  (fields.pact === undefined || typeof fields.pact === 'boolean');

/** The build with a slot line at the end (level 1 to 9, 0 to 9 slots, pact or not); refused if any is out of range. */
export function addSlot(build: MechanicalBuild, fields: SlotFields): MechanicalBuild {
  if (fields.level === undefined || fields.max === undefined || fields.pact === undefined || !slotOk(fields)) return build;
  const line: SlotLine = { id: nextLineId(build.slots, 'slot'), level: fields.level, max: fields.max, pact: fields.pact, edited: true };
  return { ...build, slots: [...build.slots, line] };
}

/** The slot line with that id, its level, count and pact flag changed; it keeps its `id` and `source` and is marked edited. A missing line, a value out of range or an edit that changes nothing gives the same build back. */
export function editSlot(build: MechanicalBuild, id: string, patch: Partial<SlotFields>): MechanicalBuild {
  const at = build.slots.findIndex((line) => line.id === id);
  if (at < 0 || !slotOk(patch)) return build;
  const line = build.slots[at];
  const next = { ...line, level: patch.level ?? line.level, max: patch.max ?? line.max, pact: patch.pact ?? line.pact };
  if (next.level === line.level && next.max === line.max && next.pact === line.pact) return build;
  return { ...build, slots: build.slots.map((candidate, i) => (i === at ? { ...next, edited: true } : candidate)) };
}

/** The build without the slot line with that id; unchanged when there is none. */
export function removeSlot(build: MechanicalBuild, id: string): MechanicalBuild {
  return build.slots.some((line) => line.id === id) ? { ...build, slots: build.slots.filter((line) => line.id !== id) } : build;
}

// ---- the totals the PDF printed --------------------------------------------------------------

/** The range a printed total may be set to: whole numbers, loose enough for any total a sheet prints. */
export const PRINTED_MIN = -99;
export const PRINTED_MAX = 99;

/** `record` with `key` set to `value` or, for `undefined`, without it; the same record when nothing differs. */
function putNumber<K extends string>(record: Partial<Record<K, number>>, key: K, value: number | undefined): Partial<Record<K, number>> {
  if (record[key] === value) return record;
  if (value === undefined) {
    const { [key]: _gone, ...rest } = record;
    return rest as Partial<Record<K, number>>;
  }
  return { ...record, [key]: value };
}

type PrintedCasting = PrintedTotals['casting'][number];

const CASTING_CHECK = /^casting:(.+):(saveDc|attackBonus)$/;

/**
 * The build with a printed total set to `value`, or removed when `value` is `undefined` (the PDF
 * misprinted it: the formula plays). `check` is the key the live checks use (`utils/build5e/checks`):
 * `proficiencyBonus`, `initiative`, `abilityMod:<ability>`, `save:<ability>`, `skill:<skill>`,
 * `passive:<skill>` (perception, insight, investigation) and `casting:<casting line id>:saveDc` or
 * `:attackBonus`. A casting total goes to the printed row of that line's class, which is made if the
 * class has none and dropped when it holds neither number.
 *
 * Nothing else changes. A dismissed check holds only while its printed and computed numbers are the
 * ones dismissed, so a new printed number brings the check back, and the old number would hold it
 * dismissed again. An unknown key, a number that is not whole or outside `PRINTED_MIN`..`PRINTED_MAX`,
 * a casting line that is not there, or a total already as asked gives the same build back.
 */
export function setPrinted(build: MechanicalBuild, check: string, value: number | undefined): MechanicalBuild {
  if (value !== undefined && !isWhole(value, PRINTED_MIN, PRINTED_MAX)) return build;
  const printed = build.printed;
  const withPrinted = (patch: Partial<MechanicalBuild['printed']>): MechanicalBuild => {
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    return keys.every((key) => printed[key] === patch[key]) ? build : { ...build, printed: { ...printed, ...patch } };
  };
  const scalar = (key: 'proficiencyBonus' | 'initiative'): MechanicalBuild => {
    if (printed[key] === value) return build;
    if (value === undefined) {
      const { [key]: _gone, ...rest } = printed;
      return { ...build, printed: rest as MechanicalBuild['printed'] };
    }
    return { ...build, printed: { ...printed, [key]: value } };
  };

  if (check === 'proficiencyBonus' || check === 'initiative') return scalar(check);

  const [kind, name, ...extra] = check.split(':');
  if (extra.length === 0 && name !== undefined) {
    if (kind === 'abilityMod' && isAbility(name)) return withPrinted({ abilityMods: putNumber(printed.abilityMods, name, value) });
    if (kind === 'save' && isAbility(name)) return withPrinted({ saves: putNumber(printed.saves, name, value) });
    if (kind === 'skill' && (SKILL_KEYS as readonly string[]).includes(name)) {
      return withPrinted({ skills: putNumber(printed.skills, name as SkillKey, value) });
    }
    if (kind === 'passive' && (PASSIVE_SKILLS as readonly string[]).includes(name)) {
      return withPrinted({ passives: putNumber(printed.passives, name as (typeof PASSIVE_SKILLS)[number], value) });
    }
    return build;
  }

  const casting = CASTING_CHECK.exec(check);
  if (!casting) return build;
  const line = build.casting.find((candidate) => candidate.id === casting[1]);
  if (!line) return build;
  const field = casting[2] as 'saveDc' | 'attackBonus';
  const rows = printed.casting;
  const at = rows.findIndex((row) => sameClass(row.className, line.className));
  if (at < 0) {
    return value === undefined ? build : { ...build, printed: { ...printed, casting: [...rows, { className: line.className, [field]: value }] } };
  }
  const row: PrintedCasting = rows[at];
  if (row[field] === value) return build;
  const { [field]: _gone, ...without } = row;
  const next: PrintedCasting = value === undefined ? without : { ...row, [field]: value };
  const emptied = next.saveDc === undefined && next.attackBonus === undefined;
  const casted = emptied ? rows.filter((_, i) => i !== at) : rows.map((candidate, i) => (i === at ? next : candidate));
  return { ...build, printed: { ...printed, casting: casted } };
}

// ---- custom counters -----------------------------------------------------------------------

export const COUNTER_MAX = 9999;
export const MAX_COUNTERS = 40;
export const COUNTER_NAME_MAX = 120;
const COUNTER_RECHARGE_SET: readonly CounterRecharge[] = ['short', 'long', 'none'];

export interface CounterFields {
  name: string;
  current?: number;
  max?: number | null;
  recharge?: CounterRecharge;
}

function clampCounterValue(value: number, maxVal: number | undefined): number {
  const whole = Math.max(0, Math.min(COUNTER_MAX, Math.trunc(value)));
  return maxVal !== undefined ? Math.min(whole, maxVal) : whole;
}

function isValidOptionalMax(raw: number | null | undefined): boolean {
  return raw === undefined || raw === null || isWhole(raw, 0, COUNTER_MAX);
}

/** Add a custom counter to `build.counters` with unique id and bounded current/max. */
export function addCounter(build: MechanicalBuild, fields: CounterFields): MechanicalBuild {
  const name = typeof fields.name === 'string' ? fields.name.trim() : '';
  const existing = build.counters ?? [];
  if (!name || name.length > COUNTER_NAME_MAX || existing.length >= MAX_COUNTERS || !isValidOptionalMax(fields.max)) {
    return build;
  }
  const maxVal = isWhole(fields.max, 0, COUNTER_MAX) ? fields.max : undefined;
  const curRaw = isWhole(fields.current, 0, COUNTER_MAX) ? fields.current : (maxVal ?? 0);
  const current = clampCounterValue(curRaw, maxVal);
  const recharge = COUNTER_RECHARGE_SET.includes(fields.recharge as CounterRecharge)
    ? (fields.recharge as CounterRecharge)
    : 'none';
  const entry: CustomCounter = {
    id: nextLineId(existing, 'ctr'),
    name,
    current,
    ...(maxVal !== undefined ? { max: maxVal } : {}),
    recharge,
  };
  return { ...build, counters: [...existing, entry] };
}

function updateCounterLine(line: CustomCounter, patch: Partial<CounterFields>): CustomCounter {
  const nextName = patch.name !== undefined ? patch.name.trim() : line.name;
  const name = nextName || line.name;
  let nextMax = line.max ?? undefined;
  if (patch.max === null) nextMax = undefined;
  else if (isWhole(patch.max, 0, COUNTER_MAX)) nextMax = patch.max;
  const curRaw = isWhole(patch.current, 0, COUNTER_MAX) ? patch.current : line.current;
  const current = clampCounterValue(curRaw, nextMax);
  const recharge = COUNTER_RECHARGE_SET.includes(patch.recharge as CounterRecharge)
    ? patch.recharge
    : line.recharge;
  const next: CustomCounter = { id: line.id, name, current };
  if (nextMax !== undefined) next.max = nextMax;
  if (recharge !== undefined) next.recharge = recharge;
  return next;
}

/** Update a custom counter by id; returns the same build when id is absent or fields violate bounds. */
export function editCounter(build: MechanicalBuild, id: string, patch: Partial<CounterFields>): MechanicalBuild {
  const existing = build.counters ?? [];
  const idx = existing.findIndex((c) => c.id === id);
  if (idx < 0) return build;
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed || trimmed.length > COUNTER_NAME_MAX) return build;
  }
  if (patch.max !== undefined && patch.max !== null && !isWhole(patch.max, 0, COUNTER_MAX)) return build;
  const updated = updateCounterLine(existing[idx], patch);
  return { ...build, counters: existing.map((c, i) => (i === idx ? updated : c)) };
}

/** Remove a custom counter by id; returns the same build when id is absent. */
export function removeCounter(build: MechanicalBuild, id: string): MechanicalBuild {
  const existing = build.counters ?? [];
  if (!existing.some((c) => c.id === id)) return build;
  const next = existing.filter((c) => c.id !== id);
  if (next.length === 0) {
    const { counters: _gone, ...rest } = build;
    return rest;
  }
  return { ...build, counters: next };
}
