import type { StatBlock5e, StatFeature } from '../../../types/StatBlock5e';

/** A list of named entries in a stat block, by where it is stored. */
export type FeatureListKey = 'traits' | 'actions' | 'bonusActions' | 'reactions' | 'legendary.actions';

/** A list's entries; none when the block has no such list. */
export const featuresOf = (block: StatBlock5e, key: FeatureListKey): StatFeature[] =>
  (key === 'legendary.actions' ? block.legendary?.actions : block[key]) ?? [];

/** A legendary part that says nothing is no part: an ordinary creature is stored without one. */
export function dropEmptyLegendary(next: StatBlock5e): void {
  const { actions, ...counts } = next.legendary ?? { actions: [] };
  const stated = Object.values(counts).some(value => value !== undefined);
  if (actions.length === 0 && !stated) delete next.legendary;
}

/** Puts a list on the block. An empty one is stored as absent. */
export function setFeatures(next: StatBlock5e, key: FeatureListKey, list: StatFeature[]): void {
  if (key === 'legendary.actions') {
    next.legendary = { ...next.legendary, actions: list };
    dropEmptyLegendary(next);
    return;
  }
  if (list.length > 0) next[key] = list;
  else delete next[key];
}
