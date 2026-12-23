import type { InventoryLine, MechanicalBuild, StoryProfile } from '../../../types/index';
import { classPickerSpells, preparedCaster } from '../issueActions';
import { normName } from '../srd';
import type { DdbReview } from './refresh';

/** Keys only live for one preview, bound to the exact source sheet. */
export interface DdbChoice {
  group: string;
  key: string;
  title: string;
  detail: string;
  blocked?: string;
  checked: boolean;
}

type Choose = (group: string, key: string, title: string, detail: string, blocked?: string) => boolean;

/** Only these IDs come from Beyond. Other row IDs may be assigned by import order. */
export function ddbRowLabel(id: string): string | undefined {
  const source = /^ddb-(item|spell|counter)-([1-9]\d{0,14})$/.exec(id);
  return source ? source[1] + ' #' + source[2] : undefined;
}

function titles<T extends { id: string }>(rows: T[], label: (row: T) => string) {
  const counts = new Map<string, number>();
  const labels = rows.map(label);
  for (const key of labels.map(normName)) counts.set(key, (counts.get(key) ?? 0) + 1);
  return labels.map((name, i) => {
    if (counts.get(normName(name)) === 1) return name;
    return name + ' · ' + (ddbRowLabel(rows[i].id) ?? 'row ' + (i + 1));
  });
}

function linkAndXp(build: MechanicalBuild, proposal: MechanicalBuild, choose: Choose) {
  const id = proposal.ddbCharacterId;
  if (build.ddbCharacterId !== id) {
    const detail = id ? 'Link ID ' + id + ' for manual refreshes' : 'Remove ID ' + build.ddbCharacterId + ' and keep the sheet';
    if (choose('Character', 'link', 'Public character link', detail)) {
      if (id) build.ddbCharacterId = id;
      else delete build.ddbCharacterId;
    }
  }
  if (proposal.xp !== build.xp && choose('Character', 'xp', 'XP', (build.xp ?? 'Unset') + ' → ' + proposal.xp)) {
    build.xp = proposal.xp;
  }
}

function spells(build: MechanicalBuild, proposal: MechanicalBuild, choose: Choose) {
  const kept = [...build.spells];
  const labels = titles(proposal.spells, spell => spell.name + ' · ' + spell.from);
  proposal.spells.forEach((spell, i) => {
    const prior = build.spells[i];
    if (prior?.state === spell.state) return;
    const detail = prior ? prior.state + ' → ' + spell.state : 'Level ' + spell.level + ' · ' + spell.state;
    if (!choose(prior ? 'Spell changes' : 'New spells', 'spell-' + i, labels[i], detail)) return;
    if (prior) kept[i] = { ...prior, state: spell.state };
    else kept.push(spell);
  });
  build.spells = kept;
}

function preparation(build: MechanicalBuild, plan: DdbReview, choose: Choose) {
  build.issues = build.issues.map((issue, i) => {
    if (issue.kind !== 'prepared' || issue.status === plan.build.issues[i].status) return issue;
    const caster = preparedCaster(build, issue);
    if (!caster) return issue;
    const matches = classPickerSpells(build, caster.className)
      .some((spell) => spell.state === 'prepared' && plan.confirmedSpellIds?.has(spell.id));
    const detail = 'Mark the prepared spell decision as settled';
    const blocked = matches ? undefined : 'Choose a prepared ' + caster.className + ' spell first.';
    const title = 'Confirm ' + caster.className + ' preparation';
    return choose('Spell decisions', 'decision-' + i, title, detail, blocked) ? plan.build.issues[i] : issue;
  });
}

function gearChoice(prior: InventoryLine, item: InventoryLine, i: number, title: string, choose: Choose) {
  let result = prior;
  const stack = title === prior.name ? '' : 'Quantity ' + prior.quantity + ' · ';
  for (const flag of ['equipped', 'attuned'] as const) {
    if (item[flag] === prior[flag]) continue;
    const value = (on: boolean) => on ? flag : 'not ' + flag;
    const detail = stack + value(prior[flag]) + ' → ' + value(item[flag]);
    if (choose('Equipment changes', flag + '-' + i, title, detail)) result = { ...result, [flag]: item[flag] };
  }
  return result;
}

function gear(build: MechanicalBuild, proposal: MechanicalBuild, choose: Choose) {
  const labels = titles(proposal.inventory, item => item.name);
  const items = build.inventory.map((prior, i) => gearChoice(prior, proposal.inventory[i], i, labels[i], choose));
  const additions = proposal.inventory.slice(items.length).filter((item, i) => {
    const detail = ['Quantity ' + item.quantity, item.equipped && 'equipped', item.attuned && 'attuned'];
    return choose('New gear', 'item-' + i, labels[items.length + i], detail.filter(Boolean).join(' · '));
  });
  build.inventory = [...items, ...additions];
}

function storyEdits(before: StoryProfile, proposal: StoryProfile, choose: Choose) {
  let story: StoryProfile | undefined;
  for (const key of ['ideals', 'bonds', 'flaws', 'personality', 'appearance', 'allies', 'backstory'] as const) {
    const value = proposal[key];
    if (!value || before[key]?.trim()) continue;
    const title = key[0].toUpperCase() + key.slice(1);
    if (choose('Story shared with the DM', key, title, value)) {
      story ??= { ...before, sharedWithDm: true };
      story[key] = value;
    }
  }
  return story;
}

function newCounters(build: MechanicalBuild, proposal: MechanicalBuild, choose: Choose) {
  const kept = build.counters ?? [];
  const additions = proposal.counters?.slice(kept.length).filter((pool) => {
    const reset = pool.recharge === 'none' ? 'manual reset' : pool.recharge + ' rest';
    return choose('New counters', 'counter-' + pool.id, pool.name, pool.current + ' of ' + pool.max + ' uses · ' + reset);
  });
  if (additions?.length) build.counters = [...kept, ...additions];
}

/** Rebuild from the local draft on each selection. A declined field can never leak in
 * through the proposed sheet, even if its owner accepted another field on that row. */
export function reviewDdbSelection(
  current: MechanicalBuild, proposal: DdbReview, keys: ReadonlySet<string>, story?: StoryProfile,
) {
  const rows: DdbChoice[] = [];
  const changes: string[] = [];
  const choose: Choose = (group, key, title, detail, blocked) => {
    const checked = !blocked && keys.has(key);
    rows.push({ group, key, title, detail, checked, blocked });
    if (checked) changes.push(title + ' · ' + detail);
    return checked;
  };
  const build = { ...current };
  linkAndXp(build, proposal.build, choose);
  spells(build, proposal.build, choose);
  preparation(build, proposal, choose);
  gear(build, proposal.build, choose);
  newCounters(build, proposal.build, choose);
  const selection: DdbReview = { build, changes, warnings: proposal.warnings };
  if (story && proposal.story) selection.story = storyEdits(story, proposal.story, choose);
  return { rows, selection };
}
