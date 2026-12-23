
import type { NPC, Location, Faction, RollableTable, Item, Scene, Article, PointOfInterest, PlayerCharacter, RealmChatResponse, ChatMessage, DraftEntity, ModelTier, LegacyRealmChatTier, Campaign, Note, SessionLog, StatBlock5e, TacticsBrief } from '../types/index';
import type { BatchAddData, AdventureForBatchAdd, SceneType, SceneStatus } from '../types/index';
import type { WorldEvent } from './ai/worldSimulation';
import type { AudioTranscriptionConfig, AudioTranscriptionSession } from './ai/audioTranscription';

import * as aiRealmWeaver from './ai/realmWeaver';
// R2 ("Generate ten") — the proposal wire shape. Nothing is persisted until the
// GM keeps a card, so it is not a `types/` entity; re-exported here so
// components never reach into `services/ai/*` (CLAUDE.md).
import type { SecretDraft, FillItemMechanicsInput, FillItemMechanicsResult } from './ai/realmWeaver';
import * as aiStatBlocks from './ai/statBlocks';
import type { StatBlockSubject } from './ai/statBlocks';
import * as aiNotesCopilot from './ai/notesCopilot';
export type {
  CampaignNotesAskResult,
  CampaignNotesCitationSource,
  CampaignNotesDigestResult,
  CampaignNotesDigestScope,
} from './ai/notesCopilot';
export type { SecretDraft, FillItemMechanicsInput, FillItemMechanicsResult } from './ai/realmWeaver';
import * as aiZoneDrafts from './ai/zoneDrafts';
import type { ZoneDraft } from './ai/zoneDrafts';
export type { ZoneDraft } from './ai/zoneDrafts';
import * as aiDmCoach from './ai/dmCoach';
// P2 (Callback Machine): callers assemble the request shape, so the facade
// re-exports it rather than making them reach into `services/ai/*`.
export type { CallbackComplicationRequest } from './ai/dmCoach';
// P4 (cold open): same reason — the caller assembles the request.
export type { ColdOpenRequest } from './ai/dmCoach';
// §4.8 (Extras & spear-carriers): the wire shape for a promotable draft —
// re-exported so components never reach into `services/ai/*` (CLAUDE.md).
export type { ExtraNpc } from './ai/dmCoach';
// Re-exported as-is rather than wrapped: a pure predicate over the campaign
// with no mock-mode branch, so the Session Prep Wizard can ask whether a cold
// open has anything to draw on without importing `services/ai/*` (CLAUDE.md).
export { hasColdOpenMaterial } from './ai/dmCoach';
import * as aiEvocationWizard from './ai/evocationWizard';
import * as aiRealmChat from './ai/realmChat';
import * as aiWorldSimulation from './ai/worldSimulation';
import * as aiStyleMatching from './ai/styleMatching';
import * as mockService from './ai/mockService';
import * as aiAudioTranscription from './ai/audioTranscription';

// Re-exported so SessionLogEditor can type its AI Scribe session without
// reaching past this facade (CLAUDE.md).
export type { AudioTranscriptionConfig, AudioTranscriptionSession };

// Re-exported as-is rather than wrapped: it is a pure validation predicate
// with no mock-mode branch, so WorldSimulationWizard can reach it without
// importing `services/ai/*` (CLAUDE.md).
export { isValidSuggestedUpdate } from './ai/worldSimulation';

/*
 * Quick-generate facades. Each takes an optional trailing `signal`
 * (AbortSignal): aborting cancels the in-flight request (real or mock),
 * stops retries, and rejects with an `AbortError`. Prefer driving these via
 * `hooks/useAiRequest`, which owns the controller and aborts on unmount.
 */
export const generateNpc = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<Omit<NPC, 'id' | 'factionId'>> => {
  if (isMockMode) {
    return mockService.generateNpc(prompt, false, campaignContext, signal);
  }
  return aiRealmWeaver.generateNpc(prompt, campaignContext, signal);
};

export const generateLocation = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>> => {
    if (isMockMode) {
        return mockService.generateLocation(prompt, campaignContext, signal);
    }
    return aiRealmWeaver.generateLocation(prompt, campaignContext, signal);
};

export const generateFaction = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Faction, 'id' | 'leaderId' | 'memberIds'>> => {
    if (isMockMode) {
        return mockService.generateFaction(prompt, campaignContext, signal);
    }
    return aiRealmWeaver.generateFaction(prompt, campaignContext, signal);
};

export const generateItem = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Item, 'id'>> => {
    if (isMockMode) {
        return mockService.generateItem(prompt, campaignContext, signal);
    }
    return aiRealmWeaver.generateItem(prompt, campaignContext, signal);
};

export const generateScene = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Scene, 'id'>> => {
    if (isMockMode) {
        return mockService.generateScene(prompt, campaignContext, signal);
    }
    return aiRealmWeaver.generateScene(prompt, campaignContext, signal);
};

export const generateAdventure = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<AdventureForBatchAdd> => {
    if (isMockMode) {
        return mockService.generateAdventure(prompt, campaignContext, signal);
    }
    return aiRealmWeaver.generateAdventure(prompt, campaignContext, signal);
};

/**
 * R2 — "Generate ten, keep what you like" for the Secrets Tracker. One model
 * call proposes roughly ten secrets/clues from the campaign context; the caller
 * shows them as checkable preview cards and only creates the checked ones.
 */
export const generateSecretBatch = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<SecretDraft[]> => {
    if (isMockMode) {
        return mockService.generateSecretBatch(prompt, campaignContext, signal);
    }
    return aiRealmWeaver.generateSecretBatch(prompt, campaignContext, signal);
};

/**
 * Lazy DM step 5 ("develop fantastic locations") — retrofits 2-3 sensory
 * one-liners onto a location that predates `aspects` (or had them cleared).
 * Zero-typed-prompt: the request is built entirely from the location's own
 * name/description, the same convention as `generateSecretBatch`.
 */
export const generateLocationAspects = (
    location: { name: string; description: string },
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal,
): Promise<string[]> => {
    if (isMockMode) {
        return mockService.generateLocationAspects(location, campaignContext, signal);
    }
    return aiRealmWeaver.generateLocationAspects(location, campaignContext, signal);
};

/**
 * "Draft zones": up to six zones of a place, drafted from what its record already says. The GM types no prompt, and
 * nothing is saved until they keep one.
 */
export const generateZoneDrafts = (
  place: Location,
  isMockMode: boolean = false,
  campaignContext?: string,
  signal?: AbortSignal,
): Promise<ZoneDraft[]> => {
  if (isMockMode) {
    return mockService.generateZoneDrafts(place, campaignContext, signal);
  }
  return aiZoneDrafts.generateZoneDrafts(place, campaignContext, signal);
};

export const generateArticle = (prompt: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<Omit<Article, 'id' | 'parentArticleId' | 'subArticleIds'>> => {
    if (isMockMode) {
        return mockService.generateArticle(prompt, campaignContext, signal);
    }
    return aiRealmWeaver.generateArticle(prompt, campaignContext, signal);
};

export const generateNarration = (prompt: string, campaignContext?: string, useLiteModel: boolean = false, isMockMode: boolean = false, signal?: AbortSignal): Promise<string> => {
    if (isMockMode) {
        return mockService.generateNarration(prompt, campaignContext, useLiteModel, isMockMode, signal);
    }
    return aiDmCoach.generateNarration(prompt, campaignContext, useLiteModel, signal);
};

export const generateImprovisation = (prompt: string, campaignContext?: string, useLiteModel: boolean = false, isMockMode: boolean = false, signal?: AbortSignal): Promise<string> => {
    if (isMockMode) {
        return mockService.generateImprovisation(prompt, campaignContext, useLiteModel, isMockMode, signal);
    }
    return aiDmCoach.generateImprovisation(prompt, campaignContext, useLiteModel, signal);
};

/**
 * P2 — the Callback Machine. Zero-prompt: the caller samples dormant campaign
 * material and hands it over with a coach-variant context; the DM types
 * nothing. GM-facing only — the result belongs in the running log, never in a
 * player-facing recap.
 */
export const generateCallbackComplication = (
    request: aiDmCoach.CallbackComplicationRequest,
    isMockMode: boolean = false,
    signal?: AbortSignal
): Promise<string> => {
    if (isMockMode) {
        return mockService.generateCallbackComplication(request, signal);
    }
    return aiDmCoach.generateCallbackComplication(request, signal);
};

/**
 * §4.2 — GM Intrusion. Zero-prompt and zero-precondition: unlike
 * `generateCallbackComplication` above, this never needs dormant material and
 * never throws on an empty campaign, so it is the one live-complication
 * button that still works in a brand-new campaign's first session. GM-facing
 * only, same as Callback — the result belongs in the running log, never in a
 * player-facing recap.
 */
export const generateGmIntrusion = (
    isMockMode: boolean = false,
    campaignContext?: string,
    sceneSummary?: string,
    useLiteModel: boolean = false,
    signal?: AbortSignal
): Promise<string> => {
    if (isMockMode) {
        return mockService.generateGmIntrusion(campaignContext, sceneSummary, useLiteModel, signal);
    }
    return aiDmCoach.generateGmIntrusion(campaignContext, sceneSummary, useLiteModel, signal);
};

/**
 * §4.8 — Extras & spear-carriers. Generates `count` throwaway name +
 * one-line-detail pairs for a crowd scene — lighter than a full NPC record,
 * with each line individually promotable to one via `campaignService.createNpc`.
 */
export const generateExtras = (
    count: number,
    campaignContext?: string,
    useLiteModel: boolean = false,
    isMockMode: boolean = false,
    signal?: AbortSignal
): Promise<aiDmCoach.ExtraNpc[]> => {
    if (isMockMode) {
        return mockService.generateExtras(count, campaignContext, useLiteModel, signal);
    }
    return aiDmCoach.generateExtras(count, campaignContext, useLiteModel, signal);
};

/**
 * P4 — the "Previously on…" cold open. Zero-prompt: the caller hands over the
 * campaign (and, optionally, a context string it built) and the draft is
 * composed from the last completed session's recap + loose ends + the most
 * recent engraved moments, in the campaign's styleProfile voice.
 */
export const generateColdOpen = (
    request: aiDmCoach.ColdOpenRequest,
    isMockMode: boolean = false,
    signal?: AbortSignal
): Promise<string> => {
    if (isMockMode) {
        return mockService.generateColdOpen(request, signal);
    }
    return aiDmCoach.generateColdOpen(request, signal);
};

// §4.1 Scene Menu Generator — the proposal wire shape. Nothing is persisted
// until the DM keeps a draft (folded into the Session Prep Wizard's own
// `lazyBeats` state), so it is not a `types/` entity; re-exported here so
// components never reach into `services/ai/*` (CLAUDE.md).
export type { SceneMenuDraft } from './ai/dmCoach';
// §4.6 Strong Start Styles — same reasoning: the caller assembles the request.
export type { StrongStartRequest } from './ai/dmCoach';

/**
 * §4.1 Scene Menu Generator — zero-prompt: the "prompt" is a fixed constant
 * inside `dmCoach.ts`, never DM-typed. Widens the lazy path's Beats step with
 * a generate -> preview -> keep-some flow, mirroring R2's `generateSecretBatch`
 * one step down in scale.
 */
export const generateSceneMenu = (
    campaignContext?: string,
    isMockMode: boolean = false,
    signal?: AbortSignal
): Promise<aiDmCoach.SceneMenuDraft[]> => {
    if (isMockMode) {
        return mockService.generateSceneMenu(campaignContext, signal);
    }
    return aiDmCoach.generateSceneMenu(campaignContext, signal);
};

/**
 * §4.6 Strong Start Styles — widens the cold open with two more zero-prompt
 * drafting angles ('action', 'reincorporate'). The 'previously-on' style is
 * NOT here — it continues to call `generateColdOpen` verbatim, unchanged.
 */
export const generateStrongStart = (
    request: aiDmCoach.StrongStartRequest,
    isMockMode: boolean = false,
    signal?: AbortSignal
): Promise<string> => {
    if (isMockMode) {
        return mockService.generateStrongStart(request, signal);
    }
    return aiDmCoach.generateStrongStart(request, signal);
};

export const generateRollableTable = (prompt: string, campaignContext?: string, useLiteModel: boolean = false, isMockMode: boolean = false, signal?: AbortSignal): Promise<RollableTable> => {
    if (isMockMode) {
        return mockService.generateRollableTable(prompt, campaignContext, useLiteModel, isMockMode, signal);
    }
    return aiDmCoach.generateRollableTable(prompt, campaignContext, useLiteModel, signal);
};

export const generateCampaignFill = (prompt: string, options: { npcs: boolean, locations: boolean, factions: boolean, adventures: boolean, items: boolean }, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<BatchAddData> => {
    if (isMockMode) {
        return mockService.generateCampaignFill(prompt, options, isMockMode, campaignContext, signal);
    }
    return aiEvocationWizard.generateCampaignFill(prompt, options, campaignContext, signal);
};

export const generateEnhancedText = (prompt: string, campaignContext?: string, isMockMode: boolean = false, signal?: AbortSignal): Promise<string> => {
    if (isMockMode) {
        return mockService.generateEnhancedText(prompt, campaignContext, signal);
    }
    return aiDmCoach.generateEnhancedText(prompt, campaignContext, signal);
};

export const generatePoiFromLoot = (prompt: string, campaignContext?: string, isMockMode: boolean = false, signal?: AbortSignal): Promise<Omit<PointOfInterest, 'id'>> => {
    if (isMockMode) {
        return mockService.generatePoiFromLoot(prompt, campaignContext, isMockMode, signal);
    }
    return aiRealmWeaver.generatePoiFromLoot(prompt, campaignContext, signal);
};

export const parseDocumentForEntities = (documentContent: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<BatchAddData> => {
    if (isMockMode) {
        return mockService.generateCampaignFill(documentContent, { npcs: true, locations: true, factions: true, adventures: true, items: true }, isMockMode, campaignContext, signal);
    }
    return aiEvocationWizard.parseDocumentForEntities(documentContent, campaignContext, signal);
}

export const generateChatResponse = (history: { role: 'user' | 'model', text: string }[], campaignContext?: string, isMockMode: boolean = false, signal?: AbortSignal): Promise<string> => {
    if (isMockMode) {
        return mockService.generateChatResponse(history, campaignContext, isMockMode, signal);
    }
    return aiEvocationWizard.generateChatResponse(history, campaignContext, signal);
}

export const parseCharacterSheetPdf = (pdfBase64: string, isMockMode: boolean = false, campaignContext?: string, signal?: AbortSignal): Promise<Omit<PlayerCharacter, 'id'>> => {
    if (isMockMode) {
        return mockService.parseCharacterSheetPdf(pdfBase64, campaignContext, isMockMode, signal);
    }
    return aiEvocationWizard.parseCharacterSheetPdf(pdfBase64, campaignContext, signal);
}

export const chatWithRealmWeaver = (
    history: ChatMessage[],
    currentDrafts: DraftEntity[],
    approvedEntitiesLog: string[],
    campaignContext: string,
    tier: ModelTier | LegacyRealmChatTier,
    isMockMode: boolean = false,
    focusedEntityType?: 'npc' | 'location' | 'faction' | 'item' | 'adventure' | 'article' | 'scene',
    signal?: AbortSignal
): Promise<RealmChatResponse> => {
    if (isMockMode) {
        return mockService.chatWithRealmWeaver(history, currentDrafts, approvedEntitiesLog, campaignContext, tier, focusedEntityType, signal);
    }
    return aiRealmChat.chatWithRealmWeaver(history, currentDrafts, approvedEntitiesLog, campaignContext, tier, focusedEntityType, signal);
};

export const analyzeSessionNotes = (notes: string, knownEntityNames: string[], campaignContext?: string, isMockMode: boolean = false, signal?: AbortSignal): Promise<{entries: {content: string, relatedEntityNames: string[]}[]}> => {
    if (isMockMode) {
        return mockService.analyzeSessionNotes(notes, knownEntityNames, campaignContext, isMockMode, signal);
    }
    return aiDmCoach.analyzeSessionNotes(notes, knownEntityNames, campaignContext, signal);
}

export const generateNpcRoleplay = (
    npcContext: string,
    conversationHistory: Array<{ role: string; text: string }>,
    userMessage: string,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal
): Promise<{ dialogue: string; moodCue: string }> => {
    if (isMockMode) {
        return mockService.generateNpcRoleplay(npcContext, conversationHistory, userMessage, campaignContext, signal);
    }
    return aiRealmChat.generateNpcRoleplay(npcContext, conversationHistory, userMessage, campaignContext, signal);
};

/**
 * Table Pulse, §4.3 of the lazy-DM research doc — "Ask the Table" (P5's
 * narrowest slice: `PlayerCharacter.playerFlags` only). Zero-prompt: the DM
 * taps one button and gets a short list of between-session check-in
 * questions, personalized with any player appetites already on the roster.
 */
export const generateCheckInQuestions = (
    request: aiDmCoach.CheckInQuestionsRequest = {},
    isMockMode: boolean = false,
    signal?: AbortSignal
): Promise<string[]> => {
    if (isMockMode) {
        return mockService.generateCheckInQuestions(request, signal);
    }
    return aiDmCoach.generateCheckInQuestions(request, signal);
};

export const generateSessionRecap = (
    sessionNotes: string,
    plotSummaries: string,
    campaignContext?: string,
    isMockMode: boolean = false,
    signal?: AbortSignal
): Promise<{ recap: string; looseEnds: string[]; playerFacingRecap: string }> => {
    if (isMockMode) {
        return mockService.generateSessionRecap(sessionNotes, plotSummaries, campaignContext, signal);
    }
    return aiDmCoach.generateSessionRecap(sessionNotes, plotSummaries, campaignContext, signal);
};

export const generateStarterNpcs = (
    worldDescription: string,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal
): Promise<Array<Omit<NPC, 'id' | 'factionId'>>> => {
    if (isMockMode) {
        return mockService.generateStarterNpcs(worldDescription, campaignContext, signal);
    }
    return aiEvocationWizard.generateStarterNpcs(worldDescription, campaignContext, signal);
};

export const generateStarterLocations = (
    worldDescription: string,
    npcs: Array<Omit<NPC, 'id' | 'factionId'>>,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal
): Promise<Array<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>>> => {
    if (isMockMode) {
        return mockService.generateStarterLocations(worldDescription, npcs, campaignContext, signal);
    }
    return aiEvocationWizard.generateStarterLocations(worldDescription, npcs, campaignContext, signal);
};

const SCENE_TYPES: readonly SceneType[] = ['combat', 'social', 'exploration', 'puzzle'];
const SCENE_STATUSES: readonly SceneStatus[] = ['planned', 'in-progress', 'completed'];

/**
 * Mock data returns `scenes[].type` / `scenes[].status` as plain `string`
 * (mockService.ts isn't schema-typed against Scene), so it doesn't
 * structurally satisfy `AdventureForBatchAdd`. This narrows those two
 * fields to their real literal union types (falling back to a sane default
 * if the mock ever returns an unrecognized value) instead of widening
 * `AdventureForBatchAdd` or casting through `any`.
 */
const toAdventureForBatchAdd = (raw: {
    title: string;
    hook: string;
    theme: string;
    level: number;
    scenes: Array<Omit<Scene, 'id' | 'type' | 'status'> & { type: string; status: string }>;
}): AdventureForBatchAdd => ({
    title: raw.title,
    hook: raw.hook,
    theme: raw.theme,
    level: raw.level,
    scenes: raw.scenes.map(scene => ({
        ...scene,
        type: (SCENE_TYPES as string[]).includes(scene.type) ? (scene.type as SceneType) : 'social',
        status: (SCENE_STATUSES as string[]).includes(scene.status) ? (scene.status as SceneStatus) : 'planned',
    })),
});

export const generateStarterAdventure = (
    worldDescription: string,
    npcs: Array<Omit<NPC, 'id' | 'factionId'>>,
    locations: Array<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>>,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal
): Promise<AdventureForBatchAdd> => {
    if (isMockMode) {
        return mockService.generateStarterAdventure(worldDescription, npcs, locations, campaignContext, signal)
            .then(toAdventureForBatchAdd);
    }
    return aiEvocationWizard.generateStarterAdventure(worldDescription, npcs, locations, campaignContext, signal);
};

export const analyzeWritingStyle = (
    samples: string[],
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal
): Promise<string> => {
    if (isMockMode) {
        return mockService.analyzeWritingStyle(samples, campaignContext, signal);
    }
    return aiStyleMatching.analyzeWritingStyle(samples, campaignContext, signal);
};

/**
 * Starts a real-time audio transcription session (AI Scribe). Per
 * CLAUDE.md, this is the only entry point components should import — never
 * `services/ai/audioTranscription` directly — so mock mode is always
 * honoured (finding #42). Pass `isMockMode: true` on the config to route to
 * the mock, which emits canned transcript chunks on a timer and never
 * touches the microphone or the real-time Gemini Live API.
 */
export const startAudioTranscription = (
    config: AudioTranscriptionConfig & { isMockMode?: boolean }
): Promise<AudioTranscriptionSession> => {
    if (config.isMockMode) {
        return mockService.startAudioTranscription(config);
    }
    return aiAudioTranscription.startAudioTranscription(config);
};

export { WorldEvent };

export const generateWorldEvents = (
    campaign: Campaign,
    daysPassed: number,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal
): Promise<WorldEvent[]> => {
    if (isMockMode) {
        return mockService.generateWorldEvents(campaign, daysPassed, campaignContext, signal);
    }
    return aiWorldSimulation.generateWorldEvents(campaign, daysPassed, campaignContext, signal);
};

export const fillItemMechanicsFromRulesText = (
    item: FillItemMechanicsInput,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal,
): Promise<FillItemMechanicsResult> => {
    if (isMockMode) {
        return mockService.fillItemMechanicsFromRulesText(item, campaignContext, signal);
    }
    return aiRealmWeaver.fillItemMechanicsFromRulesText(item, campaignContext, signal);
};

/** A 5.5e stat block drafted from what the GM wrote about an NPC or creature. */
export const generateNpcStatBlock = (
    subject: StatBlockSubject,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal,
): Promise<StatBlock5e> => (isMockMode ? mockService : aiStatBlocks).generateNpcStatBlock(subject, campaignContext, signal);

/** How a creature fights, for a glance mid-combat. */
export const generateNpcTactics = (
    subject: StatBlockSubject,
    block: StatBlock5e,
    isMockMode: boolean = false,
    campaignContext?: string,
    signal?: AbortSignal,
): Promise<TacticsBrief> => (isMockMode ? mockService : aiStatBlocks).generateNpcTactics(subject, block, campaignContext, signal);

/** Summarizes campaign notes and session logs, routing mock mode to the deterministic local digest. */
export const summarizeCampaignNotesAndLogs = (
  notes: Note[],
  sessionLogs: SessionLog[],
  scope: aiNotesCopilot.CampaignNotesDigestScope = 'recent',
  signalOrOptions?: AbortSignal | aiNotesCopilot.NotesCopilotOptions,
  maybeOptions?: aiNotesCopilot.NotesCopilotOptions,
): Promise<aiNotesCopilot.CampaignNotesDigestResult> => {
  const { isMockMode } = aiNotesCopilot.resolveNotesCopilotOptions(signalOrOptions, maybeOptions);
  if (isMockMode) {
    return mockService.summarizeCampaignNotesAndLogs(
      notes,
      sessionLogs,
      scope,
      signalOrOptions,
      maybeOptions,
    );
  }
  return aiNotesCopilot.summarizeCampaignNotesAndLogs(
    notes,
    sessionLogs,
    scope,
    signalOrOptions,
    maybeOptions,
  );
};

/** Answers a question across campaign notes and session logs, routing mock mode to local citation search. */
export const askCampaignNotesAndLogs = (
  question: string,
  notes: Note[],
  sessionLogs: SessionLog[],
  signalOrOptions?: AbortSignal | aiNotesCopilot.NotesCopilotOptions,
  maybeOptions?: aiNotesCopilot.NotesCopilotOptions,
): Promise<aiNotesCopilot.CampaignNotesAskResult> => {
  const { isMockMode } = aiNotesCopilot.resolveNotesCopilotOptions(signalOrOptions, maybeOptions);
  if (isMockMode) {
    return mockService.askCampaignNotesAndLogs(
      question,
      notes,
      sessionLogs,
      signalOrOptions,
      maybeOptions,
    );
  }
  return aiNotesCopilot.askCampaignNotesAndLogs(
    question,
    notes,
    sessionLogs,
    signalOrOptions,
    maybeOptions,
  );
};
