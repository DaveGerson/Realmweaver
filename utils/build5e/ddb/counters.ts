import type { CustomCounter, MechanicalBuild } from '../../../types/index';
import { COUNTER_MAX, COUNTER_NAME_MAX, MAX_COUNTERS } from '../editSheet';
import { characterGear } from './inventory';
import { normName } from '../srd';
import { asNumber, asString, numericId, object, records, reportMissing, type RawObj } from './helpers';

function* candidates(data: RawObj) {
  for (const bucket of ['class', 'race', 'feat', 'general', 'item']) {
    yield* records(object(data.actions)[bucket]);
  }
  for (const cls of records(data.classes)) yield* records(cls.classFeatures);
  yield* records(data.classFeatures);
  yield* records(object(data.race).racialTraits);
  yield* records(data.feats);
  yield* records(data.customActions);
  yield* records(data.inventory);
}

const poolKey = (name: string) => normName(name).replace(/\s+(?:charges?|uses?)$/, '');

function existingPools(build: MechanicalBuild, data: RawObj) {
  const pools = new Set([...(build.counters ?? []), ...build.resources].map((row) => poolKey(row.name)));
  // Play tracks a linked item by instance. DDB actions can reference it by
  // either the original name or its display name, even after a second rename.
  const linked = new Set<string>();
  for (const item of build.inventory) {
    if (!item.ref?.startsWith('srd521.magic_item.') && !item.ref?.startsWith('house.')) continue;
    linked.add(item.id);
    pools.add(poolKey(item.name));
  }
  for (const item of characterGear(data)) {
    const id = numericId(item.id);
    if (!id || !linked.has('ddb-item-' + id)) continue;
    for (const label of [item.alias, item.name, object(item.definition).name]) {
      if (asString(label)) pools.add(poolKey(asString(label)));
    }
  }
  return pools;
}

function rechargeFor(resetType: unknown) {
  if (resetType === 1) return 'short';
  return resetType === 2 ? 'long' : 'none';
}

function fixedCounter(id: string, name: string, lu: RawObj): CustomCounter | undefined {
  if (!id || lu.useProficiencyBonus || (asNumber(lu.statModifierUsesId) ?? 0) > 0) return;
  const max = asNumber(lu.maxUses);
  const used = asNumber(lu.numberUsed) ?? 0;
  if (!max || !Number.isSafeInteger(max) || !Number.isSafeInteger(used) || used < 0 || used > max) return;
  return { id, name, max, current: max - used, recharge: rechargeFor(lu.resetType) };
}

function counterForSheet(id: string, name: string, uses: RawObj, count: number): CustomCounter | string {
  if (name.length > COUNTER_NAME_MAX) {
    return 'Skipped ' + name.slice(0, 32) + '… Counter names can have up to ' + COUNTER_NAME_MAX + ' characters.';
  }
  const counter = fixedCounter(id, name, uses);
  if (!counter) return 'Check ' + name + ' manually. No fixed use count was available.';
  if ((counter.max ?? 0) > COUNTER_MAX) return 'Skipped ' + name + '. Counters can hold up to ' + COUNTER_MAX + ' uses.';
  if (count >= MAX_COUNTERS) return 'Skipped ' + name + '. The sheet already has ' + MAX_COUNTERS + ' counters.';
  return counter;
}

function* limitedUses(data: RawObj) {
  for (const raw of candidates(data)) {
    const def = object(raw.definition);
    const lu = object(raw.limitedUse ?? def.limitedUse);
    const name = asString(raw.name) || asString(def.name);
    const key = poolKey(name);
    if (!key || lu.maxUses == null) continue;
    const sourceId = numericId(raw.id ?? def.id);
    const id = sourceId ? 'ddb-counter-' + sourceId : '';
    yield { id, name, key, lu };
  }
}

/** DDB can list the same uses under an action, a class feature and gear.
 * Never refresh an existing pool from numberUsed. Play owns the balance. */
export function addMissingCounters(build: MechanicalBuild, data: RawObj, changes: string[], warnings: string[]) {
  const prior = build.counters ?? [];
  const ids = new Set(prior.map((row) => row.id));
  const pools = existingPools(build, data);
  const additions: CustomCounter[] = [];
  const skipped = new Map<string, string>();
  const found = new Set<string>();
  for (const { id, name, key, lu } of limitedUses(data)) {
    found.add(id);
    if (pools.has(key) || ids.has(id)) continue;
    const counter = counterForSheet(id, name, lu, prior.length + additions.length);
    if (typeof counter === 'string') {
      skipped.set(key, counter);
      continue;
    }
    additions.push(counter);
    const recharge = counter.recharge === 'none' ? 'manual' : counter.recharge + ' rest';
    changes.push('Add counter ' + name + ' (' + counter.current + '/' + counter.max + ', ' + recharge + ')');
    pools.add(key);
    ids.add(id);
  }
  for (const [key, warning] of skipped) {
    if (!pools.has(key)) warnings.push(warning);
  }
  reportMissing(prior, found, warnings);
  if (additions.length) build.counters = [...prior, ...additions];
}
