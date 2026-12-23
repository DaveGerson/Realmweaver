import type { BatchAddData, SceneType } from '../../types/index';
import {
  generateAdventure, generateCampaignFill, generateFaction, generateItem, generateLocation, generateNpc, parseDocumentForEntities,
} from '../../services/aiService';

/** One record to generate, and the faction or parent place the GM linked it to. */
export type SimpleDetailedPrompt = {
  id: string;
  prompt: string;
  linkId?: string;
};

/** One scene the GM wants in an adventure. */
export type SceneDetailedPrompt = {
  id: string;
  prompt: string;
  type?: SceneType;
};

/** An adventure's concept and the scenes it is built around. */
export type AdventureDetailedPrompt = {
  id: string;
  prompt: string;
  scenes: SceneDetailedPrompt[];
};

/** The Detailed form: one prompt for each record the GM wants. */
export type DetailedPrompts = {
  npcs: SimpleDetailedPrompt[];
  locations: SimpleDetailedPrompt[];
  factions: SimpleDetailedPrompt[];
  adventures: AdventureDetailedPrompt[];
  items: SimpleDetailedPrompt[];
};

/** One line of the brainstorming chat. */
export type ChatMessage = {
  role: 'user' | 'model';
  text: string;
};

/** What the GM asked for, by the wizard's mode. */
export type EvocationRequest =
  | { mode: 'simple'; prompt: string; qualifiers: { theme: string; conflict: string; locations: string } }
  | { mode: 'detailed'; prompts: DetailedPrompts }
  | { mode: 'ingest'; text: string }
  | { mode: 'chat'; history: ChatMessage[] };

interface EvocationScope {
  isMockMode: boolean;
  campaignContext: string | undefined;
  /** Stops the calls of every mode. */
  signal: AbortSignal;
  /** Called as each Detailed prompt settles. */
  onProgress: (completed: number, total: number) => void;
}

/** A batch to review, and what the GM should know about it. */
export interface EvokedBatch {
  data: BatchAddData;
  warning: string | null;
}

/** An NPC as generated: a batch does not carry the retired `knowsPlayerHistory`. */
type EvokedNpc = BatchAddData['npcs'][number] & { knowsPlayerHistory?: unknown };

const EVERY_KIND = { npcs: true, locations: true, factions: true, adventures: true, items: true };

/**
 * Await a batch of independent promises without letting one rejection discard every
 * other successfully-settled value — unlike `Promise.all`, a single failed generation
 * (e.g. one NPC prompt erroring) no longer throws away the rest of the batch.
 * Exported for unit testing; rejections are logged by the caller-supplied `onReject`.
 */
export async function settleFulfilled<T>(
  promises: Promise<T>[],
  onReject: (reason: unknown) => void = (reason) => console.error(reason),
): Promise<{ values: T[]; rejectedCount: number }> {
  const settled = await Promise.allSettled(promises);
  const values: T[] = [];
  let rejectedCount = 0;
  for (const result of settled) {
    if (result.status === 'fulfilled') {
      values.push(result.value);
    } else {
      rejectedCount++;
      onReject(result.reason);
    }
  }
  return { values, rejectedCount };
}

/** An adventure prompt is asked for once it has a concept and at least one written scene. */
export function isReadyAdventure(adventure: AdventureDetailedPrompt): boolean {
  return adventure.prompt.trim() !== '' && adventure.scenes.some((scene) => scene.prompt.trim() !== '');
}

function adventurePrompt({ prompt, scenes }: AdventureDetailedPrompt): string {
  const scenesDescription = scenes
    .filter((scene) => scene.prompt.trim() !== '')
    .map((scene) => `- Scene Prompt: "${scene.prompt}"${scene.type ? ` (Suggested Type: ${scene.type})` : ''}`)
    .join('\n');
  return `Based on the following adventure concept, generate a complete adventure outline.\nAdventure Concept: "${prompt}"\n\nThe adventure's structure must be built around the following user-provided scenes. Generate full, detailed scenes based on these prompts:\n${scenesDescription}`;
}

function failureWarning(failed: number, total: number): string | null {
  if (failed === 0) return null;
  return `${failed} of ${total} prompt${total !== 1 ? 's' : ''} failed to generate. The rest are shown on the right — retry the failed ones individually.`;
}

/** One model call for each prompt; a failed one leaves the rest standing. */
async function evokeDetailed(prompts: DetailedPrompts, scope: EvocationScope): Promise<EvokedBatch> {
  const { isMockMode, campaignContext, signal, onProgress } = scope;
  const adventures = prompts.adventures.filter(isReadyAdventure);
  const total = prompts.npcs.length + prompts.locations.length + prompts.factions.length + prompts.items.length + adventures.length;
  let completed = 0;
  onProgress(completed, total);

  // A failed prompt counts too, so the progress bar never looks stuck. After a Cancel nothing is counted or logged.
  function settle<Prompt, Made>(asked: Prompt[], generate: (prompt: Prompt) => Promise<Made>) {
    const calls = asked.map((prompt) => generate(prompt).finally(() => {
      if (!signal.aborted) onProgress(++completed, total);
    }));
    return settleFulfilled(calls, (reason) => {
      if (!signal.aborted) console.error(reason);
    });
  }

  const [npcs, locations, factions, items, stories] = await Promise.all([
    settle(prompts.npcs, async ({ prompt, linkId }) => {
      const npc: EvokedNpc = { ...await generateNpc(prompt, isMockMode, campaignContext, signal), factionId: linkId };
      delete npc.knowsPlayerHistory;
      return npc;
    }),
    settle(prompts.locations, async ({ prompt, linkId }) => (
      { ...await generateLocation(prompt, isMockMode, campaignContext, signal), parentLocationId: linkId }
    )),
    settle(prompts.factions, ({ prompt }) => generateFaction(prompt, isMockMode, campaignContext, signal)),
    settle(prompts.items, ({ prompt }) => generateItem(prompt, isMockMode, campaignContext, signal)),
    settle(adventures, (adventure) => generateAdventure(adventurePrompt(adventure), isMockMode, campaignContext, signal)),
  ]);
  const failed = [npcs, locations, factions, items, stories].reduce((sum, kind) => sum + kind.rejectedCount, 0);
  return {
    data: { npcs: npcs.values, locations: locations.values, factions: factions.values, items: items.values, adventures: stories.values },
    warning: failureWarning(failed, total),
  };
}

function themePrompt({ prompt, qualifiers }: Extract<EvocationRequest, { mode: 'simple' }>): string {
  let full = `Theme: ${prompt}\n`;
  if (qualifiers.theme) full += `Genre/Specific Themes: ${qualifiers.theme}\n`;
  if (qualifiers.conflict) full += `Central Conflict: ${qualifiers.conflict}\n`;
  if (qualifiers.locations) full += `Key Locations: ${qualifiers.locations}\n`;
  return full;
}

function chatPrompt(history: ChatMessage[]): string {
  const transcript = history.map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.text}`).join('\n\n');
  return `Based on the following conversation transcript, generate a cohesive set of TTRPG world entities. Extract all the NPCs, locations, factions, items, and adventures we discussed.\n\n<Transcript>\n${transcript}\n</Transcript>`;
}

/** Generates the batch the GM asked for. Rejects with a sentence for the GM when there is nothing to work from. */
export async function evokeBatch(request: EvocationRequest, scope: EvocationScope): Promise<EvokedBatch> {
  const { isMockMode, campaignContext, signal } = scope;
  switch (request.mode) {
    case 'detailed':
      return evokeDetailed(request.prompts, scope);
    case 'simple':
      if (!request.prompt.trim()) throw new Error('Please enter a theme for your campaign.');
      return { data: await generateCampaignFill(themePrompt(request), EVERY_KIND, isMockMode, campaignContext, signal), warning: null };
    case 'ingest':
      if (!request.text.trim()) throw new Error('Please provide some text to ingest.');
      return { data: await parseDocumentForEntities(request.text, isMockMode, campaignContext, signal), warning: null };
    case 'chat':
      if (request.history.length === 0) throw new Error('Please have a conversation with the assistant first.');
      return { data: await generateCampaignFill(chatPrompt(request.history), EVERY_KIND, isMockMode, campaignContext, signal), warning: null };
  }
}
