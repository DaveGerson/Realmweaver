
import type { Campaign, RollableTable } from '../../types/index';
import type { DormantPiece } from '../../utils/dormantMaterial';
import { generateText, generateWithSchema } from './core';
import { openEndLines } from '../../utils/sessionFacts';
import { getPlayedSessionsInOrder, getLastRecappedSession } from '../../utils/storyDerivations';

// --- Schemas ---

const rollableTableSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: "A descriptive title for the table." },
    dieType: { type: 'string', description: "The type of die to roll, e.g., 'd6', 'd10', 'd20'." },
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          range: { type: 'string', description: "The roll or range for this result, e.g., '1', '2-3'." },
          result: { type: 'string', description: "The outcome for this roll." },
        },
        required: ['range', 'result'],
      },
    },
  },
  required: ['title', 'dieType', 'entries'],
};

export const sessionAnalysisSchema = {
  type: 'object',
  properties: {
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          content: { type: 'string', description: "A concise, single-sentence summary of a specific event or beat found in the notes." },
          relatedEntityNames: {
              type: 'array',
              items: { type: 'string' },
              description: "Names of known entities (NPCs, Locations, Factions) mentioned or involved in this event."
          }
        },
        required: ['content', 'relatedEntityNames']
      }
    }
  },
  required: ['entries']
};

export const sessionRecapSchema = {
  type: 'object',
  properties: {
    recap: { type: 'string', description: 'The session recap, written as the instructions ask.' },
    looseEnds: {
      type: 'array',
      items: { type: 'string' },
      description: "A list of unresolved plot threads, unanswered questions, or dangling hooks from this session that the DM should follow up on."
    },
    playerFacingRecap: { type: 'string', description: "A shorter version of the recap to share with players between sessions. Leaves out anything the party has not yet discovered." },
  },
  required: ['recap', 'looseEnds', 'playerFacingRecap'],
};

export interface SessionRecapResult {
  recap: string;
  looseEnds: string[];
  playerFacingRecap: string;
}

// --- Freeform Text Config ---

interface FreeformTextConfig {
  id: string;
  persona: string;
  taskDescription: string;
  outputConstraints: string;
  userPromptTemplate: string;  // Use {{prompt}} as placeholder
  defaultTier: string;
}

/** Shared by the Narrator tool, the cold open and both strong starts: players hear these word for word. */
export const READ_ALOUD_RULE =
  'The players hear this word for word. Describe what their characters can notice and what everyone else does. What the player characters feel, think, say, choose and do belongs to their players: include it only where the request or the record of play gives it.';

const narrationConfig: FreeformTextConfig = {
  id: 'narration',
  persona: 'a master tabletop Dungeon Master skilled in reactive worldbuilding, vivid NPC characterization, and dramatic stakes',
  taskDescription: 'Your task is to generate grounded, concrete sensory narrative descriptions for a tabletop RPG. Do not break character.',
  outputConstraints: 'Based on the context and the following request, provide a short narrative description (2-4 sentences) that the DM can read aloud to the players. Follow the writing style in the campaign context. If it gives none, be plainspoken. ' + READ_ALOUD_RULE,
  userPromptTemplate: 'Request: "{{prompt}}"',
  defaultTier: 'standard',
};

const improvisationConfig: FreeformTextConfig = {
  id: 'improvisation',
  persona: 'a master Dungeon Master, an expert at improvisation',
  taskDescription: 'Your task is to help a fellow DM handle an unexpected player action in a tabletop RPG. Provide 2-3 immediate, actionable consequences and a potential long-term consequence. Present your response in a clear, easy-to-scan format (e.g., using bullet points or bold headings). Do not break character.',
  outputConstraints: '',
  userPromptTemplate: 'The players did something unexpected. Here is the situation:\n"{{prompt}}"\n\nWhat happens next?',
  defaultTier: 'standard',
};

const enhancedTextConfig: FreeformTextConfig = {
  id: 'enhanced-text',
  persona: 'a creative assistant for a Dungeon Master',
  taskDescription: 'Based on the provided context, write a concrete, plainspoken piece of text for the requested field. Keep it to 2-4 sentences unless the request asks for another length or format.',
  outputConstraints: '',
  userPromptTemplate: 'Request: "{{prompt}}"',
  defaultTier: 'lite',
};

// --- Freeform Text Helper ---

function buildFreeformInstructions(config: FreeformTextConfig): string {
  return [
    `You are ${config.persona}.`,
    config.taskDescription,
    config.outputConstraints,
  ].filter(Boolean).join('\n\n');
}

function buildFreeformPrompt(config: FreeformTextConfig, prompt: string): string {
  return config.userPromptTemplate.replace('{{prompt}}', () => prompt);
}

// --- Generator Functions ---

/** Generates a short read-aloud narration block. */
export const generateNarration = (prompt: string, campaignContext?: string, useLiteModel: boolean = false, signal?: AbortSignal): Promise<string> => {
  const tier = useLiteModel ? 'lite' : narrationConfig.defaultTier;
  return generateText(
    buildFreeformPrompt(narrationConfig, prompt),
    tier,
    campaignContext,
    signal,
    buildFreeformInstructions(narrationConfig),
  );
};

/** Suggests immediate and long-term consequences for an unexpected player action. */
export const generateImprovisation = (prompt: string, campaignContext?: string, useLiteModel: boolean = false, signal?: AbortSignal): Promise<string> => {
  const tier = useLiteModel ? 'lite' : improvisationConfig.defaultTier;
  return generateText(
    buildFreeformPrompt(improvisationConfig, prompt),
    tier,
    campaignContext,
    signal,
    buildFreeformInstructions(improvisationConfig),
  );
};

/** Generates a custom contiguous rollable table. */
export const generateRollableTable = (prompt: string, campaignContext?: string, useLiteModel: boolean = false, signal?: AbortSignal): Promise<RollableTable> => {
  const modelName = useLiteModel ? 'lite' : 'standard';
  const instructions = `You are a creative Dungeon Master. Based on the campaign context and the user's prompt, generate a custom rollable table for a tabletop RPG. The table should be thematic and provide interesting, varied outcomes. The roll ranges should be contiguous and cover the full range of a standard die (like d4, d6, d8, d10, d12, or d20).`;
  return generateWithSchema(prompt, rollableTableSchema, instructions, {}, modelName, campaignContext, signal);
};

/** Generates concise enhanced prose for an authoring field. */
export const generateEnhancedText = (prompt: string, campaignContext?: string, signal?: AbortSignal): Promise<string> => {
  const tier = enhancedTextConfig.defaultTier;
  return generateText(
    buildFreeformPrompt(enhancedTextConfig, prompt),
    tier,
    campaignContext,
    signal,
    buildFreeformInstructions(enhancedTextConfig),
  );
};

export const generateSessionRecap = async (
    sessionNotes: string,
    plotSummaries: string,
    campaignContext?: string,
    signal?: AbortSignal
): Promise<SessionRecapResult> => {
    const modelName = 'standard';
    const instructions = `You are an expert Game Master's assistant. Your task is to generate a structured session recap from the DM's running notes.

You will produce three things:
1. **recap**: A recap of the session (3-5 paragraphs, fewer when the notes are few). Written in past tense, third person, in plain words the DM can read aloud at the start of the next session. Say what the party did, in the order it happened, what changed because of it, and any goal the notes say they still have. Cover all major events, decisions, and encounters in the notes. Take every event from the notes, and use the campaign context only to get names and relationships right. Do not add events, dialogue, feelings, or motives the notes do not record.
2. **looseEnds**: A list of unresolved plot threads, unanswered questions, cliffhangers, or dangling hooks that the DM should follow up on in future sessions. Be specific.
3. **playerFacingRecap**: A shorter version of the recap to share with the players, under the same rules.

The players hear the recap and read the playerFacingRecap, so leave anything the party has not yet discovered out of both, including whatever the campaign context lists as unrevealed. The looseEnds are the DM's private notes and may name it.

Active plot threads, for looseEnds only. They are the GM's plans: nothing from them goes in either recap unless the notes show the party learned it.
${plotSummaries}`;

    const prompt = `Here are the session notes to recap:\n\n${sessionNotes}`;
    return generateWithSchema(prompt, sessionRecapSchema, instructions, {}, modelName, campaignContext, signal);
};

/**
 * P2 — the Callback Machine. The DM types nothing: the caller samples dormant
 * campaign material (`utils/dormantMaterial.ts`) and hands it here with the
 * coach-variant campaign context. Distinct from `generateImprovisation`, which
 * looks *forward* from a DM-typed situation; this looks *backward* into the
 * world's own idle inventory and reincorporates it.
 */
export interface CallbackComplicationRequest {
  /** The sampled dormant material to reincorporate. Must not be empty. */
  material: DormantPiece[];
  /** What is on stage right now, derived by the caller — never DM-typed. */
  sceneSummary?: string;
  /** Coach-variant campaign context, built by the caller. */
  campaignContext?: string;
  useLiteModel?: boolean;
}

/** One sampled piece: its label, why it is dormant and what is so of it now, with the GM's own words indented under it. */
function formatDormantPiece({ label, reason, life, isNew, gmWords }: DormantPiece): string {
  const facts = [`- ${label} (${reason})`, life && `Recorded ${life}.`, isNew && 'New to the table: introduce them.'];
  const words = gmWords ? `\n${gmWords.replace(/^/gm, '  ')}` : '';
  return `${facts.filter(Boolean).join(' ')}${words}`;
}

/** The sampled pieces in the order the caller supplied them, and who may know what stands under them. */
function formatDormantMaterialList(material: DormantPiece[]): string {
  const list = material.map(formatDormantPiece).join('\n');
  if (!material.some(piece => piece.gmWords)) return list;
  return `${list}\n\nThe indented lines are the GM's own notes. They are GM-only: be true to them, and do not write as if the table already knows them.`;
}

const CALLBACK_COMPLICATION_INSTRUCTIONS =
  'You are a master Dungeon Master, an expert at improvisation by reincorporation: the craft principle that the best twist is something this campaign already holds, not something invented from nothing. Write ONE complication for the current scene that works the supplied dormant material into the story. Do not offer a menu of options — commit to a single complication the DM can read or paraphrase immediately (2-4 sentences). Do not break character.';

/**
 * Builds the fully-synthesized prompt — there is no DM-typed text anywhere in
 * it (lazy-dm-lens.md §5's no-crafted-prompt rule made structural). Campaign
 * text (labels, reasons, the scene summary) is inserted via plain template
 * interpolation, never as the replacement argument of `.replace()`, so a `$&`
 * or `$$` in a title survives untouched.
 */
function buildCallbackComplicationPrompt(request: CallbackComplicationRequest): string {
  const sections = [
    `Dormant material from this campaign is available to spend right now:\n${formatDormantMaterialList(request.material)}`,
    request.sceneSummary ? `What is happening on stage right now: ${request.sceneSummary}` : '',
  ].filter(Boolean);

  return sections.join('\n\n');
}

export const generateCallbackComplication = async (
  request: CallbackComplicationRequest,
  signal?: AbortSignal
): Promise<string> => {
  const material = request?.material ?? [];
  if (material.length === 0) {
    throw new Error(
      'generateCallbackComplication needs at least one piece of dormant material to reincorporate; the sample was empty.'
    );
  }
  const tier = request.useLiteModel ? 'lite' : 'standard';
  const prompt = buildCallbackComplicationPrompt(request);
  const result = await generateText(
    prompt,
    tier,
    request.campaignContext,
    signal,
    CALLBACK_COMPLICATION_INSTRUCTIONS,
  );
  return result.trim();
};

const GM_INTRUSION_INSTRUCTIONS =
  'You are a master Dungeon Master practicing the GM Intrusion technique from the Cypher System: at any moment, unprompted by a failed roll or any specific trigger, you introduce ONE unexpected complication or twist that raises the stakes or pushes the scene forward. Commit to a single complication (2-4 sentences), not a menu of options. Look forward — introduce something new rather than reincorporating what has already happened. Do not break character.';

/**
 * §4.2 — GM Intrusion (Monte Cook / Cypher System). Structurally a sibling of
 * `generateCallbackComplication` above, but with the one precondition that
 * function has and this one deliberately does not: it never requires dormant
 * material and never throws on an empty campaign. Session 1 of a brand-new
 * campaign has nothing dormant yet — this is the button that still works that
 * night. Where the Callback Machine looks *backward* into the world's own
 * idle inventory, this looks *forward*: it introduces something NEW, right
 * now, unprompted by any failed roll or specific trigger — the Cypher
 * System's own GM Intrusion technique. The mechanic's reward-economy half
 * (the XP exchange) is deliberately out of scope: Realmweaver carries the
 * posture, never a rules engine, the same call the Callback Machine already
 * made.
 */
function buildGmIntrusionPrompt(sceneSummary?: string): string {
  return sceneSummary
    ? `What is happening on stage right now: ${sceneSummary}`
    : 'Introduce an unexpected complication for the current scene.';
}

export const generateGmIntrusion = async (
  campaignContext?: string,
  sceneSummary?: string,
  useLiteModel: boolean = false,
  signal?: AbortSignal
): Promise<string> => {
  const tier = useLiteModel ? 'lite' : 'standard';
  const prompt = buildGmIntrusionPrompt(sceneSummary);
  const result = await generateText(
    prompt,
    tier,
    campaignContext,
    signal,
    GM_INTRUSION_INSTRUCTIONS,
  );
  return result.trim();
};

// --- §4.8 — Extras & spear-carriers (Sly Flourish step 6) -------------------
//
// Scoped to the truly disposable case the shipped Quick NPC Generator doesn't
// target: not a full NPC record, just a name and one vivid one-line detail,
// four to six at a time, for a crowd scene that needs bodies in it right now.

const extrasSchema = {
  type: 'object',
  properties: {
    extras: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'A name for a throwaway background character.' },
          detail: {
            type: 'string',
            description: 'ONE concrete, observable one-line detail — what they are doing right now, a practical prop, or a plain speech habit (no cartoonish accents or caricature traits). No backstory or motivation.',
          },
        },
        required: ['name', 'detail'],
      },
    },
  },
  required: ['extras'],
};

export interface ExtraNpc {
  name: string;
  detail: string;
}

/**
 * Drops any draft missing a name or a detail and caps the list — the same
 * defensive shape-normalization every schema-backed generator applies to
 * model output before it reaches a component.
 */
function normalizeExtras(raw: unknown): ExtraNpc[] {
  if (!Array.isArray(raw)) return [];
  const result: ExtraNpc[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const detail = typeof record.detail === 'string' ? record.detail.trim() : '';
    if (!name || !detail) continue;
    result.push({ name, detail });
    if (result.length >= 8) break;
  }
  return result;
}

export const generateExtras = async (
  count: number,
  campaignContext?: string,
  useLiteModel: boolean = false,
  signal?: AbortSignal
): Promise<ExtraNpc[]> => {
  const tier = useLiteModel ? 'lite' : 'standard';
  const requested = Number.isFinite(count) ? Math.min(8, Math.max(1, Math.floor(count))) : 5;
  const instructions = `You are a Dungeon Master's assistant. Generate ${requested} throwaway background characters for a crowd scene — just a name and ONE concrete, observable one-line detail each (what they are doing right now, a practical prop, or a plain speech habit; no cartoonish accents or caricature traits). These are not major characters; do not give them backstories or motivations.`;
  const result = await generateWithSchema(`Generate ${requested} extras.`, extrasSchema, instructions, {}, tier, campaignContext, signal);
  return normalizeExtras(result?.extras);
};

/**
 * P4 — the "Previously on…" cold open. The DM types nothing: the whole draft is
 * composed from what the campaign already holds — the last completed session's
 * `recap` and `looseEnds`, plus the most recent engraved moments (starred
 * `SessionLogEntry.isImportant` entries, zero new schema) — and written in the
 * campaign's `styleProfile` voice when one has been analysed.
 */
export interface ColdOpenRequest {
  /** The campaign the cold open is drafted from. Nothing else is read. */
  campaign: Campaign;
  /** Caller-built campaign context, forwarded verbatim. Never built here. */
  campaignContext?: string;
  useLiteModel?: boolean;
}

/** Cap on how many engraved moments are handed to the model — a spine, not a transcript. */
const MAX_COLD_OPEN_MOMENTS = 5;

/**
 * Every engraved moment (a starred `SessionLogEntry` with real words in it)
 * across every PLAYED session (`completed` or `active` — a star from the
 * live session counts, same as the Moments reel), oldest first: sessions in
 * `getPlayedSessionsInOrder`'s order, entries within a session in the order
 * they were logged (array order, never the timestamp — see
 * `utils/storyDerivations.ts` and `tests/momentsReel.view.test.tsx`).
 *
 * Deliberately re-walked here rather than shared with `TonightsTable.tsx`'s
 * reel — both derive from `getPlayedSessionsInOrder`, but a single hoisted
 * walker belongs in `utils/storyDerivations.ts`, outside this lane's file
 * allowlist. Flagged as a follow-up rather than done here.
 */
function gatherEngravedMoments(campaign: Campaign): string[] {
  const moments: string[] = [];
  for (const session of getPlayedSessionsInOrder(campaign)) {
    for (const note of session.structuredNotes ?? []) {
      if (note.isImportant && (note.content ?? '').trim()) {
        moments.push(note.content);
      }
    }
  }
  return moments;
}

/**
 * True when the campaign holds anything a cold open could be written from:
 * a last recap, a loose end still open, or at least one
 * engraved moment anywhere. Pure — re-exported through `aiService.ts` so the
 * Session Prep Wizard can decide whether to offer the action at all.
 */
export const hasColdOpenMaterial = (campaign: Campaign): boolean => {
  return Boolean(getLastRecappedSession(campaign)?.recap?.trim())
    || openEndLines(campaign.sessionLogs ?? []).length > 0
    || gatherEngravedMoments(campaign).length > 0;
};

export const generateColdOpen = async (request: ColdOpenRequest, signal?: AbortSignal): Promise<string> => {
  const { campaign, campaignContext, useLiteModel } = request;

  if (!hasColdOpenMaterial(campaign)) {
    throw new Error(
      'There is nothing to draft a cold open from yet — write a recap, a loose end, or star a moment first.'
    );
  }

  const recapText = (getLastRecappedSession(campaign)?.recap ?? '').trim();
  const looseEndsText = openEndLines(campaign.sessionLogs ?? []).join('\n');
  const moments = gatherEngravedMoments(campaign).slice(-MAX_COLD_OPEN_MOMENTS).reverse();
  const styleText = (campaign.styleProfile ?? '').trim();

  const instructions = 'You are a master Dungeon Master\'s assistant. Draft a "Previously on…" cold open: read-aloud performance material of roughly 150 words that the DM can read aloud verbatim to open tonight\'s session, the way a returning show recaps itself. Write continuous prose — no bullet points, no headings, no meta-commentary about the task. ' + READ_ALOUD_RULE;
  const sections = [
    recapText ? `Last session's recap:\n${recapText}` : '',
    looseEndsText
      ? `Loose ends still hanging from last session (the DM's private notes, which may name things the party has not yet discovered; use them for tension, but keep anything undiscovered out of the text):\n${looseEndsText}`
      : '',
    moments.length > 0
      ? `The engraved moments from this campaign, newest first:\n${moments.map((m) => `- ${m}`).join('\n')}`
      : '',
    styleText ? `Match this campaign's voice guide exactly:\n${styleText}` : '',
  ].filter(Boolean);

  const prompt = sections.join('\n\n');
  const tier = useLiteModel ? 'lite' : 'standard';
  const result = await generateText(prompt, tier, campaignContext, signal, instructions);
  return result.trim();
};

// --- Scene Menu Generator (docs/design/lazy-dm-lens.md §4 R1 / the "scene
// menu"; Wave 2, SessionPrepWizard bundle) -----------------------------------
//
// Widens the lazy path's Beats step, which ships with zero AI assist today,
// with the same generate -> preview -> keep-some idiom R2 already shipped for
// the Secrets Tracker (`generateSecretBatch` above / `GenerateTenPanel`), one
// step down in scale: 5-6 short scene drafts instead of ten secrets. The
// "prompt" handed to the model is a fixed constant — the DM never sees or
// edits a text box (docs/design/lazy-dm-lens.md §5's no-crafted-prompt rule).

/**
 * One proposed scene, before the DM keeps it. Maps directly onto the shipped
 * `Beat` shape (`title` -> `title`, `hook` -> `notes`) — nothing here is
 * persisted until the DM checks it and the wizard folds it into its own
 * `lazyBeats` state. Deliberately NOT a `types/` shape, same reasoning as R2's
 * `SecretDraft`.
 */
export interface SceneMenuDraft {
  title: string;
  hook?: string;
}

/** A runaway model must not flood the preview panel. */
const MAX_SCENE_MENU_DRAFTS = 8;

const sceneMenuDraftSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short, one-line title for a possible scene tonight.' },
    hook: { type: 'string', description: "Optional: one sentence of texture or a hook for the scene. Omit if the title says enough on its own." },
  },
  required: ['title'],
};

const sceneMenuSchema = {
  type: 'object',
  properties: {
    scenes: {
      type: 'array',
      description: 'Five to six possible short scenes for tonight, offered as a MENU — not a fixed sequence, and not all of them will be used.',
      items: sceneMenuDraftSchema,
    },
  },
  required: ['scenes'],
};

const SCENE_MENU_INSTRUCTIONS = `You are a master Dungeon Master helping a fellow GM outline potential scenes for tonight's table. Propose 5-6 possible short scenes the party might run into tonight, as a MENU the DM can pick from — not a fixed sequence, and not all of them will be used. Ground them in the loose ends, active plot threads, and NPCs or locations already established in the campaign. Each is a one-line title and, optionally, one sentence of texture.

- **title:** A short, concrete one-line scene title.
- **hook:** Optional — one sentence of texture or a hook. Omit if the title says enough on its own.`;

/** Fixed constant — the DM never types or edits this. Zero-prompt by construction. */
const SCENE_MENU_PROMPT = 'Propose 5-6 possible short scenes the party might run into tonight, as a menu I can pick from — not a fixed sequence.';

/**
 * Model output is made structurally safe HERE, not downstream: accepts a
 * `{ scenes: [...] }` envelope or a bare array, drops any entry missing a
 * non-blank `title`, omits a blank `hook` rather than storing `''`, and caps
 * the result at `MAX_SCENE_MENU_DRAFTS`. Always returns an array — never
 * throws on malformed model output (a rejected provider call is a different
 * matter and is left to propagate).
 */
function normalizeSceneMenuDrafts(raw: unknown): SceneMenuDraft[] {
  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as { scenes?: unknown }).scenes)) {
    list = (raw as { scenes: unknown[] }).scenes;
  } else {
    return [];
  }

  const drafts: SceneMenuDraft[] = [];
  for (const entry of list) {
    if (drafts.length >= MAX_SCENE_MENU_DRAFTS) break;
    if (!entry || typeof entry !== 'object') continue;

    const entryObj = entry as Record<string, unknown>;
    const title = typeof entryObj.title === 'string' ? entryObj.title.trim() : '';
    if (!title) continue;

    const draft: SceneMenuDraft = { title };
    const hook = typeof entryObj.hook === 'string' ? entryObj.hook.trim() : '';
    if (hook) draft.hook = hook;

    drafts.push(draft);
  }
  return drafts;
}

/**
 * §4.1 — one model call proposes 5-6 possible scenes for tonight from
 * campaign context alone. Never throws on malformed model output: the result
 * is always an array (possibly empty). A provider-level rejection (network,
 * timeout, bad JSON after retries) propagates rather than being swallowed
 * into `[]`.
 */
export const generateSceneMenu = async (campaignContext?: string, signal?: AbortSignal): Promise<SceneMenuDraft[]> => {
  const raw = await generateWithSchema(SCENE_MENU_PROMPT, sceneMenuSchema, SCENE_MENU_INSTRUCTIONS, {}, 'standard', campaignContext, signal);
  return normalizeSceneMenuDrafts(raw);
};

// --- Strong Start Styles (docs/design/lazy-dm-lens.md §4.6; widens R1/P4) ---
//
// The shipped cold open ("Previously on…") is one drafting angle for Shea's
// step 2, and it depends on there being a prior session to recap. These two
// styles cover the rest: one that needs no history at all ('action'), and one
// built around exactly one sampled piece of the campaign's own dormant
// material ('reincorporate'). The 'previously-on' style is NOT handled here —
// callers continue to call `generateColdOpen` verbatim; this function only
// ever drafts 'action' or 'reincorporate'.

export interface StrongStartRequest {
  /** Which style to draft. 'previously-on' stays on `generateColdOpen` — it is deliberately not a member of this union. */
  style: 'action' | 'reincorporate';
  /** The campaign the strong start is drafted for — read only for its optional `styleProfile` voice guide, same precedent as `generateColdOpen`. */
  campaign: Campaign;
  /** Caller-built campaign context, forwarded verbatim. Never built here. */
  campaignContext?: string;
  /** Required for style 'reincorporate' — the ONE sampled dormant piece (`utils/dormantMaterial.ts`, read-only here) to build the opening around. */
  dormantPiece?: DormantPiece;
  useLiteModel?: boolean;
}

function styleGuideSection(campaign: Campaign): string {
  const styleText = (campaign.styleProfile ?? '').trim();
  return styleText ? `Match this campaign's voice guide exactly:\n${styleText}` : '';
}

const STRONG_START_ACTION_INSTRUCTIONS =
  'You are a master Dungeon Master\'s assistant. Draft an in-medias-res strong start: read-aloud performance material of roughly 50-80 words that the DM can read aloud verbatim to open tonight\'s session by dropping the party straight into a moment of tension or motion — no recap, no setup, just action already underway. Write continuous prose — no bullet points, no headings, no meta-commentary about the task. ' + READ_ALOUD_RULE + ' You may open with the party already in danger or on the move, but stop before they respond.';

const STRONG_START_REINCORPORATE_INSTRUCTIONS =
  'You are a master Dungeon Master\'s assistant. Draft a strong start built around the supplied piece of the campaign\'s own history. Write read-aloud performance material of roughly 50-80 words that the DM can read aloud verbatim, bringing it back into the light as the hook for tonight. Write continuous prose — no bullet points, no headings, no meta-commentary about the task. ' + READ_ALOUD_RULE;

function buildActionStrongStartPrompt(campaign: Campaign): string {
  return styleGuideSection(campaign) || 'Draft an in-medias-res strong start for tonight\'s session.';
}

function buildReincorporateStrongStartPrompt(campaign: Campaign, dormantPiece: DormantPiece): string {
  const sections = [
    `Dormant campaign piece: ${dormantPiece.label} — ${dormantPiece.reason}.`,
    styleGuideSection(campaign),
  ].filter(Boolean);
  return sections.join('\n\n');
}

/**
 * §4.6 — the DM types nothing in either style. 'reincorporate' needs a
 * sampled dormant piece to build around; asking for it with none supplied is
 * a caller mistake this refuses rather than papering over (same posture as
 * `generateCallbackComplication`'s empty-material guard above).
 */
export const generateStrongStart = async (request: StrongStartRequest, signal?: AbortSignal): Promise<string> => {
  const { style, campaign, campaignContext, dormantPiece, useLiteModel } = request;

  let prompt: string;
  let instructions: string;
  if (style === 'reincorporate') {
    if (!dormantPiece) {
      throw new Error(
        'generateStrongStart needs a sampled dormant piece for the "reincorporate" style; none was supplied.'
      );
    }
    prompt = buildReincorporateStrongStartPrompt(campaign, dormantPiece);
    instructions = STRONG_START_REINCORPORATE_INSTRUCTIONS;
  } else {
    prompt = buildActionStrongStartPrompt(campaign);
    instructions = STRONG_START_ACTION_INSTRUCTIONS;
  }

  const tier = useLiteModel ? 'lite' : 'standard';
  const result = await generateText(prompt, tier, campaignContext, signal, instructions);
  return result.trim();
};

/** Parses raw session notes into structured log entries. */
export const analyzeSessionNotes = async (notes: string, knownEntityNames: string[], campaignContext?: string, signal?: AbortSignal): Promise<{entries: {content: string, relatedEntityNames: string[]}[]}> => {
  const modelName = 'standard';
  const instructions = `You are an expert Game Master's assistant. Your task is to process raw session notes into structured log entries.

    1. Break the notes down into distinct events.
    2. Summarize each event clearly and concisely.
    3. Identify if any of the following known entities are mentioned in the event:
    ${JSON.stringify(knownEntityNames)}

    Only list entities from the provided list in the 'relatedEntityNames' field.`;

  return generateWithSchema(notes, sessionAnalysisSchema, instructions, {}, modelName, campaignContext, signal);
}

// ---------------------------------------------------------------------------
// Table Pulse (lazy-dm-research.md §4.3) — "Ask the Table" check-in questions
// ---------------------------------------------------------------------------
//
// This is P5's narrowest slice (storyteller-first-design.md P5):
// `PlayerCharacter.playerFlags` only. `Campaign.pillars` and
// `PlayerCharacter.hooks[]` stay gated — not built here, not implied by this
// change.

/**
 * "Ask the Table": a zero-prompt DM Coach tool (docs/design/lazy-dm-lens.md
 * §5 — no crafted prompt as the entry point) that hands the DM a short list
 * of warm, between-session questions to copy and send to their players.
 * Unlike `generateCallbackComplication`, there is no material precondition —
 * this always has something to offer, even for a brand-new campaign with an
 * empty roster.
 */
export interface CheckInQuestionsRequest {
  /**
   * Read ONLY for `playerCharacters[].playerFlags` (the players' own stated
   * appetites) — nothing else on the campaign is touched here.
   * `contextBuilder.ts` is deliberately NOT the source for this section; a
   * separate, later change owns injecting `playerFlags` into the shared
   * tiered context.
   */
  campaign?: Campaign;
  /** Caller-built campaign context, forwarded verbatim. Never built here. */
  campaignContext?: string;
  useLiteModel?: boolean;
}

const checkInQuestionsSchema = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      description: 'Four to five short, warm between-session questions a GM could text their players.',
      items: { type: 'string' },
    },
  },
  required: ['questions'],
};

/** Zero DM-typed input — the "prompt" is always this fixed constant. */
const CHECK_IN_QUESTIONS_PROMPT = 'Propose a few check-in questions the DM can send the players between sessions.';

/** Hard cap so a verbose model response can't turn a glanceable list into a chore to read. */
const MAX_CHECK_IN_QUESTIONS = 6;

/**
 * Every non-blank line across the whole roster's `playerFlags`, in roster
 * order. A PC with none, a roster with none, or a missing campaign
 * contributes nothing — this never throws on an empty campaign.
 */
function gatherPlayerFlags(campaign?: Campaign): string[] {
  const flags: string[] = [];
  for (const pc of campaign?.playerCharacters ?? []) {
    for (const flag of pc.playerFlags ?? []) {
      const trimmed = flag.trim();
      if (trimmed) flags.push(trimmed);
    }
  }
  return flags;
}

/**
 * Model output made structurally safe HERE, mirroring `realmWeaver.ts`'s
 * `normalizeSecretDrafts`: accepts a `{ questions: [...] }` envelope or a
 * bare array, drops anything that isn't a non-blank string, and caps the
 * result at `MAX_CHECK_IN_QUESTIONS`. Always returns an array — never throws
 * on malformed model output.
 */
function normalizeCheckInQuestions(raw: unknown): string[] {
  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as { questions?: unknown }).questions)) {
    list = (raw as { questions: unknown[] }).questions;
  } else {
    return [];
  }

  const questions: string[] = [];
  for (const entry of list) {
    if (questions.length >= MAX_CHECK_IN_QUESTIONS) break;
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (trimmed) questions.push(trimmed);
  }
  return questions;
}

export const generateCheckInQuestions = async (request: CheckInQuestionsRequest = {}, signal?: AbortSignal): Promise<string[]> => {
  const { campaign, campaignContext, useLiteModel } = request;
  const flags = gatherPlayerFlags(campaign);

  const instructions = [
    "You are a Game Master's assistant helping a DM check in with their players between sessions.",
    'Propose 4-5 short, warm questions a GM could text their players — things like what their character wants right now, what they wish had happened, or who they want to see again. Keep each under 15 words. Return only the questions themselves, no numbering or preamble.',
    flags.length > 0
      ? `Players have said they want more of:\n${flags.map((flag) => `- ${flag}`).join('\n')}`
      : '',
  ].filter(Boolean).join('\n\n');

  const tier = useLiteModel ? 'lite' : 'standard';
  const raw = await generateWithSchema(CHECK_IN_QUESTIONS_PROMPT, checkInQuestionsSchema, instructions, {}, tier, campaignContext, signal);
  return normalizeCheckInQuestions(raw);
};
