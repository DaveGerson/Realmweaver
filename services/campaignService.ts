
import { produce, current } from 'immer';
import type {
    Campaign,
    Adventure,
    NPC,
    Location,
    Faction,
    Item,
    Scene,
    Article,
    AdventureForBatchAdd,
    SessionLog,
    SessionLogEntryType,
    PlayerCharacter,
    BatchAddData,
    Plot,
    Encounter,
    EncounterPlan,
    SettingType,
    Note,
    DiceRoll,
    PlotSessionStatus,
    Secret,
    Beat,
    DmStyle,
    HistoryEntry,
    SessionLogEntry,
    SessionStage
} from '../types/index';
import { importCampaignFromJsonValidated } from './importExportService';
import { parseCharacterSheetPdf } from './aiService';
import { storageService } from './storageService';
import { autoLinkScenes, linkFactionMentions } from './linking/autoLinker';
import { createDefaultPlayerCharacter, createDefaultScene, createDefaultSession } from '../utils/entityUtils';
import { getSessionAppearanceIds, resolveSceneById } from '../utils/storyDerivations';
import { stageEventKind } from '../utils/stageEvents';
import { resolveSceneLinks, sceneLinkResolver } from './linking/sceneLinks';
import { resolveBatchLinks } from './linking/batchLinks';
import { asPrepared, modulePreparation, PREPARATION_LABELS, withFreshIds, type PreparationKey } from '../utils/modulePreparation';
import { reconcileCampaignMirrors } from '../utils/mirrorReconcile';
import {
    articleFields, cleanRecord, factionFields, itemFields, locationFields, npcFields, playerCharacterFields, sceneFields, sessionLogFields,
    tableRunField,
} from '../utils/recordEntry';
import {
    WRITEBACK_ENTRY_PREFIX, buildDiscoveryEntry, buildOutsideSessionLog, isPlayableSession, migrateRevealFlags, type LegacySecret,
} from '../utils/partyKnowledge';

type AppStatus = 'loading' | 'welcome' | 'selecting' | 'creating' | 'editing';

/** What the GM confirmed when wrapping up a session. */
interface SessionReview {
    campaignId: string;
    sessionId: string;
    appearedNpcIds: readonly string[];
    wrapUp?: Pick<SessionLog, 'recap' | 'playerRecap' | 'looseEnds' | 'plotProgressions'>;
}

export type SaveStatus = 'idle' | 'saved' | 'saving' | 'error' | 'quota-warning';

/** A required string list: a non-array becomes `[]` and non-string entries are filtered out. */
function cleanStringList(raw: unknown): string[] {
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
}

/** An optional string list stays optional: a non-array is dropped and non-string entries are filtered out. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function withCleanStringList(entity: any, field: string): any {
    const raw = entity?.[field];
    if (raw === undefined) return entity;
    if (Array.isArray(raw)) return { ...entity, [field]: cleanStringList(raw) };
    const { [field]: _dropped, ...rest } = entity;
    return rest;
}

/** Beats stay optional: a non-array is dropped, and only beat objects with a text title are kept. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function withCleanBeats(log: any): any {
    if (log.beats === undefined) return log;
    if (!Array.isArray(log.beats)) {
        const { beats: _dropped, ...rest } = log;
        return rest;
    }
    const beats = [];
    for (const beat of log.beats) {
        if (!beat || typeof beat !== 'object' || typeof beat.title !== 'string') continue;
        // The prep sheet trims optional notes. Keep the beat even if its notes are malformed.
        const { notes, ...rest } = beat;
        beats.push(typeof notes === 'string' ? beat : rest);
    }
    return { ...log, beats };
}

/** Deletes and duplicates walk every fight's combatants, so an older save gets the list here. */
function withCombatants(encounter: any): any {
    return { ...encounter, combatants: encounter.combatants || [] };
}

/** Replaces the Secrets' old reveal flags with discovery entries in the Session Logs. */
function _withDiscoveryEntries(campaign: Campaign): Campaign {
    return { ...campaign, ...migrateRevealFlags((campaign.secrets ?? []) as LegacySecret[], campaign.sessionLogs) };
}

/**
 * Migrates a raw, possibly-old-shape array of campaign objects (freshly
 * `JSON.parse`d from localStorage or a backup slot) into the current
 * `Campaign[]` shape: backfills required array fields older/hand-edited saves
 * may be missing, and migrates legacy field names.
 *
 * Shared by every ingestion path that parses persisted campaign JSON
 * (init()'s happy path AND its backup-recovery path) so they cannot drift
 * apart the way init() and importExportService.normaliseRequiredArrays once
 * did (finding #35).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function migrateCampaignsData(campaignsData: any[]): Campaign[] {
    return campaignsData.map(c => _withDiscoveryEntries({
        ...c,
        settingType: c.settingType || 'custom',
        ...(c.tableRun !== undefined && { tableRun: tableRunField(c.tableRun) }),
        plots: (c.plots || []).map((p: any) => ({
            ...p,
            title: p.title || p.name || 'Untitled Plot',
            relatedEntityIds: p.relatedEntityIds || p.keyNpcIds || [],
        })),
        notes: c.notes || [],
        secrets: c.secrets || [],
        articles: (c.articles || []).map((a: any) => ({
            ...cleanRecord('articles', a),
            subArticleIds: a.subArticleIds || [],
            relatedEntityIds: a.relatedEntityIds || [],
        })),
        sessionLogs: (c.sessionLogs || []).map((l: any) => {
            const log = {
                ...cleanRecord('sessionLogs', l),
                structuredNotes: l.structuredNotes || [],
                relatedPlotIds: cleanStringList(l.relatedPlotIds),
                // Backfilled in lockstep with importExportService.normaliseRequiredArrays
                // (finding #35) — goLive()/advanceScene() dereference plannedSceneIds
                // unconditionally once an adventureId is set.
                plannedSceneIds: cleanStringList(l.plannedSceneIds),
                encounterLog: (l.encounterLog || []).map(withCombatants),
            };
            // The Stage is optional, but when present it must be a plain object
            // with a cast array — in lockstep with normaliseRequiredArrays. A
            // primitive or array Stage is meaningless and is dropped.
            if ('stage' in log) {
                if (l.stage && typeof l.stage === 'object' && !Array.isArray(l.stage)) {
                    log.stage = { ...l.stage, npcIds: Array.isArray(l.stage.npcIds) ? l.stage.npcIds : [] };
                } else {
                    delete log.stage;
                }
            }
            // The prep sheet (built on every Session Log editor render) reads these as-is.
            return withCleanBeats(withCleanStringList(withCleanStringList(log, 'plannedNpcIds'), 'plannedLocationIds'));
        }),
        playerCharacters: (c.playerCharacters || []).map((pc: any) => withCleanStringList(cleanRecord('playerCharacters', pc), 'playerFlags')),
        // Backfilled in lockstep with importExportService.normaliseRequiredArrays —
        // ItemDashboard/createItem/duplicateCampaign dereference `items` unconditionally.
        items: (c.items || []).map((i: any) => cleanRecord('items', i)),
        npcs: (c.npcs || []).map((n: any) => ({ ...cleanRecord('npcs', n), relationships: n.relationships || [], history: n.history || [] })),
        locations: (c.locations || []).map((l: any) => withCleanStringList({ ...cleanRecord('locations', l), history: l.history || [] }, 'aspects')),
        // Ensure required array fields exist on factions/adventures too — older or
        // hand-edited/imported saves can be missing these, and CRUD code
        // (_synchronizeNpcFactionLink, deleteFaction, deleteLocation, etc.)
        // assumes they are always present.
        factions: (c.factions || []).map((f: any) => ({ ...cleanRecord('factions', f), memberIds: f.memberIds || [] })),
        adventures: (c.adventures || []).map((a: any) => ({
            ...a,
            scenes: (a.scenes || []).map((s: any) => ({ ...cleanRecord('scenes', s), npcIds: s.npcIds || [] })),
        })),
        // Ensure activeEncounter is initialized if missing in older saves
        activeEncounter: withCombatants(c.activeEncounter || { id: crypto.randomUUID(), round: 1, turnIndex: 0 }),
    }));
}

/** The record id inside a `rec:<collection>/<id>` qualifier. */
const secretRefId = (ref: string): string => ref.replace(/^rec:[^/]*\//, '');

/** The same qualifier naming another record id. */
const withSecretRefId = (ref: string, id: string): string => ref.slice(0, ref.length - secretRefId(ref).length) + id;

/** Reads a File's contents as text via FileReader (works in both browser and jsdom test envs). */
function _readFileAsText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve((event.target?.result as string) ?? '');
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
        reader.readAsText(file);
    });
}

/**
 * Finding #38: `importExportService.validateImportedCampaign` (owned by
 * wp-b-import-export) doesn't know about the legacy `plots[].name` /
 * `plots[].keyNpcIds` shape — its generic title-entity validator auto-names
 * an untitled plot "Unnamed Plot N" and its array-normaliser resets a missing
 * `relatedEntityIds` to `[]`, which happens BEFORE campaignService ever sees
 * the data and permanently destroys the legacy field values. `init()` (via
 * `migrateCampaignsData`) migrates this exact legacy shape correctly because
 * it reads localStorage JSON directly, with no intervening validator.
 *
 * To make the import path apply the identical migration without editing
 * `importExportService.ts` (out of scope for wp-a-persistence), this rewrites
 * the raw file contents BEFORE handing them to `importCampaignFromJsonValidated`
 * — by the time the validator sees the plot, `title`/`relatedEntityIds` are
 * already populated exactly as `migrateCampaignsData` would have set them, so
 * the validator's own fallback naming never has a reason to fire.
 * Falls back to the original file untouched if it isn't valid JSON (the
 * validator's own parse-error handling still applies unchanged) or contains
 * no `plots` array.
 */
async function _preMigrateLegacyPlotFields(file: File): Promise<File> {
    let raw: string;
    try {
        raw = await _readFileAsText(file);
    } catch {
        return file;
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return file; // Let importCampaignFromJsonValidated report the parse error as usual.
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return file;
    const data = parsed as Record<string, unknown>;
    if (!Array.isArray(data.plots)) return file;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data.plots = (data.plots as any[]).map((p) => {
        if (!p || typeof p !== 'object') return p;
        return {
            ...p,
            title: p.title || p.name || undefined,
            relatedEntityIds: p.relatedEntityIds || p.keyNpcIds || undefined,
        };
    });

    return new File([JSON.stringify(data)], file.name, { type: file.type || 'application/json' });
}

export type CampaignState = {
  campaigns: Campaign[];
  activeCampaignId: string | null;
  appStatus: AppStatus;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  /** True when another browser tab has modified campaign data since this tab last saved. */
  conflictDetected: boolean;
  /**
   * True when init() had to recover the campaign library from a rotating
   * backup slot because the primary saved payload failed to parse (finding
   * #1 / idx7). The GM is silently continuing from a slightly older
   * snapshot unless this is surfaced — a dismissible banner (owned by
   * wp-e-app-shell) should read this and call
   * `campaignService.dismissBackupRecoveryNotice()`.
   */
  recoveredFromBackup: boolean;
};

/**
 * Creates an isolated, fully functional campaign store.
 * This factory pattern allows the main app to use a singleton instance
 * while enabling isolated instances for testing.
 */
const NON_TEXT_INPUTS = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image', 'range', 'color']);

/**
 * Blurs the focused field if it holds typed text (a text input, a textarea, a select, an
 * editable region), so its `onBlur` commit runs before the page goes away. A
 * focused button or other control is left alone. Returns the field it blurred.
 */
function blurFocusedTextField(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return null;
    const holdsText =
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(el.type)) ||
        el.isContentEditable;
    if (!holdsText) return null;
    el.blur();
    return el;
}

/** Gives a field blurred on hide its focus back, unless focus has gone somewhere else since. */
function refocusField(el: HTMLElement | null): void {
    if (!el || !el.isConnected || typeof document === 'undefined') return;
    const now = document.activeElement;
    if (now && now !== document.body) return;
    el.focus({ preventScroll: true });
}

export function createCampaignStore(config: { persist?: boolean } = {}) {
    const shouldPersist = config.persist ?? true;
    const AUTO_SAVE_DELAY_MS = 2000;
    // Bounded max-wait (finding #8): even if edits keep re-arming the 2s
    // debounce (e.g. continuous typing in a textarea), force a flush this
    // often so a long uninterrupted burst is never entirely lost.
    const AUTO_SAVE_MAX_WAIT_MS = 10000;

    let state: CampaignState = {
        campaigns: [],
        activeCampaignId: null,
        appStatus: 'loading',
        saveStatus: 'idle',
        lastSavedAt: null,
        conflictDetected: false,
        recoveredFromBackup: false,
    };

    let saveTimeout: any = null;
    let maxWaitTimeout: any = null;
    // Finding idx7: monotonic token guarding against a stale in-flight
    // persistToStorage() call clobbering saveStatus/lastSavedAt after a
    // newer save has already completed.
    let saveSequenceToken = 0;
    // Finding idx6: disposer for init()'s window/document listeners + the
    // storageService conflict subscription, so a re-`init()` call (or a
    // caller that wants to tear a store down) doesn't leave a prior
    // registration's closures still firing alongside a new one.
    let _disposeInit: (() => void) | null = null;

    const CAMPAIGNS_STORAGE_KEY = 'realmweaver-campaigns';
    const ACTIVE_CAMPAIGN_ID_KEY = 'realmweaver-active-campaign-id';

    const listeners = new Set<() => void>();

    const notify = () => {
        listeners.forEach(listener => listener());
    };

    // Internal update that changes state but DOES NOT trigger auto-save
    // Used for updating 'saveStatus' or 'appStatus' without creating a save loop
    const _internalUpdate = (updater: (draft: CampaignState) => void) => {
        state = produce(state, updater);
        notify();
    };

    /**
     * Writes state to storage. The primary `localStorage.setItem` calls (via
     * storageService.save) happen synchronously, before the first `await` —
     * that's what lets `flushPendingSaveSync()` (finding #8, unload flush)
     * guarantee data is on disk by the time a `pagehide`/`beforeunload`
     * handler returns, even though this function is `async` overall.
     *
     * The `await` below (finding #9) waits for DURABLE confirmation of the
     * write — for a plain localStorage write that's immediate, but for a
     * quota-fallback IndexedDB write it's the real async completion. Only
     * once that resolves do we stamp `lastSavedAt` / report a non-error
     * status; a write that never durably lands (e.g. IndexedDB unavailable
     * in private browsing) now surfaces `saveStatus: 'error'` instead of a
     * false "saved"/"quota-warning".
     */
    const persistToStorage = async () => {
        if (!shouldPersist || state.appStatus === 'loading') {
            return;
        }

        // Finding #13 (blocker): while a cross-tab conflict is flagged and
        // unresolved, this tab's in-memory snapshot may be stale relative to
        // what the other tab already wrote. Refuse to save until the user
        // resolves it via resolveConflict('reload' | 'overwrite') — writing
        // now would silently clobber the other tab's newer data.
        if (state.conflictDetected) {
            // A caller (saveCampaign) may have optimistically flipped the
            // status to 'saving' — reset it so the header indicator doesn't
            // spin forever while the write is deliberately withheld.
            if (state.saveStatus === 'saving') {
                _internalUpdate(draft => { draft.saveStatus = 'idle'; });
            }
            return;
        }

        // Finding idx7 (verifier follow-up on #9): persistToStorage is async
        // and fire-and-forget from several call sites (scheduleSave's
        // setTimeout, the max-wait timer, flushPendingSaveSync,
        // saveCampaign). If a slow write is still awaiting durability
        // confirmation when a LATER save already completed, the slow one's
        // `_internalUpdate` could stamp `saveStatus`/`lastSavedAt` after the
        // newer, more-current result — reporting stale information. A
        // monotonically increasing token lets only the newest in-flight
        // write's completion actually update state.
        const myToken = ++saveSequenceToken;
        const isStillCurrent = () => myToken === saveSequenceToken;

        const campaignsResult = storageService.save(
            CAMPAIGNS_STORAGE_KEY,
            JSON.stringify(state.campaigns)
        );

        let activeIdResult: { success: boolean; quotaWarning: boolean; error?: string; pending?: Promise<void> } =
            { success: true, quotaWarning: false, pending: Promise.resolve() };
        if (state.activeCampaignId) {
            // Finding #0 refinement: the active-campaign-id is a tiny scalar —
            // rotating a 3-slot backup history for it is pure overhead (and
            // used to corrupt the campaigns key's OWN backup buffer before
            // slots were namespaced per-key). Opt it out of backups entirely.
            activeIdResult = storageService.save(
                ACTIVE_CAMPAIGN_ID_KEY,
                state.activeCampaignId,
                { skipBackup: true }
            );
        } else {
            storageService.remove(ACTIVE_CAMPAIGN_ID_KEY);
        }

        const overallSuccess = campaignsResult.success && activeIdResult.success;
        const quotaWarning = campaignsResult.quotaWarning || activeIdResult.quotaWarning;

        if (!overallSuccess) {
            console.error('[campaignService] Failed to save state:', campaignsResult.error);
            if (isStillCurrent()) {
                _internalUpdate(draft => {
                    draft.saveStatus = 'error';
                });
            }
            return;
        }

        try {
            await Promise.all([
                campaignsResult.pending ?? Promise.resolve(),
                activeIdResult.pending ?? Promise.resolve(),
            ]);
        } catch (err) {
            console.error('[campaignService] Save was not durably confirmed:', err);
            if (isStillCurrent()) {
                _internalUpdate(draft => {
                    draft.saveStatus = 'error';
                });
            }
            return;
        }

        if (isStillCurrent()) {
            _internalUpdate(draft => {
                draft.saveStatus = quotaWarning ? 'quota-warning' : 'saved';
                draft.lastSavedAt = new Date().toISOString();
            });
        }
        if (quotaWarning) {
            console.warn('[campaignService] Save succeeded via IndexedDB fallback — localStorage quota exceeded.');
        } else if (import.meta.env.DEV) {
            // Success-path logging is dev-only — autosave fires every few seconds
            // of typing, and the saveStatus/lastSavedAt state stamped above
            // already drives the user-facing indicator.
            console.debug('[campaignService] autosaved');
        }
    };

    const scheduleSave = () => {
        if (!shouldPersist) return;

        // Update status to saving immediately
        _internalUpdate(draft => {
            draft.saveStatus = 'saving';
        });

        // Debounce the actual write
        if (saveTimeout) {
            clearTimeout(saveTimeout);
        }
        saveTimeout = setTimeout(() => {
            saveTimeout = null;
            if (maxWaitTimeout) {
                clearTimeout(maxWaitTimeout);
                maxWaitTimeout = null;
            }
            persistToStorage();
        }, AUTO_SAVE_DELAY_MS);

        // Arm the max-wait timer only for the FIRST pending change in a burst
        // (finding #8) — re-arming it on every keystroke would defeat the
        // point, since it needs to fire on a fixed cadence regardless of
        // continued activity.
        if (!maxWaitTimeout) {
            maxWaitTimeout = setTimeout(() => {
                maxWaitTimeout = null;
                if (saveTimeout) {
                    clearTimeout(saveTimeout);
                    saveTimeout = null;
                }
                persistToStorage();
            }, AUTO_SAVE_MAX_WAIT_MS);
        }
    };

    /**
     * Flushes any pending debounced save immediately and synchronously
     * (finding #8). Used by the page-lifecycle handlers registered in init()
     * so navigating away / closing the tab never discards an uncommitted
     * burst of edits still waiting out the debounce window.
     */
    const flushPendingSaveSync = () => {
        if (!shouldPersist) return;
        // Finding #0 refinement: only actually persist when a save was
        // genuinely pending. A real unload fires `visibilitychange`,
        // `pagehide` AND `beforeunload` in quick succession — without this
        // guard the first flush does the real work and the next two fire a
        // redundant save each, rotating fresh (identical) copies through the
        // backup buffer and evicting older, actually-useful generations.
        const hadPendingSave = saveTimeout !== null || maxWaitTimeout !== null;
        if (saveTimeout) {
            clearTimeout(saveTimeout);
            saveTimeout = null;
        }
        if (maxWaitTimeout) {
            clearTimeout(maxWaitTimeout);
            maxWaitTimeout = null;
        }
        if (!hadPendingSave) return;
        // Fire-and-forget: the synchronous localStorage write inside happens
        // before this call returns; the rest (durability confirmation) can
        // resolve after the page has started unloading.
        void persistToStorage();
    };

    // Public update that triggers the auto-save workflow
    const updateState = (updater: (draft: CampaignState) => void) => {
        state = produce(state, updater);
        notify();
        scheduleSave();
    };

    // The campaign a write targets: `inDocument`'s pin while one runs, else the open campaign. Every
    // store write resolves its campaign here, so each one honours the pin with no change of its own.
    let pinnedDocId: string | null = null;
    const getActiveCampaignFromState = (currentState: CampaignState) => {
        const docId = pinnedDocId ?? currentState.activeCampaignId;
        if (!docId) return null;
        return currentState.campaigns.find(c => c.id === docId) || null;
    }

    // --- The Stage helpers (unstructured play; see the "Stage & scene menu" methods) ---

    /** The live session on the given (draft) state, or null when nothing is live. */
    const _getActiveSession = (currentState: CampaignState): SessionLog | null => {
        const campaign = getActiveCampaignFromState(currentState);
        if (!campaign?.activeSessionId) return null;
        return campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId) ?? null;
    };

    /** Returns the session's Stage, creating an empty one on first use. */
    const _ensureStage = (session: SessionLog): SessionStage => {
        if (!session.stage) session.stage = { npcIds: [] };
        return session.stage;
    };

    /** Appends an auto-generated running-log entry — same shape `addAutoEvent` writes. */
    const _pushAutoEntry = (
        session: SessionLog,
        type: SessionLogEntryType,
        content: string,
        taggedEntityIds: string[] = [],
        stageEvent: SessionLogEntry['stageEvent'] = 'other',
    ) => {
        if (!session.structuredNotes) session.structuredNotes = [];
        session.structuredNotes.push({
            id: crypto.randomUUID(),
            timestamp: new Date().toISOString(),
            content,
            taggedEntityIds,
            type,
            ...(type === 'scene-transition' && { stageEvent }),
            isImportant: false,
        });
    };

    /** Logs an appearance for each NPC the GM named at wrap-up that the log does not already show. */
    const _logAppearances = (campaign: Campaign, session: SessionLog, npcIds: readonly string[]) => {
        const logged = getSessionAppearanceIds(campaign, session);
        for (const npc of campaign.npcs) {
            if (!npcIds.includes(npc.id) || logged.has(npc.id)) continue;
            _pushAutoEntry(session, 'npc-appearance', `${npc.name} appeared during this session.`, [npc.id]);
        }
    };

    /** The one log for what the party learned while no session was live, made on first use. */
    const _ensureOutsideSessionLog = (campaign: Campaign): SessionLog => {
        if (!campaign.sessionLogs) campaign.sessionLogs = [];
        if (!campaign.sessionLogs.some(log => !isPlayableSession(log))) campaign.sessionLogs.push(buildOutsideSessionLog());
        return campaign.sessionLogs.find(log => !isPlayableSession(log))!;
    };

    /** Entering a prepped scene: the scene now says where the party is, so the Stage empties. */
    const _resetStageForScene = (session: SessionLog) => {
        session.stage = { npcIds: [] };
    };

    /**
     * Leaving a scene: the script ends but the room persists. Seeds the Stage
     * with the scene's place and cast (using the same session-roster rule the
     * Session Runner renders with — `plannedNpcIds` / `plannedLocationIds`
     * win over the scene's own links when present, finding #26) merged with
     * whoever the DM had already added to the Stage.
     */
    const _seedStageFromScene = (session: SessionLog, scene: Scene) => {
        const castIds = session.plannedNpcIds ?? scene.npcIds ?? [];
        const priorStageIds = session.stage?.npcIds ?? [];
        const locationAllowed = !!scene.locationId
            && (!session.plannedLocationIds || session.plannedLocationIds.includes(scene.locationId));
        session.stage = {
            locationId: locationAllowed ? scene.locationId : undefined,
            npcIds: Array.from(new Set([...castIds, ...priorStageIds])),
        };
    };

    // --- Relationship Management & Validation Helpers ---

    const _synchronizeNpcFactionLink = (draftCampaign: Campaign, npcId: string, oldFactionId?: string, newFactionId?: string) => {
        if (oldFactionId === newFactionId) return;

        if (oldFactionId) {
            const oldFaction = draftCampaign.factions.find(f => f.id === oldFactionId);
            if (oldFaction) oldFaction.memberIds = oldFaction.memberIds.filter(id => id !== npcId);
        }
        if (newFactionId) {
            const newFaction = draftCampaign.factions.find(f => f.id === newFactionId);
            if (newFaction && !newFaction.memberIds.includes(npcId)) newFaction.memberIds.push(npcId);
        }
    };

    /** A `rec:<collection>/<id>` qualifier lives only as long as the bare link it qualifies. */
    const _pruneSecretRefs = (secret: Secret) => {
        if (!secret.linkedEntityRefs) return;
        const linked = new Set(secret.linkedEntityIds ?? []);
        secret.linkedEntityRefs = secret.linkedEntityRefs.filter(ref => linked.has(secretRefId(ref)));
    };

    /**
     * Sweeps every known cross-entity reference array/field for a deleted
     * entity's id and strips it out. Safe to call unconditionally for any
     * deleted entity type (NPC, Location, Faction, Item, Plot, etc.) since it
     * only ever matches by exact id equality — entities that never reference
     * the deleted id are left untouched.
     *
     * Covers: NPC relationships + mentionedEntityIds, Location/Faction/Scene
     * mentionedEntityIds, NPC/Location history[].referenceId (nulled to a
     * 'manual' entry rather than filtered — the timeline row itself stays),
     * Plot relatedEntityIds + mentionedEntityIds, NPC knowsPlayerHistory
     * rows, Item holderId, Location lair.of, player characters'
     * storyProfile ties (link only), the prepared, archived and live fights
     * (`purgeEncounterRefs`), Article relatedEntityIds +
     * mentionedEntityIds, SessionLog relatedPlotIds + plotProgressions
     * (for when the deleted entity is a Plot), Faction
     * leaderId/headquartersLocationId, Location.connections, Secret
     * linkedEntityIds + linkedEntityRefs, SessionLog
     * structuredNotes[].taggedEntityIds + plannedNpcIds + plannedLocationIds,
     * and Campaign.pinnedEntities (finding #10).
     *
     * Called by `makeEntityCrud`'s `remove` for EVERY factory-built entity
     * type (so a new type cannot forget it), plus the bespoke `deleteScene`
     * and `deleteAdventure`'s per-scene sweep (verifier follow-up on #10:
     * several delete paths once skipped this sweep, so e.g. a deleted scene's
     * id survived in every mentionedEntityIds array and a deleted
     * note/secret/session-log/PC id survived in pinnedEntities forever).
     */
    const _purgeEntityReferences = (draftCampaign: Campaign, entityId: string) => {
        // History rows keep their summary but drop the dangling pointer —
        // EntityHistoryManager would otherwise render a permanent
        // 'Unknown Session'/'Unknown' link to a target that no longer exists.
        const purgeHistoryRefs = (history?: HistoryEntry[]) => {
            (history || []).forEach(h => {
                if (h.referenceId === entityId) {
                    h.referenceId = undefined;
                    h.referenceType = 'manual';
                }
            });
        };

        /** A fight keeps its history; only its links to the deleted record go. */
        const purgeEncounterRefs = (encounter: Encounter) => {
            if (encounter.sessionId === entityId) encounter.sessionId = undefined;
            if (encounter.sceneId === entityId) encounter.sceneId = undefined;
            if (encounter.encounterPlan?.locationId === entityId) encounter.encounterPlan.locationId = undefined;
            encounter.combatants.forEach(c => {
                if (c.npcId === entityId) c.npcId = undefined;
            });
        };

        draftCampaign.npcs.forEach(npc => {
            if (npc.relationships) {
                npc.relationships = npc.relationships.filter(r => r.targetId !== entityId);
            }
            if (npc.knowsPlayerHistory) {
                npc.knowsPlayerHistory = npc.knowsPlayerHistory.filter(row => row.playerId !== entityId);
            }
            if (npc.mentionedEntityIds) {
                npc.mentionedEntityIds = npc.mentionedEntityIds.filter(id => id !== entityId);
            }
            purgeHistoryRefs(npc.history);
        });

        draftCampaign.locations.forEach(loc => {
            if (loc.mentionedEntityIds) {
                loc.mentionedEntityIds = loc.mentionedEntityIds.filter(id => id !== entityId);
            }
            if (loc.connections) {
                loc.connections = loc.connections.filter(c => c.targetLocationId !== entityId);
            }
            if (loc.lair?.of === entityId) {
                loc.lair = loc.lair.regionalEffects ? { regionalEffects: loc.lair.regionalEffects } : undefined;
            }
            purgeHistoryRefs(loc.history);
        });

        draftCampaign.factions.forEach(faction => {
            if (faction.mentionedEntityIds) {
                faction.mentionedEntityIds = faction.mentionedEntityIds.filter(id => id !== entityId);
            }
            if (faction.leaderId === entityId) {
                faction.leaderId = undefined;
            }
            if (faction.headquartersLocationId === entityId) {
                faction.headquartersLocationId = undefined;
            }
        });

        draftCampaign.adventures.forEach(adv => {
            adv.scenes.forEach(scene => {
                if (scene.mentionedEntityIds) {
                    scene.mentionedEntityIds = scene.mentionedEntityIds.filter(id => id !== entityId);
                }
                if (scene.encounter?.locationId === entityId) scene.encounter.locationId = undefined;
            });
        });

        (draftCampaign.plots || []).forEach(plot => {
            if (plot.relatedEntityIds) {
                plot.relatedEntityIds = plot.relatedEntityIds.filter(id => id !== entityId);
            }
            if (plot.mentionedEntityIds) {
                plot.mentionedEntityIds = plot.mentionedEntityIds.filter(id => id !== entityId);
            }
        });

        draftCampaign.items.forEach(item => {
            if (item.holderId === entityId) {
                item.holderId = undefined;
                item.holderKind = undefined;
            }
        });

        (draftCampaign.playerCharacters || []).forEach(pc => {
            pc.storyProfile?.ties.forEach(tie => {
                if (tie.localEntityId === entityId) tie.localEntityId = undefined;
            });
        });

        if (draftCampaign.activeEncounter) purgeEncounterRefs(draftCampaign.activeEncounter);

        draftCampaign.articles.forEach(article => {
            if (article.relatedEntityIds) {
                article.relatedEntityIds = article.relatedEntityIds.filter(id => id !== entityId);
            }
            if (article.mentionedEntityIds) {
                article.mentionedEntityIds = article.mentionedEntityIds.filter(id => id !== entityId);
            }
        });

        (draftCampaign.sessionLogs || []).forEach(log => {
            if (log.relatedPlotIds) {
                log.relatedPlotIds = log.relatedPlotIds.filter(id => id !== entityId);
            }
            if (log.plotProgressions && entityId in log.plotProgressions) {
                delete log.plotProgressions[entityId];
            }
            if (log.structuredNotes) {
                log.structuredNotes.forEach(entry => {
                    if (entry.taggedEntityIds) {
                        entry.taggedEntityIds = entry.taggedEntityIds.filter(id => id !== entityId);
                    }
                });
            }
            // Finding idx1/idx2 (verifier follow-up on #10/#26): session-prep
            // planned rosters are id-bearing arrays too — an NPC/Location
            // deleted after a session is prepped otherwise stays listed as
            // "planned" forever.
            if (log.plannedNpcIds) {
                log.plannedNpcIds = log.plannedNpcIds.filter(id => id !== entityId);
            }
            if (log.plannedLocationIds) {
                log.plannedLocationIds = log.plannedLocationIds.filter(id => id !== entityId);
            }
            // The Stage (unstructured play) is id-bearing too: a deleted NPC
            // must leave the room, and a deleted place must not stay "here".
            if (log.stage) {
                if (log.stage.locationId === entityId) {
                    log.stage.locationId = undefined;
                }
                if (log.stage.npcIds) {
                    log.stage.npcIds = log.stage.npcIds.filter(id => id !== entityId);
                }
            }
            (log.encounterLog || []).forEach(purgeEncounterRefs);
        });

        (draftCampaign.secrets || []).forEach(secret => {
            if (secret.linkedEntityIds) {
                secret.linkedEntityIds = secret.linkedEntityIds.filter(id => id !== entityId);
            }
            _pruneSecretRefs(secret);
            // E1 mystery edge: deleting a revelation must clear the edge on
            // every clue that points at it (the edge is one-directional —
            // deleting a clue never touches the revelation it supports).
            if (secret.revealsSecretId === entityId) {
                secret.revealsSecretId = undefined;
            }
        });

        if (draftCampaign.pinnedEntities) {
            draftCampaign.pinnedEntities = draftCampaign.pinnedEntities.filter(p => p.id !== entityId);
        }
    };

    // --- Generic Entity CRUD Factory (X1) ---
    //
    // Every top-level entity collection gets its create/update/delete triplet
    // from `makeEntityCrud`, so the integrity rules below are enforced in ONE
    // place instead of being hand-copied per entity type:
    //   - create: fresh UUID, `build` normalisation, collection lazily
    //     created for optional arrays, returns the new id (even with no
    //     active campaign — callers use it for selection).
    //   - update: unknown id / no active campaign is a no-op; `canUpdate` can
    //     veto the whole update (state unchanged); `onUpdate` sees the
    //     pre-update snapshot for bidirectional syncing.
    //   - delete: unknown id is a no-op; otherwise `onDelete` (type-specific
    //     unlinking) → `_purgeEntityReferences` (ALWAYS — a new entity type
    //     cannot forget it) → removal from the collection.
    // Scenes are nested under adventures and keep bespoke methods below.

    /** Top-level Campaign arrays managed by `makeEntityCrud`. */
    type EntityCollectionKey =
        | 'npcs' | 'locations' | 'factions' | 'items' | 'articles' | 'adventures'
        | 'sessionLogs' | 'playerCharacters' | 'plots' | 'notes' | 'secrets';
    type EntityOf<K extends EntityCollectionKey> = NonNullable<Campaign[K]>[number];

    interface EntityCrudSpec<T extends { id: string }, TInput> {
        /** Pure normalisation of the caller's data (runs outside the draft). */
        build?: (data: TInput) => Omit<T, 'id'>;
        /** Runs inside the draft just before insertion; may mutate `entity`. */
        onCreate?: (campaign: Campaign, entity: T) => void;
        /** Return false to reject the update entirely (state left unchanged). */
        canUpdate?: (campaign: Campaign, id: string, updates: Partial<T>) => boolean;
        /** Transforms the patch before it is applied (e.g. stamping lastModified). */
        prepareUpdate?: (updates: Partial<T>) => Partial<T>;
        /** Runs after the patch is applied; `previous` is the pre-update shallow snapshot. */
        onUpdate?: (campaign: Campaign, entity: T, previous: T) => void;
        /** Type-specific unlinking, run before the reference purge and removal. */
        onDelete?: (campaign: Campaign, entity: T) => void;
    }

    function makeEntityCrud<K extends EntityCollectionKey, TInput = Omit<EntityOf<K>, 'id'>>(
        key: K,
        spec: EntityCrudSpec<EntityOf<K>, TInput> = {},
    ) {
        type T = EntityOf<K>;
        const list = (c: Campaign) => c[key] as T[] | undefined;
        const findIn = (c: Campaign, id: string) => list(c)?.find(e => e.id === id);

        return {
            create(data: TInput): string {
                const built = spec.build ? spec.build(data) : (data as unknown as Omit<T, 'id'>);
                const entity = { ...built, id: crypto.randomUUID() } as T;
                updateState(draft => {
                    const campaign = getActiveCampaignFromState(draft);
                    if (!campaign) return;
                    spec.onCreate?.(campaign, entity);
                    const collection = list(campaign);
                    if (collection) collection.push(entity);
                    else (campaign as Record<K, T[]>)[key] = [entity];
                });
                return entity.id;
            },
            update(id: string, updates: Partial<T>): void {
                updateState(draft => {
                    const campaign = getActiveCampaignFromState(draft);
                    if (!campaign) return;
                    const entity = findIn(campaign, id);
                    if (!entity) return;
                    if (spec.canUpdate && !spec.canUpdate(campaign, id, updates)) return;
                    const previous = { ...entity };
                    Object.assign(entity, spec.prepareUpdate ? spec.prepareUpdate(updates) : updates);
                    spec.onUpdate?.(campaign, entity, previous);
                });
            },
            remove(id: string): void {
                updateState(draft => {
                    const campaign = getActiveCampaignFromState(draft);
                    if (!campaign) return;
                    const entity = findIn(campaign, id);
                    if (!entity) return;
                    spec.onDelete?.(campaign, entity);
                    _purgeEntityReferences(campaign, id);
                    const collection = list(campaign)!;
                    collection.splice(collection.findIndex(e => e.id === id), 1);
                });
            },
        };
    }
    /**
     * Parent/child tree integrity shared by the Location and Article
     * hierarchies (the two were hand-duplicated before X1). The accessors keep
     * this independent of the concrete `parentXId` / `subXIds` field names.
     *
     * - `isParentingAllowed` walks the proposed parent's ancestor chain and
     *   rejects a move that would make the child its own ancestor. A visited
     *   guard stops a PRE-EXISTING cycle (importable — the import validator
     *   checks ids, not referential integrity) from turning the walk into an
     *   infinite loop; such a cycle cannot include childId (that returns false
     *   first), so attaching under it creates no NEW cycle.
     * - `synchronize` keeps the parent's child-id list in lockstep with the
     *   child's parent pointer.
     * - `hooks` plugs both into `makeEntityCrud`: a rejected re-parent aborts
     *   the whole update (state unchanged), a delete detaches from the parent
     *   and orphans (un-parents) every child.
     */
    const makeHierarchy = <T extends { id: string }>(opts: {
        label: string;
        list: (c: Campaign) => T[];
        getParentId: (e: Partial<T>) => string | undefined;
        setParentId: (e: T, id: string | undefined) => void;
        getChildIds: (e: T) => string[] | undefined;
        setChildIds: (e: T, ids: string[]) => void;
    }) => {
        const { label, list, getParentId, setParentId, getChildIds, setChildIds } = opts;
        const find = (c: Campaign, id: string) => list(c).find(e => e.id === id);

        const isParentingAllowed = (draftCampaign: Campaign, childId: string, newParentId: string): boolean => {
            const visited = new Set<string>();
            let currentId: string | undefined = newParentId;
            while (currentId) {
                if (currentId === childId) return false; // Cycle detected
                if (visited.has(currentId)) return true;
                visited.add(currentId);
                const current = find(draftCampaign, currentId);
                if (!current) return true;
                currentId = getParentId(current);
            }
            return true;
        };

        const synchronize = (draftCampaign: Campaign, childId: string, oldParentId?: string, newParentId?: string) => {
            if (oldParentId === newParentId) return;
            const oldParent = oldParentId ? find(draftCampaign, oldParentId) : undefined;
            if (oldParent) setChildIds(oldParent, (getChildIds(oldParent) || []).filter(id => id !== childId));
            const newParent = newParentId ? find(draftCampaign, newParentId) : undefined;
            if (newParent) {
                const children = getChildIds(newParent) || [];
                if (!children.includes(childId)) setChildIds(newParent, [...children, childId]);
            }
        };

        const hooks: Pick<EntityCrudSpec<T, never>, 'onCreate' | 'canUpdate' | 'onUpdate' | 'onDelete'> = {
            onCreate: (campaign, entity) => {
                const parentId = getParentId(entity);
                if (parentId) synchronize(campaign, entity.id, undefined, parentId);
            },
            canUpdate: (campaign, id, updates) => {
                const newParentId = getParentId(updates);
                if (newParentId && !isParentingAllowed(campaign, id, newParentId)) {
                    console.error(`Invalid parenting update for ${label} ${id}: would create a circular dependency.`);
                    return false;
                }
                return true;
            },
            onUpdate: (campaign, entity, previous) =>
                synchronize(campaign, entity.id, getParentId(previous), getParentId(entity)),
            onDelete: (campaign, entity) => {
                synchronize(campaign, entity.id, getParentId(entity), undefined);
                (getChildIds(entity) || []).forEach(childId => {
                    const child = find(campaign, childId);
                    if (child) setParentId(child, undefined);
                });
            },
        };

        return { isParentingAllowed, synchronize, hooks };
    };

    const locationTree = makeHierarchy<Location>({
        label: 'Location',
        list: c => c.locations,
        getParentId: l => l.parentLocationId,
        setParentId: (l, id) => { l.parentLocationId = id; },
        getChildIds: l => l.subLocationIds,
        setChildIds: (l, ids) => { l.subLocationIds = ids; },
    });
    const articleTree = makeHierarchy<Article>({
        label: 'Article',
        list: c => c.articles,
        getParentId: a => a.parentArticleId,
        setParentId: (a, id) => { a.parentArticleId = id; },
        getChildIds: a => a.subArticleIds,
        setChildIds: (a, ids) => { a.subArticleIds = ids; },
    });
    const _isLocationParentingAllowed = locationTree.isParentingAllowed;

    // --- Per-entity CRUD specs (only the rules that differ per type) ---

    const npcCrud = makeEntityCrud('npcs', {
        build: data => ({ ...data, relationships: data.relationships || [], history: data.history || [] }),
        onCreate: (campaign, npc) => {
            // Drop a factionId that doesn't resolve to an existing faction in
            // this campaign (e.g. a chat-generator preview's synthetic
            // 'preview' id) rather than persisting a dangling reference.
            if (npc.factionId && !campaign.factions.some(f => f.id === npc.factionId)) {
                npc.factionId = undefined;
            }
            if (npc.factionId) _synchronizeNpcFactionLink(campaign, npc.id, undefined, npc.factionId);
        },
        onUpdate: (campaign, npc, previous) => {
            if (npc.factionId !== previous.factionId && !campaign.factions.some(f => f.id === npc.factionId)) {
                npc.factionId = undefined;
            }
            _synchronizeNpcFactionLink(campaign, npc.id, previous.factionId, npc.factionId);
        },
        onDelete: (campaign, npc) => {
            _synchronizeNpcFactionLink(campaign, npc.id, npc.factionId, undefined);
            campaign.adventures.forEach(adv => adv.scenes.forEach(scene => {
                scene.npcIds = scene.npcIds.filter(npcId => npcId !== npc.id);
            }));
        },
    });

    const locationCrud = makeEntityCrud('locations', {
        ...locationTree.hooks,
        build: data => ({ ...data, history: data.history || [], subLocationIds: data.subLocationIds || [] }),
        onDelete: (campaign, location) => {
            locationTree.hooks.onDelete!(campaign, location);
            campaign.adventures.forEach(adv => adv.scenes.forEach(scene => {
                if (scene.locationId === location.id) scene.locationId = undefined;
            }));
        },
    });

    /**
     * Applies a member list written on the faction to the NPCs it names: a listed NPC leaves its old
     * faction and joins this one, an NPC taken off the list leaves, an unknown id is dropped.
     */
    const _applyFactionMembers = (campaign: Campaign, faction: Faction) => {
        const members = new Set(faction.memberIds.filter(id => campaign.npcs.some(n => n.id === id)));
        faction.memberIds = [...members];
        campaign.npcs.forEach(npc => {
            if (members.has(npc.id) && npc.factionId !== faction.id) {
                _synchronizeNpcFactionLink(campaign, npc.id, npc.factionId, undefined);
                npc.factionId = faction.id;
            } else if (!members.has(npc.id) && npc.factionId === faction.id) {
                npc.factionId = undefined;
            }
        });
    };

    const factionCrud = makeEntityCrud('factions', {
        build: data => ({ ...data, memberIds: data.memberIds || [] }),
        onCreate: _applyFactionMembers,
        onUpdate: (campaign, faction, previous) => {
            // Only an edited list moves NPCs: a form that saves the whole faction repeats the list it was given.
            const isSameList = faction.memberIds.length === previous.memberIds.length
                && faction.memberIds.every((id, i) => id === previous.memberIds[i]);
            if (!isSameList) _applyFactionMembers(campaign, faction);
        },
        onDelete: (campaign, faction) => {
            campaign.npcs.forEach(npc => {
                if (npc.factionId === faction.id) npc.factionId = undefined;
            });
            campaign.locations.forEach(loc => {
                if (loc.controllingFactionId === faction.id) loc.controllingFactionId = undefined;
            });
        },
    });

    const itemCrud = makeEntityCrud('items', {
        // The kind says which collection `holderId` points into, so it goes when the holder goes.
        prepareUpdate: updates => ('holderId' in updates && !updates.holderId
            ? { ...updates, holderId: undefined, holderKind: undefined }
            : updates),
    });

    const articleCrud = makeEntityCrud('articles', articleTree.hooks);

    const adventureCrud = makeEntityCrud<'adventures', AdventureForBatchAdd>('adventures', {
        build: adventureData => ({
            title: adventureData.title,
            hook: adventureData.hook,
            theme: adventureData.theme,
            level: adventureData.level,
            // The real provider's sceneSchema (and the RealmChat draft-adventure
            // path, which has no postProcess step at all) omit
            // npcIds/status/skillChecks (finding #7 and its verifier follow-up).
            // Build from createDefaultScene() and spread the AI data over it so
            // every Scene field is normalised in one move, including any future
            // field this type gains.
            scenes: (adventureData.scenes || []).map(sceneData => ({
                ...createDefaultScene(),
                ...sceneData,
                id: crypto.randomUUID(),
                npcIds: sceneData.npcIds ?? [],
                status: sceneData.status ?? 'planned',
                skillChecks: sceneData.skillChecks ?? [],
            })),
        }),
        onDelete: (campaign, adventure) => {
            if (campaign.activeSceneId && adventure.scenes.some(s => s.id === campaign.activeSceneId)) {
                campaign.activeSceneId = undefined;
            }
            // Clear adventureId on session logs referencing this adventure, and
            // strip its (now deleted) scenes from planned lists — the reference
            // sweep does not cover those fields.
            const deletedSceneIds = new Set(adventure.scenes.map(s => s.id));
            (campaign.sessionLogs || []).forEach(log => {
                if (log.adventureId === adventure.id) log.adventureId = undefined;
                if (log.plannedSceneIds?.some(sid => deletedSceneIds.has(sid))) {
                    log.plannedSceneIds = log.plannedSceneIds.filter(sid => !deletedSceneIds.has(sid));
                }
            });
            // deleteScene runs the sweep per scene, so deleting the whole
            // adventure must too, or the scene ids survive in
            // pinnedEntities/mentionedEntityIds/etc. forever (ghost pins).
            adventure.scenes.forEach(s => _purgeEntityReferences(campaign, s.id));
        },
    });

    const sessionLogCrud = makeEntityCrud('sessionLogs', {
        build: data => ({ ...data, structuredNotes: data.structuredNotes || [], relatedPlotIds: data.relatedPlotIds || [] }),
        onDelete: (campaign, log) => {
            // Clear the live-session pointers if the deleted log was the active one
            if (campaign.activeSessionId === log.id) {
                campaign.activeSessionId = undefined;
                campaign.activeSceneId = undefined;
            }
            // What the party learned outlives the log it was recorded in.
            const discoveries = log.structuredNotes.filter(entry => entry.type?.startsWith('discovery'));
            if (discoveries.length > 0 && isPlayableSession(log)) {
                _ensureOutsideSessionLog(campaign).structuredNotes.push(...discoveries.map(entry => ({ ...current(entry) })));
            }
        },
    });

    const playerCharacterCrud = makeEntityCrud('playerCharacters', {
        // Normalize against a fully-populated default: AI-parsed PDF sheets (and
        // hand-authored Quick Add drafts) may omit fields that
        // CharacterStatistics/CharacterSocial declare as required — e.g. a blank
        // Features & Traits page omits `specialActions` entirely. This MUST be a
        // deep merge: a shallow spread of `characterStatistics` would wipe the
        // default actions/specialActions whenever the parse includes a partial
        // characterStatistics object.
        build: newPcData => {
            const defaults = createDefaultPlayerCharacter();
            return {
                ...defaults,
                ...newPcData,
                characterSocial: { ...defaults.characterSocial, ...newPcData.characterSocial },
                characterStatistics: {
                    ...defaults.characterStatistics,
                    ...newPcData.characterStatistics,
                    classes: { ...defaults.characterStatistics.classes, ...newPcData.characterStatistics?.classes },
                    attributes: { ...defaults.characterStatistics.attributes, ...newPcData.characterStatistics?.attributes },
                    skills: { ...defaults.characterStatistics.skills, ...newPcData.characterStatistics?.skills },
                    actions: newPcData.characterStatistics?.actions ?? defaults.characterStatistics.actions,
                    specialActions: newPcData.characterStatistics?.specialActions ?? defaults.characterStatistics.specialActions,
                },
            };
        },
    });

    const plotCrud = makeEntityCrud('plots');

    const noteCrud = makeEntityCrud<'notes', Omit<Note, 'id' | 'createdAt' | 'lastModified'>>('notes', {
        build: data => {
            const now = new Date().toISOString();
            return { ...data, createdAt: now, lastModified: now };
        },
        prepareUpdate: updates => ({ ...updates, lastModified: new Date().toISOString() }),
    });

    const secretCrud = makeEntityCrud<'secrets', Omit<Secret, 'id' | 'createdAt'>>('secrets', {
        build: data => ({ ...data, createdAt: new Date().toISOString() }),
        onUpdate: (_campaign, secret) => _pruneSecretRefs(secret),
    });


    const service = {
        // --- Store subscription & state access ---
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        getState() { return state; },
        getActiveCampaign() { return getActiveCampaignFromState(state); },

        /**
         * Runs a synchronous store write against the campaign `docId` instead of the open one. A write
         * that runs after a wait (an AI answer, a timer, a debounce flush) captures the campaign id when
         * its work begins and writes through this, so it lands in the campaign it was meant for even when
         * the GM has opened another one meanwhile. A campaign that no longer exists makes the write a
         * no-op. `write` must be synchronous: the pin is gone once this returns.
         */
        inDocument<T>(docId: string, write: () => T): T {
            const previous = pinnedDocId;
            pinnedDocId = docId;
            try {
                return write();
            } finally {
                pinnedDocId = previous;
            }
        },
        _updateState: updateState, // Exposed for test state manipulation

        // --- Initialization ---
        init() {
            // Finding idx6: an idempotence guard — re-calling init() on a
            // store that already registered listeners (or a caller that
            // wants a clean re-init) must not accumulate a second set of
            // window/document listeners alongside the first, still-active
            // set (each firing its own persistToStorage against the same
            // localStorage keys on every teardown event).
            if (_disposeInit) {
                _disposeInit();
                _disposeInit = null;
            }

            if (!shouldPersist) {
                _internalUpdate(draft => { draft.appStatus = 'welcome'; });
                return;
            }

            // Wire cross-tab conflict detection (5.5).
            // The window `storage` event fires when ANOTHER tab writes to localStorage.
            //
            // Finding #13 (blocker): an earlier version of this handler reloaded
            // this tab's `draft.campaigns` from the other tab's snapshot right
            // here — which silently threw away whatever THIS tab had edited
            // in-memory but not yet saved (a tab mid-edit could lose everything
            // it typed on every conflicting autosave). Policy (b): merely raise
            // the flag. `persistToStorage` refuses to write while it is set, so
            // the stale tab can no longer clobber the other tab's newer data,
            // and nothing is discarded until the user explicitly picks a side
            // via `resolveConflict('reload' | 'overwrite')` — wp-e's Header
            // banner is expected to read `state.conflictDetected` and call it.
            const unsubscribeConflict = storageService.onConflict((key) => {
                if (key === CAMPAIGNS_STORAGE_KEY) {
                    _internalUpdate(draft => {
                        draft.conflictDetected = true;
                    });
                }
            });

            // Flush any pending debounced save synchronously when the page is being
            // hidden/unloaded (finding #8) — otherwise a GM who types for a while and
            // then immediately closes the tab loses the entire uncommitted burst,
            // since the 2s/10s debounce timers never get a chance to fire.
            // Text fields commit on blur, and closing the tab fires none, so the focused field is
            // blurred before the flush and gets its focus back when the page shows again.
            let removeWindowListeners: (() => void) | null = null;
            if (typeof window !== 'undefined') {
                let blurredField: HTMLElement | null = null;
                const flushOnTeardown = () => flushPendingSaveSync();
                const commitAndFlush = () => {
                    blurredField = blurFocusedTextField() ?? blurredField;
                    flushPendingSaveSync();
                };
                const restoreFocus = () => {
                    refocusField(blurredField);
                    blurredField = null;
                };
                const onVisibilityChange = () => {
                    if (document.visibilityState === 'hidden') commitAndFlush();
                    else restoreFocus();
                };
                window.addEventListener('pagehide', commitAndFlush);
                window.addEventListener('pageshow', restoreFocus);
                window.addEventListener('beforeunload', flushOnTeardown);
                if (typeof document !== 'undefined') {
                    document.addEventListener('visibilitychange', onVisibilityChange);
                }
                removeWindowListeners = () => {
                    window.removeEventListener('pagehide', commitAndFlush);
                    window.removeEventListener('pageshow', restoreFocus);
                    window.removeEventListener('beforeunload', flushOnTeardown);
                    if (typeof document !== 'undefined') {
                        document.removeEventListener('visibilitychange', onVisibilityChange);
                    }
                };
            }

            _disposeInit = () => {
                unsubscribeConflict();
                removeWindowListeners?.();
            };

            // Use the async, IndexedDB-aware `load()` (not `loadSync()`) so that data
            // which only made it to IndexedDB — because a previous save() hit the
            // localStorage quota and fell back to IDB — is not silently lost on the
            // next app load. Kept as a fire-and-forget inner async block (rather than
            // marking `init` itself `async`) so `init`'s public signature stays
            // `() => void` for callers/tests that replace it with a synchronous stub.
            // `appStatus` starts (and stays) 'loading' until this resolves, which the
            // UI already renders a loading state for.
            void (async () => {
                // Finding #3 (wp-e-app-shell, service half — storageService.load()/
                // campaignService.init() live in files owned by wp-a-persistence):
                // storageService.load() reads `globalThis.localStorage` outside any
                // try block, so in a browser that throws SecurityError on localStorage
                // access (Firefox with all cookies blocked, Safari private mode) this
                // whole IIFE rejected unhandled and appStatus was stranded at
                // 'loading' forever — a permanently blank page with no recovery path.
                // Wrapping the read (and the state-derivation below) in try/catch
                // guarantees `init()` always resolves to a renderable appStatus.
                let savedCampaigns: string | null = null;
                let savedActiveId: string | null = null;
                try {
                    [savedCampaigns, savedActiveId] = await Promise.all([
                        storageService.load(CAMPAIGNS_STORAGE_KEY),
                        storageService.load(ACTIVE_CAMPAIGN_ID_KEY),
                    ]);
                } catch (e) {
                    console.error('[campaignService] Failed to read from storage during init():', e);
                    _internalUpdate(draft => { draft.appStatus = 'welcome'; });
                    return;
                }

                _internalUpdate(draft => {
                    if (savedCampaigns) {
                        try {
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            const campaignsData: any[] = JSON.parse(savedCampaigns);
                            draft.campaigns = migrateCampaignsData(campaignsData);

                            if (savedActiveId && draft.campaigns.some(c => c.id === savedActiveId)) {
                                draft.activeCampaignId = savedActiveId;
                                draft.appStatus = 'editing';
                            } else if (draft.campaigns.length > 0) {
                                draft.appStatus = 'selecting';
                            } else {
                                draft.appStatus = 'welcome';
                            }
                        } catch (e) {
                            // Finding #1: a JSON.parse failure here used to `remove()` the
                            // primary key (which also nukes the IndexedDB copy), destroying
                            // the user's entire campaign library with no chance of recovery.
                            // Instead, walk the rotating backup buffer (5.6) newest-first and
                            // recover from the first slot that parses — getBackups() is
                            // synchronous, so this is safe to do inside the Immer recipe.
                            console.error("Failed to parse saved campaigns — attempting backup recovery.", e);

                            let recovered = false;
                            const backups = storageService.getBackups(CAMPAIGNS_STORAGE_KEY);
                            for (const backup of backups) {
                                try {
                                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                    const backupData: any[] = JSON.parse(backup.data);
                                    draft.campaigns = migrateCampaignsData(backupData);
                                    recovered = true;
                                    break;
                                } catch {
                                    // This slot is also corrupt — try the next-oldest one.
                                }
                            }

                            if (recovered) {
                                // Finding idx7: surface the recovery rather than
                                // continuing silently on a possibly-older
                                // snapshot — a GM who doesn't know can overwrite
                                // the corrupt-but-newer payload without ever
                                // finding out data was rolled back.
                                draft.recoveredFromBackup = true;
                                if (savedActiveId && draft.campaigns.some(c => c.id === savedActiveId)) {
                                    draft.activeCampaignId = savedActiveId;
                                    draft.appStatus = 'editing';
                                } else if (draft.campaigns.length > 0) {
                                    draft.appStatus = 'selecting';
                                } else {
                                    draft.appStatus = 'welcome';
                                }
                            } else {
                                // No backup slot parsed either. Deliberately do NOT call
                                // storageService.remove() — the corrupt-but-possibly
                                // hand-recoverable payload is left in place (under its
                                // original key) so the GM still has a chance at manual
                                // recovery / export instead of silent, total data loss.
                                draft.appStatus = 'welcome';
                            }
                        }
                    } else {
                        // No saved campaigns — show welcome screen for fresh onboarding.
                        // The demo campaign ("Winter's Daughter") is now available as a
                        // template via utils/demoTemplates.ts instead of being auto-seeded.
                        draft.appStatus = 'welcome';
                    }
                });
            })();
        },

        /**
         * Tears down the listeners `init()` registered (finding idx6):
         * the storageService conflict subscription and the
         * pagehide/beforeunload/visibilitychange handlers. Safe to call
         * even if init() was never called or was already disposed. Tests
         * that construct multiple `persist: true` stores in the same jsdom
         * environment should call this in `afterEach` so an old store's
         * handlers don't keep firing (and writing) alongside a new one.
         */
        destroy() {
            _disposeInit?.();
            _disposeInit = null;
        },

        /**
         * Synchronously flushes any pending debounced save (no-op when
         * nothing is pending). Unlike saveCampaign(), the localStorage
         * write happens before this returns, so callers about to tear the
         * page down (ErrorBoundary reload, tests) can rely on it.
         */
        flushPendingSave() {
            flushPendingSaveSync();
        },

        // --- Campaign Level Actions ---
        saveCampaign() {
            // Manual save trigger (forces immediate save)
            if (saveTimeout) clearTimeout(saveTimeout);
            if (maxWaitTimeout) clearTimeout(maxWaitTimeout);
            saveTimeout = null;
            maxWaitTimeout = null;
            _internalUpdate(draft => { draft.saveStatus = 'saving'; });
            setTimeout(persistToStorage, 0);
        },

        /**
         * Resolves a cross-tab conflict raised by init()'s `storage`-event
         * listener (finding #13). `persistToStorage` refuses to write while
         * `conflictDetected` is true, so the GM must explicitly choose:
         *   - 'reload': discard this tab's in-memory campaigns and adopt
         *     whatever is currently persisted (the other tab's write).
         *   - 'overwrite': keep this tab's in-memory campaigns exactly as
         *     they are and force-save them now, superseding the other tab.
         * Either way `conflictDetected` is cleared afterward so autosave
         * resumes. Intended to be called from a banner (owned by
         * wp-e-app-shell) that reads `getState().conflictDetected`.
         */
        resolveConflict(choice: 'reload' | 'overwrite') {
            if (choice === 'reload') {
                _internalUpdate(draft => {
                    draft.conflictDetected = false;
                    try {
                        const fresh = storageService.loadSync(CAMPAIGNS_STORAGE_KEY);
                        if (fresh) {
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            const parsed: any[] = JSON.parse(fresh);
                            draft.campaigns = migrateCampaignsData(parsed);
                            if (draft.activeCampaignId && !draft.campaigns.some(c => c.id === draft.activeCampaignId)) {
                                draft.activeCampaignId = null;
                                draft.appStatus = 'selecting';
                            }
                        }
                    } catch {
                        // The other tab's on-disk snapshot doesn't parse — keep
                        // this tab's current in-memory campaigns rather than
                        // losing them to a corrupt reload.
                    }
                });
            } else {
                _internalUpdate(draft => { draft.conflictDetected = false; });
                // Force-save now that the block has been explicitly lifted —
                // don't wait out the debounce, the user just made a decision.
                void persistToStorage();
            }
        },

        /** Dismisses the "recovered from backup" notice (finding idx7). */
        dismissBackupRecoveryNotice() {
            _internalUpdate(draft => { draft.recoveredFromBackup = false; });
        },
        createCampaign(title: string, setting: string, settingType: SettingType = 'custom', officialSetting?: string, dmStyle: DmStyle = 'standard') {
            updateState(draft => {
                const newCampaign: Campaign = {
                    id: crypto.randomUUID(),
                    title,
                    setting,
                    settingType,
                    officialSetting,
                    dmStyle,
                    featureOverrides: {},
                    articles: [],
                    adventures: [],
                    npcs: [],
                    locations: [],
                    factions: [],
                    items: [],
                    sessionLogs: [],
                    playerCharacters: [],
                    plots: [],
                    notes: [],
                    secrets: [],
                    activeEncounter: { id: crypto.randomUUID(), round: 1, turnIndex: 0, combatants: [] }
                };
                draft.campaigns.push(newCampaign);
                draft.activeCampaignId = newCampaign.id;
                draft.appStatus = 'editing';
            });
        },
        setDmStyle(style: DmStyle) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) campaign.dmStyle = style;
            });
        },
        setFeatureOverride(feature: string, visible: boolean) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) {
                    if (!campaign.featureOverrides) campaign.featureOverrides = {};
                    campaign.featureOverrides[feature] = visible;
                }
            });
        },
        clearFeatureOverride(feature: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign && campaign.featureOverrides) {
                    delete campaign.featureOverrides[feature];
                }
            });
        },
        dismissWizard() {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) campaign.wizardDismissed = true;
            });
        },
        deleteCampaign(id: string) {
            updateState(draft => {
                const initialCampaignCount = draft.campaigns.length;
                draft.campaigns = draft.campaigns.filter(c => c.id !== id);

                // If a campaign was actually deleted
                if (draft.campaigns.length < initialCampaignCount) {
                    if (draft.campaigns.length === 0) {
                        // Last campaign was deleted, go to welcome screen
                        draft.activeCampaignId = null;
                        draft.appStatus = 'welcome';
                    } else if (draft.activeCampaignId === id) {
                        // Active campaign was deleted, but others remain, go to selector
                        draft.activeCampaignId = null;
                        draft.appStatus = 'selecting';
                    }
                }
            });
        },
        selectCampaign(id: string) {
            // Selection involves reading/UI changes mostly, but we track it via _internalUpdate to avoid marking "selecting" as a save-worthy event unless needed,
            // though saving activeCampaignId is good.
            updateState(draft => { draft.activeCampaignId = id; draft.appStatus = 'editing'; });
        },

        /**
         * Deep-clones a campaign, generating new UUIDs for the campaign and all
         * entity IDs (preserving internal cross-references with a remap table).
         * Appends " (Copy)" to the title. Does NOT switch to the new campaign.
         * Returns the new campaign ID.
         */
        duplicateCampaign(campaignId: string): string {
            const source = state.campaigns.find(c => c.id === campaignId);
            if (!source) return '';

            // Build a full remap table: old ID → new ID for every entity
            const idMap = new Map<string, string>();
            const remap = (oldId: string | undefined): string | undefined => {
                if (!oldId) return undefined;
                if (!idMap.has(oldId)) idMap.set(oldId, crypto.randomUUID());
                return idMap.get(oldId)!;
            };
            const remapRequired = (oldId: string): string => remap(oldId) as string;
            // Finding idx4 (verifier follow-up on #11): `remap()` MINTS a
            // fresh id for any id not already in the table, so it never
            // actually returns undefined for a defined input — the
            // `remap(x) ?? x` form previously used here (and in the
            // connections/relationships/plotProgressions mappers below) was
            // dead code that silently converted an unknown/dangling id into
            // a brand-new random UUID rather than genuinely preserving it as
            // the comment claimed. `idMap` is pre-populated with every id
            // actually owned by an entity in this campaign (see the
            // pre-registration pass below), so a TRUE pure lookup — one that
            // can really fall through to `?? id` — is what makes the
            // "preserve, don't mint a fresh dangling ref" promise real for
            // optional/outbound reference fields.
            const keepOrMap = (id: string): string => idMap.get(id) ?? id;
            const remapIds = (ids: string[] | undefined): string[] => (ids ?? []).map(keepOrMap);
            const remapPlan = (plan: EncounterPlan): EncounterPlan =>
                (plan.locationId ? { ...plan, locationId: keepOrMap(plan.locationId) } : plan);

            const newCampaignId = crypto.randomUUID();

            // Pre-register all entity IDs so cross-references resolve correctly
            source.npcs.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.locations.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.factions.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.items.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.articles.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.adventures.forEach(adv => {
                idMap.set(adv.id, crypto.randomUUID());
                adv.scenes.forEach(s => idMap.set(s.id, crypto.randomUUID()));
            });
            source.sessionLogs?.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.playerCharacters?.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.plots?.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.notes?.forEach(e => idMap.set(e.id, crypto.randomUUID()));
            source.secrets?.forEach(e => idMap.set(e.id, crypto.randomUUID()));

            const newCampaign: Campaign = {
                ...source,
                id: newCampaignId,
                title: `${source.title} (Copy)`,
                // Reset session / encounter state — don't clone live state
                activeSceneId: undefined,
                activeSessionId: undefined,
                activeEncounter: { id: crypto.randomUUID(), round: 1, turnIndex: 0, combatants: [] },
                wizardDismissed: true, // Copied campaign is not "new"
                pinnedEntities: [],

                npcs: source.npcs.map(n => ({
                    ...n,
                    id: remapRequired(n.id),
                    factionId: remap(n.factionId),
                    // Finding idx2 (verifier follow-up on #11): a history
                    // entry's referenceId points at a sessionLog or article id
                    // (see HistoryEntry.referenceType) — without remapping it,
                    // EntityHistoryManager resolves it against the SOURCE
                    // campaign's ids, which don't exist in the copy.
                    history: (n.history ?? []).map(h => ({ ...h, referenceId: remap(h.referenceId) })),
                    relationships: (n.relationships ?? []).map(r => ({
                        ...r,
                        // Finding idx4: pure lookup, not the dead `remap(x) ?? x` form.
                        targetId: idMap.get(r.targetId) ?? r.targetId,
                    })),
                    knowsPlayerHistory: (n.knowsPlayerHistory ?? []).map(row => ({ ...row, playerId: keepOrMap(row.playerId) })),
                    mentionedEntityIds: remapIds(n.mentionedEntityIds),
                })),

                locations: source.locations.map(l => ({
                    ...l,
                    id: remapRequired(l.id),
                    parentLocationId: remap(l.parentLocationId),
                    subLocationIds: (l.subLocationIds ?? []).map(remapRequired),
                    history: (l.history ?? []).map(h => ({ ...h, referenceId: remap(h.referenceId) })),
                    controllingFactionId: remap(l.controllingFactionId),
                    ...(l.lair?.of && { lair: { ...l.lair, of: keepOrMap(l.lair.of) } }),
                    connections: (l.connections ?? []).map(c => ({
                        ...c,
                        // Finding idx4: pure lookup, not the dead `remap(x) ?? x` form.
                        targetLocationId: idMap.get(c.targetLocationId) ?? c.targetLocationId,
                    })),
                    mentionedEntityIds: remapIds(l.mentionedEntityIds),
                })),

                factions: source.factions.map(f => ({
                    ...f,
                    id: remapRequired(f.id),
                    leaderId: remap(f.leaderId),
                    memberIds: (f.memberIds ?? []).map(remapRequired),
                    headquartersLocationId: remap(f.headquartersLocationId),
                    mentionedEntityIds: remapIds(f.mentionedEntityIds),
                })),

                items: source.items.map(i => ({
                    ...i,
                    id: remapRequired(i.id),
                    ...(i.holderId && { holderId: keepOrMap(i.holderId) }),
                })),

                articles: source.articles.map(a => ({
                    ...a,
                    id: remapRequired(a.id),
                    parentArticleId: remap(a.parentArticleId),
                    subArticleIds: (a.subArticleIds ?? []).map(remapRequired),
                    relatedEntityIds: remapIds(a.relatedEntityIds),
                    mentionedEntityIds: remapIds(a.mentionedEntityIds),
                })),

                adventures: source.adventures.map(adv => ({
                    ...adv,
                    id: remapRequired(adv.id),
                    scenes: adv.scenes.map(s => ({
                        ...s,
                        id: remapRequired(s.id),
                        locationId: remap(s.locationId),
                        npcIds: (s.npcIds ?? []).map(remapRequired),
                        mentionedEntityIds: remapIds(s.mentionedEntityIds),
                        ...(s.encounter && { encounter: remapPlan(s.encounter) }),
                    })),
                })),

                sessionLogs: (source.sessionLogs ?? []).map(l => ({
                    ...l,
                    id: remapRequired(l.id),
                    // Clear "active" status — no live session in a copy
                    status: (l.status === 'active' ? 'planned' : l.status) as typeof l.status,
                    adventureId: remap(l.adventureId),
                    plannedSceneIds: (l.plannedSceneIds ?? []).map(remapRequired),
                    // Finding idx2 (verifier follow-up on #11/#26): these were
                    // riding through the `...l` spread untouched, so a
                    // duplicated campaign's session logs pointed at the
                    // SOURCE campaign's NPC/Location ids.
                    plannedNpcIds: remapIds(l.plannedNpcIds),
                    plannedLocationIds: remapIds(l.plannedLocationIds),
                    relatedPlotIds: (l.relatedPlotIds ?? []).map(remapRequired),
                    plotProgressions: l.plotProgressions
                        ? Object.fromEntries(
                              // Finding idx4: pure lookup, not the dead `remap(x) ?? x` form.
                              Object.entries(l.plotProgressions).map(([plotId, status]) => [idMap.get(plotId) ?? plotId, status])
                          )
                        : l.plotProgressions,
                    structuredNotes: (l.structuredNotes ?? []).map(entry => ({
                        ...entry,
                        taggedEntityIds: remapIds(entry.taggedEntityIds),
                    })),
                    // The Stage's place/cast point at this campaign's own
                    // entities — same rule as plannedNpcIds/plannedLocationIds.
                    stage: l.stage
                        ? {
                              ...l.stage,
                              locationId: l.stage.locationId ? (idMap.get(l.stage.locationId) ?? l.stage.locationId) : undefined,
                              npcIds: remapIds(l.stage.npcIds),
                          }
                        : l.stage,
                    encounterLog: (l.encounterLog ?? []).map(e => ({
                        ...e,
                        ...(e.sessionId && { sessionId: keepOrMap(e.sessionId) }),
                        ...(e.sceneId && { sceneId: keepOrMap(e.sceneId) }),
                        ...(e.encounterPlan && { encounterPlan: remapPlan(e.encounterPlan) }),
                        combatants: e.combatants.map(c => (c.npcId ? { ...c, npcId: keepOrMap(c.npcId) } : c)),
                    })),
                })),

                playerCharacters: (source.playerCharacters ?? []).map(pc => ({
                    ...pc,
                    id: remapRequired(pc.id),
                    ...(pc.storyProfile && {
                        storyProfile: {
                            ...pc.storyProfile,
                            ties: pc.storyProfile.ties.map(t => (t.localEntityId ? { ...t, localEntityId: keepOrMap(t.localEntityId) } : t)),
                        },
                    }),
                })),

                plots: (source.plots ?? []).map(p => ({
                    ...p,
                    id: remapRequired(p.id),
                    relatedEntityIds: remapIds(p.relatedEntityIds),
                    mentionedEntityIds: remapIds(p.mentionedEntityIds),
                })),

                notes: (source.notes ?? []).map(n => ({ ...n, id: remapRequired(n.id) })),

                secrets: (source.secrets ?? []).map(s => ({
                    ...s,
                    id: remapRequired(s.id),
                    linkedEntityIds: remapIds(s.linkedEntityIds),
                    ...(s.linkedEntityRefs && {
                        linkedEntityRefs: s.linkedEntityRefs.map(ref => withSecretRefId(ref, keepOrMap(secretRefId(ref)))),
                    }),
                    // E1 mystery edge — idMap.get-or-KEEP, deliberately not
                    // `remap()`: `remap()` MINTS a fresh id for anything not
                    // already in the table, which would turn an
                    // already-dangling revealsSecretId into a fresh UUID that
                    // points at nothing. A pure lookup preserves it verbatim.
                    revealsSecretId: s.revealsSecretId !== undefined
                        ? (idMap.get(s.revealsSecretId) ?? s.revealsSecretId)
                        : undefined,
                })),
            };

            updateState(draft => {
                draft.campaigns.push(newCampaign);
            });

            return newCampaignId;
        },
        /**
         * Starts the same campaign for another group: a copy of what was prepared, with its own sessions,
         * characters and discoveries. Returns the new campaign's id, or '' when there is no such campaign.
         */
        startTable(campaignId: string, table: { title: string; scheduleLabel?: string }): string {
            const newId = this.duplicateCampaign(campaignId);
            if (!newId) return '';
            updateState(draft => {
                const campaign = draft.campaigns.find(c => c.id === newId)!;
                const played = [...(campaign.playerCharacters ?? []), ...campaign.sessionLogs.filter(log => log.status !== 'planned')];
                Object.assign(campaign, asPrepared(current(campaign)), {
                    title: table.title,
                    playerCharacters: [],
                    activeEncounter: { id: crypto.randomUUID(), round: 1, turnIndex: 0, combatants: [] },
                    activeSceneId: undefined,
                    activeSessionId: undefined,
                    tableRun: { mode: 'human', ...(table.scheduleLabel && { scheduleLabel: table.scheduleLabel }) },
                });
                for (const { id } of played) _purgeEntityReferences(campaign, id);
            });
            return newId;
        },
        /**
         * Imports a campaign from an exported JSON file.
         *
         * Finding #12: uses `importCampaignFromJsonValidated` (rather than the
         * throw-on-error `importCampaignFromJson` wrapper) so the structural
         * validation warnings collected by `validateImportedCampaign` (e.g.
         * "N NPC(s) were removed because they were missing a required id
         * field") are not silently discarded — they are returned to the
         * caller alongside the title so the UI can surface each one. On
         * validation failure, throws (preserving the previous catch/throw
         * contract callers already rely on).
         *
         * Finding #38: runs the imported campaign through the same
         * `migrateCampaignsData` mapper `init()` uses, so legacy fields
         * (`plots[].name` → `title`, `plots[].keyNpcIds` → `relatedEntityIds`,
         * and every other required-array backfill) are migrated identically
         * regardless of which ingestion path the data came through.
         */
        async importCampaign(file: File): Promise<{ title: string; warnings: string[] }> {
            try {
                const preMigratedFile = await _preMigrateLegacyPlotFields(file);
                const result = await importCampaignFromJsonValidated(preMigratedFile);
                if (!result.success || !result.campaign) {
                    throw new Error(result.errors.join(' '));
                }
                const warnings = result.warnings;
                const rawCampaign = result.campaign;

                let finalTitle = rawCampaign.title;
                updateState(draft => {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const campaignToImport: any = { ...rawCampaign };
                    if (draft.campaigns.some(c => c.id === campaignToImport.id)) {
                        campaignToImport.id = crypto.randomUUID();
                    }

                    const [migrated] = migrateCampaignsData([campaignToImport]);
                    reconcileCampaignMirrors(migrated);
                    finalTitle = migrated.title;

                    draft.campaigns.push(migrated);
                    draft.activeCampaignId = null;
                    draft.appStatus = 'selecting';
                });
                return { title: finalTitle, warnings };
            } catch (error) {
                console.error("Import failed:", error);
                throw error;
            }
        },
        updateCampaign(updatedData: Partial<Campaign>) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) Object.assign(campaign, updatedData);
            });
        },

        /**
         * Bulk-imports template data into the active campaign.
         * Remaps template IDs to fresh UUIDs and creates all entities in a single
         * state update so that the campaign is populated immediately after creation.
         *
         * Template JSON is documented as accepting the same shape produced by
         * "Export Campaign" — so every entity array a full export can contain
         * (npcs, locations, factions, adventures, items, articles, notes,
         * secrets, session logs, player characters, plots) is carried through
         * here (finding #93); nothing is silently dropped on the floor.
         */
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        /**
         * Copies modules from another campaign into the active one, with the planned sessions, people, places
         * and leads they rely on, all as fresh preparation. Returns the new modules' ids.
         */
        copyModules(sourceId: string, adventureIds: readonly string[]): string[] {
            let added: string[] = [];
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const source = state.campaigns.find(c => c.id === sourceId);
                if (!campaign || !source || source.id === campaign.id) return;
                const copy = withFreshIds(modulePreparation(source, adventureIds, campaign));
                const put = <K extends PreparationKey>(key: K) => {
                    campaign[key] = [...(campaign[key] ?? []), ...(copy[key] ?? [])] as Campaign[K];
                };
                (Object.keys(PREPARATION_LABELS) as PreparationKey[]).forEach(put);
                // Another group's characters and played sessions stay behind, so links to them go.
                for (const { id } of [...(source.playerCharacters ?? []), ...(source.sessionLogs ?? [])]) {
                    const here = [...(campaign.playerCharacters ?? []), ...(campaign.sessionLogs ?? [])].some(r => r.id === id);
                    if (!here) _purgeEntityReferences(campaign, id);
                }
                reconcileCampaignMirrors(campaign);
                added = copy.adventures.map(a => a.id);
            });
            return added;
        },

        importTemplateData(templateData: any) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;

                // --- Build an ID-remap table -----------------------------------
                // Pre-register every id actually OWNED by an entity in the
                // template (two-pass, like duplicateCampaign) so `remap()` is a
                // pure lookup rather than a minter. A reference to an id that no
                // entity in the template owns (a typo, a dangling pointer left
                // over from a hand-edited export, `undefined`) resolves to
                // `undefined` and is dropped — NOT turned into a fresh UUID that
                // points at nothing (finding #93).
                const idMap = new Map<string, string>();
                const registerId = (id: unknown) => {
                    if (typeof id === 'string' && id && !idMap.has(id)) {
                        idMap.set(id, crypto.randomUUID());
                    }
                };
                const rawNpcs: any[] = templateData.npcs || [];
                const rawFactions: any[] = templateData.factions || [];
                const rawLocations: any[] = templateData.locations || [];
                const rawItems: any[] = templateData.items || [];
                const rawArticles: any[] = templateData.articles || [];
                const rawAdventures: any[] = templateData.adventures || [];
                const rawPlots: any[] = templateData.plots || [];
                const rawNotes: any[] = templateData.notes || [];
                const rawSecrets: any[] = templateData.secrets || [];
                const rawSessionLogs: any[] = templateData.sessionLogs || [];
                const rawPlayerCharacters: any[] = templateData.playerCharacters || [];

                rawNpcs.forEach(n => registerId(n.id));
                rawFactions.forEach(f => registerId(f.id));
                rawLocations.forEach(l => {
                    registerId(l.id);
                    // Finding #93's verifier follow-up: PointOfInterest ids must
                    // be pre-registered too — LootItem.pointOfInterestId is a
                    // cross-reference to one, and without registering it here
                    // the PoI gets re-minted with a bare, unregistered
                    // crypto.randomUUID() below while the preserved loot item
                    // keeps pointing at the TEMPLATE's old (now dangling) id.
                    (l.pointsOfInterest || []).forEach((poi: any) => registerId(poi.id));
                });
                rawItems.forEach(i => registerId(i.id));
                rawArticles.forEach(a => registerId(a.id));
                rawAdventures.forEach(a => {
                    registerId(a.id);
                    (a.scenes || []).forEach((s: any) => registerId(s.id));
                });
                rawPlots.forEach(p => registerId(p.id));
                rawNotes.forEach(n => registerId(n.id));
                rawSecrets.forEach(s => registerId(s.id));
                rawSessionLogs.forEach(l => registerId(l.id));
                rawPlayerCharacters.forEach(pc => registerId(pc.id));

                const remap = (oldId: unknown): string | undefined =>
                    typeof oldId === 'string' && oldId ? idMap.get(oldId) : undefined;
                // Every entity we are about to CREATE has already been
                // pre-registered above, so this always resolves — the `??`
                // fallback only covers the pathological case of an entity
                // with no `id` field at all in the source template.
                const remapRequired = (oldId: unknown): string => remap(oldId) ?? crypto.randomUUID();
                const remapIds = (ids: unknown): string[] =>
                    Array.isArray(ids) ? (ids.map(id => remap(id)).filter((id): id is string => !!id)) : [];

                const remapPlan = (plan: EncounterPlan): EncounterPlan => ({ ...plan, locationId: remap(plan.locationId) });

                // Override title/setting from template
                if (templateData.title) campaign.title = templateData.title;
                if (templateData.setting) campaign.setting = templateData.setting;
                if (templateData.settingType) campaign.settingType = templateData.settingType;

                // --- NPCs ---
                rawNpcs.forEach((n: any) => {
                    const newId = remapRequired(n.id);
                    const npc: NPC = {
                        ...npcFields(n),
                        id: newId,
                        name: n.name || 'Unnamed NPC',
                        description: n.description || '',
                        traits: n.traits || '',
                        backstory: n.backstory || '',
                        motivations: n.motivations || '',
                        secrets: n.secrets || '',
                        stats: n.stats || '',
                        exampleQuote: n.exampleQuote || '',
                        voiceNotes: n.voiceNotes,
                        factionId: remap(n.factionId),
                        // Finding #93's verifier follow-up: this was the last
                        // remaining silently-blanked NPC array — playerId
                        // references are remappable now that playerCharacters
                        // are imported and registered too.
                        knowsPlayerHistory: (n.knowsPlayerHistory || [])
                            .map((h: any) => ({ ...h, playerId: remap(h.playerId) }))
                            .filter((h: any) => !!h.playerId),
                        relationships: (n.relationships || [])
                            .map((r: any) => ({ ...r, id: r.id || crypto.randomUUID(), targetId: remap(r.targetId) }))
                            .filter((r: any) => !!r.targetId),
                        history: (n.history || []).map((h: any) => ({
                            ...h,
                            id: h.id || crypto.randomUUID(),
                            referenceId: remap(h.referenceId),
                        })),
                        mentionedEntityIds: remapIds(n.mentionedEntityIds),
                    };
                    campaign.npcs.push(npc);
                });

                // --- Factions ---
                rawFactions.forEach((f: any) => {
                    const newId = remapRequired(f.id);
                    const faction: Faction = {
                        ...factionFields(f),
                        id: newId,
                        name: f.name || 'Unnamed Faction',
                        description: f.description || '',
                        goals: f.goals || '',
                        alignment: f.alignment,
                        resources: f.resources,
                        influence: f.influence,
                        memberIds: remapIds(f.memberIds),
                        headquartersLocationId: remap(f.headquartersLocationId),
                        leaderId: remap(f.leaderId),
                        mentionedEntityIds: remapIds(f.mentionedEntityIds),
                    };
                    campaign.factions.push(faction);
                });

                // --- Locations ---
                rawLocations.forEach((l: any) => {
                    const newId = remapRequired(l.id);
                    const fields = locationFields(l);
                    const lairOf = remap(fields.lair?.of);
                    const location: Location = {
                        ...fields,
                        lair: lairOf || fields.lair?.regionalEffects ? { ...fields.lair, of: lairOf } : undefined,
                        id: newId,
                        name: l.name || 'Unnamed Location',
                        description: l.description || '',
                        secrets: l.secrets || '',
                        // Finding #93's verifier follow-up: loot.pointOfInterestId
                        // is a cross-reference to a PointOfInterest — remap it
                        // (dropping it, not leaving it dangling, if unresolved)
                        // now that PoI ids are pre-registered above and minted
                        // via remapRequired below instead of a bare fresh UUID.
                        loot: (l.loot || []).map((item: any) => ({
                            ...item,
                            id: item.id || crypto.randomUUID(),
                            pointOfInterestId: remap(item.pointOfInterestId),
                        })),
                        parentLocationId: remap(l.parentLocationId),
                        subLocationIds: remapIds(l.subLocationIds),
                        connections: (l.connections || [])
                            .map((c: any) => ({ ...c, id: c.id || crypto.randomUUID(), targetLocationId: remap(c.targetLocationId) }))
                            .filter((c: any) => !!c.targetLocationId),
                        pointsOfInterest: (l.pointsOfInterest || []).map((poi: any) => ({
                            ...poi,
                            id: remapRequired(poi.id),
                            investigationChecks: poi.investigationChecks || [],
                            interactions: poi.interactions || [],
                        })),
                        controllingFactionId: remap(l.controllingFactionId),
                        history: (l.history || []).map((h: any) => ({
                            ...h,
                            id: h.id || crypto.randomUUID(),
                            referenceId: remap(h.referenceId),
                        })),
                        mentionedEntityIds: remapIds(l.mentionedEntityIds),
                        // Lazy DM step 5's sensory one-liners — non-id-bearing, so
                        // a defensive pass-through (template JSON is untrusted).
                        aspects: Array.isArray(l.aspects)
                            ? (l.aspects as unknown[]).filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
                            : undefined,
                    };
                    if (location.aspects && location.aspects.length === 0) location.aspects = undefined;
                    campaign.locations.push(location);
                });

                // --- Adventures (with Scenes) ---
                rawAdventures.forEach((a: any) => {
                    const advId = remapRequired(a.id);
                    const adventure: Adventure = {
                        id: advId,
                        title: a.title || 'Untitled Adventure',
                        level: a.level || 1,
                        hook: a.hook || '',
                        theme: a.theme || '',
                        scenes: (a.scenes || []).map((s: any) => {
                            const { encounter, ...fields } = sceneFields(s);
                            return {
                                ...fields,
                                encounter: encounter && remapPlan(encounter),
                                id: remapRequired(s.id),
                                title: s.title || 'Untitled Scene',
                                type: s.type || 'exploration',
                                status: 'planned' as const,
                                readAloudText: s.readAloudText || '',
                                gmNotes: s.gmNotes || '',
                                skillChecks: (s.skillChecks || []).map((sc: any) => ({
                                    ...sc,
                                    id: crypto.randomUUID(),
                                })),
                                rewards: s.rewards || '',
                                locationId: remap(s.locationId),
                                npcIds: remapIds(s.npcIds),
                                mentionedEntityIds: remapIds(s.mentionedEntityIds),
                            };
                        }),
                    };
                    campaign.adventures.push(adventure);
                });

                // --- Items ---
                rawItems.forEach((i: any) => {
                    const fields = itemFields(i);
                    const holderId = remap(fields.holderId);
                    const item: Item = {
                        ...fields,
                        holderId,
                        holderKind: holderId ? fields.holderKind : undefined,
                        id: remapRequired(i.id),
                        name: i.name || 'Unnamed Item',
                        description: i.description || '',
                        rarity: i.rarity || 'common',
                        properties: i.properties || '',
                        itemType: i.itemType,
                        attunement: i.attunement,
                        weight: i.weight,
                        value: i.value,
                    };
                    campaign.items.push(item);
                });

                // --- Articles ---
                rawArticles.forEach((a: any) => {
                    const article: Article = {
                        ...articleFields(a),
                        id: remapRequired(a.id),
                        title: a.title || 'Untitled Article',
                        category: a.category || 'lore',
                        content: a.content || '',
                        parentArticleId: remap(a.parentArticleId),
                        subArticleIds: remapIds(a.subArticleIds),
                        relatedEntityIds: remapIds(a.relatedEntityIds),
                        mentionedEntityIds: remapIds(a.mentionedEntityIds),
                    };
                    campaign.articles.push(article);
                });

                // --- Notes ---
                rawNotes.forEach((n: any) => {
                    const note: Note = {
                        id: remapRequired(n.id),
                        title: n.title || 'Untitled Note',
                        content: n.content || '',
                        tags: n.tags || [],
                        createdAt: n.createdAt || new Date().toISOString(),
                        lastModified: n.lastModified || new Date().toISOString(),
                    };
                    campaign.notes.push(note);
                });

                // --- Secrets ---
                const secrets = rawSecrets.map((s: any): LegacySecret => {
                    const linkedEntityIds = remapIds(s.linkedEntityIds);
                    return {
                        id: remapRequired(s.id),
                        title: s.title || 'Untitled Secret',
                        content: s.content || '',
                        category: s.category || 'secret',
                        isRevealed: s.isRevealed,
                        revealedInSessionId: remap(s.revealedInSessionId),
                        linkedEntityIds,
                        linkedEntityRefs: Array.isArray(s.linkedEntityRefs)
                            ? cleanStringList(s.linkedEntityRefs).flatMap(ref => {
                                  const id = remap(secretRefId(ref));
                                  return id && linkedEntityIds.includes(id) ? [withSecretRefId(ref, id)] : [];
                              })
                            : undefined,
                        createdAt: s.createdAt || new Date().toISOString(),
                        notes: s.notes,
                        // E1 mystery edge — remap-or-drop: `remap()` resolves
                        // to `undefined` for a target absent from this
                        // template (never re-minted as a fresh, foreign id).
                        // `isVital`/`cluesNeeded` are not id-bearing, but an
                        // untyped template is not trusted to have respected
                        // the UI's own guard (SecretsTracker's clues-needed
                        // input refuses non-integers and values < 1) — coerce
                        // the same way here so a hand-edited `cluesNeeded: 0`
                        // (or a string) can't silently disable the three-clue
                        // lint by making `inbound < threshold` never true.
                        revealsSecretId: remap(s.revealsSecretId),
                        isVital: s.isVital === true ? true : undefined,
                        cluesNeeded: Number.isInteger(s.cluesNeeded) && s.cluesNeeded >= 1 ? s.cluesNeeded : undefined,
                    };
                });

                // --- Session Logs ---
                const sessionLogs = rawSessionLogs.map((l: any): SessionLog => {
                    const log: SessionLog = {
                        ...sessionLogFields(l),
                        id: remapRequired(l.id),
                        title: l.title || 'Untitled Session',
                        // An imported template shouldn't claim to have a live session.
                        status: l.status === 'active' ? 'planned' : (l.status || 'planned'),
                        sessionDate: l.sessionDate || '',
                        adventureId: remap(l.adventureId),
                        plannedSceneIds: remapIds(l.plannedSceneIds),
                        plannedNpcIds: remapIds(l.plannedNpcIds),
                        plannedLocationIds: remapIds(l.plannedLocationIds),
                        prepNotes: l.prepNotes || '',
                        relatedPlotIds: remapIds(l.relatedPlotIds),
                        plotProgressions: l.plotProgressions
                            ? Object.fromEntries(
                                  Object.entries(l.plotProgressions)
                                      .map(([plotId, status]) => [remap(plotId), status])
                                      .filter(([plotId]) => !!plotId)
                              )
                            : undefined,
                        runningNotes: l.runningNotes || '',
                        structuredNotes: (l.structuredNotes || []).map((entry: any) => ({
                            ...entry,
                            id: entry.id || crypto.randomUUID(),
                            taggedEntityIds: remapIds(entry.taggedEntityIds),
                        })),
                        encounterLog: (l.encounterLog || []).map((e: any) => ({
                            ...e,
                            sessionId: remap(e.sessionId),
                            sceneId: remap(e.sceneId),
                            encounterPlan: e.encounterPlan && remapPlan(e.encounterPlan),
                            combatants: (e.combatants || []).map((c: any) => ({ ...c, npcId: remap(c.npcId) })),
                        })),
                        diceRolls: l.diceRolls,
                        beats: l.beats,
                        // The Stage: unknown ids are dropped (template rule),
                        // freeform `place`/`focus` prose rides through as-is.
                        stage: l.stage && typeof l.stage === 'object'
                            ? {
                                  locationId: remap(l.stage.locationId),
                                  place: typeof l.stage.place === 'string' ? l.stage.place : undefined,
                                  npcIds: remapIds(l.stage.npcIds),
                                  focus: typeof l.stage.focus === 'string' ? l.stage.focus : undefined,
                              }
                            : undefined,
                        recap: l.recap || '',
                        notableEvents: l.notableEvents || '',
                        looseEnds: l.looseEnds || '',
                        playerRecap: l.playerRecap,
                        startedAt: l.startedAt,
                    };
                    // Templates are a separate ingestion path from saved campaigns.
                    // Normalize their beats before readers trust the stored shape.
                    return withCleanBeats(log);
                });
                const withDiscoveries = migrateRevealFlags(secrets, sessionLogs);
                campaign.secrets = [...(campaign.secrets ?? []), ...withDiscoveries.secrets];
                campaign.sessionLogs = [...(campaign.sessionLogs ?? []), ...withDiscoveries.sessionLogs];

                // --- Player Characters ---
                rawPlayerCharacters.forEach((pc: any) => {
                    if (!campaign.playerCharacters) campaign.playerCharacters = [];
                    // `playerFlags` (Table Pulse) is validated the way a
                    // location's `aspects` is above: strings only, blanks
                    // dropped, absent when empty. A template that writes it as
                    // a bare string must never reach the AI context builder.
                    const playerFlags = Array.isArray(pc.playerFlags)
                        ? (pc.playerFlags as unknown[]).filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
                        : [];
                    const imported = { ...pc, ...playerCharacterFields(pc), id: remapRequired(pc.id) };
                    if (imported.storyProfile) {
                        imported.storyProfile.ties = imported.storyProfile.ties
                            .map((tie: any) => ({ ...tie, localEntityId: remap(tie.localEntityId) }));
                    }
                    if (playerFlags.length > 0) imported.playerFlags = playerFlags;
                    else delete imported.playerFlags;
                    campaign.playerCharacters.push(imported);
                });

                // --- Plots ---
                rawPlots.forEach((p: any) => {
                    const plot: Plot = {
                        id: remapRequired(p.id),
                        title: p.title || 'Untitled Plot',
                        description: p.description || '',
                        status: p.status || 'active',
                        relatedEntityIds: remapIds(p.relatedEntityIds),
                        mentionedEntityIds: remapIds(p.mentionedEntityIds),
                        // Countdown clock / "if ignored" move (unstructured
                        // play). Non-id-bearing, but validated the same way
                        // `isVital`/`cluesNeeded` are on secrets so a
                        // hand-edited `segments: 0` or `filled: 99` can't
                        // land in the store.
                        clock: p.clock && Number.isInteger(p.clock.segments) && p.clock.segments >= 1
                            ? {
                                  segments: p.clock.segments,
                                  filled: Math.min(
                                      Math.max(Number.isInteger(p.clock.filled) ? p.clock.filled : 0, 0),
                                      p.clock.segments
                                  ),
                              }
                            : undefined,
                        ifIgnored: typeof p.ifIgnored === 'string' && p.ifIgnored.trim() ? p.ifIgnored : undefined,
                    };
                    campaign.plots.push(plot);
                });

                // --- Repair one-sided faction and hierarchy links, then link names found in prose ---
                reconcileCampaignMirrors(campaign);
                const allScenes = campaign.adventures.flatMap(a => a.scenes);
                const sceneResult = autoLinkScenes(allScenes, campaign.npcs, campaign.locations);
                const factionResult = linkFactionMentions(campaign.npcs, campaign.factions);
                console.log(
                    `[autoLinker] Linked ${sceneResult.npcsAdded} NPC refs in ${sceneResult.scenesUpdated} scenes, ` +
                    `${sceneResult.locationsSet} locations, ${factionResult.npcsUpdated} NPCs that mention a faction`
                );
            });
        },

        // --- Pinned entities ---
        pinEntity(type: string, id: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                if (!campaign.pinnedEntities) campaign.pinnedEntities = [];
                // No duplicates
                const alreadyPinned = campaign.pinnedEntities.some(p => p.type === type && p.id === id);
                if (alreadyPinned) return;
                // Prepend; enforce max 15
                campaign.pinnedEntities.unshift({ type, id });
                if (campaign.pinnedEntities.length > 15) {
                    campaign.pinnedEntities = campaign.pinnedEntities.slice(0, 15);
                }
            });
        },
        unpinEntity(type: string, id: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.pinnedEntities) return;
                campaign.pinnedEntities = campaign.pinnedEntities.filter(
                    p => !(p.type === type && p.id === id)
                );
            });
        },
        isPinned(type: string, id: string): boolean {
            const campaign = getActiveCampaignFromState(state);
            if (!campaign || !campaign.pinnedEntities) return false;
            return campaign.pinnedEntities.some(p => p.type === type && p.id === id);
        },

        startNewCampaignCreation() { _internalUpdate(draft => { draft.appStatus = 'creating'; }); },
        switchToCampaignSelector() { 
            // Switching is a navigational event, persist active ID change immediately
            updateState(draft => { draft.activeCampaignId = null; draft.appStatus = 'selecting'; }); 
        },
        /** The title page, for someone with no campaigns yet. */
        showWelcome() { _internalUpdate(draft => { draft.activeCampaignId = null; draft.appStatus = 'welcome'; }); },
        prepareNewCampaign() { _internalUpdate(draft => { draft.activeCampaignId = null; draft.appStatus = 'creating'; }); },
        
        setActiveScene(sceneId: string | null) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) {
                    campaign.activeSceneId = sceneId || undefined;
                }
            });
        },

        // --- Style Profile ---
        setStyleProfile(profile: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) {
                    campaign.styleProfile = profile;
                }
            });
        },
        clearStyleProfile() {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) {
                    campaign.styleProfile = undefined;
                }
            });
        },

        // --- Entity Actions (Creators return the new ID for selection) ---
        // Built by makeEntityCrud (X1) — see the specs above for per-type rules.
        createNpc: npcCrud.create,
        updateNpc: npcCrud.update,
        deleteNpc: npcCrud.remove,

        createLocation: locationCrud.create,
        updateLocation: locationCrud.update,
        deleteLocation: locationCrud.remove,

        createFaction: factionCrud.create,
        updateFaction: factionCrud.update,
        deleteFaction: factionCrud.remove,

        createItem: itemCrud.create,
        updateItem: itemCrud.update,
        deleteItem: itemCrud.remove,

        createArticle: articleCrud.create,
        updateArticle: articleCrud.update,
        deleteArticle: articleCrud.remove,

        createFullAdventure(data: AdventureForBatchAdd) {
            const campaign = getActiveCampaignFromState(state);
            if (!campaign) return adventureCrud.create(data);
            return adventureCrud.create({ ...data, scenes: (data.scenes ?? []).map(sceneLinkResolver(campaign)) });
        },
        updateAdventure: adventureCrud.update,
        deleteAdventure: adventureCrud.remove,

        createSessionLog: sessionLogCrud.create,
        updateSessionLog: sessionLogCrud.update,
        deleteSessionLog: sessionLogCrud.remove,

        createPlayerCharacter: playerCharacterCrud.create,
        updatePlayerCharacter: playerCharacterCrud.update,
        deletePlayerCharacter: playerCharacterCrud.remove,
        async createPlayerCharacterFromPdf(pdfBase64: string, isMockMode: boolean) {
            const activeCampaign = this.getActiveCampaign();
            const campaignContext = activeCampaign ? `Campaign Title: ${activeCampaign.title}\nSetting: ${activeCampaign.setting}` : undefined;
            const pcData = await parseCharacterSheetPdf(pdfBase64, isMockMode, campaignContext);
            return this.createPlayerCharacter(pcData);
        },

        createPlot: plotCrud.create,
        updatePlot: plotCrud.update,
        deletePlot: plotCrud.remove,

        createNote: noteCrud.create,
        updateNote: noteCrud.update,
        deleteNote: noteCrud.remove,

        createSecret: secretCrud.create,
        updateSecret: secretCrud.update,
        deleteSecret: secretCrud.remove,

        // --- Scenes (nested under adventures — bespoke, not factory-built) ---
        createScene(adventureId: string, newSceneData: Omit<Scene, 'id'>) {
            const id = crypto.randomUUID();
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                const adventure = campaign.adventures.find(a => a.id === adventureId);
                // A drafted scene can name its cast and place by id or exact name.
                if (adventure) adventure.scenes.push({ ...resolveSceneLinks(newSceneData, campaign), id });
            });
            return id;
        },
        updateScene(adventureId: string, sceneId: string, updatedData: Partial<Scene>) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                const adventure = campaign.adventures.find(a => a.id === adventureId);
                if (!adventure) return;
                const scene = adventure.scenes.find(s => s.id === sceneId);
                if (scene) Object.assign(scene, updatedData);
            });
        },
        deleteScene(adventureId: string, sceneId: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;

                // Cleanup all cross-entity references (e.g. @-mentions of this
                // scene, pinnedEntities) before removing it — verifier follow-up
                // on #10: this delete path never called the sweep at all.
                _purgeEntityReferences(campaign, sceneId);

                const adventure = campaign.adventures.find(a => a.id === adventureId);
                if (adventure) adventure.scenes = adventure.scenes.filter(s => s.id !== sceneId);

                // Clear activeSceneId if it referenced the deleted scene
                if (campaign.activeSceneId === sceneId) {
                    campaign.activeSceneId = undefined;
                }

                // Strip the deleted scene id out of every session's planned scene list
                (campaign.sessionLogs || []).forEach(log => {
                    if (log.plannedSceneIds?.includes(sceneId)) {
                        log.plannedSceneIds = log.plannedSceneIds.filter(id => id !== sceneId);
                    }
                });
            });
        },
        reorderScene(adventureId: string, draggedSceneId: string, targetSceneId: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                const adventure = campaign.adventures.find(a => a.id === adventureId);
                if (!adventure) return;
        
                const draggedIndex = adventure.scenes.findIndex(s => s.id === draggedSceneId);
                const targetIndex = adventure.scenes.findIndex(s => s.id === targetSceneId);
        
                if (draggedIndex > -1 && targetIndex > -1) {
                    const [draggedItem] = adventure.scenes.splice(draggedIndex, 1);
                    adventure.scenes.splice(targetIndex, 0, draggedItem);
                }
            });
        },

        /**
         * Records that the party learned a Secret, or with `characterId` that one character did. The
         * entry goes in the session named by `sessionId`, or in the "Outside a session" log when there
         * is none. Recording the same thing twice in one log writes one entry.
         *
         * Returns whether the discovery is on record afterwards: false for an unknown Secret or character.
         */
        recordPartyLearned(id: string, sessionId?: string, characterId?: string): boolean {
            let recorded = false;
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const secret = campaign?.secrets?.find(s => s.id === id);
                const pc = campaign?.playerCharacters?.find(p => p.id === characterId);
                if (!campaign || !secret || (characterId && !pc)) return;

                const log = campaign.sessionLogs?.find(s => s.id === sessionId) ?? _ensureOutsideSessionLog(campaign);
                const entry = buildDiscoveryEntry(secret, pc && { id: pc.id, name: pc.characterSocial.characterName });
                if (!log.structuredNotes) log.structuredNotes = [];
                const isLogged = log.structuredNotes.some(e =>
                    e.type === entry.type && entry.taggedEntityIds.every(tag => e.taggedEntityIds?.includes(tag)));
                if (!isLogged) log.structuredNotes.push(entry);
                recorded = true;
            });
            return recorded;
        },

        /**
         * Takes back what was recorded about a Secret, in every log: what the party learned, or with
         * `'alone'` what single characters learned. A receipt from an AI-run session stays as
         * `discovery-withdrawn`; every other entry is removed. Returns whether any log changed.
         */
        takeBackDiscovery(id: string, scope: 'party' | 'alone' = 'party'): boolean {
            let changed = false;
            const type: SessionLogEntryType = scope === 'alone' ? 'discovery-alone' : 'discovery';
            const isAbout = (entry: SessionLogEntry) => entry.type === type && !!entry.taggedEntityIds?.includes(id);
            updateState(draft => {
                (getActiveCampaignFromState(draft)?.sessionLogs || []).forEach(log => {
                    if (!log.structuredNotes?.some(isAbout)) return;
                    changed = true;
                    log.structuredNotes.forEach(entry => {
                        if (isAbout(entry) && entry.id.startsWith(WRITEBACK_ENTRY_PREFIX)) entry.type = 'discovery-withdrawn';
                    });
                    log.structuredNotes = log.structuredNotes.filter(entry => !isAbout(entry));
                });
            });
            return changed;
        },

        updateEncounter(updatedEncounter: Encounter) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) {
                    campaign.activeEncounter = updatedEncounter;
                }
            });
        },

        /**
         * Ends the current fight WITHOUT ending the session (X6). Archives the
         * outgoing encounter — full combatant/HP/round detail — onto the
         * session's `encounterLog` (mirroring `endSession()`), then resets
         * `activeEncounter` to a fresh, empty encounter with a new id.
         *
         * - `campaignId` defaults to the active campaign; `sessionId` to that
         *   campaign's `activeSessionId`.
         * - An encounter with no combatants is not archived (nothing was fought).
         * - With no resolvable session the encounter is still reset, but not archived.
         * - No-op when the campaign has no `activeEncounter` at all.
         *
         * Returns true when an encounter was archived.
         */
        endCombat(campaignId?: string, sessionId?: string): boolean {
            let archived = false;
            updateState(draft => {
                const campaign = campaignId
                    ? draft.campaigns.find(c => c.id === campaignId)
                    : getActiveCampaignFromState(draft);
                if (!campaign?.activeEncounter) return;

                const encounter = campaign.activeEncounter;
                const targetSessionId = sessionId ?? campaign.activeSessionId;
                const session = targetSessionId
                    ? campaign.sessionLogs?.find(s => s.id === targetSessionId)
                    : undefined;
                if (session && encounter.combatants.length > 0) {
                    if (!session.encounterLog) session.encounterLog = [];
                    session.encounterLog.push({ ...current(encounter), sessionId: session.id });
                    archived = true;
                }
                campaign.activeEncounter = { id: crypto.randomUUID(), round: 1, turnIndex: 0, combatants: [] };
            });
            return archived;
        },

        // --- Session Runner Methods ---

        /**
         * Starts a live session: sets the campaign's activeSessionId,
         * marks the session log as 'active', and activates the first planned scene.
         */
        goLive(sessionLogId: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;

                const session = campaign.sessionLogs?.find(s => s.id === sessionLogId);
                if (!session || !isPlayableSession(session)) return;

                // Idempotent: the Session Prep Wizard calls goLive itself and
                // then hands the id to App.handleGoLive, which calls it again.
                // A second call for the session that is already live must not
                // log a second "Session started" or re-run the scene setup.
                if (campaign.activeSessionId === sessionLogId && session.status === 'active') return;

                // Deactivate any currently active session
                campaign.sessionLogs?.forEach(log => {
                    if (log.status === 'active') log.status = 'planned';
                });

                session.status = 'active';
                campaign.activeSessionId = sessionLogId;

                // Set session date if not already set
                if (!session.sessionDate || session.sessionDate === '') {
                    session.sessionDate = new Date().toISOString();
                }

                // Persist session start timestamp for the in-session timer
                if (!session.startedAt) {
                    session.startedAt = new Date().toISOString();
                }

                // Activate the first planned scene, wherever it lives — a
                // session may pull scenes from more than one adventure (the
                // scene menu), so resolution is campaign-wide, not
                // adventure-bound. A freeform session with no planned scenes
                // opens on the Stage instead.
                const firstSceneId = session.plannedSceneIds.length > 0 ? session.plannedSceneIds[0] : undefined;
                if (firstSceneId && resolveSceneById(campaign, firstSceneId)) {
                    campaign.activeSceneId = firstSceneId;
                    for (const sceneId of session.plannedSceneIds) {
                        const found = resolveSceneById(campaign, sceneId);
                        if (!found) continue;
                        if (sceneId === firstSceneId) {
                            found.scene.status = 'in-progress';
                        } else {
                            found.scene.status = found.scene.status === 'completed' ? 'completed' : 'planned';
                        }
                    }
                } else {
                    // No scene to open on: clear whatever the PREVIOUS live
                    // session left active, or this session's runner would
                    // adopt another session's scene as its own (cast,
                    // location, Done / Set Aside included).
                    campaign.activeSceneId = undefined;
                }

                // Log session start event
                if (!session.structuredNotes) session.structuredNotes = [];
                session.structuredNotes.push({
                    id: crypto.randomUUID(),
                    timestamp: new Date().toISOString(),
                    content: `Session started: "${session.title}"`,
                    taggedEntityIds: [],
                });
            });
        },

        /**
         * Advances to the next scene in the active session.
         * Marks the current scene as 'completed' and the next as 'in-progress'.
         */
        advanceScene() {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;

                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session) return;

                const currentIndex = session.plannedSceneIds.indexOf(campaign.activeSceneId || '');
                if (currentIndex === -1) return;

                // Mark current scene completed. Scenes are resolved
                // campaign-wide: tonight's list may hold scenes pulled from
                // several adventures (the scene menu, unstructured play).
                const current = resolveSceneById(campaign, session.plannedSceneIds[currentIndex]);
                if (current) current.scene.status = 'completed';

                // Advance to next scene
                const nextIndex = currentIndex + 1;
                if (nextIndex < session.plannedSceneIds.length) {
                    const nextSceneId = session.plannedSceneIds[nextIndex];
                    campaign.activeSceneId = nextSceneId;
                    const next = resolveSceneById(campaign, nextSceneId);
                    if (next) next.scene.status = 'in-progress';
                    // Entering a prepped scene clears the Stage — the scene
                    // now says where the party is and who is there.
                    _resetStageForScene(session);

                    // Auto-log scene transition
                    const nextSceneName = next?.scene.title || 'Unknown';
                    _pushAutoEntry(session, 'scene-transition', `Scene transition: moved to "${nextSceneName}"`);
                } else {
                    // No more scenes — the script ends but the room persists:
                    // seed the Stage from the scene that just finished so the
                    // party is still somewhere, with someone, when the DM
                    // keeps playing past the prep.
                    if (current) _seedStageFromScene(session, current.scene);
                    campaign.activeSceneId = undefined;
                }
            });
        },

        /**
         * Sets a specific scene's status during a live session.
         */
        setSceneStatus(adventureId: string, sceneId: string, status: 'planned' | 'in-progress' | 'completed') {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                const adventure = campaign.adventures.find(a => a.id === adventureId);
                if (!adventure) return;
                const scene = adventure.scenes.find(s => s.id === sceneId);
                if (scene) scene.status = status;

                // Auto-log scene completion
                if (status === 'completed' && campaign.activeSessionId) {
                    const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                    if (session) _pushAutoEntry(session, 'scene-transition', `Scene completed: "${scene.title}"`);
                }
            });
        },

        /**
         * Ends the active session: archives its fight, marks it completed and clears the live state.
         * With `review` it first saves the GM's wrap-up and logs the NPCs the GM says appeared, but only
         * if that session is still the live one, so a wrap-up left open never lands on another session.
         *
         * Returns whether a session was ended.
         */
        endSession(review?: SessionReview): boolean {
            if (review) {
                const open = getActiveCampaignFromState(state);
                if (open?.id !== review.campaignId || open.activeSessionId !== review.sessionId) return false;
            }
            let ended = false;
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;

                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (session) {
                    if (review) {
                        Object.assign(session, review.wrapUp);
                        _logAppearances(campaign, session, review.appearedNpcIds);
                    }
                    session.status = 'completed';
                    ended = true;

                    // Archive the active encounter if it holds a fight. An empty
                    // encounter (e.g. the fresh one endCombat() leaves behind)
                    // is just cleared, so the log never gains blank entries.
                    if (campaign.activeEncounter) {
                        if (campaign.activeEncounter.combatants.length > 0) {
                            if (!session.encounterLog) session.encounterLog = [];
                            session.encounterLog.push({
                                ...campaign.activeEncounter,
                                sessionId: session.id,
                            });
                        }
                        campaign.activeEncounter = undefined;
                    }
                }

                // Clear active session state
                campaign.activeSessionId = undefined;
                campaign.activeSceneId = undefined;
            });
            return ended;
        },

        /**
         * Adds a structured note entry to the active session's running log.
         */
        addSessionRunnerNote(content: string, taggedEntityIds: string[] = [], type: SessionLogEntryType = 'manual', tags: string[] = []) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;

                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session) return;

                if (!session.structuredNotes) session.structuredNotes = [];
                session.structuredNotes.push({
                    id: crypto.randomUUID(),
                    timestamp: new Date().toISOString(),
                    content,
                    taggedEntityIds,
                    type,
                    tags: tags.length > 0 ? tags : undefined,
                    isImportant: false,
                });
            });
        },

        addDiceRollToSession(roll: DiceRoll) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session) return;
                if (!session.diceRolls) session.diceRolls = [];
                session.diceRolls.push(roll);

                // Also add to structuredNotes so dice rolls appear in the running log timeline
                if (!session.structuredNotes) session.structuredNotes = [];
                const noteLabel = roll.note ? `${roll.note}: ` : '';
                session.structuredNotes.push({
                    id: crypto.randomUUID(),
                    timestamp: roll.timestamp || new Date().toISOString(),
                    content: `${noteLabel}${roll.formula} → [${roll.results.join(', ')}] = ${roll.total}`,
                    taggedEntityIds: [],
                    type: 'dice-roll',
                    isImportant: false,
                });
            });
        },

        /**
         * Adds an auto-generated event entry to the active session's running log.
         * Returns true when the entry was written, false when there is no live
         * session to write to (no active campaign/session) — callers must not
         * report success on a false return.
         */
        addAutoEvent(type: SessionLogEntryType, content: string): boolean {
            let written = false;
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session) return;
                if (!session.structuredNotes) session.structuredNotes = [];
                session.structuredNotes.push({
                    id: crypto.randomUUID(),
                    timestamp: new Date().toISOString(),
                    content,
                    taggedEntityIds: [],
                    type: type || 'manual',
                    isImportant: false,
                });
                written = true;
            });
            return written;
        },

        /**
         * Updates a plot's session-level progression status (advanced/stalled/unchanged).
         */
        updatePlotProgression(plotId: string, status: PlotSessionStatus) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session) return;
                if (!session.plotProgressions) session.plotProgressions = {};
                session.plotProgressions[plotId] = status;
            });
        },

        /**
         * Toggles the isImportant flag on a session log note.
         */
        toggleNoteImportance(noteId: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session || !session.structuredNotes) return;
                const note = session.structuredNotes.find(n => n.id === noteId);
                if (note) note.isImportant = !note.isImportant;
            });
        },

        /**
         * Deletes a structured note from the active session log.
         */
        deleteSessionNote(noteId: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session?.structuredNotes) return;
                session.structuredNotes = session.structuredNotes.filter(n => n.id !== noteId);
            });
        },

        /**
         * Updates the text content of a structured note in the active session log.
         */
        updateSessionNoteContent(noteId: string, content: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session?.structuredNotes) return;
                const note = session.structuredNotes.find(n => n.id === noteId);
                if (!note) return;
                // Pin what an older entry recorded before its words change.
                if (note.type === 'scene-transition') note.stageEvent ??= stageEventKind(note) ?? 'other';
                note.content = content;
            });
        },

        /**
         * Persists the session start timestamp so the timer survives re-mounts.
         * Only writes if startedAt is not already set.
         */
        setSessionStartedAt(sessionLogId: string, isoTimestamp: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                const session = campaign.sessionLogs?.find(s => s.id === sessionLogId);
                if (!session || session.startedAt) return; // already persisted
                session.startedAt = isoTimestamp;
            });
        },

        // --- Beat Methods ---

        addBeat(title: string, notes?: string): string {
            const beatId = crypto.randomUUID();
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session) return;
                if (!session.beats) session.beats = [];
                session.beats.push({ id: beatId, title, notes, isCompleted: false });
            });
            return beatId;
        },

        updateBeat(id: string, updates: Partial<Beat>): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session?.beats) return;
                const beat = session.beats.find(b => b.id === id);
                if (beat) Object.assign(beat, updates);
            });
        },

        deleteBeat(id: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session?.beats) return;
                session.beats = session.beats.filter(b => b.id !== id);
            });
        },

        toggleBeatComplete(id: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign || !campaign.activeSessionId) return;
                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (!session?.beats) return;
                const beat = session.beats.find(b => b.id === id);
                if (beat) beat.isCompleted = !beat.isCompleted;
            });
        },

        // --- The Stage & the scene menu (unstructured play) ---------------------
        //
        // The Stage is the live where/who/what of the table, independent of any
        // prepped Scene (types/SessionLog.ts `SessionStage`). Every write below
        // targets the ACTIVE session, and the ones that change what is true at
        // the table auto-log a running-log entry — that is how an improvised
        // session gets a timeline for free (docs/design/unstructured-play.md).

        /** Merges `updates` into the active session's Stage without logging (place text, bulk edits). */
        updateStage(updates: Partial<SessionStage>): void {
            updateState(draft => {
                const session = _getActiveSession(draft);
                if (!session) return;
                const stage = _ensureStage(session);
                Object.assign(stage, updates);
            });
        },

        /**
         * Puts the party somewhere: a linked Location (`locationId`), a freeform
         * place (`null` + `place`), or nowhere in particular (`null`, no place).
         * Logs "Moved to …" when the place actually changed.
         */
        setStageLocation(locationId: string | null, place?: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session) return;
                const stage = _ensureStage(session);
                const nextLocationId = locationId && campaign.locations.some(l => l.id === locationId) ? locationId : undefined;
                const nextPlace = nextLocationId ? undefined : (place?.trim() || undefined);
                const changed = stage.locationId !== nextLocationId || (stage.place ?? '') !== (nextPlace ?? '');
                stage.locationId = nextLocationId;
                stage.place = nextPlace;
                if (!changed) return;
                const label = nextLocationId
                    ? campaign.locations.find(l => l.id === nextLocationId)?.name
                    : nextPlace;
                if (label) _pushAutoEntry(session, 'scene-transition', `Moved to: ${label}`, nextLocationId ? [nextLocationId] : [], 'move');
            });
        },

        /** Puts an NPC on the Stage. Returns false when it was already there or does not exist. */
        addNpcToStage(npcId: string): boolean {
            let added = false;
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session) return;
                const npc = campaign.npcs.find(n => n.id === npcId);
                if (!npc) return;
                const stage = _ensureStage(session);
                if (stage.npcIds.includes(npcId)) return;
                stage.npcIds.push(npcId);
                added = true;
                _pushAutoEntry(session, 'scene-transition', `${npc.name} enters the scene`, [npcId], 'enter');
            });
            return added;
        },

        /** Takes an NPC off the Stage (a scene's own cast is not on the Stage and is unaffected). */
        removeNpcFromStage(npcId: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session?.stage) return;
                if (!session.stage.npcIds.includes(npcId)) return;
                session.stage.npcIds = session.stage.npcIds.filter(id => id !== npcId);
                const name = campaign.npcs.find(n => n.id === npcId)?.name;
                if (name) _pushAutoEntry(session, 'scene-transition', `${name} leaves the scene`, [npcId], 'leave');
            });
        },

        /** Sets the one-line "what is happening right now". Logs it when it changed and is non-empty. */
        setStageFocus(focus: string): void {
            updateState(draft => {
                const session = _getActiveSession(draft);
                if (!session) return;
                const stage = _ensureStage(session);
                const next = focus.trim() || undefined;
                if ((stage.focus ?? '') === (next ?? '')) return;
                stage.focus = next;
                if (next) _pushAutoEntry(session, 'scene-transition', `Now: ${next}`);
            });
        },

        /**
         * Enters a prepped scene from the scene menu. The scene the DM was in
         * is left `in-progress` (started, not finished — a menu, not a track),
         * a completed scene the DM returns to is reopened, and the Stage is
         * cleared because the scene now says where the party is.
         */
        enterScene(sceneId: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                const found = resolveSceneById(campaign, sceneId);
                if (!found) return;
                if (campaign.activeSceneId === sceneId) return;
                found.scene.status = 'in-progress';
                campaign.activeSceneId = sceneId;
                const session = _getActiveSession(draft);
                if (!session) return;
                _resetStageForScene(session);
                _pushAutoEntry(session, 'scene-transition', `Scene: "${found.scene.title}"`);
            });
        },

        /**
         * Leaves the active scene. `complete: true` is "Done" (the scene is
         * finished); `false` is "Set aside" (it stays `in-progress` to come
         * back to). Either way the Stage is seeded from the scene — the party
         * is still in that room with those people until the DM says otherwise.
         */
        leaveScene(options: { complete: boolean }): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign?.activeSceneId) return;
                const found = resolveSceneById(campaign, campaign.activeSceneId);
                const session = _getActiveSession(draft);
                if (found && options.complete) found.scene.status = 'completed';
                if (session && found) {
                    _seedStageFromScene(session, found.scene);
                    _pushAutoEntry(
                        session,
                        'scene-transition',
                        options.complete ? `Scene completed: "${found.scene.title}"` : `Set aside: "${found.scene.title}"`
                    );
                }
                campaign.activeSceneId = undefined;
            });
        },

        /** Pulls a prepped scene (from any adventure) into tonight's list. Returns false if unknown or already there. */
        addPlannedScene(sceneId: string): boolean {
            let added = false;
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session) return;
                if (!resolveSceneById(campaign, sceneId)) return;
                if (session.plannedSceneIds.includes(sceneId)) return;
                session.plannedSceneIds.push(sceneId);
                added = true;
            });
            return added;
        },

        /**
         * Puts a scene back on the shelf: drops it from tonight's list, reopens
         * it as `planned` if it had been started, and steps out of it if it was
         * the active scene. The scene itself is untouched — unused prep is
         * inventory to spend later, never a failure.
         */
        removePlannedScene(sceneId: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session) return;
                if (!session.plannedSceneIds.includes(sceneId)) return;
                session.plannedSceneIds = session.plannedSceneIds.filter(id => id !== sceneId);
                const found = resolveSceneById(campaign, sceneId);
                if (found && found.scene.status === 'in-progress') found.scene.status = 'planned';
                if (campaign.activeSceneId === sceneId) campaign.activeSceneId = undefined;
            });
        },

        /**
         * The near-zero-prep on-ramp: mints a freeform session (no adventure,
         * no scenes, nothing planned) and returns its id. It does NOT go live —
         * the caller routes the id through the same `goLive` path the prep
         * wizard uses, so there is exactly one way a session starts.
         */
        createFreeformSession(title?: string): string | null {
            const campaign = this.getActiveCampaign();
            if (!campaign) return null;
            const sessionNumber = (campaign.sessionLogs ?? []).filter(isPlayableSession).length + 1;
            const { id: _unusedId, ...defaults } = createDefaultSession();
            void _unusedId;
            return this.createSessionLog({
                ...defaults,
                title: title?.trim() || `Session ${sessionNumber}`,
                sessionDate: new Date().toISOString(),
                stage: { npcIds: [] },
            });
        },

        /**
         * Ticks a plot's countdown clock by `delta` segments (default +1),
         * clamped to [0, segments]. Logs a `world-moved` entry when a session is
         * live and the clock actually moved. A plot with no clock is untouched.
         */
        tickPlotClock(plotId: string, delta: number = 1): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
                const plot = (campaign.plots ?? []).find(p => p.id === plotId);
                if (!plot?.clock) return;
                const segments = Math.max(1, Math.floor(plot.clock.segments));
                const before = Math.min(Math.max(plot.clock.filled, 0), segments);
                const after = Math.min(Math.max(before + delta, 0), segments);
                plot.clock = { segments, filled: after };
                if (after === before) return;
                const session = _getActiveSession(draft);
                if (!session) return;
                const suffix = after >= segments ? ' — the clock has run out' : '';
                _pushAutoEntry(session, 'world-moved', `Clock: "${plot.title}" ${after}/${segments}${suffix}`);
            });
        },

        batchAddToCampaign(data: BatchAddData) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign) return;
        
                const factionNameMap = new Map<string, string>();
                const locationNameMap = new Map<string, string>();
                const npcNameMap = new Map<string, string>();
        
                campaign.factions.forEach(f => factionNameMap.set(f.name.toLowerCase(), f.id));
                campaign.locations.forEach(l => locationNameMap.set(l.name.toLowerCase(), l.id));
                campaign.npcs.forEach(n => npcNameMap.set(n.name.toLowerCase(), n.id));
        
                // Every link inside the batch, and from it to the campaign, becomes a real id here.
                const batch = resolveBatchLinks(campaign, data);
                batch.factions.forEach(f => factionNameMap.set(f.name.toLowerCase(), f.id));
                batch.locations.forEach(l => locationNameMap.set(l.name.toLowerCase(), l.id));

                campaign.factions.push(...batch.factions);
                campaign.locations.push(...batch.locations);
                campaign.npcs.push(...batch.npcs);
                campaign.items.push(...batch.items);
                campaign.adventures.push(...batch.adventures);

                const allNpcsInDraft = campaign.npcs;
                const allLocationsInDraft = campaign.locations;
                const allFactionsInDraft = campaign.factions;
        
                // Finding #74: `npc.factionId` / `location.parentLocationId` may already
                // be a resolved id (e.g. EvocationWizard's "Detailed" mode links a
                // generated NPC/Location to an EXISTING faction/location by UUID, not
                // by name) rather than the AI-generated name string the maps below are
                // keyed on. Resolve BOTH cases so the reverse relationship
                // (faction.memberIds / parent.subLocationIds) is always established —
                // a name-only lookup silently drops the reverse link for any
                // already-resolved id, breaking the bidirectional NPC<->Faction and
                // Location-hierarchy invariant.
                allNpcsInDraft.forEach(npc => {
                    const factionRef = npc.factionId;
                    if (!factionRef) return;
                    const resolvedFactionId = factionNameMap.get(factionRef.toLowerCase())
                        ?? (allFactionsInDraft.some(f => f.id === factionRef) ? factionRef : undefined);
                    if (resolvedFactionId) {
                        const faction = allFactionsInDraft.find(f => f.id === resolvedFactionId);
                        if (faction && !faction.memberIds.includes(npc.id)) faction.memberIds.push(npc.id);
                        npc.factionId = resolvedFactionId;
                    }
                });

                allLocationsInDraft.forEach(loc => {
                    const parentRef = loc.parentLocationId;
                    if (!parentRef) return;
                    const resolvedParentId = locationNameMap.get(parentRef.toLowerCase())
                        ?? (allLocationsInDraft.some(l => l.id === parentRef) ? parentRef : undefined);
                    // Guard the full ancestor chain, not just direct self-parenting —
                    // two batched locations naming each other as parents would
                    // otherwise commit a hierarchy cycle that hangs every
                    // unguarded ancestor walk in the UI.
                    if (resolvedParentId && resolvedParentId !== loc.id
                        && _isLocationParentingAllowed(campaign, loc.id, resolvedParentId)) {
                        const parent = allLocationsInDraft.find(p => p.id === resolvedParentId);
                        if (parent && !parent.subLocationIds.includes(loc.id)) parent.subLocationIds.push(loc.id);
                        loc.parentLocationId = resolvedParentId;
                    }
                });
                
                campaign.adventures.forEach(adv => {
                    adv.scenes.forEach(scene => {
                        const locationName = scene.locationId;
                        if (locationName && locationNameMap.has(locationName.toLowerCase())) {
                            scene.locationId = locationNameMap.get(locationName.toLowerCase());
                        }
                        if (scene.npcIds && Array.isArray(scene.npcIds)) {
                            scene.npcIds = scene.npcIds
                                .map(npcIdOrName => npcNameMap.get(npcIdOrName.toLowerCase()) || npcIdOrName)
                                .filter(id => allNpcsInDraft.some(npc => npc.id === id));
                        }
                    });
                });
            });
        },
    };
    
    // Auto-initialize the store when the module is imported
    service.init();

    return service;
}

export const campaignService = createCampaignStore({ persist: true });
