/**
 * utils/statBlock5e/readStatBlock.ts — the one way the page reads a stored NPC `statBlock`.
 *
 * Twin of the AI DM app's Python reader; both are held to the shared cases in
 * `tests/fixtures/readerCases/`. A stored value is either today's untyped builder blob
 * or a typed `rw.stat-block-5e/1` block:
 *
 * - a typed block reads field by field: a field whose value fits the typed shape exactly (its JSON type, the model's
 *   bounds, no stray key inside) keeps it, a null field is absent, and every other key or a value that does not fit is
 *   kept in `unparsed` after the block's own entries (null when it has no name or another format). Old tagged
 *   facets can contain numeric AC, HP and CR. Read those in the same bounds as untyped blocks;
 * - an untyped blob reads through a key table: each key it names reaches its typed field; every other
 *   key, and any key whose value does not fit its field, is kept in `unparsed` under its own name as compact JSON,
 *   in the blob's key order;
 * - `tactics` and `roleplay` on an untyped blob read as their typed fields when they fit (the brief writer puts them
 *   there), else stay in `unparsed`;
 * - nothing is inferred: a number the blob does not state (a CR from HP, a DC from a bonus) stays absent;
 * - anything else (not an object, an empty object, no name, a key `unparsed` cannot hold) is no block: null.
 *
 * Lengths count characters (code points) not UTF-16 units.
 *
 * The result is a fresh object; the stored value is never changed. Pure.
 */
import type { StatBlock5e } from '../../types/StatBlock5e';
import { formatChallengeRating, parseChallengeRating } from '../encounterDifficulty';

export const STAT_BLOCK_FORMAT = 'rw.stat-block-5e/1';

/** Older maximum HP fields in combat compiler order. Current HP belongs to the fight. */
export const LEGACY_MAX_HP_KEYS = ['hp_max', 'base_hp_max', 'maxHp', 'max_hp', 'hitPoints', 'hit_points'] as const;

type Obj = Record<string, unknown>;
type Out = Record<string, unknown>;

const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const SPEEDS = ['walk', 'fly', 'swim', 'climb', 'burrow'];
const TEXT_KEYS = ['description', 'desc', 'text', 'detail'];
const UNPARSED_KEY_LIMIT = 120;
const UNPARSED_TEXT_LIMIT = 6000;
const UNPARSED_LIMIT = 60;

function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const has = (obj: Obj, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** A string's length in characters (code points), not UTF-16 units. */
const chars = (value: string): number => Array.from(value).length;

/** A whole number in [low, high]. */
function whole(value: unknown, low: number, high: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high ? value : null;
}

/** A string with something in it that fits `limit`. */
function text(value: unknown, limit: number): string | null {
  return typeof value === 'string' && value.trim() !== '' && chars(value) <= limit ? value : null;
}

const only = (obj: Obj, keys: string[]): boolean => Object.keys(obj).every((key) => keys.includes(key));

function armorClass(value: unknown): Out | null {
  const number = whole(value, 0, 40);
  if (number !== null) return { value: number };
  if (!isObject(value) || !only(value, ['value', 'text'])) return null;
  const inner = whole(value.value, 0, 40);
  if (inner === null) return null;
  const found: Out = { value: inner };
  if (has(value, 'text')) {
    if (typeof value.text !== 'string' || chars(value.text) > 200) return null;
    found.text = value.text;
  }
  return found;
}

function hitPoints(value: unknown): Out | null {
  const number = whole(value, 0, 100000);
  if (number !== null) return { average: number };
  if (!isObject(value) || !only(value, ['average', 'formula'])) return null;
  const average = whole(value.average, 0, 100000);
  if (average === null) return null;
  const found: Out = { average };
  if (has(value, 'formula')) {
    if (typeof value.formula !== 'string' || chars(value.formula) > 60) return null;
    found.formula = value.formula;
  }
  return found;
}

function speed(value: unknown): Out | null {
  const number = whole(value, 0, 1000000);
  if (number !== null) return { walk: number };
  if (!isObject(value) || !only(value, [...SPEEDS, 'hover'])) return null;
  const found: Out = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'hover') {
      if (typeof item !== 'boolean') return null;
      found[key] = item;
    } else {
      const feet = whole(item, 0, 1000000);
      if (feet === null) return null;
      found[key] = feet;
    }
  }
  return found;
}

function abilities(value: unknown): Out | null {
  if (!isObject(value)) return null;
  const found: Out = {};
  for (const [key, item] of Object.entries(value)) {
    const name = key.toLowerCase();
    const score = whole(item, 0, 40);
    if (!ABILITIES.includes(name) || has(found, name) || score === null) return null;
    found[name] = score;
  }
  return found;
}

function totals(value: unknown): Out | null {
  if (!isObject(value)) return null;
  const found: Out = {};
  for (const [key, item] of Object.entries(value)) {
    const number = whole(item, -1000000, 1000000);
    if (number === null) return null;
    found[key] = number;
  }
  return found;
}

function senses(value: unknown): Out | null {
  const words = text(value, 400);
  if (words !== null) return { text: words };
  if (!isObject(value) || !only(value, ['text', 'passivePerception'])) return null;
  const inner = text(value.text, 400);
  if (inner === null) return null;
  const found: Out = { text: inner };
  if (has(value, 'passivePerception')) {
    const number = whole(value.passivePerception, 0, 1000000);
    if (number === null) return null;
    found.passivePerception = number;
  }
  return found;
}

/** A list of non-blank names. */
function names(value: unknown, limit: number): string[] | null {
  if (!Array.isArray(value) || value.length > limit) return null;
  if (!value.every((item) => typeof item === 'string' && item.trim() !== '')) return null;
  return [...(value as string[])];
}

/**
 * One trait, action or reaction: its name, its printed text (the first present of `description`, `desc`, `text`,
 * `detail`, as the compiler reads it) and, in `parsed`, every other key the entry holds. A line "Name: text" reads as
 * a name and its text.
 */
function feature(item: unknown): Out | null {
  if (typeof item === 'string') return featureLine(item);
  return isObject(item) ? featureEntry(item) : null;
}

/** A line "Name: text" as a feature. */
function featureLine(item: string): Out | null {
  const colon = item.indexOf(':');
  if (colon < 0) return null;
  const name = item.slice(0, colon).trim();
  const words = item.slice(colon + 1).trim();
  if (!name || chars(name) > 160 || chars(words) > 6000) return null;
  return { name, text: words };
}

/** The first of `keys` whose value in `item` is a text within `limit`. */
function firstTextKey(item: Obj, keys: string[], limit: number): string | undefined {
  return keys.find((key) => text(item[key], limit) !== null);
}

/** A feature entry: its name, its printed text and, in `parsed`, every other key. */
function featureEntry(item: Obj): Out | null {
  const nameKey = firstTextKey(item, ['name', 'title'], 160);
  if (nameKey === undefined) return null;
  const textKey = firstTextKey(item, TEXT_KEYS, 6000);
  const found: Out = { name: item[nameKey], text: textKey === undefined ? '' : item[textKey] };
  const extra = Object.fromEntries(Object.entries(item).filter(([key]) => key !== nameKey && key !== textKey));
  if (Object.keys(extra).length > 0) found.parsed = extra;
  return found;
}

function features(value: unknown, limit: number): Out[] | null {
  if (!Array.isArray(value) || value.length > limit) return null;
  const found: Out[] = [];
  for (const item of value) {
    const one = feature(item);
    if (one === null) return null;
    found.push(one);
  }
  return found;
}

function casting(value: unknown): Out | null {
  if (!isObject(value) || !only(value, ['source', 'ability', 'save_dc', 'attack_bonus'])) return null;
  const ability = text(value.ability, 20);
  if (ability === null) return null;
  const found: Out = { ability };
  if (has(value, 'source')) {
    if (text(value.source, 120) === null) return null;
    found.source = value.source;
  }
  if (has(value, 'save_dc')) {
    const number = whole(value.save_dc, 0, 40);
    if (number === null) return null;
    found.saveDc = number;
  }
  if (has(value, 'attack_bonus')) {
    const number = whole(value.attack_bonus, -5, 40);
    if (number === null) return null;
    found.attackBonus = number;
  }
  return found;
}

function spells(value: unknown): Out[] | null {
  if (!Array.isArray(value) || value.length > 120) return null;
  const found = value.map(spell);
  return found.some((item) => item === null) ? null : (found as Out[]);
}

/** One spell of an old blob's list: its name, and its level and state when it gives them. */
function spell(row: unknown): Out | null {
  if (!isObject(row) || !only(row, ['name', 'level', 'state'])) return null;
  const name = text(row.name, 120);
  if (name === null) return null;
  const found: Out = { name };
  if (row.level !== undefined && row.level !== null) {
    const level = whole(row.level, 0, 9);
    if (level === null) return null;
    found.level = level;
  }
  if (has(row, 'state')) {
    if (row.state !== 'prepared' && row.state !== 'always') return null;
    found.state = row.state;
  }
  return found;
}

function crText(value: unknown): string | null {
  const number = whole(value, 0, 1000000);
  if (number !== null) return String(number);
  if (typeof value === 'number' && parseChallengeRating(value) !== null) return formatChallengeRating(value);
  return text(value, 10);
}

/** An old untyped blob as it is read: the typed fields found so far (`out`) and the keys they came from (`used`). */
class Untyped {
  readonly used = new Set<string>(['name']);
  readonly out: Out;

  constructor(readonly raw: Obj) {
    this.out = { format: STAT_BLOCK_FORMAT, name: raw.name };
  }

  /** Read the first of `keys` the blob holds as `field`; the key is used only when its value fits. */
  take(field: string, keys: string[], fit: (value: unknown) => unknown): unknown {
    const key = keys.find((k) => has(this.raw, k));
    if (key === undefined) return null;
    const found = fit(this.raw[key]);
    if (found !== null) {
      this.used.add(key);
      this.out[field] = found;
    }
    return found;
  }

  takeIn(into: Out, field: string, key: string, fit: (value: unknown) => unknown): void {
    if (!has(this.raw, key)) return;
    const found = fit(this.raw[key]);
    if (found !== null) {
      this.used.add(key);
      into[field] = found;
    }
  }
}

const sizeWord = (value: unknown): string | null => (typeof value === 'string' ? value.trim().toLowerCase() : null);

/** The archetype, type, alignment, languages, size, challenge and proficiency. */
function untypedHeading(blob: Untyped): void {
  for (const field of ['archetype', 'creatureType', 'alignment', 'languages']) {
    blob.take(field, [field], (v) => text(v, field === 'languages' ? 400 : 80));
  }
  const size = blob.take('size', ['size'], sizeWord);
  if (size !== null && !SIZES.includes(size as string)) {
    delete blob.out.size;
    blob.used.delete('size');
  }
  blob.take('cr', ['cr', 'challengeRating', 'challenge_rating'], crText);
  blob.take('proficiencyBonus', ['proficiencyBonus'], (v) => whole(v, 0, 20));
}

/** An `hpFormula` beside hit points that name none. */
function untypedFormula(blob: Untyped, hp: Out): void {
  const formula = blob.raw.hpFormula;
  if (typeof formula === 'string' && formula.trim() !== '' && chars(formula) <= 60) {
    hp.formula = formula;
    blob.used.add('hpFormula');
  }
}

const DAMAGE_LISTS: [string, string[]][] = [
  ['resistances', ['resistances', 'damageResistances', 'damage_resistances']],
  ['immunities', ['immunities', 'damageImmunities', 'damage_immunities']],
  ['vulnerabilities', ['vulnerabilities', 'damageVulnerabilities', 'damage_vulnerabilities']],
  ['conditionImmunities', ['conditionImmunities', 'condition_immunities']],
];

/** Armor class, hit points (with an `hpFormula`), speed, abilities, saves, skills, senses and the damage lists. */
function untypedNumbers(blob: Untyped): void {
  blob.take('ac', ['ac'], armorClass);
  const hp = blob.take('hp', ['hp'], hitPoints) as Out | null;
  if (hp !== null && !has(hp, 'formula')) untypedFormula(blob, hp);
  blob.take('speed', ['speed', 'base_speed', 'movement'], speed);
  blob.take('abilities', ['abilities'], abilities);
  blob.take('saves', ['saves'], totals);
  blob.take('skills', ['skills'], totals);
  blob.take('senses', ['senses'], senses);
  for (const [field, keys] of DAMAGE_LISTS) blob.take(field, keys, (v) => names(v, 30));
}

const CARD_LISTS: [string, string[]][] = [
  ['traits', ['traits', 'specialAbilities', 'special_abilities']],
  ['actions', ['actions', 'weapons', 'attacks', 'attackActions', 'attack_actions']],
  ['bonusActions', ['bonusActions', 'bonus_actions']],
  ['reactions', ['reactions']],
];

/** Traits, actions, bonus actions, reactions, legendary and lair actions, and spellcasting. */
function untypedFeatures(blob: Untyped): void {
  for (const [field, keys] of CARD_LISTS) blob.take(field, keys, (v) => features(v, 40));
  const legendary = blob.take('legendary', ['legendaryActions', 'legendary_actions'], (v) => features(v, 20));
  if (legendary !== null) blob.out.legendary = { actions: legendary };
  const lair = blob.take('lair', ['lairActions', 'lair_actions'], (v) => features(v, 20));
  if (lair !== null) blob.out.lair = { lairActions: lair };
  if (blob.take('spellcasting', ['spellcasting'], casting) !== null) {
    const into = blob.out.spellcasting as Out;
    blob.takeIn(into, 'slots', 'spellSlots', totals);
    blob.takeIn(into, 'spells', 'spells', spells);
  }
}

function readUntyped(raw: Obj): Out | null {
  if (text(raw.name, 160) === null) return null;
  const blob = new Untyped(raw);
  untypedHeading(blob);
  untypedNumbers(blob);
  untypedFeatures(blob);
  // The brief writer puts `tactics` and `roleplay` on an old blob too: typed when they fit.
  for (const field of ['tactics', 'roleplay']) blob.take(field, [field], TYPED_FIELDS[field]);
  blob.out.source = { kind: has(raw, 'archetype') ? 'ai_built' : 'authored' };
  const unparsed = Object.keys(raw)
    .filter((key) => !blob.used.has(key) && raw[key] !== undefined)
    .map((key) => ({ key, text: JSON.stringify(raw[key]) }));
  return withUnparsed(blob.out, unparsed);
}

type Entry = { key: string; text: string };

/**
 * `out` with `unparsed`, or null when the typed block cannot hold them (more than 60, a key that is empty or over 120
 * characters, a text over 6,000): the stored value stays as it is.
 */
function withUnparsed(out: Out, unparsed: Entry[]): Out | null {
  if (
    unparsed.length > UNPARSED_LIMIT ||
    unparsed.some(
      (item) => item.key === '' || chars(item.key) > UNPARSED_KEY_LIMIT || chars(item.text) > UNPARSED_TEXT_LIMIT,
    )
  ) {
    return null;
  }
  if (unparsed.length > 0) out.unparsed = unparsed;
  return out;
}

// A typed block's fields, each read by one fit: the value as the typed shape holds it, or null when it does not fit.
// Each matches the AI DM app's reader.
type Fit = (value: unknown) => unknown;
const BIG = 1_000_000_000;

const fitStr =
  (limit = BIG, low = 0): Fit =>
  (v) =>
    typeof v === 'string' && low <= chars(v) && chars(v) <= limit ? v : null;
const fitInt =
  (low: number, high: number): Fit =>
  (v) =>
    whole(v, low, high);
const fitBool: Fit = (v) => (typeof v === 'boolean' ? v : null);
const fitOneOf =
  (...options: string[]): Fit =>
  (v) =>
    typeof v === 'string' && options.includes(v) ? v : null;
const fitObject: Fit = (v) => (isObject(v) ? (JSON.parse(JSON.stringify(v)) as Obj) : null);

function fitList(fit: Fit, limit = BIG): Fit {
  return (value) => {
    if (!Array.isArray(value) || value.length > limit) return null;
    const found = value.map(fit);
    return found.some((item) => item === null) ? null : found;
  };
}

function fitMap(fit: Fit): Fit {
  return (value) => {
    if (!isObject(value)) return null;
    const found: Out = {};
    for (const [key, item] of Object.entries(value)) {
      const one = fit(item);
      if (one === null) return null;
      found[key] = one;
    }
    return found;
  };
}

/**
 * An object with exactly these keys: every required one fits, an optional one is absent, null (read as absent) or
 * fits, and no other key is there.
 */
function fitShape(required: Record<string, Fit>, optional: Record<string, Fit> = {}): Fit {
  return (value) => {
    if (!isObject(value) || !Object.keys(value).every((key) => has(required, key) || has(optional, key))) return null;
    const found = fitRequired(value, required);
    return found === null ? null : fitOptional(value, optional, found);
  };
}

/** Every required key of `value`, each fitted; null when one is absent or does not fit. */
function fitRequired(value: Obj, required: Record<string, Fit>): Out | null {
  const found: Out = {};
  for (const [key, fit] of Object.entries(required)) {
    const one = has(value, key) ? fit(value[key]) : null;
    if (one === null) return null;
    found[key] = one;
  }
  return found;
}

/**
 * `found` with each optional key of `value` that is there and not null, fitted, in the order written (a speed's first
 * key can be the base speed); null when one does not fit.
 */
function fitOptional(value: Obj, optional: Record<string, Fit>, found: Out): Out | null {
  for (const key of Object.keys(value)) {
    if (!has(optional, key) || value[key] === null || value[key] === undefined) continue;
    const one = optional[key](value[key]);
    if (one === null) return null;
    found[key] = one;
  }
  return found;
}

const each = (keys: readonly string[], fit: Fit): Record<string, Fit> =>
  Object.fromEntries(keys.map((key) => [key, fit]));

// Only scalar numbers get legacy handling. Nested fields still require the exact v1 shape.
function withLegacyNumber(legacy: Fit, typed: Fit): Fit {
  return (v) => (typeof v === 'number' ? legacy(v) : typed(v));
}

const TOTAL = fitInt(-1_000_000, 1_000_000);
const FIT_FEATURE = fitShape(
  { name: fitStr(160, 1), text: fitStr(6000) },
  { recharge: fitStr(40), uses: fitStr(80), cost: fitInt(0, 10), parsed: fitObject },
);
const FIT_UNPARSED = fitList(fitShape({ key: fitStr(120, 1), text: fitStr(6000) }), 60);
const TYPED_FIELDS: Record<string, Fit> = {
  archetype: fitStr(80),
  size: fitOneOf(...SIZES),
  creatureType: fitStr(80),
  tags: fitList(fitStr(), 20),
  alignment: fitStr(80),
  cr: withLegacyNumber(crText, fitStr(10)),
  xp: fitInt(0, BIG),
  proficiencyBonus: fitInt(0, 20),
  initiative: fitShape({ bonus: TOTAL, score: TOTAL }),
  habitat: fitList(fitStr(), 20),
  treasure: fitList(fitStr(), 20),
  ac: withLegacyNumber(armorClass, fitShape({ value: fitInt(0, 40) }, { text: fitStr(200) })),
  hp: withLegacyNumber(hitPoints, fitShape({ average: fitInt(0, 100_000) }, { formula: fitStr(60) })),
  speed: fitShape({}, { ...each(SPEEDS, fitInt(0, 1_000_000)), hover: fitBool }),
  abilities: fitShape({}, each(ABILITIES, fitInt(0, 40))),
  saves: fitMap(TOTAL),
  skills: fitMap(TOTAL),
  senses: fitShape({ text: fitStr(400) }, { passivePerception: fitInt(0, 1_000_000) }),
  languages: fitStr(400),
  ...each(['resistances', 'immunities', 'vulnerabilities', 'conditionImmunities'], fitList(fitStr(), 30)),
  ...each(['traits', 'actions', 'bonusActions', 'reactions'], fitList(FIT_FEATURE, 40)),
  legendary: fitShape(
    { actions: fitList(FIT_FEATURE, 20) },
    each(['uses', 'usesInLair', 'resistance', 'resistanceInLair'], fitInt(0, 10)),
  ),
  lair: fitShape({}, { regionalEffects: fitStr(2000), lairActions: fitList(FIT_FEATURE, 20) }),
  spellcasting: fitShape(
    { ability: fitStr(20) },
    {
      source: fitStr(120),
      saveDc: fitInt(0, 40),
      attackBonus: fitInt(-5, 40),
      atWill: fitList(fitStr(), 40),
      perDay: fitMap(fitList(fitStr())),
      slots: fitMap(TOTAL),
      spells: fitList(
        fitShape(
          { name: fitStr(120, 1) },
          { level: fitInt(0, 9), state: fitOneOf('prepared', 'always'), ref: fitStr(160) },
        ),
        120,
      ),
    },
  ),
  gear: fitList(fitStr(), 60),
  tactics: fitShape(
    {
      ...each(['wants', 'opening', 'targets', 'signature', 'breaksWhen'], fitStr(300)),
      writtenBy: fitOneOf('ai', 'gm'),
    },
    {
      ...each(
        [
          'protects',
          'whenBloodied',
          'talks',
          'combatRole',
          'positioning',
          'actionLoop',
          'moraleStyle',
          'personalAgenda',
        ],
        fitStr(300),
      ),
      cardHash: fitStr(16),
    },
  ),
  roleplay: fitShape(
    {},
    {
      ...each(['voice', 'manner', 'wantsAndFears', 'never'], fitStr(600)),
      lines: fitList(fitStr(), 12),
      fromRecord: fitBool,
    },
  ),
  source: fitShape({ kind: fitOneOf('srd', 'authored', 'ai_built', 'imported') }, { ref: fitStr(200) }),
};

function readTyped(raw: Obj): Out | null {
  if (raw.format !== STAT_BLOCK_FORMAT || text(raw.name, 160) === null) return null;
  const out: Out = { format: STAT_BLOCK_FORMAT, name: raw.name };
  let own: Entry[] = [];
  const misfits: Entry[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const entry = key === 'format' || key === 'name' ? null : typedEntry(key, value);
    if (entry === null) continue;
    if (entry.kind === 'unparsed') own = entry.found as Entry[];
    else if (entry.kind === 'field') out[key] = entry.found;
    else misfits.push(entry.found as Entry);
  }
  return withUnparsed(out, [...own, ...misfits]);
}

/**
 * How one key of a typed block reads: its own `unparsed` entries, a field's fitted value, or a misfit kept as compact
 * JSON; null for a null field (an absent one, as the model reads it) or an absent value.
 */
function typedEntry(key: string, value: unknown): { kind: 'unparsed' | 'field' | 'misfit'; found: unknown } | null {
  if (value === undefined) return null;
  if (value === null && (key === 'unparsed' || has(TYPED_FIELDS, key))) return null;
  const entries = key === 'unparsed' ? FIT_UNPARSED(value) : null;
  if (entries !== null) return { kind: 'unparsed', found: entries };
  const found = has(TYPED_FIELDS, key) ? TYPED_FIELDS[key](value) : null;
  if (found !== null) return { kind: 'field', found };
  return { kind: 'misfit', found: { key, text: JSON.stringify(value) } };
}

/** A stored `statBlock` as a typed block, or null when it is no stat block. */
export function readStatBlock(raw: unknown): StatBlock5e | null {
  if (!isObject(raw) || Object.keys(raw).length === 0) return null;
  const out = has(raw, 'format') ? readTyped(raw) : readUntyped(raw);
  return out as unknown as StatBlock5e | null;
}
