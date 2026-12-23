import type { MechanicalBuild } from '@/types/index';
import { computed, PASSIVE_SKILLS, totalLevel } from '../derive';
import { compareImportedXp } from '../importPlan';
import { ABILITY_NAME, skillLabel } from '../labels';
import { ABILITIES, SKILL_KEYS } from '../readBuild';
import { normName } from '../srd';
import { createDdbDraft } from './create';
import { asNumber, asString, object, records } from './helpers';
import { DdbClassMismatch, planDdbRefresh, type DdbReview, type DdbSource } from './refresh';
import { ddbRowLabel } from './selection';

/** A missing side means that line is absent from the corresponding sheet. */
export interface DdbDifference {
  group: string;
  field: string;
  local: string | null;
  ddb: string | null;
}

/** The comparison is informational. Only the selective refresh plan can be applied. */
export interface DdbAudit {
  differences: DdbDifference[];
  plan?: DdbReview;
  blocked?: string;
  unavailable?: string;
  warnings: string[];
}

type Add = (group: string, field: string, value: number | string | undefined, id?: string) => void;

function vitals(b: MechanicalBuild, add: Add) {
  for (const row of b.classes) {
    add('Classes', row.name, ['Level ' + row.level, row.subclass].filter(Boolean).join(' · '));
  }
  add('Vitals', 'Total level', totalLevel(b));
  add('Vitals', 'Max HP', b.hpMax);
  add('Vitals', 'Armor class', b.ac);
  add('Vitals', 'Hit dice', b.hitDice);
  add('Vitals', 'Speed', b.speed);
  add('Vitals', 'XP', b.xp);
  add('Origins', 'Species', b.species?.name);
  add('Origins', 'Background', b.background?.name);
  for (const key of ABILITIES) add('Abilities', ABILITY_NAME[key], b.abilities[key]);
  for (const [key, amount] of Object.entries(b.currency)) add('Coins', key.toUpperCase(), amount);
}

function signed(n: number) {
  return n < 0 ? String(n) : '+' + n;
}

function checks(b: MechanicalBuild, add: Add) {
  const totals = computed(b);
  const p = b.printed;
  add('Checks', 'Initiative', signed(p.initiative ?? totals.initiative));
  add('Checks', 'Proficiency bonus', signed(p.proficiencyBonus ?? totals.proficiencyBonus));
  for (const key of PASSIVE_SKILLS) {
    add('Checks', 'Passive ' + skillLabel(key), p.passives[key] ?? totals.passives[key]);
  }
  for (const key of ABILITIES) {
    add('Saves', ABILITY_NAME[key], signed(p.saves[key] ?? totals.saves[key]) + (b.saves[key] ? ' · proficient' : ''));
  }
  for (const key of SKILL_KEYS) {
    add('Skills', skillLabel(key), signed(p.skills[key] ?? totals.skills[key]) + ' · ' + b.skills[key]);
  }
}

function training(b: MechanicalBuild, add: Add) {
  for (const [kind, lines] of Object.entries(b.proficiencies)) {
    for (const name of lines) add('Proficiencies', name, kind);
  }
  for (const text of b.senses) add('Senses', text, 'Present');
  for (const text of b.defenses) add('Defenses', text, 'Present');
  for (const row of b.features) add('Features', row.name, row.group);
  for (const row of b.attacks) add('Attacks', row.name, row.toHit + ' · ' + row.damage);
}

function magic(b: MechanicalBuild, add: Add) {
  for (const [i, total] of computed(b).casting.entries()) {
    const printed = b.printed.casting.find(line => normName(line.className) === normName(total.className));
    const hit = signed(printed?.attackBonus ?? total.attackBonus);
    const dc = printed?.saveDc ?? total.saveDc;
    add('Casting', total.className, ABILITY_NAME[b.casting[i].ability] + ' · ' + hit + ' · DC ' + dc);
  }
  for (const row of b.slots) add('Slots', (row.pact ? 'Pact level ' : 'Level ') + row.level, row.max);
  for (const row of b.spells) add('Spells', row.name + ' · ' + row.from, 'Level ' + row.level + ' · ' + row.state, row.id);
}

function possessions(b: MechanicalBuild, add: Add) {
  for (const row of b.inventory) {
    const state = row.equipped ? 'equipped' : 'carried';
    add('Gear', row.name, row.quantity + ' × ' + state + (row.attuned ? ' · attuned' : ''), row.id);
  }
  for (const row of b.resources) add('Resources', row.name, row.max + ' max · ' + row.recharge);
  for (const row of b.counters ?? []) {
    const uses = row.max == null ? String(row.current) : row.current + '/' + row.max;
    add('Counters', row.name, uses + ' · ' + (row.recharge ?? 'none'), row.id);
  }
}

interface Value {
  text: string;
  source?: string;
}

interface Sides {
  group: string;
  field: string;
  local: Value[];
  ddb: Value[];
}

/** A PDF and a public response can have equivalent rows without sharing IDs. */
function collect(rows: Map<string, Sides>, side: 'local' | 'ddb', b: MechanicalBuild) {
  const add: Add = (group, field, value, id) => {
    if (value === undefined || value === '') return;
    const key = group + '/' + normName(field);
    const row = rows.get(key) ?? { group, field, local: [], ddb: [] };
    row[side].push({ text: String(value), source: id && ddbRowLabel(id) });
    rows.set(key, row);
  };
  vitals(b, add);
  checks(b, add);
  training(b, add);
  magic(b, add);
  possessions(b, add);
}

/** Opposite changes to two identical stacks can cancel out when compared by name.
 * Match shared source IDs first. Only unlinked rows need the sorted name fallback. */
function separateCopies(row: Sides): Sides[] {
  if (row.local.length <= 1 && row.ddb.length <= 1) return [row];
  const local = new Set(row.local.map(value => value.source));
  const ddb = new Set(row.ddb.map(value => value.source));
  const linked = !local.has(undefined) && !ddb.has(undefined);
  const copies = new Map<string, Sides>();
  for (const side of ['local', 'ddb'] as const) {
    for (const value of row[side]) {
      const source = value.source;
      const identified = source && (linked || (local.has(source) && ddb.has(source)));
      const field = identified ? row.field + ' · ' + source : row.field;
      const copy = copies.get(field) ?? { group: row.group, field, local: [], ddb: [] };
      copy[side].push(value);
      copies.set(field, copy);
    }
  }
  return [...copies.values()];
}

function differences(local: MechanicalBuild, ddb: MechanicalBuild): DdbDifference[] {
  const rows = new Map<string, Sides>();
  collect(rows, 'local', local);
  collect(rows, 'ddb', ddb);
  const changes: DdbDifference[] = [];
  for (const row of [...rows.values()].flatMap(separateCopies)) {
    if (row.group === 'Vitals' && row.field === 'XP' && compareImportedXp(local.xp, ddb.xp) === 'same') continue;
    const left = row.local.map(value => value.text).sort().join('\n');
    const right = row.ddb.map(value => value.text).sort().join('\n');
    if (normName(left) !== normName(right)) {
      changes.push({ group: row.group, field: row.field, local: left || null, ddb: right || null });
    }
  }
  return changes;
}

/** A partial export can still explain a class mismatch, without inventing any missing totals. */
function classDifference(source: DdbSource): DdbDifference {
  const envelope = object(source.input);
  const data = object(envelope.data ?? envelope);
  const local = source.build.classes.map(row => row.name + ' ' + row.level);
  const ddb = records(data.classes).map(row => {
    const name = asString(object(row.definition).name) || 'Unknown class';
    return name + ' ' + (asNumber(row.level) ?? '?');
  });
  return { group: 'Classes', field: 'Class levels', local: local.join(' / ') || null, ddb: ddb.join(' / ') };
}

/** Check identity before projecting any source values. A partial export can still
 * supplement a matching sheet even if it lacks the numbers to build a second one. */
export function auditDdbRefresh(source: DdbSource): DdbAudit {
  const result: DdbAudit = { differences: [], warnings: [] };
  try {
    result.plan = planDdbRefresh(source);
    result.warnings = result.plan.warnings;
  } catch (err) {
    if (!(err instanceof DdbClassMismatch)) throw err;
    result.blocked = 'Class or level differs. Keep the local sheet or review a current PDF to change levels.';
  }
  try {
    const draft = createDdbDraft(source.input, source.requestedId);
    result.differences = differences(source.build, draft.build);
    result.warnings = [...new Set([...result.warnings, ...draft.warnings])];
  } catch (err) {
    if (result.blocked) result.differences.push(classDifference(source));
    result.unavailable = err instanceof Error ? err.message : 'The export is incomplete.';
  }
  return result;
}
