/**
 * SPEC — the Stage & the scene menu in services/campaignService.ts
 * (docs/design/unstructured-play.md)
 *
 * A session does not have to be a track of scenes. The Stage is the live
 * where/who/what of the table, independent of any prepped Scene; the scene
 * list is a MENU that may draw from any adventure; and prep the DM does not
 * use goes back on the shelf, never flagged. The store contract:
 *
 *  1. The Stage is session-scoped and edited through dedicated methods that
 *     auto-log what changed at the table (moved to, enters, leaves, now).
 *  2. Entering a scene leaves the previous one started (not finished) and
 *     clears the Stage; leaving a scene ("Done" or "Set Aside") seeds the
 *     Stage from that scene so the room persists past the script.
 *  3. Tonight's list can hold scenes from several adventures; advanceScene,
 *     goLive and the Stage helpers resolve scenes campaign-wide.
 *  4. Put back on the shelf: removePlannedScene drops the scene from tonight,
 *     reopens a started scene as planned, and steps out of it if it was live.
 *  5. The Stage's ids are in the integrity contract: purge on delete, remap
 *     on duplicate.
 *  6. createFreeformSession mints a planned freeform session without going
 *     live (one goLive path), and goLive is idempotent for the live session.
 *  7. tickPlotClock clamps to [0, segments] and logs a `world-moved` entry.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestEnvironment, type CreateCampaignStoreFn } from './helpers/testStoreFactory';
import type { AdventureForBatchAdd, Campaign, SessionLog, SessionLogEntry } from '../types/index';
import { buildCampaignContext } from '../services/contextBuilder';
import { createDefaultNpc } from '../utils/entityUtils';
import { countPcSpotlightInSession } from '../utils/storyDerivations';
import { expectedTonight } from '../utils/sessionRoster';
import { layeredMap } from '../utils/mapLayers';
import { sessionsNaming } from '../components/common/textMentions';
import type { PlacePicture } from '../types/index';

setupTestEnvironment();

let createCampaignStore: CreateCampaignStoreFn;

beforeAll(async () => {
    const mod = await import('../services/campaignService');
    createCampaignStore = mod.createCampaignStore;
});

function scene(title: string, over: Partial<AdventureForBatchAdd['scenes'][number]> = {}): AdventureForBatchAdd['scenes'][number] {
    return {
        title,
        type: 'social',
        status: 'planned',
        readAloudText: '',
        gmNotes: '',
        skillChecks: [],
        rewards: '',
        npcIds: [],
        locationId: undefined,
        ...over,
    };
}

function setup() {
    const service = createCampaignStore({ persist: false });
    service.init();
    service.prepareNewCampaign();
    service.createCampaign('The Drowned Coast', 'Salt marshes and sunken chapels.', 'custom');
    const campaign = () => service.getState().campaigns[0];
    const activeSession = () => campaign().sessionLogs.find(s => s.id === campaign().activeSessionId)!;

    const tavernId = service.createLocation({
        name: 'The Gull and Gallows', description: 'A crooked tavern on stilts.', secrets: '', subLocationIds: [], history: [],
    });
    const chapelId = service.createLocation({
        name: 'The Drowned Chapel', description: 'Half underwater at high tide.', secrets: '', subLocationIds: [], history: [],
    });
    const serahId = service.createNpc({
        name: 'Serah Vane', description: '', traits: 'clipped, watchful', backstory: '', motivations: '', secrets: '', stats: '',
        exampleQuote: '', knowsPlayerHistory: [], relationships: [], history: [],
    });
    const gundrenId = service.createNpc({
        name: 'Gundren Mott', description: '', traits: 'loud', backstory: '', motivations: '', secrets: '', stats: '',
        exampleQuote: '', knowsPlayerHistory: [], relationships: [], history: [],
    });

    const advA = service.createFullAdventure({
        title: 'Tides of Ash', hook: '', theme: '', level: 3,
        scenes: [
            scene('Arrival at the Gull', { locationId: tavernId, npcIds: [gundrenId] }),
            scene('The Chapel Bell', { locationId: chapelId, npcIds: [] }),
        ],
    });
    const advB = service.createFullAdventure({
        title: 'Side Roads', hook: '', theme: '', level: 3,
        scenes: [scene('Ambush on the Causeway', { npcIds: [serahId] })],
    });

    const sceneIdsA = campaign().adventures.find(a => a.id === advA)!.scenes.map(s => s.id);
    const sceneIdsB = campaign().adventures.find(a => a.id === advB)!.scenes.map(s => s.id);

    return { service, campaign, activeSession, tavernId, chapelId, serahId, gundrenId, advA, advB, sceneIdsA, sceneIdsB };
}

function liveSession(service: ReturnType<CreateCampaignStoreFn>, over: Partial<Parameters<ReturnType<CreateCampaignStoreFn>['createSessionLog']>[0]> = {}) {
    const id = service.createSessionLog({
        title: 'Session 1', status: 'planned', sessionDate: '2026-02-01', plannedSceneIds: [], prepNotes: '',
        runningNotes: '', structuredNotes: [], relatedPlotIds: [], encounterLog: [], recap: '', notableEvents: '', looseEnds: '',
        ...over,
    });
    service.goLive(id);
    return id;
}

describe('The Stage — live where/who/what on the active session', () => {
  it('logs one move when the place the party stands in is saved as a location', () => {
    const { service, activeSession } = setup();
    liveSession(service);
    service.setStageLocation(null, 'a rope ferry');
    const ferry = service.createLocation({ name: 'a rope ferry', description: '', secrets: '', subLocationIds: [], history: [] });
    service.setStageLocation(ferry);
    expect(activeSession().stage?.locationId).toBe(ferry);
    expect(activeSession().structuredNotes!.filter(note => note.content.startsWith('Moved to: '))).toHaveLength(1);
  });

    it('starts empty on a freeform session and puts the party somewhere with one call, logging the move', () => {
        const { service, activeSession, tavernId } = setup();
        liveSession(service);
        expect(activeSession().stage).toBeUndefined();

        service.setStageLocation(tavernId);
        expect(activeSession().stage?.locationId).toBe(tavernId);
        expect(activeSession().stage?.place).toBeUndefined();
        const logged = activeSession().structuredNotes.filter(n => n.type === 'scene-transition');
        expect(logged.map(n => n.content)).toContain('Moved to: The Gull and Gallows');
    });

    it('accepts a freeform place when nothing is linked, and clears it when a location is linked', () => {
        const { service, activeSession, chapelId } = setup();
        liveSession(service);

        service.setStageLocation(null, 'a nameless roadside shrine');
        expect(activeSession().stage?.place).toBe('a nameless roadside shrine');
        expect(activeSession().stage?.locationId).toBeUndefined();
        expect(activeSession().structuredNotes.some(n => n.content === 'Moved to: a nameless roadside shrine')).toBe(true);

        service.setStageLocation(chapelId);
        expect(activeSession().stage?.locationId).toBe(chapelId);
        expect(activeSession().stage?.place).toBeUndefined();
    });

    it('does not log a move when the place did not change, and ignores an unknown location id', () => {
        const { service, activeSession, tavernId } = setup();
        liveSession(service);
        service.setStageLocation(tavernId);
        const before = activeSession().structuredNotes.length;
        service.setStageLocation(tavernId);
        expect(activeSession().structuredNotes.length).toBe(before);

        service.setStageLocation('not-a-location');
        expect(activeSession().stage?.locationId).toBeUndefined();
    });

    it('puts NPCs on stage once each, logs enters and leaves, and refuses unknown ids', () => {
        const { service, activeSession, serahId } = setup();
        liveSession(service);

        expect(service.addNpcToStage(serahId)).toBe(true);
        expect(service.addNpcToStage(serahId)).toBe(false);
        expect(service.addNpcToStage('ghost')).toBe(false);
        expect(activeSession().stage?.npcIds).toEqual([serahId]);
        expect(activeSession().structuredNotes.filter(n => n.content === 'Serah Vane enters the scene')).toHaveLength(1);

        service.removeNpcFromStage(serahId);
        expect(activeSession().stage?.npcIds).toEqual([]);
        expect(activeSession().structuredNotes.some(n => n.content === 'Serah Vane leaves the scene')).toBe(true);
    });

    it('records what is happening now and logs it only when it changes to something', () => {
        const { service, activeSession } = setup();
        liveSession(service);

        service.setStageFocus('The party haggles over passage north');
        service.setStageFocus('The party haggles over passage north');
        expect(activeSession().stage?.focus).toBe('The party haggles over passage north');
        expect(activeSession().structuredNotes.filter(n => n.content.startsWith('Now: '))).toHaveLength(1);

        service.setStageFocus('   ');
        expect(activeSession().stage?.focus).toBeUndefined();
        expect(activeSession().structuredNotes.filter(n => n.content.startsWith('Now: '))).toHaveLength(1);
    });

    it('does nothing when no session is live', () => {
        const { service, campaign, serahId, tavernId } = setup();
        service.setStageLocation(tavernId);
        expect(service.addNpcToStage(serahId)).toBe(false);
        service.setStageFocus('nothing');
        expect(campaign().sessionLogs).toHaveLength(0);
    });
});

describe('bringIntoScene: someone made up at the table goes in one way', () => {
  const made = (activeSession: () => { structuredNotes: SessionLogEntry[] }) =>
    activeSession().structuredNotes.filter(note => note.type === 'npc-created');
  const castOf = (campaign: () => Campaign, sceneId: string) =>
    campaign().adventures.flatMap(adventure => adventure.scenes).find(one => one.id === sceneId)!.npcIds;

  it('joins the scene on now, in any adventure, and the Stage, in one step said once', () => {
    const { service, campaign, activeSession, gundrenId, sceneIdsB } = setup();
    liveSession(service, { plannedSceneIds: sceneIdsB });
    let steps = 0;
    const stop = service.subscribe(() => { steps += 1; });
    service.bringIntoScene(gundrenId);
    stop();
    expect(steps).toBe(1);
    expect(castOf(campaign, sceneIdsB[0])).toContain(gundrenId);
    expect(activeSession().stage?.npcIds).toEqual([gundrenId]);
    expect(activeSession().plannedNpcIds).toBeUndefined();
    expect(made(activeSession)).toMatchObject([{ content: 'NPC created: Gundren Mott', taggedEntityIds: [gundrenId] }]);
    expect(activeSession().structuredNotes.filter(note => note.content === 'Gundren Mott enters the scene')).toHaveLength(1);
  });

  it('counts them in tonight, and in a later session planned with the same scene', () => {
    const { service, campaign, activeSession, serahId, gundrenId, sceneIdsA } = setup();
    const planned = { plannedSceneIds: [sceneIdsA[0]], plannedNpcIds: [gundrenId], plannedLocationIds: [] };
    liveSession(service, planned);
    const nextId = service.createSessionLog({ ...activeSession(), ...planned, title: 'Session 2', status: 'planned', structuredNotes: [] });
    service.bringIntoScene(serahId);
    expect(activeSession().plannedNpcIds).toEqual([gundrenId, serahId]);
    // As when the GM edits the scene's cast.
    const next = campaign().sessionLogs.find(log => log.id === nextId)!;
    expect(next.plannedNpcIds).toEqual([gundrenId, serahId]);
  });

  it('with no scene on, writes the line and puts them on the Stage', () => {
    const { service, campaign, activeSession, serahId } = setup();
    liveSession(service);
    const adventures = campaign().adventures;
    service.bringIntoScene(serahId);
    expect(activeSession().stage?.npcIds).toEqual([serahId]);
    expect(made(activeSession)).toHaveLength(1);
    expect(campaign().adventures).toEqual(adventures);
  });

  it('does nothing for an unknown person or with no session on', () => {
    const { service, campaign, activeSession, serahId } = setup();
    service.bringIntoScene(serahId);
    expect(campaign().sessionLogs).toHaveLength(0);
    liveSession(service);
    service.bringIntoScene('ghost');
    expect(activeSession().stage?.npcIds ?? []).toEqual([]);
    expect(made(activeSession)).toEqual([]);
  });

  it('taken off the Stage in another scene or in none, someone made up tonight leaves the one they were made in', () => {
    const { service, campaign, activeSession, serahId, gundrenId, sceneIdsA } = setup();
    liveSession(service, { plannedSceneIds: sceneIdsA });
    service.bringIntoScene(serahId);
    service.enterScene(sceneIdsA[1]);
    service.addNpcToStage(serahId);
    service.removeNpcFromStage(serahId);
    expect(castOf(campaign, sceneIdsA[0])).toEqual([gundrenId]);
    service.leaveScene({ complete: false });
    service.bringIntoScene(serahId);
    service.removeNpcFromStage(serahId);
    expect(activeSession().stage?.npcIds).toEqual([]);
    expect(campaign().adventures.flatMap(adventure => adventure.scenes).filter(one => one.npcIds.includes(serahId))).toHaveLength(1);
  });

  it.each([[true, 'a list of people'], [false, 'no list']])('takes them off next week too, and keeps a scene the GM wrote them into (%s: %s)', listed => {
    const { service, campaign, activeSession, serahId, gundrenId, advA, sceneIdsA } = setup();
    const planned = { plannedSceneIds: sceneIdsA, ...(listed && { plannedNpcIds: [gundrenId], plannedLocationIds: [] }) };
    const sessionId = liveSession(service, planned);
    const nextId = service.createSessionLog({
      ...activeSession(), plannedSceneIds: [sceneIdsA[0]], plannedNpcIds: [gundrenId], title: 'Session 2', status: 'planned', structuredNotes: [],
    });
    const lastId = service.createSessionLog({
      ...activeSession(), ...planned, plannedNpcIds: [gundrenId], title: 'Session 3', status: 'planned', structuredNotes: [],
    });
    service.bringIntoScene(serahId);
    service.updateScene(advA, sceneIdsA[1], { npcIds: [serahId] });
    service.leaveScene({ complete: false });
    service.removeNpcFromStage(serahId);
    const log = (id: string) => campaign().sessionLogs.find(one => one.id === id)!;
    expect(castOf(campaign, sceneIdsA[0])).toEqual([gundrenId]);
    expect(castOf(campaign, sceneIdsA[1])).toEqual([serahId]);
    expect(log(nextId).plannedNpcIds).toEqual([gundrenId]);
    expect(expectedTonight(campaign(), log(nextId)).npcIds).toEqual([]);
    // The other scene still has her, tonight and in the session that plans it.
    expect(log(lastId).plannedNpcIds).toEqual([gundrenId, serahId]);
    expect(log(sessionId).plannedNpcIds).toEqual(listed ? [gundrenId, serahId] : undefined);
  });

  it('knows the scene after the GM renames it', () => {
    const { service, campaign, gundrenId, advA, sceneIdsA } = setup();
    liveSession(service, { plannedSceneIds: sceneIdsA });
    const oonaId = service.createNpc({ ...createDefaultNpc(), name: 'Oona Fell' });
    service.bringIntoScene(oonaId);
    service.updateScene(advA, sceneIdsA[0], { title: 'A quieter night' });
    service.leaveScene({ complete: false });
    service.removeNpcFromStage(oonaId);
    expect(castOf(campaign, sceneIdsA[0])).toEqual([gundrenId]);
  });

  it('taken off the Stage, someone made up tonight leaves the scene, and its written cast stays', () => {
    const { service, campaign, activeSession, serahId, gundrenId, sceneIdsA } = setup();
    liveSession(service, { plannedSceneIds: sceneIdsA });
    service.bringIntoScene(serahId);
    service.addNpcToStage(gundrenId);
    service.removeNpcFromStage(serahId);
    service.removeNpcFromStage(gundrenId);
    expect(activeSession().stage?.npcIds).toEqual([]);
    expect(castOf(campaign, sceneIdsA[0])).toEqual([gundrenId]);
  });
});

describe('The Stage’s entries name what they are about: whom and where the party was shown', () => {
    it('"enters" and "leaves" carry the NPC’s id, "Moved to" the Location’s; a typed place and the other entries carry none', () => {
        const { service, activeSession, tavernId, serahId } = setup();
        liveSession(service);
        service.setStageLocation(tavernId);
        service.addNpcToStage(serahId);
        service.removeNpcFromStage(serahId);
        service.setStageLocation(null, 'a nameless roadside shrine');
        service.setStageFocus('Haggling over passage north');

        const tagsByContent = Object.fromEntries(activeSession().structuredNotes.map(n => [n.content, n.taggedEntityIds]));
        expect(tagsByContent).toEqual({
            'Session started: "Session 1"': [],
            'Moved to: The Gull and Gallows': [tavernId],
            'Serah Vane enters the scene': [serahId],
            'Serah Vane leaves the scene': [serahId],
            'Moved to: a nameless roadside shrine': [],
            'Now: Haggling over passage north': [],
        });
    });

    it('a save from before they carried ids loads, reads and saves back as it was', async () => {
        // A live session as an older save holds it: the Stage at the tavern with Gundren,
        // and entries that name nobody, Serah's coming and going among them; one hand-edited, with
        // no list at all.
        const { service: seed, campaign, tavernId, serahId, gundrenId } = setup();
        liveSession(seed);
        seed.setStageLocation(tavernId);
        seed.addNpcToStage(gundrenId);
        const saved = structuredClone(campaign());
        const savedLog = saved.sessionLogs.find(l => l.id === saved.activeSessionId)!;
        savedLog.structuredNotes = [
            ...savedLog.structuredNotes.map(n => ({ ...n, taggedEntityIds: [] })),
            { id: 'old-enters', timestamp: '2026-01-04T19:00:00.000Z', content: 'Serah Vane enters the scene', taggedEntityIds: [], type: 'scene-transition', isImportant: false },
            { id: 'old-leaves', timestamp: '2026-01-04T19:05:00.000Z', content: 'Serah Vane leaves the scene', taggedEntityIds: [], type: 'scene-transition', isImportant: false },
            { id: 'old-bare', timestamp: '2026-01-04T19:10:00.000Z', content: 'Moved to: The Drowned Chapel', type: 'scene-transition', isImportant: false } as unknown as SessionLogEntry,
        ];
        const before = structuredClone(savedLog.structuredNotes);
        localStorage.setItem('realmweaver-campaigns', JSON.stringify([saved]));
        localStorage.setItem('realmweaver-active-campaign-id', saved.id);

        const service = createCampaignStore({ persist: true });
        try {
            await new Promise(resolve => setTimeout(resolve, 0)); // the load lands
            const loaded = () => service.getState().campaigns[0];
            const loadedNotes = () => loaded().sessionLogs.find(l => l.id === saved.activeSessionId)!.structuredNotes;
            expect(loadedNotes()).toEqual(before);
            // The next Stage write names its NPC; the old entries go back to the save as they were.
            expect(service.addNpcToStage(serahId)).toBe(true);
            service.flushPendingSave();
            const resaved = (JSON.parse(localStorage.getItem('realmweaver-campaigns')!) as Campaign[])[0];
            const resavedNotes = resaved.sessionLogs.find(l => l.id === saved.activeSessionId)!.structuredNotes;
            expect(resavedNotes.slice(0, before.length)).toEqual(before);
            expect(resavedNotes.slice(before.length)).toMatchObject([{ content: 'Serah Vane enters the scene', taggedEntityIds: [serahId] }]);
        } finally {
            service.destroy();
            localStorage.clear();
        }
    });
});

describe('Deleting a line of tonight can be taken back', () => {
  const written = (service: ReturnType<CreateCampaignStoreFn>) => {
    for (const line of ['One', 'Two', 'Three', 'Four']) { service.addSessionRunnerNote(line); service.addBeat(line); }
  };
  const LISTS = {
    note: {
      rows: (log: SessionLog) => log.structuredNotes.filter(({ type }) => type === 'manual').map(({ id, content }) => ({ id, words: content })),
      remove: (service: ReturnType<CreateCampaignStoreFn>, id: string) => service.deleteSessionNote(id),
      add: (service: ReturnType<CreateCampaignStoreFn>, words: string) => service.addSessionRunnerNote(words),
    },
    beat: {
      rows: (log: SessionLog) => (log.beats ?? []).map(({ id, title }) => ({ id, words: title })),
      remove: (service: ReturnType<CreateCampaignStoreFn>, id: string) => service.deleteBeat(id),
      add: (service: ReturnType<CreateCampaignStoreFn>, words: string) => { service.addBeat(words); },
    },
  };

  describe.each(Object.entries(LISTS))('a %s', (_kind, { rows, remove, add }) => {
    it('goes back in its place, whatever was written or taken away since, and once', () => {
      const { service, activeSession } = setup();
      liveSession(service);
      written(service);
      const words = () => rows(activeSession()).map(row => row.words);
      const idOf = (line: string) => rows(activeSession()).find(row => row.words === line)!.id;
      const before = activeSession();
      const undoThree = remove(service, idOf('Three'))!;
      const undoTwo = remove(service, idOf('Two'))!;
      add(service, 'Five');
      expect(words()).toEqual(['One', 'Four', 'Five']);
      undoThree();
      undoThree();
      expect(words()).toEqual(['One', 'Three', 'Four', 'Five']);
      undoTwo();
      expect(words()).toEqual(['One', 'Two', 'Three', 'Four', 'Five']);
      expect(rows(activeSession()).slice(0, 4)).toEqual(rows(before));
    });

    it('goes back to its own session and campaign, though another is open', () => {
      const { service } = setup();
      const sessionId = liveSession(service);
      written(service);
      const home = service.getActiveCampaign()!.id;
      const log = () => service.getState().campaigns.find(one => one.id === home)!.sessionLogs.find(one => one.id === sessionId)!;
      const before = rows(log());
      const undo = remove(service, before[1].id)!;
      service.endSession();
      service.prepareNewCampaign();
      service.createCampaign('Another shore', 'Dunes.', 'custom');
      liveSession(service);
      undo();
      expect(rows(log())).toEqual(before);
      expect(rows(service.getActiveCampaign()!.sessionLogs[0])).toEqual([]);
    });
  });

  it('gives nothing to take back for a line that is not there', () => {
    const { service } = setup();
    expect(service.deleteSessionNote('gone')).toBeUndefined();
    liveSession(service);
    expect(service.deleteBeat('gone')).toBeUndefined();
  });
});

describe('The scene menu — enter, leave, pull from the shelf, put back', () => {
    it('entering a scene leaves the previous one started, not finished, and clears the Stage', () => {
        const { service, campaign, activeSession, sceneIdsA, serahId } = setup();
        liveSession(service, { plannedSceneIds: sceneIdsA });
        // goLive opened the first scene.
        expect(campaign().activeSceneId).toBe(sceneIdsA[0]);
        service.addNpcToStage(serahId);

        service.enterScene(sceneIdsA[1]);
        const scenes = campaign().adventures[0].scenes;
        expect(scenes[0].status).toBe('in-progress');
        expect(scenes[1].status).toBe('in-progress');
        expect(campaign().activeSceneId).toBe(sceneIdsA[1]);
        expect(activeSession().stage).toEqual({ npcIds: [] });
        expect(activeSession().structuredNotes.some(n => n.content === 'Scene: "The Chapel Bell"')).toBe(true);
    });

    it('re-entering a completed scene reopens it', () => {
        const { service, campaign, sceneIdsA } = setup();
        liveSession(service, { plannedSceneIds: sceneIdsA });
        service.leaveScene({ complete: true });
        expect(campaign().adventures[0].scenes[0].status).toBe('completed');
        service.enterScene(sceneIdsA[0]);
        expect(campaign().adventures[0].scenes[0].status).toBe('in-progress');
    });

    it('"Done" completes the scene and seeds the Stage with its place and cast plus whoever was already there', () => {
        const { service, campaign, activeSession, sceneIdsA, tavernId, gundrenId, serahId } = setup();
        liveSession(service, { plannedSceneIds: sceneIdsA });
        service.addNpcToStage(serahId);

        service.leaveScene({ complete: true });
        expect(campaign().activeSceneId).toBeUndefined();
        expect(campaign().adventures[0].scenes[0].status).toBe('completed');
        const stage = activeSession().stage!;
        expect(stage.locationId).toBe(tavernId);
        expect(new Set(stage.npcIds)).toEqual(new Set([gundrenId, serahId]));
        expect(activeSession().structuredNotes.some(n => n.content === 'Scene completed: "Arrival at the Gull"')).toBe(true);
    });

    it('"Set Aside" steps out without finishing and still seeds the Stage', () => {
        const { service, campaign, activeSession, sceneIdsA, tavernId } = setup();
        liveSession(service, { plannedSceneIds: sceneIdsA });

        service.leaveScene({ complete: false });
        expect(campaign().activeSceneId).toBeUndefined();
        expect(campaign().adventures[0].scenes[0].status).toBe('in-progress');
        expect(activeSession().stage?.locationId).toBe(tavernId);
        expect(activeSession().structuredNotes.some(n => n.content === 'Set aside: "Arrival at the Gull"')).toBe(true);
    });

  it('honours a removal made in prep when seeding the Stage (finding #26), and puts nobody else in the room', () => {
        const { service, activeSession, sceneIdsA, serahId } = setup();
    // Prep took Gundren and the tavern out of tonight; Serah is planned but in no scene.
        liveSession(service, { plannedSceneIds: sceneIdsA, plannedNpcIds: [serahId], plannedLocationIds: [] });
        service.leaveScene({ complete: true });
        const stage = activeSession().stage!;
    expect(stage.npcIds).toEqual([]);
        expect(stage.locationId).toBeUndefined();
    });

  it('leaving a scene in a prepared session keeps that scene\'s people on stage, not the whole night\'s', () => {
    const { service, activeSession, sceneIdsA, tavernId, chapelId, gundrenId, serahId } = setup();
    liveSession(service, {
      plannedSceneIds: sceneIdsA, plannedNpcIds: [gundrenId, serahId], plannedLocationIds: [tavernId, chapelId],
    });
    service.leaveScene({ complete: true });
    expect(activeSession().stage).toEqual({ locationId: tavernId, npcIds: [gundrenId] });
  });

  it('a scene pulled from the shelf into a prepared session brings its own people', () => {
    const { service, activeSession, sceneIdsA, sceneIdsB, tavernId, gundrenId, serahId } = setup();
    liveSession(service, {
      plannedSceneIds: [sceneIdsA[0]], plannedNpcIds: [gundrenId], plannedLocationIds: [tavernId],
    });
    service.addPlannedScene(sceneIdsB[0]);
    service.enterScene(sceneIdsB[0]);
    service.leaveScene({ complete: false });
    expect(activeSession().stage).toEqual({ npcIds: [serahId] });
  });

  it('a scene shelved by mistake and pulled back leaves out whom the GM took out in prep', () => {
    const { service, activeSession, sceneIdsA, sceneIdsB, tavernId, gundrenId } = setup();
    liveSession(service, {
      plannedSceneIds: [sceneIdsA[0], sceneIdsB[0]], plannedNpcIds: [gundrenId], plannedLocationIds: [tavernId],
    });
    service.removePlannedScene(sceneIdsB[0]);
    service.addPlannedScene(sceneIdsB[0]);
    expect(activeSession().plannedNpcIds).toEqual([gundrenId]);
    expect(activeSession().plannedSceneIds).toEqual([sceneIdsA[0], sceneIdsB[0]]);
  });

    it('pulls a scene from another adventure into tonight and advances into it', () => {
        const { service, campaign, activeSession, sceneIdsA, sceneIdsB, advB } = setup();
        liveSession(service, { plannedSceneIds: [sceneIdsA[0]] });

        expect(service.addPlannedScene(sceneIdsB[0])).toBe(true);
        expect(service.addPlannedScene(sceneIdsB[0])).toBe(false);
        expect(service.addPlannedScene('no-such-scene')).toBe(false);
        expect(activeSession().plannedSceneIds).toEqual([sceneIdsA[0], sceneIdsB[0]]);

        service.advanceScene();
        expect(campaign().activeSceneId).toBe(sceneIdsB[0]);
        const foreign = campaign().adventures.find(a => a.id === advB)!.scenes[0];
        expect(foreign.status).toBe('in-progress');
        expect(campaign().adventures[0].scenes[0].status).toBe('completed');
        expect(activeSession().structuredNotes.some(n => n.content === 'Scene transition: moved to "Ambush on the Causeway"')).toBe(true);
    });

    it('advancing past the last scene seeds the Stage instead of leaving the table nowhere', () => {
        const { service, campaign, activeSession, sceneIdsA, tavernId, gundrenId } = setup();
        liveSession(service, { plannedSceneIds: [sceneIdsA[0]] });
        service.advanceScene();
        expect(campaign().activeSceneId).toBeUndefined();
        expect(activeSession().stage?.locationId).toBe(tavernId);
        expect(activeSession().stage?.npcIds).toEqual([gundrenId]);
    });

    it('goLive opens the first planned scene even when it lives in another adventure', () => {
        const { service, campaign, sceneIdsB, advB } = setup();
        const id = service.createSessionLog({
            title: 'Freeform with a borrowed scene', status: 'planned', sessionDate: '2026-02-01',
            plannedSceneIds: [sceneIdsB[0]], prepNotes: '', runningNotes: '', structuredNotes: [], relatedPlotIds: [],
            encounterLog: [], recap: '', notableEvents: '', looseEnds: '',
        });
        service.goLive(id);
        expect(campaign().activeSceneId).toBe(sceneIdsB[0]);
        expect(campaign().adventures.find(a => a.id === advB)!.scenes[0].status).toBe('in-progress');
    });

    it('puts a scene back on the shelf: dropped from tonight, reopened as planned, no longer active', () => {
        const { service, campaign, activeSession, sceneIdsA } = setup();
        liveSession(service, { plannedSceneIds: sceneIdsA });
        expect(campaign().adventures[0].scenes[0].status).toBe('in-progress');

        service.removePlannedScene(sceneIdsA[0]);
        expect(activeSession().plannedSceneIds).toEqual([sceneIdsA[1]]);
        expect(campaign().adventures[0].scenes[0].status).toBe('planned');
        expect(campaign().activeSceneId).toBeUndefined();
        // The scene itself is untouched — unused prep is inventory, not a failure.
        expect(campaign().adventures[0].scenes).toHaveLength(2);
    });
});

describe('Where the party has been, over a night of prepared scenes', () => {
  const pinAt = (id: string) => ({ id: `pin-${id}`, label: '', x: 10, y: 10, playersMaySee: false, target: { type: 'location' as const, id } });

  function night() {
    const made = setup();
    const { service, campaign, tavernId, chapelId } = made;
    const [ferryId, millId] = ['The Rope Ferry', 'The Tide Mill'].map(name =>
      service.createLocation({ name, description: '', secrets: '', subLocationIds: [], history: [] }));
    const later = service.createFullAdventure({
      title: 'Up the River', hook: '', theme: '', level: 3,
      scenes: [scene('The Crossing', { locationId: ferryId }), scene('The Wheel Stops', { locationId: millId }), scene('A Voice in the Fog')],
    });
    const more = campaign().adventures.find(a => a.id === later)!.scenes.map(s => s.id);
    const picture = { id: 'coast', kind: 'region-map', url: '/coast.webp', pins: [tavernId, chapelId, ferryId, millId].map(pinAt) } as PlacePicture;
    const nameOf = ({ id }: { id: string }) => campaign().locations.find(place => place.id === id)?.name;
    /** The places the map's layer joins, in order, and those whose own page says "Visited in". */
    const been = () => ({
      map: layeredMap(picture, campaign(), nameOf).path.map(({ name }) => name),
      pages: campaign().locations.filter(place => sessionsNaming(campaign(), place.id, 'location')
        .some(({ relationshipLabel }) => relationshipLabel === 'Visited in')).map(({ name }) => name).sort(),
    });
    return { ...made, more, been, ferryId, millId };
  }

  it('counts the place of each scene that went live, the first one too, and none that was only prepared', () => {
    const { service, activeSession, sceneIdsA, more, been } = night();
    liveSession(service, { plannedSceneIds: [...sceneIdsA, ...more] });
    expect(been()).toEqual({ map: ['The Gull and Gallows'], pages: ['The Gull and Gallows'] });

    service.advanceScene();
    service.leaveScene({ complete: true });
    service.enterScene(more[0]);
    service.updateSessionNoteContent(activeSession().structuredNotes.at(-1)!.id, 'They took the ferry.');
    service.enterScene(more[2]); // it is set nowhere
    service.endSession();
    const places = ['The Gull and Gallows', 'The Drowned Chapel', 'The Rope Ferry'];
    expect(been()).toEqual({ map: places, pages: [...places].sort() });
  });

  it('leaves out a scene\'s place that the GM took off tonight\'s list', () => {
    const { service, sceneIdsA, chapelId, been } = night();
    liveSession(service, { plannedSceneIds: sceneIdsA, plannedLocationIds: [chapelId] });
    expect(been().pages).toEqual([]);
    service.advanceScene();
    expect(been()).toEqual({ map: ['The Drowned Chapel'], pages: ['The Drowned Chapel'] });
  });

  it('is no moment of a character who has the place\'s id', () => {
    const { service, campaign, activeSession, sceneIdsA, tavernId } = night();
    liveSession(service, { plannedSceneIds: sceneIdsA });
    const kael = { id: tavernId, characterSocial: { characterName: 'Kael' } } as Campaign['playerCharacters'][number];
    expect(countPcSpotlightInSession({ ...campaign(), playerCharacters: [kael] }, activeSession()).get(tavernId)).toBe(0);
  });
});

describe('Integrity — the Stage joins the purge and remap contracts', () => {
    it('deleting an NPC takes them off the Stage; deleting the location clears the place', () => {
        const { service, activeSession, tavernId, serahId } = setup();
        liveSession(service);
        service.setStageLocation(tavernId);
        service.addNpcToStage(serahId);

        service.deleteNpc(serahId);
        expect(activeSession().stage?.npcIds).toEqual([]);
        service.deleteLocation(tavernId);
        expect(activeSession().stage?.locationId).toBeUndefined();
    });

    it('duplicating a campaign remaps the Stage onto the copy\'s own entities', () => {
        const { service, campaign, tavernId, serahId } = setup();
        liveSession(service);
        service.setStageLocation(tavernId);
        service.addNpcToStage(serahId);
        service.setStageFocus('Haggling');

        const source = campaign();
        const copyId = service.duplicateCampaign(source.id);
        const copy = service.getState().campaigns.find(c => c.id === copyId)!;
        const copiedLog = copy.sessionLogs[0];
        expect(copiedLog.stage).toBeDefined();
        expect(copiedLog.stage!.focus).toBe('Haggling');
        expect(copiedLog.stage!.locationId).not.toBe(tavernId);
        expect(copy.locations.some(l => l.id === copiedLog.stage!.locationId)).toBe(true);
        expect(copiedLog.stage!.npcIds).toHaveLength(1);
        expect(copiedLog.stage!.npcIds[0]).not.toBe(serahId);
        expect(copy.npcs.some(n => n.id === copiedLog.stage!.npcIds[0])).toBe(true);
    });
});

describe('The on-ramp — createFreeformSession and an idempotent goLive', () => {
    it('mints a planned freeform session with an empty Stage and does not go live by itself', () => {
        const { service, campaign } = setup();
        const id = service.createFreeformSession();
        expect(id).toBeTruthy();
        const log = campaign().sessionLogs.find(s => s.id === id)!;
        expect(log.status).toBe('planned');
        expect(log.title).toBe('Session 1');
        expect(log.adventureId).toBeUndefined();
        expect(log.plannedSceneIds).toEqual([]);
        expect(log.stage).toEqual({ npcIds: [] });
        expect(campaign().activeSessionId).toBeUndefined();

        service.goLive(id!);
        expect(campaign().activeSessionId).toBe(id);
        expect(campaign().activeSceneId).toBeUndefined();
    });

    it('numbers the next freeform session after the sessions that exist and accepts a title', () => {
        const { service, campaign } = setup();
        service.createFreeformSession();
        const second = service.createFreeformSession('  The Night Market  ');
        expect(campaign().sessionLogs.find(s => s.id === second)!.title).toBe('The Night Market');
        const third = service.createFreeformSession();
        expect(campaign().sessionLogs.find(s => s.id === third)!.title).toBe('Session 3');
    });

    it('returns null with no active campaign', () => {
        const service = createCampaignStore({ persist: false });
        service.init();
        expect(service.createFreeformSession()).toBeNull();
    });

    it('a second goLive for the session already live logs nothing new', () => {
        const { service, activeSession } = setup();
        const id = liveSession(service);
        const before = activeSession().structuredNotes.length;
        service.goLive(id);
        expect(activeSession().structuredNotes.length).toBe(before);
        expect(activeSession().structuredNotes.filter(n => n.content.startsWith('Session started')).length).toBe(1);
    });
});

describe('Plot clocks — tickPlotClock', () => {
    it('ticks by one, clamps at the top, and logs a world-moved entry naming the count', () => {
        const { service, campaign, activeSession } = setup();
        const plotId = service.createPlot({
            title: 'The Tide Cult', description: '', status: 'active', relatedEntityIds: [],
            clock: { segments: 4, filled: 2 }, ifIgnored: 'The chapel floods for good.',
        });
        liveSession(service);

        service.tickPlotClock(plotId);
        expect(campaign().plots.find(p => p.id === plotId)!.clock).toEqual({ segments: 4, filled: 3 });
        service.tickPlotClock(plotId);
        service.tickPlotClock(plotId);
        expect(campaign().plots.find(p => p.id === plotId)!.clock).toEqual({ segments: 4, filled: 4 });

        const moves = activeSession().structuredNotes.filter(n => n.type === 'world-moved');
        expect(moves.map(n => n.content)).toEqual([
            'Clock: "The Tide Cult" 3/4',
            'Clock: "The Tide Cult" 4/4 — the clock has run out',
        ]);
    });

    it('ticks backwards with a negative delta, floors at zero, and ignores plots without a clock', () => {
        const { service, campaign } = setup();
        const clocked = service.createPlot({ title: 'A', description: '', status: 'active', relatedEntityIds: [], clock: { segments: 6, filled: 1 } });
        const bare = service.createPlot({ title: 'B', description: '', status: 'active', relatedEntityIds: [] });
        service.tickPlotClock(clocked, -1);
        service.tickPlotClock(clocked, -1);
        expect(campaign().plots.find(p => p.id === clocked)!.clock).toEqual({ segments: 6, filled: 0 });
        service.tickPlotClock(bare);
        expect(campaign().plots.find(p => p.id === bare)!.clock).toBeUndefined();
    });

    it('works with no live session (no log entry, clock still moves)', () => {
        const { service, campaign } = setup();
        const plotId = service.createPlot({ title: 'A', description: '', status: 'active', relatedEntityIds: [], clock: { segments: 4, filled: 0 } });
        service.tickPlotClock(plotId);
        expect(campaign().plots.find(p => p.id === plotId)!.clock).toEqual({ segments: 4, filled: 1 });
    });
});

describe('goLive — a scene-less session never inherits another session\'s scene', () => {
    it('clears activeSceneId when the newly live session has no planned scenes', () => {
        const { service, campaign, sceneIdsA } = setup();
        const scenic = service.createSessionLog({
            title: 'Scenic', status: 'planned', sessionDate: '2026-02-01', plannedSceneIds: [sceneIdsA[0]], prepNotes: '',
            runningNotes: '', structuredNotes: [], relatedPlotIds: [], encounterLog: [], recap: '', notableEvents: '', looseEnds: '',
        });
        service.goLive(scenic);
        expect(campaign().activeSceneId).toBe(sceneIdsA[0]);

        // A different, scene-less session goes live straight from its editor
        // (that Go Live button is not gated on another session being live).
        // Without the clear, this session's runner would adopt the scenic
        // session's first scene — cast, location, Done / Set Aside and all.
        const freeform = service.createSessionLog({
            title: 'Improv night', status: 'planned', sessionDate: '2026-02-08', plannedSceneIds: [], prepNotes: '',
            runningNotes: '', structuredNotes: [], relatedPlotIds: [], encounterLog: [], recap: '', notableEvents: '', looseEnds: '',
        });
        service.goLive(freeform);
        expect(campaign().activeSessionId).toBe(freeform);
        expect(campaign().activeSceneId).toBeUndefined();
    });
});

describe('importTemplateData — playerFlags is validated like a location\'s aspects', () => {
    it('keeps a string array (blanks and non-strings dropped), drops a bare string, omits an empty result', () => {
        const { service, campaign } = setup();
        service.importTemplateData({
            playerCharacters: [
                { id: 'pc-a', playerName: 'Dana', characterSocial: { characterName: 'Torvald' }, playerFlags: ['tactical combat', '  ', 7] },
                { id: 'pc-b', playerName: 'Lee', characterSocial: { characterName: 'Mira' }, playerFlags: 'wants more combat' },
                { id: 'pc-c', playerName: 'Kim', characterSocial: { characterName: 'Ash' } },
            ],
        });
        const byName = (n: string) => campaign().playerCharacters.find(p => p.characterSocial?.characterName === n)!;
        expect(byName('Torvald').playerFlags).toEqual(['tactical combat']);
        expect(byName('Mira')).not.toHaveProperty('playerFlags');
        expect(byName('Ash')).not.toHaveProperty('playerFlags');
    });
});
