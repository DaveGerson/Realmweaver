import type { SpellLine } from '../../../types/index';
import { characterGear } from './inventory';
import { normName } from '../srd';
import {
  abilityFromDdbId, asArray, asNumber, asString, attribution, isRecord, numericId,
  object, records, reportMissing, type RawObj,
} from './helpers';

const ACTIVATION_UNITS: Readonly<Record<number, string>> = {
  1: 'A',
  3: 'BA',
  4: 'R',
  6: 'm',
  7: 'h',
  8: 'S',
};

const COMPONENT_CODES: Readonly<Record<number, string>> = {
  1: 'V',
  2: 'S',
  3: 'M',
};

const EXTRA_SPELL_BUCKETS: ReadonlyArray<readonly [string, string]> = [
  ['race', 'Species'],
  ['class', 'Class'],
  ['background', 'Background'],
  ['item', 'Item'],
  ['feat', 'Feat'],
];

function formatCastingTime(def: RawObj): string {
  const act = isRecord(def.activation) ? def.activation : undefined;
  const typeId = act ? asNumber(act.activationType) : undefined;
  const unit = typeId !== undefined ? ACTIVATION_UNITS[typeId] : undefined;
  if (!unit) return '';
  const time = act ? (asNumber(act.activationTime) ?? 1) : 1;
  return unit === 'S' ? 'S' : `${time}${unit}`;
}

function formatSelfRange(range: RawObj): string {
  const aoeValue = asNumber(range.aoeValue);
  const value = asNumber(range.rangeValue);
  const dist = aoeValue !== undefined && aoeValue > 0 ? aoeValue : value;
  if (dist === undefined || dist <= 0) return asString(range.origin);
  const aoeType = asString(range.aoeType);
  return aoeType ? `Self (${dist} ft. ${aoeType})` : `Self (${dist} ft.)`;
}

function formatRange(def: RawObj): string {
  const range = isRecord(def.range) ? def.range : undefined;
  if (!range) return '';
  const origin = asString(range.origin);
  if (origin.toLowerCase() === 'self') return formatSelfRange(range);
  const value = asNumber(range.rangeValue);
  return value !== undefined && value > 0 ? `${value} ft.` : origin;
}

function formatComponents(def: RawObj): string {
  const codes = asArray(def.components)
    .map((c) => (typeof c === 'number' ? COMPONENT_CODES[c] : undefined))
    .filter((c): c is string => c !== undefined);
  return codes.join(',');
}

function formatDuration(def: RawObj): string {
  const dur = isRecord(def.duration) ? def.duration : undefined;
  if (!dur) return '';
  const type = asString(dur.durationType);
  const interval = asNumber(dur.durationInterval);
  const unit = asString(dur.durationUnit);
  if (interval !== undefined && interval > 0 && unit) {
    return `${interval} ${unit}`;
  }
  return type;
}

function formatSaveOrAttack(def: RawObj): string {
  const parts: string[] = [];
  if (def.requiresSavingThrow === true) {
    const saveAbility = abilityFromDdbId(def.saveDcAbilityId);
    parts.push(saveAbility ? `${saveAbility.toUpperCase()} save` : 'Save');
  }
  if (def.requiresAttackRoll === true) parts.push('Attack');
  return parts.length > 0 ? parts.join(' / ') : '--';
}

function itemGrants(data: RawObj, classes: Map<unknown, RawObj>) {
  const classNames = new Set([...classes.values()].map(def => normName(asString(def.name))));
  const labels = new Map<string, string>();
  for (const item of characterGear(data)) {
    const def = object(item.definition);
    const id = numericId(def.id);
    const label = asString(item.alias) || asString(def.name);
    // An alias can be identical to a class. Never let it masquerade as a class grant.
    const name = classNames.has(normName(label)) ? 'Item (' + label + ')' : label;
    if (id && name && item.quantity !== 0) labels.set(id, labels.has(id) ? '' : name);
  }
  return labels;
}

function* spellsOf(data: RawObj) {
  const classes = new Map(records(data.classes).map((c) => [c.id, object(c.definition)]));
  for (const group of records(data.classSpells)) {
    const def = classes.get(group.characterClassId);
    const from = asString(def?.name);
    // A known-spell class exports learned spells with prepared=false. A missing
    // preparation type is ambiguous, so require an explicit null and both flags.
    const known = def?.spellPrepareType === null && def.canCastSpells === true && def.knowsAllSpells === false;
    for (const raw of records(group.spells)) yield { raw, from: from || 'Class', specific: !!from, known, item: false };
  }
  yield* grantedSpells(data, classes);
}

function* grantedSpells(data: RawObj, classes: Map<unknown, RawObj>) {
  const items = itemGrants(data, classes);
  for (const [bucket, label] of EXTRA_SPELL_BUCKETS) {
    for (const raw of records(object(data.spells)[bucket])) {
      const from = bucket === 'class' && asString(classes.get(raw.characterClassId)?.name);
      const item = bucket === 'item' && items.get(numericId(raw.componentId) ?? '');
      yield { raw, from: from || item || label, specific: !!from, known: false, item: !!item };
    }
  }
}

function preparedState(raw: RawObj, level: number, known: boolean): SpellLine['state'] | undefined {
  if (raw.alwaysPrepared === true || level === 0) return 'always';
  if (typeof raw.prepared !== 'boolean') return undefined;
  return raw.prepared || known ? 'prepared' : 'listed';
}

interface Incoming {
  id: string;
  name: string;
  from: string;
  level: number;
  specific: boolean;
  item: boolean;
  state?: SpellLine['state'];
  definition: RawObj;
}

function* readSpells(data: RawObj): Generator<Incoming> {
  for (const { raw, from, specific, known, item } of spellsOf(data)) {
    const definition = object(raw.definition);
    const name = asString(definition.name);
    const level = asNumber(definition.level);
    if (!name || level == null || !Number.isInteger(level) || level < 0 || level > 9) continue;
    const sourceId = numericId(raw.id);
    const id = sourceId ? 'ddb-spell-' + sourceId : '';
    yield { id, name, level, from, specific, item, state: preparedState(raw, level, known), definition };
  }
}

function newSpell({ id, name, level, from, state, definition: def }: Incoming): SpellLine {
  return {
    id, name, level, from, state: state ?? 'listed', ...attribution(def, name, 'spells'),
    castingTime: formatCastingTime(def), saveOrAttack: formatSaveOrAttack(def),
    range: formatRange(def), components: formatComponents(def), duration: formatDuration(def),
    notes: [def.concentration === true ? 'Concentration' : '', def.ritual === true ? 'Ritual' : ''].filter(Boolean).join(', '),
  };
}

function matchSpell(row: Incoming, byId: Map<string, number>, named: SpellLine[]): number | null | undefined {
  if (row.id && byId.has(row.id)) return byId.get(row.id);
  const matches = named.filter((line) => normName(line.from) === normName(row.from));
  if (matches.length === 1) {
    const match = matches[0];
    return match.id.startsWith('ddb-') ? null : byId.get(match.id);
  }
  if (!row.id || matches.length > 1 || (!row.specific && !row.item && named.length)) return null;
  return undefined;
}

function updateSpell(prior: SpellLine, row: Incoming, changes: string[], warnings: string[]) {
  const { name, from, state, level } = row;
  if (normName(prior.from) !== normName(from)) {
    warnings.push('Kept local spell ' + prior.name + ' (' + prior.from + ') because the source changed.');
    return prior;
  }
  if (!state || prior.state === state || prior.state === 'always') return prior;
  if (prior.edited || prior.ref?.startsWith('house.') || prior.level !== level || normName(prior.name) !== normName(name)) {
    warnings.push('Kept local spell ' + prior.name + ' (' + prior.from + ').');
    return prior;
  }
  changes.push(name + ' (' + from + ')  ' + prior.state + ' → ' + state);
  return { ...prior, state };
}

/** A reviewed explicit class choice can settle the same decision as the first sheet toggle.
 * A free spell, cantrip or generic feat attribution cannot make that choice. */
function confirmsPreparation(row: Incoming, result: SpellLine) {
  return row.specific && row.state === 'prepared' && row.level > 0 && result.state === 'prepared' &&
    normName(row.from) === normName(result.from) && normName(row.name) === normName(result.name);
}

/** A name alone cannot distinguish a feat grant from the same spell learned in class. */
export function refreshSpells(current: SpellLine[], data: RawObj, changes: string[], warnings: string[]) {
  const spells = [...current];
  const byName = new Map<string, SpellLine[]>();
  const byId = new Map<string, number>();
  function index(row: SpellLine, i: number) {
    byId.set(row.id, i);
    const key = normName(row.name);
    const list = byName.get(key) ?? [];
    list.push(row);
    byName.set(key, list);
  }
  current.forEach(index);
  const seen = new Set<string>();
  const confirmed = new Set<string>();
  const confirmedSpellIds = new Set<string>();
  for (const row of readSpells(data)) {
    const i = matchSpell(row, byId, byName.get(normName(row.name)) ?? []);
    if (i === null) {
      warnings.push('Check ' + row.name + ' manually. Its spell source is unclear.');
      continue;
    }
    if (i !== undefined && seen.has(spells[i].id)) continue;
    const result = i === undefined ? newSpell(row) : updateSpell(spells[i], row, changes, warnings);
    if (i === undefined) {
      index(result, spells.length);
      changes.push('Add ' + row.name + ' (' + row.from + ', ' + result.state + ')');
    }
    spells[i ?? spells.length] = result;
    seen.add(result.id);
    if (confirmsPreparation(row, result)) {
      confirmed.add(normName(result.from));
      confirmedSpellIds.add(result.id);
    }
  }
  reportMissing(current, seen, warnings);
  return { spells, confirmed, confirmedSpellIds };
}
