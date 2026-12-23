
import type { NPC, Location, Faction, Item, ItemMechanics5e, ItemType, Scene, SkillCheck, AdventureForBatchAdd, Article, PointOfInterest } from '../../types/index';
import { generateWithSchema } from './core';
import { readItemMechanics } from '../../utils/mechanicsReaders';

// --- Schemas for consistent JSON output ---
export const npcSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', description: "The NPC's full name, title, or alias." },
    description: { type: 'string', description: "A detailed physical description of the NPC, including their typical attire." },
    traits: { type: 'string', description: "2-3 concrete, grounded behavioral or speech habits a GM can play at the table (directness, sentence pace, what practical detail they notice or topic they dodge, and at most one ordinary physical habit; e.g., 'Answers in clipped ledger-like phrases; checks everyone's boots before meeting their eyes; taps a thumb on the table edge when pressed.'). Never use cartoonish accents or phonetic eye-dialect, theatrical gimmicks, or vague vibe labels ('gruff', 'wry', 'cynical', 'sharp-tongued', 'roguish')." },
    exampleQuote: { type: 'string', description: "A single ordinary, plain spoken line the NPC would say in the middle of a practical job or conversation, using everyday words and natural contractions (e.g., 'Set the crates by the dry wall — the roof leaks over the stairs.'). Never write a motto, proverb, catchphrase, stacked metaphor, or tough-guy boast." },
    backstory: { type: 'string', description: "A concise but compelling backstory for the NPC." },
    motivations: { type: 'string', description: "The NPC's primary goals, desires, and motivations." },
    secrets: { type: 'string', description: "A key secret the NPC is hiding or something important they know." },
    stats: { type: 'string', description: "A brief summary of their combat or social capabilities, suitable for a tabletop RPG. e.g., 'Skilled archer, but clumsy in conversation' or 'Veteran warrior (use Knight stat block)'." },
  },
  required: ['name', 'description', 'traits', 'exampleQuote', 'backstory', 'motivations', 'secrets', 'stats'],
};

export const locationSchema = {
    type: 'object',
    properties: {
        name: { type: 'string', description: "The name of the location." },
        description: { type: 'string', description: "A vivid description of the location, including sights, sounds, and smells." },
        secrets: { type: 'string', description: "Hidden details, history, or secrets about this location. e.g., 'A loose brick on the north wall reveals a hidden compartment.'" },
        // Sly Flourish's "develop fantastic locations" step (Lazy DM step 5) —
        // optional so a model that omits it never breaks the schema; postProcess
        // below normalises whatever comes back (including nothing at all).
        aspects: {
            type: 'array',
      description: '2-3 short, plainspoken SENSORY one-liners (sight, sound, smell, texture) a GM can read aloud or paraphrase on the fly — lighter and punchier than the full description.',
            items: { type: 'string' },
        },
    },
    required: ['name', 'description', 'secrets'],
};

export const factionSchema = {
    type: 'object',
    properties: {
        name: { type: 'string', description: "The name of the faction or organization." },
        description: { type: 'string', description: "A summary of the faction's purpose, public image, and typical members." },
        goals: { type: 'string', description: "The faction's primary short-term and long-term objectives." },
        alignment: { type: 'string', description: "The general moral and ethical alignment of the faction (e.g., Lawful Neutral, Chaotic Good)." },
        resources: { type: 'string', description: "The assets, wealth, and tools at the faction's disposal (e.g., 'Vast gold reserves', 'Network of safehouses', 'Magical artifacts')." },
        influence: { type: 'string', description: "Where the faction holds power and how they exert it (e.g., 'Controls the city watch', 'Respected by the common folk', 'Feared in the underworld')." },
    },
    required: ['name', 'description', 'goals', 'alignment', 'resources', 'influence'],
};

const itemMechanicsSchema = {
    type: 'object',
    properties: {
        format: { type: 'string', enum: ['rw.item-5e/1'] },
        acBonus: { type: 'number', description: "Armor Class bonus granted by this item." },
        attackBonus: { type: 'number', description: "Weapon or melee/ranged attack roll bonus." },
        damageDice: { type: 'string', description: "Extra or base damage dice expression, e.g. '1d6' or '2d6'." },
        damageType: { type: 'string', description: "Damage type for damageDice, e.g. 'fire' or 'radiant'." },
        damageBonus: { type: 'number', description: "Flat bonus added to damage rolls." },
        saveBonus: { type: 'number', description: "Bonus added to saving throws." },
        setsAbility: {
            type: 'object',
            description: "Ability scores replaced/set to a fixed value while worn or attuned.",
            properties: {
                str: { type: 'integer' },
                dex: { type: 'integer' },
                con: { type: 'integer' },
                int: { type: 'integer' },
                wis: { type: 'integer' },
                cha: { type: 'integer' },
            },
        },
        chargesMax: { type: 'integer', description: "Maximum number of charges." },
        recharge: { type: 'string', enum: ['dawn', 'dusk', 'midnight', 'short_rest', 'long_rest', 'day', 'none'], description: "When charges recharge." },
        rechargeAmount: { type: 'string', description: "Dice or count regained per recharge, e.g. '1d6+1' or 'all'." },
        spellDc: { type: 'integer', description: "Fixed spell save DC used by spells or abilities from this item." },
        spellAttack: { type: 'integer', description: "Fixed spell attack bonus used by this item." },
        grantedSpells: {
            type: 'array',
            items: { type: 'string' },
            description: "Canonical 5.5e spell names castable through this item.",
        },
        abilities: {
            type: 'array',
            description: "Special activated or passive item abilities beyond single spells.",
            items: {
                type: 'object',
                properties: {
                    name: { type: 'string' },
                    text: { type: 'string' },
                },
                required: ['name', 'text'],
            },
        },
        actionType: { type: 'string', enum: ['action', 'bonus_action', 'reaction', 'passive', 'special'] },
        summary: { type: 'string', description: "Short one-line summary of the item's key mechanics." },
    },
};

export const itemSchema = {
    type: 'object',
    properties: {
        name: { type: 'string', description: "The name of the item." },
        description: { type: 'string', description: "A detailed description of the item's appearance and history." },
        rarity: { type: 'string', enum: ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'], description: "The rarity of the item." },
        itemType: { type: 'string', enum: ['weapon', 'armor', 'potion', 'scroll', 'wondrous', 'tool', 'other'], description: "The item category." },
        attunement: { type: 'boolean', description: "Whether the item requires attunement." },
        attunementBy: { type: 'string', description: "Attunement restriction if any, e.g. 'by a spellcaster' or 'by a paladin'." },
        weight: { type: 'string', description: "Optional weight string, e.g. '3 lb'." },
        value: { type: 'string', description: "Optional value string, e.g. '1,500 gp'." },
        properties: { type: 'string', description: "The item's mechanical properties, abilities, and rules for use in a TTRPG." },
        hidden: { type: 'string', description: "Optional GM-only secret nature (curse, true identity, latent power); omit if none." },
        mechanics: itemMechanicsSchema,
    },
    required: ['name', 'description', 'rarity', 'properties'],
};

export const skillCheckSchema = {
    type: 'object',
    properties: {
        skill: { type: 'string', description: "The skill being checked, e.g., 'Perception', 'Athletics', 'Deception'." },
        dc: { type: 'integer', description: "The Difficulty Class (DC) of the check." },
        description: { type: 'string', description: "A brief description of what the check is for." },
    },
    required: ['skill', 'dc', 'description'],
};

/** Shared role semantics for scene, adventure, chat and batch generation. */
export const sceneLinkInstructions = 'For each scene, connect the preparation to the campaign. Use the supplied local IDs, or exact full names for records without IDs (including records you create together). Put only NPCs actually present in npcIds and the single place of the action in locationId. Use mentionedEntityIds for relevant offstage people, other places, factions, items and story threads. Leave unknown links empty. Never invent IDs or print them in prose.';

export const sceneSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: "A short, descriptive title for the scene (e.g., 'Graveyard Ambush')." },
    type: { type: 'string', enum: ['combat', 'social', 'exploration', 'puzzle'], description: 'The primary type of challenge or interaction in the scene.' },
    readAloudText: { type: 'string', description: "Concrete, grounded 'box text' to be read aloud to the players to set the scene." },
    gmNotes: { type: 'string', description: "GM-only notes describing the scene's goals, character motivations, potential outcomes, and hidden details." },
    skillChecks: {
      type: 'array',
      description: 'A list of 1-3 specific skill checks players might make in this scene.',
      items: skillCheckSchema,
    },
    npcIds: { type: 'array', items: { type: 'string' }, description: 'IDs of NPCs present in this scene, or exact names if created together. Use [] for none.' },
    locationId: { type: 'string', description: 'ID of the place where this scene happens, or its exact name if created together. Omit if unknown.' },
    mentionedEntityIds: { type: 'array', items: { type: 'string' }, description: 'IDs or exact names of other relevant records referenced by this scene, including offstage people and plot threads. Use [] for none.' },
    rewards: { type: 'string', description: 'A description of any treasure, items, gold, or experience points awarded in this scene.' },
  },
  required: ['title', 'type', 'readAloudText', 'gmNotes', 'skillChecks', 'rewards', 'npcIds', 'mentionedEntityIds'],
};

export const adventureWithScenesSchema = {
    type: 'object',
    properties: {
        title: { type: 'string', description: "A compelling title for the potential adventure." },
        level: { type: 'integer', description: "The suggested starting character level for this adventure." },
        hook: { type: 'string', description: "A one or two-sentence plot hook to draw players in." },
        theme: { type: 'string', description: "A few keywords for the adventure's theme (e.g., 'mystery, horror')." },
        scenes: {
            type: 'array',
            description: "A list of 2-3 brief scenes that form the core of the adventure.",
            items: sceneSchema,
        }
    },
    required: ['title', 'level', 'hook', 'theme', 'scenes']
};

export const articleSchema = {
    type: 'object',
    properties: {
        title: { type: 'string', description: "A compelling title for the lore, history, or cosmology article." },
        category: { type: 'string', enum: ['lore', 'history', 'cosmology'], description: "The category of the article." },
        content: { type: 'string', description: "The detailed content of the article, written in an engaging, encyclopedic style suitable for a TTRPG world guide." },
    },
    required: ['title', 'category', 'content'],
};

export const poiInteractionSchema = {
    type: 'object',
    properties: {
        description: { type: 'string', description: "The condition, trigger, or skill check (e.g., 'DC 15 Arcana check')." },
        outcome: { type: 'string', description: "The result or information revealed if the condition is met." },
    },
    required: ['description', 'outcome'],
};

export const pointOfInterestSchema = {
    type: 'object',
    properties: {
        name: { type: 'string', description: "A short, descriptive name for the point of interest based on the loot." },
        passivePerceptionDC: { type: 'integer', description: "The passive perception DC required to notice this. Default to 10 if not obvious, 15+ if hidden." },
        description: { type: 'string', description: "A 'read-aloud' description for players who notice it, describing how the loot is found." },
        investigationChecks: {
            type: 'array',
            description: "A list of checks or conditions for discovering more details about the loot. Can be empty if it's just a simple item.",
            items: poiInteractionSchema,
        },
        interactions: {
            type: 'array',
            description: "A list of possible player actions and their outcomes (e.g., pulling a lever). Can be empty.",
            items: poiInteractionSchema,
        }
    },
    required: ['name', 'passivePerceptionDC', 'description', 'investigationChecks', 'interactions'],
};

// --- Entity Generation Config ---

// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface EntityGenerationConfig {
  entityType: string;
  entityLabel: string;
  personaVariant: string;
  schema: object;
  fieldInstructions: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  postProcess?: (data: any) => any;
  /**
   * When true, the system instruction preamble uses a custom format rather
   * than the standard "The Prep Architect" persona line. The personaVariant
   * field is used verbatim as the full preamble in that case.
   */
  customPreamble?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function addSkillCheckIds(skillChecks: Omit<SkillCheck, 'id'>[]): any[] {
  return skillChecks.map(sc => ({ ...sc, id: crypto.randomUUID() }));
}

/** Location aspects (Lazy DM step 5) are capped here defensively; the schema
 *  prompt asks for 2-3, but a runaway model must not flood the editor's list. */
const MAX_LOCATION_ASPECTS = 4;

/**
 * Makes a location's `aspects` structurally safe: a missing/malformed value
 * from the model (an absent key, `null`, a non-array, non-string entries)
 * normalises to `undefined` rather than throwing, so every consumer can read
 * `location.aspects ?? []` with no further guard. Entries are trimmed,
 * blanks are dropped, and the result is capped at `MAX_LOCATION_ASPECTS`.
 * Shared by `locationConfig.postProcess` (full location generation) and
 * `generateLocationAspects` (retrofitting an existing location).
 */
function normalizeAspects(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter((a): a is string => typeof a === 'string')
    .map(a => a.trim())
    .filter(Boolean)
    .slice(0, MAX_LOCATION_ASPECTS);
  return cleaned.length > 0 ? cleaned : undefined;
}

const npcConfig: EntityGenerationConfig = {
  entityType: 'npc',
  entityLabel: 'NPC dossier',
  personaVariant: 'assistant',
  schema: npcSchema,
  fieldInstructions: `- **name:** The NPC's full name, title, or alias.
- **description:** A brief, concrete physical description. Focus on details that are immediately noticeable.
- **traits:** 2-3 concrete, grounded behavioral or speech habits a GM can play (directness, sentence pace, what they notice or dodge, and at most one ordinary physical habit). Never use cartoonish accents or phonetic eye-dialect, theatrical gimmicks, or vague vibe labels ("gruff", "wry", "cynical", "sharp-tongued", "roguish").
- **exampleQuote:** A single ordinary, plain spoken line the NPC would say in the middle of a practical job or conversation (everyday words, natural contractions — never a motto, proverb, catchphrase, stacked metaphor, or tough-guy boast).
- **backstory:** A concise summary of their history and their role in the story.
- **motivations:** What does this character want, and what are they actively doing to achieve it?
- **secrets:** What the NPC hides or knows; the party may learn it in play.
- **stats:** A TTRPG-agnostic suggestion for their capabilities (e.g., "Use 'Guard' stats, but add a poison dagger attack.").`,
  postProcess: (data) => ({ ...data, knowsPlayerHistory: [], relationships: [], history: [] }),
};

const locationConfig: EntityGenerationConfig = {
  entityType: 'location',
  entityLabel: 'location',
  personaVariant: 'assistant',
  schema: locationSchema,
  fieldInstructions: `- **name:** The name of the location.
- **description:** A "read-aloud" description focusing on concrete sensory details (sight, sound, smell) to set the scene for players. Keep it plainspoken and concise.
- **secrets:** Hidden details, lore or clues the party may come across in play.
- **aspects:** 2-3 short, plainspoken sensory one-liners (sight, sound, smell, texture) a GM can read aloud or paraphrase without consulting the full description — lighter and punchier, distinct from it rather than a restatement.`,
  // A missing/malformed `aspects` from the model must never crash the
  // generation flow — normalizeAspects tolerates absence, returning
  // `undefined` rather than throwing (Lazy DM step 5).
  postProcess: (data) => {
    data.aspects = normalizeAspects(data.aspects);
    return data;
  },
};

const factionConfig: EntityGenerationConfig = {
  entityType: 'faction',
  entityLabel: 'faction',
  personaVariant: 'assistant',
  schema: factionSchema,
  fieldInstructions: `- **name:** The name of the faction or organization.
- **description:** A summary of the faction's purpose, public image, and a typical members.
- **goals:** The faction's primary objectives. Make these actionable and clear, providing potential plot hooks for the GM.
- **alignment:** The general moral alignment (e.g. Neutral Good, Lawful Evil).
- **resources:** What resources they command (wealth, magic, information, soldiers).
- **influence:** Where and how they exert power.`,
};

const cleanOptionalField = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const itemConfig: EntityGenerationConfig = {
  entityType: 'item',
  entityLabel: 'magic item',
  personaVariant: 'assistant',
  schema: itemSchema,
  fieldInstructions: `- **name:** The name of the item.
- **description:** A concrete description of the item's appearance and history, suitable for reading to players.
- **rarity:** The item's rarity level.
- **itemType:** The category (weapon, armor, potion, scroll, wondrous, tool, or other).
- **attunement / attunementBy:** Set attunement true when attunement is required, and specify attunementBy when restricted (e.g. 'by a spellcaster').
- **properties:** Mechanically precise details of the item's abilities, attunement requirements, and usage rules. Ensure clarity for game mechanics.
- **hidden:** Optional GM-only secret nature (curse, true identity, or latent danger) omitted if the item has no hidden twist.
- **mechanics:** Structured 5.5e mechanics (\`rw.item-5e/1\`) matching \`properties\`: chargesMax, recharge, rechargeAmount, bonuses, setsAbility, spellDc, spellAttack, grantedSpells, abilities, actionType, and a short summary.`,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  postProcess: (data: any) => {
    const attunementBy = cleanOptionalField(data.attunementBy);
    const attunement = Boolean(data.attunement || attunementBy);
    const mechanics = readItemMechanics(data.mechanics);
    return {
      ...data,
      attunement,
      ...(attunement && attunementBy ? { attunementBy } : { attunementBy: undefined }),
      weight: cleanOptionalField(data.weight),
      value: cleanOptionalField(data.value),
      hidden: cleanOptionalField(data.hidden),
      mechanics,
    };
  },
};

const sceneConfig: EntityGenerationConfig = {
  entityType: 'scene',
  entityLabel: 'scene',
  personaVariant: 'assistant',
  schema: sceneSchema,
  fieldInstructions: `- **title:** A clear, descriptive title for the scene.
- **type:** The primary type of encounter.
- **readAloudText:** Grounded, plainspoken text to be read aloud to players to set the scene.
- **gmNotes:** A comprehensive overview for the GM. This MUST include the scene's primary goal, setup details, potential complications, and information on any monsters or antagonists present (including their tactics).
- **skillChecks:** Explicitly defined skill checks with a skill, a DC, and a clear description of what success and failure mean.
- **rewards:** Any treasure, items, information, or other rewards players might gain.
- ${sceneLinkInstructions}`,
  postProcess: (data) => {
    data.skillChecks = Array.isArray(data.skillChecks) ? addSkillCheckIds(data.skillChecks) : [];
    data.npcIds = Array.isArray(data.npcIds) ? data.npcIds : [];
    data.status = 'planned';
    return data;
  },
};

const adventureConfig: EntityGenerationConfig = {
  entityType: 'adventure',
  entityLabel: 'complete adventure outline with 2-3 fully detailed scenes',
  personaVariant: 'adventure designer',
  schema: adventureWithScenesSchema,
  fieldInstructions: `- **title:** A compelling title for the adventure.
- **level:** The suggested character level.
- **hook:** A "read-aloud" plot hook to engage the players immediately.
- **theme:** Keywords describing the adventure's mood and genre.
- **scenes:** Generate 2-3 interconnected scenes. Each scene must be fully fleshed out as per the scene generation guidelines: include high-quality read-aloud text, comprehensive GM notes (goals, setup, antagonists), clear skill checks, and defined rewards.
- ${sceneLinkInstructions}`,
  postProcess: (data) => {
    if (data.scenes && Array.isArray(data.scenes)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data.scenes.forEach((scene: any) => {
        if (scene.skillChecks && Array.isArray(scene.skillChecks)) {
          scene.skillChecks = addSkillCheckIds(scene.skillChecks);
        } else {
          scene.skillChecks = [];
        }
        scene.npcIds = scene.npcIds ?? [];
        scene.status = scene.status ?? 'planned';
      });
    } else {
      data.scenes = [];
    }
    return data;
  },
};

const articleConfig: EntityGenerationConfig = {
  entityType: 'article',
  entityLabel: 'lore article',
  personaVariant: 'loremaster',
  schema: articleSchema,
  fieldInstructions: `- **title:** A clear title for the lore entry.
- **category:** The appropriate category for the article.
- **content:** Write the article in an engaging, encyclopedic style. This is background information for the GM to understand the world's history, key events, or cosmology. Structure it for clarity and easy reference during a game.`,
};

const poiConfig: EntityGenerationConfig = {
  entityType: 'pointOfInterest',
  entityLabel: 'Point of Interest',
  // For POI the persona line is different — customPreamble carries the full
  // opening sentence so generateEntity skips the standard Prep Architect line.
  personaVariant: 'a TTRPG designer creating an interactive element. Based on the following loot description, create a Point of Interest object describing how players discover it.',
  customPreamble: true,
  schema: pointOfInterestSchema,
  fieldInstructions: `- **name:** Create a compelling name for the Point of Interest, inspired by the loot (e.g., "The Sunken Chest", "The Skeleton's Grasp").
- **passivePerceptionDC:** Set a DC to notice the item. 10 for easily visible, 13-15 for partially obscured, 16+ for well-hidden.
- **description:** Write a read-aloud description of the scene where the loot is found.
- **investigationChecks:** If there are details to learn by examining the loot (e.g., a maker's mark, a hidden compartment), create one or two checks. If the item is straightforward, return an empty array.
- **interactions:** Only add interactions if the item itself implies an action (e.g., it has a button or lever). Otherwise, return an empty array.`,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  postProcess: (data: any) => {
    if (data.investigationChecks && Array.isArray(data.investigationChecks)) {
      data.investigationChecks = data.investigationChecks.map((sc: Omit<SkillCheck, 'id'>) => ({
        ...sc,
        id: crypto.randomUUID(),
      }));
    }
    if (data.interactions && Array.isArray(data.interactions)) {
      data.interactions = data.interactions.map((sc: Omit<SkillCheck, 'id'>) => ({
        ...sc,
        id: crypto.randomUUID(),
      }));
    }
    return data;
  },
};

// --- Unified generator ---

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function generateEntity(config: EntityGenerationConfig, prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<any> {
  const instructions = config.customPreamble
    ? `You are ${config.personaVariant}\n\n${config.fieldInstructions}`
    : `You are The Prep Architect, an expert TTRPG ${config.personaVariant}. Your task is to generate a detailed, ready-to-run ${config.entityLabel} based on the user's prompt, conforming to the specified JSON schema.\n\n${config.fieldInstructions}`;
  const data = await generateWithSchema(prompt, config.schema, instructions, {}, 'standard', campaignContext, signal);
  return config.postProcess ? config.postProcess(data) : data;
}

// --- Generator Functions (public API) ---
// Each accepts an optional trailing AbortSignal for cancellation.

export const generateNpc = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<NPC, 'id' | 'factionId'>> =>
  generateEntity(npcConfig, prompt, campaignContext, signal);

export const generateLocation = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>> =>
  generateEntity(locationConfig, prompt, campaignContext, signal);

export const generateFaction = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Faction, 'id' | 'leaderId' | 'memberIds'>> =>
  generateEntity(factionConfig, prompt, campaignContext, signal);

export const generateItem = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Item, 'id'>> =>
  generateEntity(itemConfig, prompt, campaignContext, signal);

export const generateScene = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Scene, 'id'>> =>
  generateEntity(sceneConfig, prompt, campaignContext, signal);

export const generateAdventure = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<AdventureForBatchAdd> =>
  generateEntity(adventureConfig, prompt, campaignContext, signal) as Promise<AdventureForBatchAdd>;

export const generateArticle = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Article, 'id' | 'parentArticleId' | 'subArticleIds'>> =>
  generateEntity(articleConfig, prompt, campaignContext, signal);

export const generatePoiFromLoot = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<PointOfInterest, 'id'>> =>
  generateEntity(poiConfig, prompt, campaignContext, signal);

// --- Lazy DM step 5: "develop fantastic locations" -------------------------

const locationAspectsSchema = {
  type: 'object',
  properties: {
    aspects: {
      type: 'array',
      description: '2-3 short, plainspoken SENSORY one-liners (sight, sound, smell, texture) for this location, ready to read aloud or paraphrase at the table without consulting a full paragraph.',
      items: { type: 'string' },
    },
  },
  required: ['aspects'],
};

const LOCATION_ASPECTS_INSTRUCTIONS = `You are The Prep Architect, an expert TTRPG worldbuilder helping a GM sketch a location fast. Given the location's name and description below, propose 2-3 short, plainspoken SENSORY one-liners (sight, sound, smell, texture) the GM can read aloud or paraphrase at the table — lighter and punchier than a full paragraph. Each aspect should be distinct from the others and from the description already given, not a restatement of it.

- **aspects:** 2-3 short sensory one-liners, ready to read aloud or paraphrase.`;

/**
 * Retrofits `aspects` onto a location that predates the field (or whose
 * generated aspects were discarded) — a small standalone `generateWithSchema`
 * call, not a full re-run of `generateLocation`. Zero-typed-prompt by
 * construction: the "prompt" is built entirely from the location's own
 * name/description, mirroring `generateSecretBatch`'s fixed-instructions
 * convention — the GM never sees or edits a text box. Never throws on
 * malformed model output: the result is always an array, possibly empty.
 */
export const generateLocationAspects = async (
  location: { id?: string; name: string; description: string },
  campaignContext?: string,
  signal?: AbortSignal,
): Promise<string[]> => {
  const prompt = `Location Name: ${location.name}\nDescription: ${location.description || 'Not specified'}`;
  const data = await generateWithSchema(prompt, locationAspectsSchema, LOCATION_ASPECTS_INSTRUCTIONS, {}, 'standard', campaignContext, signal);
  return normalizeAspects((data as { aspects?: unknown })?.aspects) ?? [];
};

// --- R2: "Generate ten, keep what you like" (Secrets Tracker) ---------------

/**
 * One proposed secret/clue, before the GM keeps it. Deliberately NOT a
 * `types/` shape: nothing here is persisted until `campaignService.createSecret`
 * mints the id and `createdAt`. Re-exported as a type by `services/aiService.ts`
 * so components never import this module directly.
 */
export interface SecretDraft {
  title: string;
  content: string;
  category: 'secret' | 'clue' | 'revelation' | 'rumor';
  notes?: string;
}

const SECRET_DRAFT_CATEGORIES: SecretDraft['category'][] = ['secret', 'clue', 'revelation', 'rumor'];

/** A runaway model must not flood the preview panel. */
const MAX_SECRET_DRAFTS = 12;

const secretDraftSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short, concrete label for this entry.' },
    content: { type: 'string', description: 'The fact, clue, answer or rumour itself — what a GM would write down and use at the table.' },
    category: {
      type: 'string',
      enum: SECRET_DRAFT_CATEGORIES,
      description: "One of 'secret' (a prepared fact), 'clue' (points toward an answer), 'revelation' (the answer a mystery builds to), or 'rumor' (something the party might overhear, true or not).",
    },
    notes: { type: 'string', description: "Optional GM notes on how or where this might come up in play. Omit if there's nothing to add." },
  },
  required: ['title', 'content', 'category'],
};

const secretBatchSchema = {
  type: 'object',
  properties: {
    secrets: {
      type: 'array',
      description: 'About ten distinct facts, clues, answers and rumours the party might come across in play.',
      items: secretDraftSchema,
    },
  },
  required: ['secrets'],
};

const SECRET_BATCH_INSTRUCTIONS = `You are The Prep Architect, an expert TTRPG worldbuilder helping a GM over-prepare cheaply for tonight's table. Propose about ten (10) prepared facts, clues toward an answer, the answers themselves, and rumours the party might come across in play — a mix of plain facts, clues that point toward a bigger answer, full answers, and rumours the party might overhear. Each entry should be distinct, plausible, and ready to drop into play without further editing. The GM will keep the ones they like and discard the rest, so favor variety and specificity over polish.

- **title:** A short, concrete label for this entry.
- **content:** The fact, clue, answer or rumour itself.
- **category:** One of secret, clue, revelation, or rumor.
- **notes:** Optional GM notes on how or where this might come up in play.`;

/**
 * Model output is made structurally safe HERE, not downstream: accepts a
 * `{ secrets: [...] }` envelope or a bare array, drops any entry missing a
 * non-blank `title`/`content`, falls back an unrecognised `category` to
 * `'secret'`, omits a blank `notes` rather than storing `''`, and caps the
 * result at `MAX_SECRET_DRAFTS`. Always returns an array — never throws on
 * malformed model output (a rejected provider call is a different matter and
 * is left to propagate).
 */
function normalizeSecretDrafts(raw: unknown): SecretDraft[] {
  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as { secrets?: unknown }).secrets)) {
    list = (raw as { secrets: unknown[] }).secrets;
  } else {
    return [];
  }

  const drafts: SecretDraft[] = [];
  for (const entry of list) {
    if (drafts.length >= MAX_SECRET_DRAFTS) break;
    if (!entry || typeof entry !== 'object') continue;

    const entryObj = entry as Record<string, unknown>;
    const title = typeof entryObj.title === 'string' ? entryObj.title.trim() : '';
    const content = typeof entryObj.content === 'string' ? entryObj.content.trim() : '';
    if (!title || !content) continue;

    const category = SECRET_DRAFT_CATEGORIES.includes(entryObj.category as SecretDraft['category'])
      ? (entryObj.category as SecretDraft['category'])
      : 'secret';

    const draft: SecretDraft = { title, content, category };
    const notes = typeof entryObj.notes === 'string' ? entryObj.notes.trim() : '';
    if (notes) draft.notes = notes;

    drafts.push(draft);
  }
  return drafts;
}

/**
 * R2 — proposes roughly ten secrets/clues from campaign context in a SINGLE
 * model call. Never throws on malformed model output: the result is always an
 * array (possibly empty). A provider-level rejection (network, timeout, bad
 * JSON after retries) propagates rather than being swallowed into `[]`.
 */
export const generateSecretBatch = async (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<SecretDraft[]> => {
  const raw = await generateWithSchema(prompt, secretBatchSchema, SECRET_BATCH_INSTRUCTIONS, {}, 'standard', campaignContext, signal);
  return normalizeSecretDrafts(raw);
};

// --- Custom magic items — Fill mechanics from rules text ---------

export interface FillItemMechanicsInput {
  id?: string;
  name?: string;
  itemType?: ItemType;
  rarity?: Item['rarity'];
  properties: string;
}

export interface FillItemMechanicsResult {
  attunement?: boolean;
  attunementBy?: string;
  mechanics?: ItemMechanics5e;
}

const fillItemMechanicsSchema = {
  type: 'object',
  properties: {
    attunement: { type: 'boolean', description: 'True when the rules text says attunement is required.' },
    attunementBy: { type: 'string', description: "Attunement restriction phrase if stated, e.g. 'by a spellcaster'." },
    mechanics: itemMechanicsSchema,
  },
};

const FILL_ITEM_MECHANICS_INSTRUCTIONS = `You are The Prep Architect, extracting structured D&D 5.5e item mechanics from a GM's free-text rules description. Read the item details carefully and populate only fields explicitly supported by the rules text — never invent unstated bonuses, charges, or spells.

- **attunement / attunementBy:** Whether attunement is required and who can attune (e.g. 'by a spellcaster').
- **mechanics:** Structured \`rw.item-5e/1\` fields: \`acBonus\`, \`attackBonus\`, \`damageDice\`, \`damageType\`, \`damageBonus\`, \`saveBonus\`, \`setsAbility\`, \`chargesMax\`, \`recharge\`, \`rechargeAmount\`, \`spellDc\`, \`spellAttack\`, \`grantedSpells\`, \`abilities\`, \`actionType\`, and a short one-line \`summary\`.`;

function buildFillItemMechanicsPrompt(item: FillItemMechanicsInput): string {
  return [
    item.name ? `Item Name: ${item.name}` : '',
    item.rarity ? `Rarity: ${item.rarity}` : '',
    item.itemType ? `Type: ${item.itemType}` : '',
    `Rules Text:\n${item.properties}`,
  ].filter(Boolean).join('\n');
}

function normalizeFilledItemMechanics(raw: unknown): FillItemMechanicsResult {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const attunementBy = cleanOptionalField(record.attunementBy);
  const attunement =
    typeof record.attunement === 'boolean' ? record.attunement : attunementBy ? true : undefined;
  const mechanics = readItemMechanics(record.mechanics);
  const result: FillItemMechanicsResult = {};
  if (attunement !== undefined) result.attunement = attunement;
  if (attunementBy !== undefined) result.attunementBy = attunementBy;
  if (mechanics !== undefined) result.mechanics = mechanics;
  return result;
}

export const fillItemMechanicsFromRulesText = async (
  item: FillItemMechanicsInput,
  campaignContext?: string,
  signal?: AbortSignal,
): Promise<FillItemMechanicsResult> => {
  const raw = await generateWithSchema(
    buildFillItemMechanicsPrompt(item),
    fillItemMechanicsSchema,
    FILL_ITEM_MECHANICS_INSTRUCTIONS,
    {},
    'lite',
    campaignContext,
    signal,
  );
  return normalizeFilledItemMechanics(raw);
};
