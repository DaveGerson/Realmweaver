/**
 * Lenient readers for an Item's 5.5e mechanics (`rw.item-5e/1`) and for older, untyped stat blocks.
 *
 * They run where a value enters the app (model output, the editors' first read of a stored record). The complete
 * typed stat block is read by `utils/statBlock5e/readStatBlock.ts`; `readStatBlock` here is a display view that leaves
 * fields out, so never save what it returns.
 */
import {
  ITEM_ACTION_TYPES_5E,
  ITEM_RECHARGES_5E,
  type ItemActionType5e,
  type ItemMechanics5e,
  type ItemRecharge5e,
} from '../types/Item';
import {
  CREATURE_SIZES_5E,
  type CreatureSize5e,
  type NormalizedStatBlock5e,
  type NormalizedStatBlockEntry5e,
  type StatBlockAbilityKey,
  type StatBlockSpellcasting5e,
} from '../types/StatBlock5e';
import { STAT_BLOCK_FORMAT } from './statBlock5e/readStatBlock';

const CREATURE_SIZE_SET: ReadonlySet<string> = new Set(CREATURE_SIZES_5E);
const ITEM_RECHARGE_SET: ReadonlySet<string> = new Set(ITEM_RECHARGES_5E);
const ITEM_ACTION_TYPE_SET: ReadonlySet<string> = new Set(ITEM_ACTION_TYPES_5E);

const ABILITY_ALIASES: ReadonlyArray<{ key: StatBlockAbilityKey; names: readonly string[] }> = [
  { key: 'str', names: ['str', 'STR', 'strength', 'Strength'] },
  { key: 'dex', names: ['dex', 'DEX', 'dexterity', 'Dexterity'] },
  { key: 'con', names: ['con', 'CON', 'constitution', 'Constitution'] },
  { key: 'int', names: ['int', 'INT', 'intelligence', 'Intelligence'] },
  { key: 'wis', names: ['wis', 'WIS', 'wisdom', 'Wisdom'] },
  { key: 'cha', names: ['cha', 'CHA', 'charisma', 'Charisma'] },
];

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function cleanSingleLine(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function readFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function readSpeedField(raw: unknown): string | undefined {
  if (typeof raw === 'string') return cleanSingleLine(raw);
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return `${raw} ft.`;
  if (!isPlainObject(raw)) return undefined;
  const parts: string[] = [];
  for (const [mode, dist] of Object.entries(raw)) {
    if (dist === undefined || dist === null || dist === '') continue;
    const text =
      typeof dist === 'number' && Number.isFinite(dist)
        ? `${dist} ft.`
        : cleanSingleLine(dist);
    if (!text) continue;
    parts.push(mode === 'walk' ? text : `${mode} ${text}`);
  }
  return parts.length > 0 ? parts.join(', ') : undefined;
}

function readStringOrStringList(raw: unknown): string | undefined {
  if (typeof raw === 'string') return cleanSingleLine(raw);
  if (Array.isArray(raw)) {
    const parts = raw
      .map((item) => cleanSingleLine(item))
      .filter((item): item is string => item !== undefined);
    return parts.length > 0 ? parts.join(', ') : undefined;
  }
  return undefined;
}

function readNumberRecord(raw: unknown): Record<string, number> | undefined {
  if (!isPlainObject(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    const cleanKey = key.trim().toLowerCase();
    if (!cleanKey) continue;
    const num = readFiniteNumber(val);
    if (num !== undefined) out[cleanKey] = num;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function readFeatureEntries(raw: unknown): NormalizedStatBlockEntry5e[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: NormalizedStatBlockEntry5e[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const text = cleanSingleLine(item);
      if (text) out.push({ name: 'Feature', text });
      continue;
    }
    if (!isPlainObject(item)) continue;
    const name = cleanSingleLine(item.name ?? item.title);
    const text = cleanSingleLine(item.text ?? item.description ?? item.desc ?? item.summary);
    if (name || text) {
      out.push({ name: name ?? 'Feature', text: text ?? '' });
    }
  }
  return out.length > 0 ? out : undefined;
}

function readSpellcasting(raw: unknown): StatBlockSpellcasting5e | undefined {
  if (!isPlainObject(raw)) return undefined;
  const ability = cleanSingleLine(raw.ability);
  const saveDc = readFiniteNumber(raw.saveDc ?? raw.save_dc ?? raw.dc);
  const attackBonus = readFiniteNumber(raw.attackBonus ?? raw.attack_bonus);
  const spells = Array.isArray(raw.spells)
    ? raw
        .spells.map((s) => cleanSingleLine(s))
        .filter((s): s is string => s !== undefined)
    : undefined;
  const nonEmptySpells = spells && spells.length > 0 ? spells : undefined;
  if (
    ability === undefined &&
    saveDc === undefined &&
    attackBonus === undefined &&
    nonEmptySpells === undefined
  ) {
    return undefined;
  }
  return {
    ...(ability !== undefined ? { ability } : {}),
    ...(saveDc !== undefined ? { saveDc } : {}),
    ...(attackBonus !== undefined ? { attackBonus } : {}),
    ...(nonEmptySpells !== undefined ? { spells: nonEmptySpells } : {}),
  };
}

/**
 * Display-only facet for the GM. A save needs the original block and the twin reader
 * in statBlock5e/readStatBlock, since this view intentionally leaves out fields.
 */
export function readStatBlock(raw: unknown): NormalizedStatBlock5e | undefined {
  if (!isPlainObject(raw)) return undefined;
  if (raw.format !== undefined && raw.format !== STAT_BLOCK_FORMAT) return undefined;

  const rawSize = typeof raw.size === 'string' ? raw.size.trim().toLowerCase() : '';
  const size = CREATURE_SIZE_SET.has(rawSize) ? (rawSize as CreatureSize5e) : undefined;
  const creatureType = cleanSingleLine(raw.creatureType ?? raw.creature_type ?? raw.type);
  const alignment = cleanSingleLine(raw.alignment);

  const rawAc = raw.ac ?? raw.armorClass ?? raw.armor_class;
  const acNum = isPlainObject(rawAc) ? readFiniteNumber(rawAc.value) : readFiniteNumber(rawAc);
  const ac = acNum !== undefined && acNum >= 0 ? acNum : undefined;

  const rawHp = raw.hp ?? raw.hitPoints ?? raw.hit_points ?? raw.maxHp ?? raw.max_hp;
  // `{value}`, or a typed block's `{average, formula}` (`types/StatBlock5e.ts`).
  const hpNum = isPlainObject(rawHp)
    ? readFiniteNumber(rawHp.value ?? rawHp.average)
    : readFiniteNumber(rawHp);
  const hp = hpNum !== undefined && hpNum >= 0 ? hpNum : undefined;

  const hitDice = cleanSingleLine(raw.hitDice ?? raw.hit_dice);
  const speed = readSpeedField(raw.speed);

  const rawCr = raw.cr ?? raw.challengeRating ?? raw.challenge_rating;
  let cr: string | number | undefined;
  if (typeof rawCr === 'number' && Number.isFinite(rawCr) && rawCr >= 0) {
    cr = rawCr;
  } else if (typeof rawCr === 'string') {
    cr = cleanSingleLine(rawCr);
  }

  const proficiencyBonus = readFiniteNumber(raw.proficiencyBonus ?? raw.proficiency_bonus);

  const abilitiesSource = isPlainObject(raw.abilities ?? raw.abilityScores ?? raw.ability_scores)
    ? ((raw.abilities ?? raw.abilityScores ?? raw.ability_scores) as Record<string, unknown>)
    : raw;
  const abilities: Partial<Record<StatBlockAbilityKey, number>> = {};
  for (const { key, names } of ABILITY_ALIASES) {
    for (const candidate of names) {
      const num = readFiniteNumber(abilitiesSource[candidate]);
      if (num !== undefined) {
        abilities[key] = Math.round(num);
        break;
      }
    }
  }
  const hasAbilities = Object.keys(abilities).length > 0;

  const saves = readNumberRecord(raw.saves ?? raw.savingThrows ?? raw.saving_throws);
  const skills = readNumberRecord(raw.skills);
  const senses = readStringOrStringList(raw.senses);
  const languages = readStringOrStringList(raw.languages);
  const traits = readFeatureEntries(raw.traits);
  const actions = readFeatureEntries(raw.actions);
  const bonusActions = readFeatureEntries(raw.bonusActions ?? raw.bonus_actions);
  const reactions = readFeatureEntries(raw.reactions);
  const legendaryActions = readFeatureEntries(raw.legendaryActions ?? raw.legendary_actions);
  const spellcasting = readSpellcasting(raw.spellcasting);

  const result: NormalizedStatBlock5e = {
    ...(size !== undefined ? { size } : {}),
    ...(creatureType !== undefined ? { creatureType } : {}),
    ...(alignment !== undefined ? { alignment } : {}),
    ...(ac !== undefined ? { ac } : {}),
    ...(hp !== undefined ? { hp } : {}),
    ...(hitDice !== undefined ? { hitDice } : {}),
    ...(speed !== undefined ? { speed } : {}),
    ...(cr !== undefined ? { cr } : {}),
    ...(proficiencyBonus !== undefined ? { proficiencyBonus } : {}),
    ...(hasAbilities ? { abilities } : {}),
    ...(saves !== undefined ? { saves } : {}),
    ...(skills !== undefined ? { skills } : {}),
    ...(senses !== undefined ? { senses } : {}),
    ...(languages !== undefined ? { languages } : {}),
    ...(traits !== undefined ? { traits } : {}),
    ...(actions !== undefined ? { actions } : {}),
    ...(bonusActions !== undefined ? { bonusActions } : {}),
    ...(reactions !== undefined ? { reactions } : {}),
    ...(legendaryActions !== undefined ? { legendaryActions } : {}),
    ...(spellcasting !== undefined ? { spellcasting } : {}),
  };

  return Object.keys(result).length > 0 ? result : undefined;
}

function readAbilitySet(raw: unknown): Partial<Record<StatBlockAbilityKey, number>> | undefined {
  if (!isPlainObject(raw)) return undefined;
  const out: Partial<Record<StatBlockAbilityKey, number>> = {};
  for (const { key, names } of ABILITY_ALIASES) {
    for (const alias of names) {
      const value = readFiniteNumber(raw[alias]);
      if (value !== undefined && value > 0) {
        const rounded = Math.round(value);
        if (rounded > 0) out[key] = rounded;
        break;
      }
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function readEnumToken<T extends string>(
  raw: unknown,
  allowed: ReadonlySet<string>,
): T | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase().replace(/\s+/g, '_');
  return allowed.has(norm) ? (norm as T) : undefined;
}

function readGrantedSpellsList(rawSpells: unknown): string[] | undefined {
  if (!Array.isArray(rawSpells)) return undefined;
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of rawSpells) {
    const spell = cleanSingleLine(item);
    if (!spell) continue;
    const key = spell.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(spell);
  }
  return list.length > 0 ? list : undefined;
}

function compactObject<T extends object>(obj: T): T {
  const out = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

/**
 * Lenient defensive reader for `Item.mechanics` (`rw.item-5e/1`).
 * Returns `undefined` when absent, malformed, or empty.
 */
export function readItemMechanics(raw: unknown): ItemMechanics5e | undefined {
  if (!isPlainObject(raw)) return undefined;
  if (raw.format !== undefined && raw.format !== 'rw.item-5e/1') return undefined;

  const rawCharges = readFiniteNumber(raw.chargesMax ?? raw.charges_max);
  const chargesMax = rawCharges !== undefined && rawCharges >= 0 ? Math.round(rawCharges) : undefined;

  const result = compactObject<ItemMechanics5e>({
    format: 'rw.item-5e/1',
    acBonus: readFiniteNumber(raw.acBonus ?? raw.ac_bonus),
    attackBonus: readFiniteNumber(raw.attackBonus ?? raw.attack_bonus),
    damageDice: cleanSingleLine(raw.damageDice ?? raw.damage_dice),
    damageType: cleanSingleLine(raw.damageType ?? raw.damage_type),
    damageBonus: readFiniteNumber(raw.damageBonus ?? raw.damage_bonus),
    saveBonus: readFiniteNumber(raw.saveBonus ?? raw.save_bonus),
    setsAbility: readAbilitySet(raw.setsAbility ?? raw.sets_ability),
    chargesMax,
    recharge: readEnumToken<ItemRecharge5e>(raw.recharge, ITEM_RECHARGE_SET),
    rechargeAmount: cleanSingleLine(raw.rechargeAmount ?? raw.recharge_amount),
    spellDc: readFiniteNumber(raw.spellDc ?? raw.spell_dc),
    spellAttack: readFiniteNumber(raw.spellAttack ?? raw.spell_attack),
    grantedSpells: readGrantedSpellsList(raw.grantedSpells ?? raw.granted_spells),
    abilities: readFeatureEntries(raw.abilities),
    actionType: readEnumToken<ItemActionType5e>(
      raw.actionType ?? raw.action_type,
      ITEM_ACTION_TYPE_SET,
    ),
    summary: cleanSingleLine(raw.summary),
  });

  return Object.keys(result).length > 1 ? result : undefined;
}
