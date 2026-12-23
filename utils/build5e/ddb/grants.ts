import type { MechanicalBuild, TextLine } from '@/types/index';
import { abilityMod, proficiencyBonus, totalLevel } from '../derive';
import { FEATURE_LINK_CATEGORIES, linkRef } from '../import/link';
import { normName } from '../srd';
import { abilityFromDdbId, asNumber, asString, attribution, object, records, stripHtml, type RawObj } from './helpers';
import { hasLevel } from './modifiers';

type Group = TextLine['group'];
type Grant = [Group, RawObj];

function* grants(data: RawObj, total: number): Generator<Grant> {
  for (const cls of records(data.classes)) {
    for (const row of records(cls.classFeatures)) {
      const def = object(row.definition);
      if (hasLevel(def, asNumber(cls.level))) yield ['class', def];
    }
  }
  for (const row of records(object(data.options).class)) yield ['class', object(row.definition)];
  for (const row of records(object(data.race).racialTraits)) {
    const def = object(row.definition);
    if (hasLevel(def, total)) yield ['species', def];
  }
  for (const row of records(data.feats)) yield ['feat', object(row.definition)];
  const bg = object(object(data.background).definition);
  if (bg.featureName && !bg.featureIsFeat) yield ['background', { name: bg.featureName, description: bg.featureDescription }];
}

function feature(group: Group, def: RawObj, index: number) {
  const name = asString(def.name);
  const text = stripHtml(asString(def.snippet) || asString(def.description));
  const { book } = attribution(def, name, 'inventory');
  const ref = linkRef(book, name, FEATURE_LINK_CATEGORIES[group]);
  return {
    id: 'ddb-feature-' + index, group, name, text,
    ...(book ? { book } : {}), ...(ref ? { ref } : {}),
  };
}

function maxUses(limited: RawObj, build: MechanicalBuild) {
  let max = Math.max(asNumber(limited.maxUses) ?? 0, 0);
  const stat = abilityFromDdbId(limited.statModifierUsesId);
  if (stat) {
    const value = abilityMod(build.abilities[stat]);
    max = limited.operator === 2 ? max * value : max + value;
  }
  if (limited.useProficiencyBonus) {
    const pb = proficiencyBonus(totalLevel(build));
    max = limited.proficiencyBonusOperator === 2 ? max * pb : max + pb;
  }
  return max;
}

function poolAction(action: RawObj, build: MechanicalBuild, features: Set<string>) {
  const name = asString(action.name);
  const limited = object(action.limitedUse);
  const max = maxUses(limited, build);
  const key = normName(name);
  if (!name || !Number.isSafeInteger(max) || max <= 0) return;
  // Leave unrelated, fixed-use actions to the existing counter importer.
  if (!features.has(key) && !limited.useProficiencyBonus && !limited.statModifierUsesId) return;
  const recharge: 'short' | 'long' | 'other' = limited.resetType === 1 ? 'short' : limited.resetType === 2 ? 'long' : 'other';
  return { key, max, name, recharge, used: asNumber(limited.numberUsed) };
}

function featurePools(data: RawObj, build: MechanicalBuild, warnings: string[]) {
  const unique = new Set<string>();
  const features = new Set(build.features.map(row => normName(row.name)));
  const actions = ['class', 'race', 'feat'].flatMap(kind => records(object(data.actions)[kind]));
  for (const action of actions) {
    const pool = poolAction(action, build, features);
    if (!pool || unique.has(pool.key)) continue;
    unique.add(pool.key);
    build.resources.push({
      id: 'ddb-use-' + unique.size, name: pool.name, max: pool.max,
      recharge: pool.recharge, note: stripHtml(asString(action.snippet)),
    });
    if (pool.used > 0) warnings.push(pool.name + ' starts at maximum in a new game. Check uses already spent.');
  }
}

/** Show the same actions selected for the sheet. The host treats actions
 * matching feature names as features, so they never grant an extra weapon. */
export function displayedActions(data: RawObj) {
  const actions = Object.values(object(data.actions)).flatMap(records);
  return actions.filter(row => row.displayAsAttack === true && !row.hideInSheet &&
    asString(row.name) && normName(asString(row.name)) !== 'unarmed strike');
}

function actionDetails(data: RawObj, build: MechanicalBuild) {
  const known = new Set(build.features.map(f => normName(f.name)));
  for (const action of displayedActions(data)) {
    const name = asString(action.name);
    const key = normName(name);
    if (known.has(key)) continue;
    const text = stripHtml(asString(action.snippet));
    build.features.push({ id: 'ddb-action-' + build.features.length, group: 'other', name, text });
    known.add(key);
  }
}

/** A level-gated feature grant is distinct from a character's full class progression. */
export function applyGrants(data: RawObj, build: MechanicalBuild, warnings: string[]) {
  for (const [group, def] of grants(data, totalLevel(build))) {
    if (def.hideInSheet || !asString(def.name)) continue;
    build.features.push(feature(group, def, build.features.length + 1));
  }
  featurePools(data, build, warnings);
  actionDetails(data, build);
}
