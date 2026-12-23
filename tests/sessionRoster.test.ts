/**
 * SPEC: utils/sessionRoster.ts, who and where a prepared session puts in each scene.
 *
 * 1. A scene shows its own people and place, never the whole night's.
 * 2. Someone taken out of tonight in prep stays out of the scenes on tonight's list.
 * 3. A scene that is not on tonight's list keeps its own people and place.
 * 4. Anyone planned who is in no planned scene is expected tonight. Anyone the scene on stage was
 *    written with and does not show is told apart from them. Nobody is hidden without a word.
 * 5. Tonight's list follows its scenes: who a change brings in joins, and who no scene has any more leaves,
 *    while the GM's own additions and removals stay.
 * 6. A session prepared before the lists existed shows each scene as written.
 * 7. Who is here now is the scene's own people as it shows them tonight, then whoever the GM added, once each.
 *    Someone made up in the scene tonight whom the party has not met is not here, and is told apart like anyone left out.
 */
import { describe, it, expect } from 'vitest';
import type { Campaign, Scene, SessionLog } from '../types/index';
import {
  expectedTonight, leftOutOfScene, notShownInScene, peopleHere, planSceneChange, rosterWithoutScene, rosterWithScene, sceneRoster,
} from '../utils/sessionRoster';

const scene = (id: string, npcIds: string[], locationId?: string): Scene =>
  ({ id, title: id, type: 'social', status: 'planned', npcIds, locationId } as unknown as Scene);

const quay = scene('quay', ['bram', 'odile'], 'harbour');
const vault = scene('vault', ['corvin'], 'cellar');
const shelf = scene('shelf', ['wren'], 'mill');
const campaign = { adventures: [{ id: 'adv', title: 'The Salt Debt', scenes: [quay, vault, shelf] }] } as unknown as Campaign;

const night = (over: Partial<SessionLog> = {}): SessionLog =>
  ({ id: 'log', plannedSceneIds: ['quay', 'vault'], ...over } as unknown as SessionLog);

describe('sceneRoster', () => {
  it('gives each planned scene its own people and place, not the whole night', () => {
    const session = night({ plannedNpcIds: ['bram', 'odile', 'corvin'], plannedLocationIds: ['harbour', 'cellar'] });
    expect(sceneRoster(session, quay)).toEqual({ npcIds: ['bram', 'odile'], locationId: 'harbour' });
    expect(sceneRoster(session, vault)).toEqual({ npcIds: ['corvin'], locationId: 'cellar' });
  });

  it('keeps a deliberate removal: someone or somewhere taken out of tonight is not in the scene', () => {
    const session = night({ plannedNpcIds: ['odile', 'corvin'], plannedLocationIds: ['cellar'] });
    expect(sceneRoster(session, quay)).toEqual({ npcIds: ['odile'], locationId: undefined });
  });

  it('reads a live session\'s empty lists as everyone and everywhere taken out', () => {
    expect(sceneRoster(night({ status: 'active', plannedNpcIds: [], plannedLocationIds: [] }), quay)).toEqual({ npcIds: [], locationId: undefined });
  });

  it('leaves a scene that is not on tonight\'s list as it was written', () => {
    const session = night({ plannedNpcIds: ['bram'], plannedLocationIds: ['harbour'] });
    expect(sceneRoster(session, shelf)).toEqual({ npcIds: ['wren'], locationId: 'mill' });
  });

  it('shows each scene as written when the session has no lists', () => {
    expect(sceneRoster(night(), quay)).toEqual({ npcIds: ['bram', 'odile'], locationId: 'harbour' });
  });
});

describe('peopleHere', () => {
  const people = { ...campaign, npcs: ['bram', 'odile', 'wren'].map(id => ({ id, name: id })) } as unknown as Campaign;
  const names = (session: SessionLog, on: Scene | null) => peopleHere(people, session, on).map(npc => npc.name);

  it('is the scene as it is shown tonight, then the Stage, nobody twice and nobody deleted', () => {
    const session = night({ plannedNpcIds: ['odile'], stage: { npcIds: ['wren', 'odile', 'gone'] } });
    expect(names(session, quay)).toEqual(['odile', 'wren']);
    expect(names(session, null)).toEqual(['wren', 'odile']);
    expect(names(night(), null)).toEqual([]);
  });

  describe('someone made up in the scene tonight', () => {
    const line = (tags: string[], stageEvent?: string) =>
      ({ id: `${stageEvent}`, type: stageEvent ? 'scene-transition' : 'npc-created', stageEvent, content: '', tags, taggedEntityIds: ['odile'] });
    const made = (over: Partial<SessionLog> = {}, met = false) =>
      night({ structuredNotes: [line(['quay']), ...(met ? [line([], 'enter')] : [])] as unknown as SessionLog['structuredNotes'], ...over });
    const here = (session: SessionLog, on: Scene) =>
      peopleHere({ ...people, activeSessionId: 'log', activeSceneId: on.id, sessionLogs: [session] }, session, on).map(npc => npc.id);
    const waiting = (session: SessionLog, on: Scene | null) =>
      notShownInScene({ ...people, activeSessionId: 'log', activeSceneId: on?.id, sessionLogs: [session] }, session, on).npcIds;

    it('is not here until they come on stage, and is told apart', () => {
      expect(here(made(), quay)).toEqual(['bram']);
      expect(waiting(made(), quay)).toEqual(['odile']);
      expect(waiting(made({ plannedNpcIds: ['odile'], plannedLocationIds: [] }), quay)).toEqual(['odile', 'bram']);
      expect(waiting(made(), null)).toEqual([]);
    });

    it('is here once they walked on, or while they are on the Stage', () => {
      expect(here(made({}, true), quay)).toEqual(['bram', 'odile']);
      expect(here(made({ stage: { npcIds: ['odile'] } }), quay)).toEqual(['bram', 'odile']);
      expect(waiting(made({}, true), quay)).toEqual([]);
    });

    it('is here in another scene the GM wrote them into', () => {
      const dock = scene('dock', ['odile']);
      const session = made();
      const both = {
        ...people, activeSessionId: 'log', activeSceneId: 'dock', sessionLogs: [session],
        adventures: [{ id: 'adv', title: 'The Salt Debt', scenes: [quay, dock] }],
      } as unknown as Campaign;
      expect(peopleHere(both, session, dock).map(npc => npc.id)).toEqual(['odile']);
    });
  });
});

describe('expectedTonight', () => {
  it('names planned people and places that are in no planned scene', () => {
    const session = night({ plannedNpcIds: ['bram', 'odile', 'corvin', 'sable'], plannedLocationIds: ['harbour', 'cellar', 'chapel'] });
    expect(expectedTonight(campaign, session)).toEqual({ npcIds: ['sable'], locationIds: ['chapel'] });
  });

  it('never names someone prep took out of tonight', () => {
    const session = night({ plannedNpcIds: ['odile', 'corvin', 'sable'], plannedLocationIds: ['cellar', 'chapel'] });
    expect(expectedTonight(campaign, session)).toEqual({ npcIds: ['sable'], locationIds: ['chapel'] });
  });

  it('expects nobody in a session without the lists', () => {
    expect(expectedTonight(campaign, night())).toEqual({ npcIds: [], locationIds: [] });
  });
});

describe('leftOutOfScene', () => {
  it('names the people and place written into the scene on stage that tonight leaves out', () => {
    const session = night({ plannedNpcIds: ['odile', 'corvin', 'sable'], plannedLocationIds: ['cellar', 'chapel'] });
    expect(leftOutOfScene(session, quay)).toEqual({ npcIds: ['bram'], locationIds: ['harbour'] });
  });

  it('names someone written into the scene after prep', () => {
    const session = night({ plannedNpcIds: ['bram', 'odile'], plannedLocationIds: ['harbour'] });
    expect(leftOutOfScene(session, { ...quay, npcIds: ['bram', 'odile', 'late'] })).toEqual({ npcIds: ['late'], locationIds: [] });
  });

  it('leaves nobody out of a scene pulled from the shelf, or when no scene is on stage', () => {
    const session = night({ plannedNpcIds: [], plannedLocationIds: [] });
    expect(leftOutOfScene(session, shelf)).toEqual({ npcIds: [], locationIds: [] });
    expect(leftOutOfScene(session, null)).toEqual({ npcIds: [], locationIds: [] });
  });
});

describe('rosterWithScene', () => {
  it('brings a scene\'s people and place along when it joins tonight', () => {
    const session = night({ plannedNpcIds: ['bram', 'corvin'], plannedLocationIds: ['harbour'] });
    const joined = { ...session, plannedSceneIds: ['quay', 'vault', 'shelf'], ...rosterWithScene(campaign, session, shelf) };
    expect(sceneRoster(joined, shelf)).toEqual({ npcIds: ['wren'], locationId: 'mill' });
    expect(sceneRoster(joined, quay)).toEqual({ npcIds: ['bram'], locationId: 'harbour' });
    expect(session.plannedNpcIds).toEqual(['bram', 'corvin']);
  });

  it('does not bring back someone prep already took out of tonight', () => {
    const session = night({ plannedNpcIds: ['bram', 'corvin'], plannedLocationIds: ['harbour', 'cellar'] });
    const dock = scene('dock', ['odile', 'wren']);
    expect(rosterWithScene(campaign, session, dock).plannedNpcIds).toEqual(['bram', 'corvin', 'wren']);
  });

  it('lists the people of a scene added before scenes brought them, so a later change does not take them out', () => {
    const older = night({ status: 'planned', plannedNpcIds: ['bram', 'odile'], plannedLocationIds: ['harbour'] });
    expect(sceneRoster(older, vault)).toEqual({ npcIds: ['corvin'], locationId: 'cellar' });
    planSceneChange({ ...campaign, sessionLogs: [older] }, 'vault', { npcIds: ['corvin', 'wren'] });
    expect(older.plannedNpcIds).toEqual(['bram', 'odile', 'corvin', 'wren']);
    expect(sceneRoster(older, { ...vault, npcIds: ['corvin', 'wren'] })).toEqual({ npcIds: ['corvin', 'wren'], locationId: 'cellar' });
  });

  it('adds no lists to a session that has none', () => {
    expect(rosterWithScene(campaign, night(), shelf)).toEqual({});
  });
});

describe('when a scene leaves tonight', () => {
  const session = night({ plannedNpcIds: ['bram', 'corvin', 'sable'], plannedLocationIds: ['harbour', 'cellar'] });

  it('takes along who and where only it had, and nobody the GM added or another scene has', () => {
    const shared = { ...campaign, adventures: [{ scenes: [quay, scene('vault', ['corvin', 'bram'], 'cellar')] }] } as unknown as Campaign;
    expect(rosterWithoutScene(shared, session, 'vault')).toEqual({ plannedNpcIds: ['bram', 'sable'], plannedLocationIds: ['harbour'] });
  });

  it('gives a session without the lists none', () => {
    expect(rosterWithoutScene(campaign, night(), 'vault')).toEqual({});
  });
});

describe('planSceneChange', () => {
  const change = (next: Partial<Scene>, status: SessionLog['status'] = 'planned') => {
    const log = night({ status, plannedNpcIds: ['bram', 'corvin', 'sable'], plannedLocationIds: ['harbour', 'cellar'] });
    planSceneChange({ ...campaign, sessionLogs: [log] }, 'quay', next);
    return [log.plannedNpcIds, log.plannedLocationIds];
  };

  it('brings in who and where the scene gains, and never undoes a removal', () => {
    expect(change({ npcIds: ['odile', 'wren'] })).toEqual([['bram', 'corvin', 'sable', 'wren'], ['harbour', 'cellar']]);
    expect(change({ locationId: 'mill' })[1]).toEqual(['harbour', 'cellar', 'mill']);
  });

  it('keeps someone the GM added by hand, tried in a scene and taken out of it again', () => {
    const log = night({ status: 'planned', plannedNpcIds: ['bram', 'sable'] });
    const inScene = (npcIds: string[]): Campaign => ({ adventures: [{ id: 'adv', scenes: [{ ...quay, npcIds }] }], sessionLogs: [log] }) as unknown as Campaign;
    planSceneChange(inScene(['bram']), 'quay', { npcIds: ['bram', 'sable'] });
    planSceneChange(inScene(['bram', 'sable']), 'quay', { npcIds: ['bram'] });
    expect(log.plannedNpcIds).toEqual(['bram', 'sable']);
  });

  it('leaves the lists alone for any other edit, and in a live session', () => {
    const asPlanned = [['bram', 'corvin', 'sable'], ['harbour', 'cellar']];
    expect(change({ title: 'The Long Quay' })).toEqual(asPlanned);
    expect(change({ npcIds: [] }, 'active')).toEqual(asPlanned);
  });
});
