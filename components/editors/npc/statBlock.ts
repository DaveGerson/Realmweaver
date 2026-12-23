/**
 * Reading an NPC's stored 5.5e stat block (`NPC.statBlock`) into the few things a person's page says
 * about a fight. A typed `rw.stat-block-5e/1` block (what the builder stores,
 * `types/StatBlock5e.ts`) reads through the twin reader, `utils/statBlock5e/readStatBlock`; any other
 * stored value is a loose JSON object an import may have written, read forgivingly: a key spelt
 * another way is still found, and anything unreadable is left out. Nothing here computes a rule; the
 * numbers are the stored ones, with an ability's modifier worked out from its score for the reader.
 */
import type { StatBlock5e, StatFeature as TypedFeature, TacticsBrief } from '@/types/StatBlock5e';
import { STAT_BLOCK_FORMAT, readStatBlock as readTypedStatBlock } from '@/utils/statBlock5e/readStatBlock';

export interface StatFeature {
  name: string;
  description: string;
}

export interface StatBlockView {
  /** "Medium humanoid, lawful neutral", or empty. */
  typeLine: string;
  ac: string | null;
  hp: string | null;
  hitDice: string | null;
  cr: string | null;
  speed: string | null;
  /** `save` is the saving throw the block states, when it is not the plain modifier. */
  abilities: Array<{ name: string; score: number; modifier: string; save?: string }>;
  /** Traits, actions, bonus actions and reactions, each with its entries; an empty group is left out. */
  groups: Array<{ label: string; items: StatFeature[] }>;
}

/** What each text of a tactics brief is called on screen, in the order a fight asks for them. */
export const TACTICS_LABELS: Record<Exclude<keyof TacticsBrief, 'writtenBy' | 'cardHash'>, string> = {
  wants: 'Wants',
  opening: 'Opening',
  targets: 'Targets',
  signature: 'Signature',
  actionLoop: 'Usual turn',
  positioning: 'Where it stands',
  protects: 'Protects',
  whenBloodied: 'When bloodied',
  breaksWhen: 'Breaks when',
  moraleStyle: 'Morale',
  talks: 'Talks',
  combatRole: 'Role in a fight',
  personalAgenda: 'Personal agenda',
};

const ABILITIES: ReadonlyArray<{ name: string; keys: readonly string[] }> = [
  { name: 'Strength', keys: ['str', 'STR', 'strength'] },
  { name: 'Dexterity', keys: ['dex', 'DEX', 'dexterity'] },
  { name: 'Constitution', keys: ['con', 'CON', 'constitution'] },
  { name: 'Intelligence', keys: ['int', 'INT', 'intelligence'] },
  { name: 'Wisdom', keys: ['wis', 'WIS', 'wisdom'] },
  { name: 'Charisma', keys: ['cha', 'CHA', 'charisma'] },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readText(record: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const raw = record[key];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
    if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  }
  return null;
}

function readSpeed(raw: unknown): string | null {
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (typeof raw === 'number' && Number.isFinite(raw)) return `${raw} ft.`;
  const record = asRecord(raw);
  if (!record) return null;
  const parts: string[] = [];
  for (const [mode, dist] of Object.entries(record)) {
    if (dist === undefined || dist === null || dist === '') continue;
    const text = typeof dist === 'number' ? `${dist} ft.` : String(dist).trim();
    if (!text) continue;
    parts.push(mode === 'walk' ? text : `${mode} ${text}`);
  }
  return parts.length > 0 ? parts.join(', ') : null;
}

function readFeatures(raw: unknown): StatFeature[] {
  if (!Array.isArray(raw)) return [];
  const items: StatFeature[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      items.push({ name: 'Feature', description: item.trim() });
      continue;
    }
    const rec = asRecord(item);
    if (!rec) continue;
    const name = readText(rec, 'name', 'title') ?? 'Feature';
    const description = readText(rec, 'description', 'desc', 'text', 'summary') ?? '';
    if (name || description) items.push({ name, description });
  }
  return items;
}

const signed = (bonus: number): string => (bonus >= 0 ? `+${bonus}` : `${bonus}`);

/** One ability as the page says it. `saves` are the block's own saving throws, under whatever name it gives each. */
function readAbility({ name, keys }: (typeof ABILITIES)[number], score: number, saves: unknown): StatBlockView['abilities'][number] {
  const modifier = signed(Math.floor((score - 10) / 2));
  const stated = Object.entries(asRecord(saves) ?? {}).find(([key]) => keys.includes(key.trim().toLowerCase()))?.[1];
  const save = Number.parseInt(String(stated), 10);
  return { name, score, modifier, ...(Number.isFinite(save) && signed(save) !== modifier && { save: signed(save) }) };
}

const TYPED_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

function typedSpeed(speed: StatBlock5e['speed']): string | null {
  if (!speed) return null;
  const parts: string[] = [];
  for (const [mode, feet] of Object.entries(speed)) {
    if (typeof feet !== 'number') continue;
    parts.push(mode === 'walk' ? `${feet} ft.` : `${mode} ${feet} ft.`);
  }
  if (parts.length > 0 && speed.hover) parts.push('hover');
  return parts.length > 0 ? parts.join(', ') : null;
}

const typedFeatures = (features: readonly TypedFeature[] | undefined): StatFeature[] =>
  (features ?? []).map((feature) => ({ name: feature.name, description: feature.text }));

/** A typed block (`rw.stat-block-5e/1`, read by the twin reader) as the page says it. */
function fromTyped(block: StatBlock5e): StatBlockView {
  const abilities: StatBlockView['abilities'] = [];
  TYPED_ABILITIES.forEach((key, index) => {
    const score = block.abilities?.[key];
    if (typeof score === 'number') abilities.push(readAbility(ABILITIES[index], score, block.saves));
  });
  const groups = [
    { label: 'Traits', items: typedFeatures(block.traits) },
    { label: 'Actions', items: typedFeatures(block.actions) },
    { label: 'Bonus actions', items: typedFeatures(block.bonusActions) },
    { label: 'Reactions', items: typedFeatures(block.reactions) },
    { label: 'Legendary actions', items: typedFeatures(block.legendary?.actions) },
    { label: 'Lair actions', items: typedFeatures(block.lair?.lairActions) },
  ].filter((group) => group.items.length > 0);
  return {
    typeLine: [[block.size, block.creatureType].filter(Boolean).join(' '), block.alignment].filter(Boolean).join(', '),
    ac: block.ac ? `${block.ac.value}${block.ac.text ? ` (${block.ac.text})` : ''}` : null,
    hp: block.hp ? String(block.hp.average) : null,
    hitDice: block.hp?.formula ?? null,
    cr: block.cr ?? null,
    speed: typedSpeed(block.speed),
    abilities,
    groups,
  };
}

/**
 * The stored block as the page reads it, or null when the record holds none: a typed block through the twin reader,
 * and a stamped block it cannot read (an older shape with no name) or any untyped blob as {@link readStatBlock} reads it.
 */
export function readPageStatBlock(raw: unknown): StatBlockView | null {
  const block = asRecord(raw);
  const typed = block?.format === STAT_BLOCK_FORMAT ? readTypedStatBlock(block) : null;
  return typed ? fromTyped(typed) : readStatBlock(raw);
}

/** A loose stored block as the page reads it, or null when the record holds none. */
export function readStatBlock(raw: unknown): StatBlockView | null {
  const block = asRecord(raw);
  if (!block || Object.keys(block).length === 0) return null;
  const size = readText(block, 'size');
  const creatureType = readText(block, 'creatureType', 'creature_type', 'type');
  const alignment = readText(block, 'alignment');
  const bag = asRecord(block.abilities ?? block.ability_scores ?? block.abilityScores) ?? block;
  const saves = block.saves ?? block.saving_throws ?? block.savingThrows;
  const abilities: StatBlockView['abilities'] = [];
  for (const ability of ABILITIES) {
    for (const key of ability.keys) {
      const value = bag[key];
      const score = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
      if (Number.isFinite(score)) {
        abilities.push(readAbility(ability, Math.round(score), saves));
        break;
      }
    }
  }
  const groups = [
    { label: 'Traits', items: readFeatures(block.traits) },
    { label: 'Actions', items: readFeatures(block.actions) },
    { label: 'Bonus actions', items: readFeatures(block.bonusActions ?? block.bonus_actions) },
    { label: 'Reactions', items: readFeatures(block.reactions) },
  ].filter((group) => group.items.length > 0);
  return {
    typeLine: [[size, creatureType].filter(Boolean).join(' '), alignment].filter(Boolean).join(', '),
    ac: readText(block, 'ac', 'armor_class', 'armorClass'),
    hp: readText(block, 'hp', 'hit_points', 'hitPoints'),
    hitDice: readText(block, 'hitDice', 'hit_dice'),
    cr: readText(block, 'cr', 'challenge_rating', 'challengeRating'),
    speed: readSpeed(block.speed),
    abilities,
    groups,
  };
}

/** The block's numbers as one sentence: "Armour class 17, 58 hit points (9d8 + 18), speed 30 ft., challenge 3." */
export function statSentence(view: StatBlockView): string {
  const parts: string[] = [];
  if (view.ac) parts.push(`armour class ${view.ac}`);
  if (view.hp) parts.push(`${view.hp} hit points${view.hitDice ? ` (${view.hitDice})` : ''}`);
  if (view.speed) parts.push(`speed ${view.speed}`);
  if (view.cr) parts.push(`challenge ${view.cr}`);
  if (parts.length === 0) return '';
  const sentence = parts.join(', ');
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}${sentence.endsWith('.') ? '' : '.'}`;
}
