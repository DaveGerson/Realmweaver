import { current } from 'immer';
import type {
    Beat,
    Campaign,
    DiceRoll,
    Encounter,
    Location,
    NPC,
    PlotSessionStatus,
    Scene,
    SessionLog,
    SessionLogEntry,
    SessionLogEntryType,
    SessionStage,
} from '../../types/index';
import { getSessionAppearanceIds, resolveSceneById } from '../../utils/storyDerivations';
import { fightHasBegun } from '../../utils/plannedFight';
import { combatEnded, howTheFightStood } from '../../utils/recapNotes';
import { isTypedDay, lastPlayedDay, localStamp, sessionDay } from '../../utils/sessionDates';
import {
    cameOnStage, leftOutOfScene, planSceneChange, rosterWithoutNpc, rosterWithoutScene, rosterWithScene, sceneCastHere, sceneMadeUpIn, sceneRoster,
    sceneShowsNpc, sceneWords, takeOutOfScene,
} from '../../utils/sessionRoster';
import { ENTERS_SUFFIX, LEAVES_SUFFIX, listOf, MOVED_TO_PREFIX, stageEventKind } from '../../utils/stageEvents';
import { newId } from '../../utils/newId';
import { isPlayableSession } from '../../utils/partyKnowledge';
import type { CampaignState } from '../campaignService';

/** What the session methods need of the store. */
interface SessionStore {
    getState: () => CampaignState;
    updateState: (updater: (draft: CampaignState) => void) => void;
    getActiveCampaignFromState: (state: CampaignState) => Campaign | null;
}

/** What the GM confirmed when wrapping up a session. */
interface SessionReview {
    campaignId: string;
    sessionId: string;
    appearedNpcIds: readonly string[];
    wrapUp?: Pick<SessionLog, 'recap' | 'playerRecap' | 'looseEnds' | 'looseEndsLetGo' | 'plotProgressions'>;
}

/**
 * Appends an auto-generated running-log entry — same shape `addAutoEvent` writes.
 * `taggedEntityIds` names what the entry is about: the Stage's entries carry the
 * NPC who enters or leaves and the Location moved to. A prepared scene that goes live carries its
 * place under an action of its own (`_logSceneLive`).
 */
export const _pushAutoEntry = (
    session: SessionLog, type: SessionLogEntryType, content: string, taggedEntityIds: string[] = [],
    stageEvent: SessionLogEntry['stageEvent'] = 'other',
) => {
    if (!session.structuredNotes) session.structuredNotes = [];
    const entry: SessionLogEntry = {
        id: newId(),
        timestamp: new Date().toISOString(),
        content,
        taggedEntityIds,
        type,
        ...(type === 'scene-transition' && { stageEvent }),
        isImportant: false,
    };
    session.structuredNotes.push(entry);
    return entry;
};

// A GM may confirm a scene NPC who never had a Stage entrance.
// Keep the stable ID on the log and the confirmation private.
function confirmNpcAppearances(campaign: Campaign, session: SessionLog, ids: readonly string[]) {
    const pending = new Set(ids);
    for (const id of getSessionAppearanceIds(campaign, session)) pending.delete(id);
    for (const npc of campaign.npcs) {
        if (!pending.delete(npc.id)) continue;
        _pushAutoEntry(session, 'npc-appearance', `${npc.name} appeared during this session.`, [npc.id]);
    }
}

/** A fight End Combat put away: where it is kept, and the running-log lines that say so. */
export interface EndedFight {
    campaignId: string;
    sessionId: string;
    encounterId: string;
    noteIds: string[];
}

/** Keeps a whole fight on its session and writes its two lines to the running log. Gives the lines' ids. */
function archiveFight(session: SessionLog, encounter: Encounter): string[] {
    if (!session.encounterLog) session.encounterLog = [];
    session.encounterLog.push({ ...encounter, sessionId: session.id });
    const { combatants, round } = encounter;
    return [combatEnded(combatants.length, round), ...howTheFightStood(combatants)]
        .map(line => _pushAutoEntry(session, 'combat', line).id);
}

/**
 * Whether a session going live keeps the date it has: a day the GM typed, or the night it was set aside. A day still to
 * come does not stand, nor does one before a session already played: that plan slipped, and it is played now.
 */
function keepsItsDate({ id, startedAt, sessionDate }: SessionLog, logs: readonly SessionLog[]): boolean {
    if (!startedAt && !isTypedDay(sessionDate)) return false;
    const day = sessionDay(sessionDate);
    if (!day) return false;
    const lastDay = lastPlayedDay(logs.filter(log => log.id !== id));
    return day <= localStamp().slice(0, 10) && (!lastDay || lastDay <= day);
}

/** Whether the party goes somewhere else. A typed place saved under its own name is the ground they already stand on. */
function hasMoved(stage: SessionStage, to: Location | undefined, label: string | undefined): boolean {
    if (stage.locationId) return stage.locationId !== to?.id;
    return (stage.place ?? '') !== (label ?? '');
}

/** Writes that someone who was there has gone. A deleted person has no name to write. */
function logLeaving(campaign: Campaign, session: SessionLog, npcId: string) {
    const name = campaign.npcs.find(npc => npc.id === npcId)?.name;
    if (name) _pushAutoEntry(session, 'scene-transition', name + LEAVES_SUFFIX, [npcId], 'leave');
}

/** Leaves someone the scene on is written with out of it for tonight. */
function leaveOutTonight(campaign: Campaign, session: SessionLog, npcId: string) {
    const scene = resolveSceneById(campaign, campaign.activeSceneId)?.scene;
    if (scene && sceneRoster(session, scene).npcIds.includes(npcId)) Object.assign(session, rosterWithoutNpc(campaign, session, npcId));
}

const withoutIds = ({ id, npcIds, locationId }: Scene, away: string[]) => ({
    id,
    npcIds: npcIds.filter(npcId => !away.includes(npcId)),
    locationId: locationId && !away.includes(locationId) ? locationId : undefined,
});

function archiveFinalEncounter(campaign: Campaign, session: SessionLog) {
    const encounter = campaign.activeEncounter;
    if (!encounter) return;
    // endCombat() leaves behind an empty encounter. Never archive that placeholder.
    if (encounter.combatants.length > 0) {
        if (!session.encounterLog) session.encounterLog = [];
        session.encounterLog.push({ ...encounter, sessionId: session.id });
    }
    campaign.activeEncounter = undefined;
}

export function campaignSessions({ getState, updateState, getActiveCampaignFromState }: SessionStore) {
    /** Whom and where prep took out of a scene shelved since, by session and scene: pulled back, it brings the rest. */
    const takenOut = new Map<string, string[]>();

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

    /** Puts someone on the Stage and says so in the log. Undefined when they were already there. */
    const _putOnStage = (session: SessionLog, npc: NPC): SessionLogEntry | undefined => {
        const stage = _ensureStage(session);
        if (stage.npcIds.includes(npc.id)) return undefined;
        stage.npcIds.push(npc.id);
        return _pushAutoEntry(session, 'scene-transition', npc.name + ENTERS_SUFFIX, [npc.id], 'enter');
    };

    /**
     * Links someone made up at the table to the scene on now. Tonight's list of people, when there is one, counts
     * them in, or the scene would not show them when the party comes back to it.
     */
    const _joinScene = (campaign: Campaign, session: SessionLog, scene: Scene, npcId: string) => {
        if (!scene.npcIds?.includes(npcId)) {
            const npcIds = [...(scene.npcIds ?? []), npcId];
            planSceneChange(campaign, scene.id, { npcIds });
            scene.npcIds = npcIds;
        }
        if (session.plannedNpcIds && !sceneShowsNpc(session, scene, npcId)) session.plannedNpcIds.push(npcId);
    };

    /**
     * Deletes a line of the live session's log, or one of its beats. Gives what puts it back in its place, in that
     * session, whichever is open by then. Undefined when it was not there.
     */
    const _deleteFromSession = (list: 'structuredNotes' | 'beats', id: string): (() => void) | undefined => {
        const campaignId = getActiveCampaignFromState(getState())?.id;
        const session = _getActiveSession(getState());
        const rows: { id: string }[] = session?.[list] ?? [];
        const row = rows.find(one => one.id === id);
        if (!session || !row) return undefined;
        const above = new Set(rows.slice(0, rows.indexOf(row)).map(one => one.id));
        const change = (next: (now: { id: string }[]) => { id: string }[]) => updateState(draft => {
            const target = draft.campaigns.find(c => c.id === campaignId)?.sessionLogs.find(log => log.id === session.id);
            if (target) Object.assign(target, { [list]: next(target[list] ?? []) });
        });
        change(now => now.filter(one => one.id !== id));
        return () => change(now => {
            if (now.some(one => one.id === id)) return now;
            const place = now.reduce((after, one, index) => (above.has(one.id) ? index + 1 : after), 0);
            return [...now.slice(0, place), row, ...now.slice(place)];
        });
    };

    /** Writes that a prepared scene went live, and the place the party is at in it tonight (`sceneRoster`). */
    const _logSceneLive = (session: SessionLog, words: string, scene: Scene | undefined) => {
        const locationId = scene && sceneRoster(session, scene).locationId;
        _pushAutoEntry(session, 'scene-transition', words, locationId ? [locationId] : [], scene ? 'scene' : 'other');
    };

    /** Entering a prepped scene: the scene now says where the party is, so the Stage empties. */
    const _resetStageForScene = (session: SessionLog) => {
        session.stage = { npcIds: [] };
    };

    /**
     * Leaving a scene: the script ends but the room persists. Seeds the Stage
     * with the place and people the Session Runner was showing for that scene
     * (`sceneRoster`, `sceneCastHere`), merged with whoever the DM had already added to the Stage. Someone made up
     * tonight whom the party has not met stays behind in the scene.
     */
    const _seedStageFromScene = (campaign: Campaign, session: SessionLog, scene: Scene) => {
        const { locationId } = sceneRoster(session, scene);
        const npcIds = sceneCastHere(campaign, session, scene);
        session.stage = { locationId, npcIds: Array.from(new Set([...npcIds, ...(session.stage?.npcIds ?? [])])) };
    };

    return {
        updateEncounter(updatedEncounter: Encounter) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (campaign) {
                    campaign.activeEncounter = updatedEncounter;
                }
            });
        },

        /**
         * Ends the current fight without ending the session. The outgoing fight, every combatant with their record's id,
         * HP and conditions, goes onto the session's `encounterLog`, the running log says how it stood, and the board is
         * left empty with a new id.
         *
         * - `campaignId` defaults to the active campaign; `sessionId` to that campaign's `activeSessionId`.
         * - A board with nobody on it, or no session to keep it in, is emptied and nothing is kept or written.
         *
         * Returns what `reopenCombat` needs to bring the fight back, or null when none was kept.
         */
        endCombat(campaignId?: string, sessionId?: string): EndedFight | null {
            let ended: EndedFight | null = null;
            updateState(draft => {
                const campaign = campaignId
                    ? draft.campaigns.find(c => c.id === campaignId)
                    : getActiveCampaignFromState(draft);
                if (!campaign?.activeEncounter) return;
                const encounter = current(campaign.activeEncounter);
                const session = campaign.sessionLogs?.find(s => s.id === (sessionId ?? campaign.activeSessionId));
                if (session && encounter.combatants.length > 0) {
                    const noteIds = archiveFight(session, encounter);
                    ended = { campaignId: campaign.id, sessionId: session.id, encounterId: encounter.id, noteIds };
                }
                campaign.activeEncounter = { id: newId(), round: 1, turnIndex: 0, combatants: [] };
            });
            return ended;
        },

        /**
         * Takes an End Combat back: the fight returns to the board as it was, and the lines that said it ended go. A
         * fight that has begun meanwhile is kept in the session first. False, with nothing changed, when that session is
         * no longer the live one or no longer holds the fight.
         */
        reopenCombat({ campaignId, sessionId, encounterId, noteIds }: EndedFight): boolean {
            const campaign = getState().campaigns.find(c => c.id === campaignId);
            const held = campaign?.sessionLogs?.find(s => s.id === sessionId)?.encounterLog?.some(e => e.id === encounterId);
            if (campaign?.activeSessionId !== sessionId || !held) return false;
            updateState(draft => {
                const target = draft.campaigns.find(c => c.id === campaignId)!;
                const session = target.sessionLogs.find(s => s.id === sessionId)!;
                const fight = session.encounterLog.find(e => e.id === encounterId)!;
                session.encounterLog = session.encounterLog.filter(e => e.id !== encounterId);
                session.structuredNotes = session.structuredNotes?.filter(note => !noteIds.includes(note.id));
                const meanwhile = target.activeEncounter;
                if (meanwhile && fightHasBegun(meanwhile)) archiveFight(session, current(meanwhile));
                target.activeEncounter = fight;
            });
            return true;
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

                // A session is dated when it is played, not when it was prepared: every "last session"
                // reader sorts by this date. A day the GM typed stands, and so does the night of one set
                // aside, unless another session is dated after it. `startedAt` also runs the timer.
                if (!keepsItsDate(session, campaign.sessionLogs ?? [])) session.sessionDate = localStamp();
                if (!session.startedAt) session.startedAt = new Date().toISOString();

                // Activate the first planned scene, wherever it lives — a
                // session may pull scenes from more than one adventure (the
                // scene menu), so resolution is campaign-wide, not
                // adventure-bound. A freeform session with no planned scenes
                // opens on the Stage instead.
                let opening: Scene | undefined;
                const firstSceneId = session.plannedSceneIds.length > 0 ? session.plannedSceneIds[0] : undefined;
                if (firstSceneId && resolveSceneById(campaign, firstSceneId)) {
                    campaign.activeSceneId = firstSceneId;
                    for (const sceneId of session.plannedSceneIds) {
                        const found = resolveSceneById(campaign, sceneId);
                        if (!found) continue;
                        if (sceneId === firstSceneId) {
                            opening = found.scene;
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

                // Log session start event — an automatic entry, so the running log
                // doesn't offer "Make this canon" on it (only 'manual' notes get that).
                _logSceneLive(session, `Session started: "${session.title}"`, opening);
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
                    _logSceneLive(session, `Scene transition: moved to "${nextSceneName}"`, next?.scene);
                } else {
                    // No more scenes — the script ends but the room persists:
                    // seed the Stage from the scene that just finished so the
                    // party is still somewhere, with someone, when the DM
                    // keeps playing past the prep.
                    if (current) _seedStageFromScene(campaign, session, current.scene);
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
                    if (session && scene) _pushAutoEntry(session, 'scene-transition', `Scene completed: "${scene.title}"`);
                }
            });
        },

        /** Record the GM's wrap-up and archive the final encounter on the active log. */
        endSession(review?: SessionReview): boolean {
            if (review) {
                const state = getState();
                const active = _getActiveSession(state);
                if (getActiveCampaignFromState(state)?.id !== review.campaignId
                    || active?.id !== review.sessionId || active?.status !== 'active') return false;
            }
            let completed = false;
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                if (!campaign?.activeSessionId) return;

                const session = campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                if (session) {
                    if (review?.wrapUp) {
                        const { recap, looseEnds, looseEndsLetGo, plotProgressions, playerRecap } = review.wrapUp;
                        Object.assign(session, { recap, looseEnds, looseEndsLetGo, plotProgressions, playerRecap });
                    }
                    if (review?.appearedNpcIds.length) confirmNpcAppearances(campaign, session, review.appearedNpcIds);
                    session.status = 'completed';
                    archiveFinalEncounter(campaign, session);
                    completed = true;
                }
                campaign.activeSessionId = undefined;
                campaign.activeSceneId = undefined;
            });
            return completed;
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
                    id: newId(),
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
                    id: newId(),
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
                    id: newId(),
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

        /** Deletes a line of the active session's log. Gives what puts it back, or nothing when it was not there. */
        deleteSessionNote: (noteId: string) => _deleteFromSession('structuredNotes', noteId),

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
                // Keep legacy actions when a GM edits the original wording for the first time.
                if (note.type === 'scene-transition') note.stageEvent ??= stageEventKind(note) ?? 'other';
                note.content = content;
            });
        },

        /** Ties a line of the active session's log to a record, as when the line is made canon. */
        tagSessionNote(noteId: string, entityId: string) {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = campaign?.sessionLogs?.find(s => s.id === campaign.activeSessionId);
                const note = session?.structuredNotes?.find(n => n.id === noteId);
                if (note && !note.taggedEntityIds?.includes(entityId)) note.taggedEntityIds = [...(note.taggedEntityIds ?? []), entityId];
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
            const beatId = newId();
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

        /** Deletes a beat. Gives what puts it back, or nothing when it was not there. */
        deleteBeat: (id: string) => _deleteFromSession('beats', id),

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
                const location = locationId ? campaign.locations.find(l => l.id === locationId) : undefined;
                const label = location?.name ?? (place?.trim() || undefined);
                const moved = hasMoved(stage, location, label);
                stage.locationId = location?.id;
                stage.place = location ? undefined : label;
                if (moved && label) _pushAutoEntry(session, 'scene-transition', MOVED_TO_PREFIX + label, location ? [location.id] : [], 'move');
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
                if (npc) added = Boolean(_putOnStage(session, npc));
            });
            return added;
        },

        /**
         * Brings someone just made up at the table into play: the log says who was made, and the scene on now has them (in
         * any adventure). When the party has `met` them they walk onto the Stage too; otherwise nothing says it has, and the
         * scene does not show them until the GM puts them on the Stage (`sceneCastHere`). The lines carry the scene's name,
         * which is how `sceneMadeUpIn` finds it again.
         */
        bringIntoScene(npcId: string, met = true): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                const npc = campaign?.npcs.find(n => n.id === npcId);
                if (!campaign || !session || !npc) return;
                const lines = [_pushAutoEntry(session, 'npc-created', `NPC created: ${npc.name}`, [npcId])];
                const entered = met && _putOnStage(session, npc);
                if (entered) lines.push(entered);
                const scene = resolveSceneById(campaign, campaign.activeSceneId)?.scene;
                if (!scene) return;
                _joinScene(campaign, session, scene, npcId);
                for (const line of lines) line.tags = [sceneWords(scene)];
            });
        },

        /**
         * Takes an NPC off the Stage. Someone made up tonight leaves the scene they were made in too, wherever the party is
         * now. When the scene on still has them, as written or by the GM's own link, they are left out of it tonight only.
         */
        removeNpcFromStage(npcId: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session) return;
                const madeIn = sceneMadeUpIn(campaign, npcId);
                const onStage = listOf(session.stage?.npcIds).includes(npcId);
                if (!onStage && !madeIn) return;
                const stage = _ensureStage(session);
                stage.npcIds = stage.npcIds.filter(id => id !== npcId);
                if (onStage || cameOnStage(session, npcId)) logLeaving(campaign, session, npcId);
                if (madeIn) takeOutOfScene(campaign, madeIn, npcId);
                leaveOutTonight(campaign, session, npcId);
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
                _logSceneLive(session, `Scene: "${found.scene.title}"`, found.scene);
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
                    _seedStageFromScene(campaign, session, found.scene);
                    _pushAutoEntry(
                        session,
                        'scene-transition',
                        options.complete ? `Scene completed: "${found.scene.title}"` : `Set aside: "${found.scene.title}"`
                    );
                }
                campaign.activeSceneId = undefined;
            });
        },

        /**
         * Pulls a prepped scene (from any adventure) into tonight's list, with its people and
         * place. Returns false if unknown or already there.
         */
        addPlannedScene(sceneId: string): boolean {
            let added = false;
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session) return;
                const found = resolveSceneById(campaign, sceneId);
                if (!found) return;
                if (session.plannedSceneIds.includes(sceneId)) return;
                const away = takenOut.get(`${session.id}/${sceneId}`);
                const brings = away ? withoutIds(found.scene, away) : found.scene;
                Object.assign(session, rosterWithScene(campaign, session, brings));
                session.plannedSceneIds.push(sceneId);
                added = true;
            });
            return added;
        },

        /**
         * Puts a scene back on the shelf: drops it from tonight's list, reopens
         * it as `planned` if it had been started, and steps out of it if it was
         * the active scene. Whoever only it had is no longer expected tonight.
         * The scene itself is untouched — unused prep is
         * inventory to spend later, never a failure.
         */
        removePlannedScene(sceneId: string): void {
            updateState(draft => {
                const campaign = getActiveCampaignFromState(draft);
                const session = _getActiveSession(draft);
                if (!campaign || !session) return;
                if (!session.plannedSceneIds.includes(sceneId)) return;
                const { npcIds, locationIds } = leftOutOfScene(session, resolveSceneById(campaign, sceneId)?.scene ?? null);
                takenOut.set(`${session.id}/${sceneId}`, [...npcIds, ...locationIds]);
                Object.assign(session, rosterWithoutScene(campaign, session, sceneId));
                session.plannedSceneIds = session.plannedSceneIds.filter(id => id !== sceneId);
                const found = resolveSceneById(campaign, sceneId);
                if (found && found.scene.status === 'in-progress') found.scene.status = 'planned';
                if (campaign.activeSceneId === sceneId) campaign.activeSceneId = undefined;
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
    };
}
