/** Combat numbers and tactics for a named NPC or creature, drafted from what the GM already wrote about them. */
import type { NPC, StatBlock5e, TacticsBrief } from '../../types/index';
import { readStatBlock, STAT_BLOCK_FORMAT } from '../../utils/statBlock5e/readStatBlock';
import { generateWithSchema } from './core';

/** What the GM wrote about the creature. */
export type StatBlockSubject = Pick<
  NPC,
  'name' | 'description' | 'traits' | 'motivations' | 'secrets' | 'backstory' | 'stats' | 'kind'
>;

const features = (description: string) => ({
  type: 'array',
  description,
  items: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      text: { type: 'string', description: 'The full rules text, with attack bonus, reach or range, damage and save DC where it has them.' },
      recharge: { type: 'string', description: "e.g. '5-6'. Omit when it does not recharge." },
      uses: { type: 'string', description: "e.g. '3/day'. Omit when unlimited." },
    },
    required: ['name', 'text'],
  },
});

const totals = (description: string) => ({
  type: 'object',
  description,
  additionalProperties: { type: 'integer' },
});

const statBlockSchema = {
  type: 'object',
  properties: {
    size: { type: 'string', enum: ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] },
    creatureType: { type: 'string', description: "e.g. 'Humanoid' or 'Undead'." },
    alignment: { type: 'string' },
    cr: { type: 'string', description: "Challenge rating, e.g. '1/4' or '5'." },
    xp: { type: 'integer' },
    proficiencyBonus: { type: 'integer' },
    ac: { type: 'integer' },
    hp: {
      type: 'object',
      properties: { average: { type: 'integer' }, formula: { type: 'string', description: "e.g. '8d8 + 16'." } },
      required: ['average'],
    },
    speed: {
      type: 'object',
      description: 'Feet for each way it moves.',
      properties: {
        walk: { type: 'integer' }, fly: { type: 'integer' }, swim: { type: 'integer' },
        climb: { type: 'integer' }, burrow: { type: 'integer' }, hover: { type: 'boolean' },
      },
    },
    abilities: {
      type: 'object',
      description: 'Ability scores, not modifiers.',
      properties: {
        str: { type: 'integer' }, dex: { type: 'integer' }, con: { type: 'integer' },
        int: { type: 'integer' }, wis: { type: 'integer' }, cha: { type: 'integer' },
      },
      required: ['str', 'dex', 'con', 'int', 'wis', 'cha'],
    },
    saves: totals("Saving throw totals it is proficient in, e.g. { 'dex': 5 }."),
    skills: totals("Skill totals, e.g. { 'Stealth': 7 }."),
    senses: { type: 'string', description: 'Includes passive Perception.' },
    languages: { type: 'string' },
    resistances: { type: 'array', items: { type: 'string' } },
    immunities: { type: 'array', items: { type: 'string' } },
    vulnerabilities: { type: 'array', items: { type: 'string' } },
    conditionImmunities: { type: 'array', items: { type: 'string' } },
    traits: features('Passive traits.'),
    actions: features('What it does with its action.'),
    bonusActions: features('Only if it has any.'),
    reactions: features('Only if it has any.'),
  },
  required: ['size', 'creatureType', 'cr', 'ac', 'hp', 'speed', 'abilities', 'actions'],
};

const STAT_BLOCK_INSTRUCTIONS = `You write D&D 5.5e (2024) stat blocks for a Game Master. Build the numbers from what the GM wrote about this creature. A number, spell, weapon or named stat block in their notes stands as written; fill in the rest to fit it.

Choose a challenge rating the notes support. When they do not say, choose what the creature's place in the world suggests, and use the party's level only to keep a likely fight dangerous but winnable. Hit points, armor class, attack bonus, damage and save DCs should agree with that rating and with the ability scores.

Give it one or two features that show who this particular creature is, and leave out anything it would not use in a fight.`;

const tacticsSchema = {
  type: 'object',
  properties: {
    wants: { type: 'string', description: 'What it is trying to get out of this fight.' },
    opening: { type: 'string', description: 'Its first turn.' },
    targets: { type: 'string', description: 'Who it goes for, and why.' },
    signature: { type: 'string', description: 'The move the table will remember, and when it uses it.' },
    breaksWhen: { type: 'string', description: 'When it flees, bargains or surrenders.' },
    protects: { type: 'string', description: 'Whom or what it will not let come to harm. Omit if nothing.' },
    whenBloodied: { type: 'string', description: 'What changes at half its hit points.' },
    talks: { type: 'string', description: 'What it says or shouts mid-fight. Omit if it does not talk.' },
  },
  required: ['wants', 'opening', 'targets', 'signature', 'breaksWhen'],
};

const TACTICS_INSTRUCTIONS = `You brief a Game Master on how one creature fights, for a glance at the table mid-combat. Use only the actions and traits in its stat block, named as they are there, and let what it wants and fears decide how it uses them. Write one or two short sentences for each field, under 300 characters.`;

const written = (subject: StatBlockSubject): string =>
  ([
    ['Name', subject.name],
    ['Kind', subject.kind === 'creature' ? 'creature' : undefined],
    ['Description', subject.description],
    ['Combat notes', subject.stats],
    ['Traits', subject.traits],
    ['Motivations', subject.motivations],
    ['Secrets', subject.secrets],
    ['Backstory', subject.backstory],
  ] as const)
    .filter(([, value]) => value?.trim())
    .map(([label, value]) => `${label}: ${value}`)
    .join('\n');

/** The model's block in the stored format; throws when it lacks the numbers a fight needs. */
export function readGeneratedStatBlock(raw: unknown, name: string): StatBlock5e {
  const block = readStatBlock({
    ...(raw && typeof raw === 'object' ? raw : {}),
    format: STAT_BLOCK_FORMAT,
    name,
    source: { kind: 'ai_built' },
  });
  if (!block?.ac || !block.hp) throw new Error('The answer had no usable armor class and hit points. Try again.');
  return block;
}

/** The model's brief in the stored form: each text trimmed to the 300 characters a brief keeps. */
export function readGeneratedTactics(raw: unknown): TacticsBrief {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const said = Object.keys(tacticsSchema.properties).flatMap((key) => {
    const value = record[key];
    return typeof value === 'string' && value.trim() ? [[key, Array.from(value.trim()).slice(0, 300).join('')]] : [];
  });
  const brief = Object.fromEntries(said) as Record<string, string>;
  if (tacticsSchema.required.some((key) => !brief[key])) throw new Error('The answer left out part of the brief. Try again.');
  return { ...brief, writtenBy: 'ai' } as TacticsBrief;
}

export const generateNpcStatBlock = async (
  subject: StatBlockSubject,
  campaignContext?: string,
  signal?: AbortSignal,
): Promise<StatBlock5e> => {
  const raw = await generateWithSchema(
    `Write a 5.5e stat block for:\n${written(subject)}`,
    statBlockSchema, STAT_BLOCK_INSTRUCTIONS, {}, 'standard', campaignContext, signal,
  );
  return readGeneratedStatBlock(raw, subject.name);
};

export const generateNpcTactics = async (
  subject: StatBlockSubject,
  block: StatBlock5e,
  campaignContext?: string,
  signal?: AbortSignal,
): Promise<TacticsBrief> => {
  const { tactics: _written, unparsed: _unparsed, source: _source, format: _format, ...sheet } = block;
  const raw = await generateWithSchema(
    `Brief the GM on how this creature fights.\n${written(subject)}\n\nStat block:\n${JSON.stringify(sheet)}`,
    tacticsSchema, TACTICS_INSTRUCTIONS, {}, 'standard', campaignContext, signal,
  );
  return readGeneratedTactics(raw);
};
