import type { InventoryLine } from '../../../types/index';
import { normName } from '../srd';
import { asNumber, asString, attribution, numericId, object, records, reportMissing, type RawObj } from './helpers';

/** A customized name or Dual Wield setting belongs to the inventory instance.
 * DDB exports the corresponding inventory id as a string, even for numeric ids. */
export function characterGear(data: RawObj) {
  const changes = new Map<string, RawObj[]>();
  for (const value of records(data.characterValues)) {
    const id = numericId(value.valueId);
    if (!id || (value.typeId !== 8 && value.typeId !== 18)) continue;
    const list = changes.get(id) ?? [];
    list.push(value);
    changes.set(id, list);
  }
  return [...records(data.inventory), ...records(data.customItems)].map<RawObj>(item => {
    const rows = (changes.get(numericId(item.id) ?? '') ?? []).filter(v =>
      v.valueTypeId == null || item.entityTypeId == null || String(v.valueTypeId) === String(item.entityTypeId));
    const alias = asString(rows.find(v => v.typeId === 8)?.value);
    const dualWield = rows.some(v => v.typeId === 18 && v.value === true);
    return { ...item, alias, dualWield };
  });
}

function itemName(raw: RawObj) {
  return asString(raw.alias) || asString(object(raw.definition).name) || asString(raw.name);
}

/** A fresh sheet can own several identically named stacks with distinct DDB ids. */
export function initialInventory(data: RawObj, warnings: string[]) {
  const found = new Set<string>();
  return characterGear(data).flatMap(raw => {
    const id = numericId(raw.id);
    if (!itemName(raw) || (id && found.has(id))) return [];
    if (id) found.add(id);
    const row = addedItem(raw, id ? 'ddb-item-' + id : '', [], warnings);
    return row ? [row] : [];
  });
}

function ambiguousNames(items: RawObj[]) {
  const names = new Set<string>();
  const ambiguous = new Set<string>();
  for (const raw of items) {
    const key = normName(itemName(raw));
    if (names.has(key)) ambiguous.add(key);
    names.add(key);
  }
  return ambiguous;
}

function inventoryIndex(current: InventoryLine[], incoming: RawObj[]) {
  const byName = new Map<string, number | null>();
  const byId = new Map<string, number>();
  const ambiguous = ambiguousNames(incoming);
  current.forEach((row, i) => {
    const key = normName(row.name);
    byName.set(key, byName.has(key) ? null : i);
    byId.set(row.id, i);
  });
  return (id: string, key: string) => {
    if (id && byId.has(id)) return byId.get(id);
    if (ambiguous.has(key)) return null;
    const index = byName.get(key);
    if (index != null && current[index].id.startsWith('ddb-')) return null;
    return index;
  };
}

function switchChange(changes: string[], name: string, before: boolean, after: boolean, on: string, off: string) {
  if (after !== before) changes.push((after ? on : off) + name);
}

function updateItem(prior: InventoryLine, raw: RawObj, changes: string[], warnings: string[]) {
  const name = itemName(raw);
  if (normName(name) !== normName(prior.name)) {
    warnings.push('Kept ' + prior.name + ' because the same ID now names a different item.');
    return prior;
  }
  if (prior.edited || prior.storyItem || prior.ref?.startsWith('house.')) return prior;
  const equipped = typeof raw.equipped === 'boolean' ? raw.equipped : prior.equipped;
  const attuned = typeof raw.isAttuned === 'boolean' ? raw.isAttuned : prior.attuned;
  switchChange(changes, name, prior.equipped, equipped, 'Equip ', 'Unequip ');
  switchChange(changes, name, prior.attuned, attuned, 'Attune ', 'End attunement to ');
  return { ...prior, equipped, attuned };
}

function addedItem(raw: RawObj, id: string, changes: string[], warnings: string[]): InventoryLine | undefined {
  const name = itemName(raw);
  const def = object(raw.definition);
  const quantity = asNumber(raw.quantity) ?? 1;
  if (!id || quantity <= 0 || !Number.isSafeInteger(quantity)) {
    warnings.push('Check the quantity and ID for ' + name + ' manually.');
    return;
  }
  const weight = asNumber(def.weight) ?? asNumber(raw.weight);
  const row: InventoryLine = {
    id, name, quantity, ...attribution(def, asString(def.name) || name, 'inventory'),
    weight: weight !== undefined && weight >= 0 ? weight * quantity + ' lb.' : '--',
    equipped: raw.equipped === true, attuned: raw.isAttuned === true, storyItem: false,
  };
  changes.push('Add ' + quantity + ' × ' + name + (row.equipped ? ' (equipped)' : '') + (row.attuned ? ' (attuned)' : ''));
  return row;
}

/** Never remove gear, replace a known quantity, or edit a story item on a refresh. */
export function refreshInventory(current: InventoryLine[], data: RawObj, changes: string[], warnings: string[]) {
  const result = [...current];
  const items = characterGear(data);
  const find = inventoryIndex(current, items);
  const found = new Set<string>();
  for (const raw of items) {
    const name = itemName(raw);
    const key = normName(name);
    if (!key) continue;
    const sourceId = numericId(raw.id);
    const id = sourceId ? 'ddb-item-' + sourceId : '';
    const i = find(id, key);
    if (i === null || found.has(id)) {
      warnings.push('Check ' + name + ' manually. Its name or source ID is ambiguous.');
      continue;
    }
    if (id) found.add(id);
    if (i !== undefined) {
      result[i] = updateItem(result[i], raw, changes, warnings);
      continue;
    }
    const row = addedItem(raw, id, changes, warnings);
    if (row) result.push(row);
  }
  reportMissing(current, found, warnings);
  return result;
}
