
import type { BatchAddData, PlayerCharacter, AdventureForBatchAdd, Scene, NPC, Location } from '../../types/index';
import { npcSchema, locationSchema, factionSchema, itemSchema, adventureWithScenesSchema, sceneSchema, sceneLinkInstructions } from './realmWeaver';
import { generateWithSchema, generateChatCompletion } from './core';

// --- Schemas ---

export const playerCharacterSchema = {
    type: 'object',
    properties: {
        playerName: { type: 'string', description: "The player's name, often found at the top right." },
        characterSocial: {
            type: 'object',
            properties: {
                characterName: { type: 'string', description: "The character's name." },
                background: { type: 'string', description: "The character's background (e.g., Soldier, Sage)." },
                species: { type: 'string', description: "The character's species or race (e.g., Dark Elf (Drow))." },
                personality: { type: 'string', description: "The character's personality traits, usually in a dedicated box." },
                appearance: { type: 'string', description: "A summary of the character's appearance. If not explicitly stated, infer from species and other details." },
                backstory: { type: 'string', description: "The character's backstory, often on a separate page." },
                ideals: { type: 'string', description: "The character's ideals." },
                bonds: { type: 'string', description: "The character's bonds." },
                flaws: { type: 'string', description: "The character's flaws." },
            },
            required: ['characterName', 'background', 'species', 'personality', 'appearance', 'backstory', 'ideals', 'bonds', 'flaws'],
        },
        characterStatistics: {
            type: 'object',
            properties: {
                classes: {
                    type: 'object',
                    properties: {
                        charClass: { type: 'string', description: "The character's primary class (e.g., Ranger)." },
                        subclass: { type: 'string', description: "The character's subclass, if specified." },
                        level: { type: 'integer', description: "The character's level for that class." },
                    },
                    required: ['charClass', 'level'],
                },
                attributes: {
                    type: 'object',
                    properties: {
                        strength: { type: 'integer' },
                        dexterity: { type: 'integer' },
                        constitution: { type: 'integer' },
                        intelligence: { type: 'integer' },
                        wisdom: { type: 'integer' },
                        charisma: { type: 'integer' },
                    },
                    required: ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'],
                },
                skills: {
                    type: 'object',
                    properties: {
                        acrobatics: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        animal_handling: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        arcana: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        athletics: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        deception: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        history: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        insight: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        intimidation: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        investigation: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        medicine: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        nature: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        perception: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        performance: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        persuasion: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        religion: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        sleight_of_hand: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        stealth: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                        survival: { type: 'string', enum: ["none", "half", "proficient", "expertise"] },
                    },
                    required: ['acrobatics', 'animal_handling', 'arcana', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation', 'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleight_of_hand', 'stealth', 'survival'],
                },
                actions: { type: 'array', items: { type: 'string' }, description: "List of the names of weapon attacks and other standard actions listed under the 'Actions' section." },
                specialActions: { type: 'array', items: { type: 'string' }, description: "List of the names of features and traits from the 'Features & Traits' page (e.g., 'Favored Enemy', 'Sharpshooter')." },
            },
            required: ['classes', 'attributes', 'skills'],
        },
    },
    required: ['playerName', 'characterSocial', 'characterStatistics'],
};

// Only the wizards have a review step for links between records created together.
// Keep these proposals out of standalone generation and field regeneration.
const linkInstructions = 'For each relationship use the local ID of an existing record or the exact full name of another record in this batch. Omit uncertain links. A mention does not establish membership, presence or ownership. Do not print identifiers in prose.';
const ties = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      targetId: { type: 'string', description: 'The other character.' },
      relationType: { type: 'string', description: 'The relationship, such as ally, rival or sibling.' },
      description: { type: 'string', description: 'The specific reason or history connecting these two people.' },
    },
    required: ['targetId', 'relationType', 'description'],
  },
};
const routes = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      targetLocationId: { type: 'string', description: 'Destination of this route.' },
      description: { type: 'string', description: 'How to get there from this place.' },
    },
    required: ['targetLocationId', 'description'],
  },
};
const parent = { type: 'string', description: 'The location that physically contains this one.' };
const linkedNpc = { ...npcSchema, properties: { ...npcSchema.properties, relationships: ties } };
const linkedPlace = {
  ...locationSchema,
  properties: { ...locationSchema.properties, connections: routes, parentLocationId: parent },
};
const batchNpc = {
  ...linkedNpc,
  properties: {
    ...linkedNpc.properties,
    factionId: { type: 'string', description: 'The faction this NPC actually belongs to.' },
  },
};
const batchPlace = {
  ...linkedPlace,
  properties: {
    ...linkedPlace.properties,
    controllingFactionId: { type: 'string', description: 'Faction in control of this place.' },
  },
};
const batchFaction = {
  ...factionSchema,
  properties: {
    ...factionSchema.properties,
    leaderId: { type: 'string', description: 'NPC leading the faction.' },
    headquartersLocationId: { type: 'string', description: 'The seat of this faction.' },
  },
};
const batchItem = {
  ...itemSchema,
  properties: {
    ...itemSchema.properties,
    holderId: { type: 'string', description: 'Who holds this item or where it is kept.' },
    holderKind: { type: 'string', enum: ['playerCharacter', 'npc', 'location'] },
  },
};

const campaignFillSchema = {
  type: 'object',
  properties: {
    npcs: { type: 'array', description: 'A list of non-player characters related to the prompt. The number of entities should be appropriate for the scope of the prompt.', items: batchNpc },
    locations: { type: 'array', description: 'A list of key locations related to the prompt. The number of entities should be appropriate for the scope of the prompt.', items: batchPlace },
    factions: { type: 'array', description: 'A list of factions related to the prompt. The number of entities should be appropriate for the scope of the prompt.', items: batchFaction },
    adventures: { type: 'array', description: 'A list of short, compelling adventures related to the prompt, each with a few scenes. The number of entities should be appropriate for the scope of the prompt.', items: adventureWithScenesSchema },
    items: { type: 'array', description: 'A list of magic items related to the prompt. The number of entities should be appropriate for the scope of the prompt.', items: batchItem },
  },
};

// The shared scene fields ask for new writing. A document's own scenes and boxed text are kept instead.
const documentSceneSchema = {
  ...sceneSchema,
  properties: {
    ...sceneSchema.properties,
    title: { type: 'string', description: 'The title the document gives this scene or area.' },
    readAloudText: { type: 'string', description: "This scene's boxed or read-aloud text, copied word for word. Empty when the document sets out scenes but gives this one none. For loose notes, a short read-aloud text you write." },
    gmNotes: { type: 'string', description: 'What the document tells the GM about this scene, in its own words: what is here, what may happen, and each clue with how it is found and what it points to.' },
    skillChecks: { ...sceneSchema.properties.skillChecks, description: 'The checks the document calls for in this scene, with its own DCs. Use [] for none.' },
  },
};
const documentSchema = {
  ...campaignFillSchema,
  properties: {
    ...campaignFillSchema.properties,
    adventures: {
      type: 'array',
      description: 'Each adventure the document contains.',
      items: {
        ...adventureWithScenesSchema,
        properties: {
          ...adventureWithScenesSchema.properties,
          scenes: {
            type: 'array',
            description: 'Every scene or numbered area the document sets out, in its order.',
            items: documentSceneSchema,
          },
        },
      },
    },
  },
};

function records<T extends object>(value: T[]): T[] {
  return Array.isArray(value) ? value.filter(row => row && typeof row === 'object' && !Array.isArray(row)) : [];
}

function postProcessResult(result: BatchAddData): BatchAddData {
  return {
    npcs: records(result.npcs).map(npc => ({ ...npc, exampleQuote: npc.exampleQuote ?? '' })),
    locations: records(result.locations),
    factions: records(result.factions),
    items: records(result.items),
    adventures: records(result.adventures).map(adventure => ({
      ...adventure,
      scenes: records(adventure.scenes).map(scene => ({
        ...scene,
        skillChecks: records(scene.skillChecks).map(check => ({ ...check, id: crypto.randomUUID() })),
        npcIds: Array.isArray(scene.npcIds) ? scene.npcIds : [],
        status: scene.status || 'planned',
      })),
    })),
  };
}

// --- Generator Function ---

/** Generates a cohesive batch of interconnected campaign entities from a prompt. */
export const generateCampaignFill = async (prompt: string, options: { npcs: boolean, locations: boolean, factions: boolean, adventures: boolean, items: boolean }, campaignContext?: string, signal?: AbortSignal): Promise<BatchAddData> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const requestedProperties: Record<string, any> = {};
    if (options.npcs) requestedProperties.npcs = campaignFillSchema.properties.npcs;
    if (options.locations) requestedProperties.locations = campaignFillSchema.properties.locations;
    if (options.factions) requestedProperties.factions = campaignFillSchema.properties.factions;
    if (options.adventures) requestedProperties.adventures = campaignFillSchema.properties.adventures;
    if (options.items) requestedProperties.items = campaignFillSchema.properties.items;

    const dynamicSchema = {
        type: 'object',
        properties: requestedProperties,
        required: Object.keys(requestedProperties),
    };

  const instructions = `You are a master world-builder for Dungeons & Dragons. Based on the following high-level prompt, generate a set of interconnected world entities. You should decide on a reasonable number of entities to create based on the prompt's scope. Ensure the entities feel cohesive and related to the central theme of the prompt. For adventures, include 2-3 scenes that form a coherent storyline. ${linkInstructions} ${sceneLinkInstructions}`;
  const result = await generateWithSchema(prompt, dynamicSchema, instructions, {}, 'standard', campaignContext, signal);
    
    return postProcessResult(result);
};


/** Extracts structured campaign entities from a pasted document. */
export const parseDocumentForEntities = async (documentContent: string, campaignContext?: string, signal?: AbortSignal): Promise<BatchAddData> => {
  const instructions = `You are an expert TTRPG assistant. Your task is to parse the following document and extract all recognizable TTRPG entities (NPCs, Locations, Factions, Items, Adventures). Structure the extracted information into a valid JSON object that conforms to the provided schema. Propose only relationships supported by the document. When the document sets out scenes or numbered areas, return every one, in order, under its own title. Copy boxed or read-aloud text word for word, and leave readAloudText empty for a scene that has none. Put each clue, how it is found and what it points to in that scene's gmNotes, in the document's own words. Only when the document is loose notes, shape them into scenes and write short read-aloud text. ${linkInstructions} ${sceneLinkInstructions}`;
    
  const result = await generateWithSchema(documentContent, documentSchema, instructions, {}, 'quality', campaignContext, signal);
    
  return postProcessResult(result);
}

/** Extracts player character fields from a D&D Beyond PDF sheet. */
export const parseCharacterSheetPdf = async (pdfBase64: string, campaignContext?: string, signal?: AbortSignal): Promise<Omit<PlayerCharacter, 'id'>> => {
    const instructions = `You are an expert D&D 5e data entry assistant. Your task is to parse the provided D&D Beyond character sheet PDF and extract all character information into a structured JSON object.
- For ability scores, use the large number, not the small modifier.
- For skills, if a skill's bubble is filled in, it is 'proficient'. If it also has a 'P' it is also 'proficient'. If it has an 'E', it is 'expertise'. Otherwise, it is 'none'.
- Extract class and level from the top of the sheet.
- Extract personality traits, ideals, bonds, and flaws from their respective boxes.
- Summarize the character's backstory from the backstory page.
- For actions, list the names of weapon attacks and other standard actions listed under the 'Actions' section.
- For special actions, list the names of features and traits from the 'Features & Traits' page (e.g., 'Favored Enemy', 'Sharpshooter').`;
    
    const pdfPart = {
        inlineData: {
            mimeType: 'application/pdf',
            data: pdfBase64,
        },
    };

    const textPart = { text: "Parse this character sheet." };

  const response = await generateWithSchema('', playerCharacterSchema, instructions, { contents: { parts: [pdfPart, textPart] } }, 'standard', campaignContext, signal);

  return response as Omit<PlayerCharacter, 'id'>;
};

/** Generates a short collaborative world-building chat reply. */
export const generateChatResponse = async (history: { role: 'user' | 'model', text: string }[], campaignContext?: string, signal?: AbortSignal): Promise<string> => {
  const modelName = 'lite';
  const systemInstruction = 'You are a creative, collaborative world-building assistant for a TTRPG Dungeon Master. Your tone is friendly and inquisitive. Help the user brainstorm ideas for their campaign. Ask clarifying questions and offer creative suggestions to help them flesh out their ideas for NPCs, locations, factions, and story hooks. Keep your responses concise (2-4 sentences).';

  const contents = history.map(h => ({ role: h.role, parts: [{text: h.text}] }));

  return await generateChatCompletion(contents, systemInstruction, modelName, campaignContext, signal);
};

// --- First Campaign Wizard ---

const starterNpcsSchema = {
  type: 'object',
  properties: {
    npcs: {
      type: 'array',
      description: '3 to 5 starter NPCs for the campaign world',
      items: linkedNpc,
    },
  },
  required: ['npcs'],
};

const starterLocationsSchema = {
  type: 'object',
  properties: {
    locations: {
      type: 'array',
      description: '2 to 3 starter locations for the campaign world',
      items: linkedPlace,
    },
  },
  required: ['locations'],
};

/** Generates 3 to 5 grounded starter NPCs for a new world. */
export const generateStarterNpcs = async (worldDescription: string, campaignContext?: string, signal?: AbortSignal): Promise<Array<Omit<NPC, 'id' | 'factionId'>>> => {
  const instructions = `You are a master world-builder for tabletop RPGs. Based on the world description, generate 3 to 5 interesting starter NPCs who feel native to this world. Give each NPC a role in the community, something they want from another person and one ordinary speaking habit that changes with the listener. Make them feel grounded and immediately useful for running the first session. Propose relevant ties among these NPCs. ${linkInstructions}`;
  const result = await generateWithSchema(worldDescription, starterNpcsSchema, instructions, {}, 'standard', campaignContext, signal);
  const npcs = records<Omit<NPC, 'id' | 'factionId'>>(result.npcs).map(n => ({
    ...n,
    exampleQuote: n.exampleQuote ?? '',
    knowsPlayerHistory: [],
    relationships: Array.isArray(n.relationships) ? n.relationships : [],
    history: [],
  }));
  return npcs;
};

/** Generates 2 to 3 starter locations tied to the starter NPCs. */
export const generateStarterLocations = async (worldDescription: string, npcs: Array<Omit<NPC, 'id' | 'factionId'>>, campaignContext?: string, signal?: AbortSignal): Promise<Array<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>>> => {
  const npcList = npcs.map(n => `- ${n.name}: ${n.description}`).join('\n');
  const prompt = `World description:\n${worldDescription}\n\nKey NPCs who inhabit this world:\n${npcList}`;
  const instructions = `You are a master world-builder for tabletop RPGs. Based on the world description and its key NPCs, generate 2 to 3 starter locations. Each location should feel lived-in and relevant to the NPCs. Include at least one safe hub (tavern, inn, town square) and one location with a danger or mystery. Make them immediately usable for the first session. Propose routes between the locations where appropriate. ${linkInstructions}`;
  const result = await generateWithSchema(prompt, starterLocationsSchema, instructions, {}, 'standard', campaignContext, signal);
  const locations = records<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>>(result.locations).map(l => ({
    ...l,
    loot: l.loot || [],
    connections: l.connections || [],
    pointsOfInterest: l.pointsOfInterest || [],
    history: l.history || [],
  }));
  return locations;
};

/** Generates a 3-scene starter adventure linking the starter world records. */
export const generateStarterAdventure = async (worldDescription: string, npcs: Array<Omit<NPC, 'id' | 'factionId'>>, locations: Array<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>>, campaignContext?: string, signal?: AbortSignal): Promise<AdventureForBatchAdd> => {
  // These identities belong to the editable wizard draft, before the first save.
  const identity = (record: { name: string }) => 'id' in record && typeof record.id === 'string'
    ? `${record.name} [id: ${record.id}]` : record.name;
  const npcList = npcs.map(n => `- ${identity(n)}: ${n.motivations}`).join('\n');
  const locList = locations.map(l => `- ${identity(l)}: ${l.description}`).join('\n');
  const prompt = `World description:\n${worldDescription}\n\nNPCs:\n${npcList}\n\nLocations:\n${locList}`;
  const instructions = `You are a master adventure designer for tabletop RPGs. Based on the world, its NPCs, and its locations, generate a complete starter adventure with 3 scenes. The adventure should naturally draw the players into the world, involve at least 2 of the NPCs, and use the key locations. Keep it approachable for level 1 characters. The adventure should have a clear beginning, middle, and end. ${sceneLinkInstructions}`;
  const result = await generateWithSchema(prompt, adventureWithScenesSchema, instructions, {}, 'standard', campaignContext, signal);
  const adventure: AdventureForBatchAdd = {
    title: result.title || 'Starter Adventure',
    hook: result.hook || '',
    theme: result.theme || '',
    level: result.level || 1,
    scenes: records<Scene>(result.scenes).map(s => ({
      ...s,
      skillChecks: records(s.skillChecks).map(sc => ({ ...sc, id: crypto.randomUUID() })),
      npcIds: s.npcIds || [],
      status: s.status || 'planned',
    })),
  };
  return adventure;
};
