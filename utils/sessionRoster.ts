/**
 * Who and where a prepared session puts in each scene, and who else is expected tonight.
 *
 * Prep saves the people and places for the whole night (`plannedNpcIds`, `plannedLocationIds`).
 * They are a filter over a planned scene's own cast and place, never a replacement for them:
 * someone taken out in prep stays out, and nobody turns up in a scene they are not in. A session
 * saved without the lists shows every scene as written, and so does a scene the lists never took in.
 */
import type { Campaign, NPC, Scene, SessionLog } from '@/types/index';
import { listOf, stageEventKind } from './stageEvents';
import { resolveSceneById } from './storyDerivations';

type SessionPlan = Pick<SessionLog, 'plannedSceneIds' | 'plannedNpcIds' | 'plannedLocationIds'> & Partial<Pick<SessionLog, 'status'>>;
type SceneCast = Pick<Scene, 'id' | 'npcIds' | 'locationId'>;

/** Who and where a scene puts on stage. */
export interface SceneRoster {
  npcIds: string[];
  locationId?: string;
}

/** People and places by id. */
export interface RosterIds {
  npcIds: string[];
  locationIds: string[];
}

const unique = (ids: string[]): string[] => [...new Set(ids)];

/**
 * Whether neither a scene's place nor any of its people is on the session's lists: one added in the session log before
 * 2026-12-23 brought nobody along. A live session's lists are exact, since the GM takes people out of its scenes at the
 * table.
 */
function neverListed(session: SessionPlan, scene: SceneCast): boolean {
  if (session.status === 'active') return false;
  return !(scene.npcIds ?? []).some(id => session.plannedNpcIds?.includes(id))
    && !(scene.locationId && session.plannedLocationIds?.includes(scene.locationId));
}

/** The people and place a scene puts on stage tonight. */
export function sceneRoster(session: SessionPlan, scene: SceneCast): SceneRoster {
  const planned = (session.plannedSceneIds ?? []).includes(scene.id) && !neverListed(session, scene);
  const isExpected = (id: string, tonight: string[] | undefined) => !planned || !tonight || tonight.includes(id);
  return {
    npcIds: (scene.npcIds ?? []).filter(id => isExpected(id, session.plannedNpcIds)),
    locationId: scene.locationId && isExpected(scene.locationId, session.plannedLocationIds) ? scene.locationId : undefined,
  };
}

/** Whether someone added to this scene during play shows up in it, or needs putting on the Stage. */
export function sceneShowsNpc(session: SessionPlan, scene: SceneCast, npcId: string): boolean {
  return sceneRoster(session, { ...scene, npcIds: [npcId] }).npcIds.length > 0;
}

/**
 * Whether someone was made up in this scene tonight and the party has not met them: they never came on stage. The scene
 * has them, and they are not on stage in it until the GM adds them.
 */
const isUnmetIn = (campaign: Campaign, session: SessionLog, scene: SceneCast, npcId: string): boolean =>
  !listOf(session.stage?.npcIds).includes(npcId) && !cameOnStage(session, npcId) && sceneMadeUpIn(campaign, npcId)?.id === scene.id;

/** The people of the scene on whom the GM sees on stage tonight: its roster, less anyone made up in it and not met yet. */
export function sceneCastHere(campaign: Campaign, session: SessionLog, scene: SceneCast): string[] {
  return sceneRoster(session, scene).npcIds.filter(id => !isUnmetIn(campaign, session, scene, id));
}

/** Who is here now: the people the scene on puts on stage tonight, then whoever the GM added to the Stage. */
export function peopleHere(campaign: Campaign, sessionLog: SessionLog, scene: Scene | null): NPC[] {
  const ids = unique([...(scene ? sceneCastHere(campaign, sessionLog, scene) : []), ...listOf(sessionLog.stage?.npcIds)]);
  return ids.flatMap(id => campaign.npcs.find(npc => npc.id === id) ?? []);
}

/** Everyone and everywhere tonight's scenes name, before prep's removals. */
function idsInPlannedScenes(campaign: Campaign, session: SessionPlan): Set<string> {
  const scenes = (session.plannedSceneIds ?? []).map(id => resolveSceneById(campaign, id)?.scene);
  return new Set(scenes.flatMap(scene => [...(scene?.npcIds ?? []), ...(scene?.locationId ? [scene.locationId] : [])]));
}

/**
 * The people and place the scene on stage was written with that it does not show tonight. Prep took
 * them out, or they were written into the scene since: the saved lists do not say which.
 */
export function leftOutOfScene(session: SessionPlan, sceneOnStage: SceneCast | null): RosterIds {
  if (!sceneOnStage) return { npcIds: [], locationIds: [] };
  const shown = sceneRoster(session, sceneOnStage);
  return {
    npcIds: unique((sceneOnStage.npcIds ?? []).filter(id => !shown.npcIds.includes(id))),
    locationIds: sceneOnStage.locationId && !shown.locationId ? [sceneOnStage.locationId] : [],
  };
}

/** Who and where of the scene on stage it does not show: anyone made up in it and not met yet, then whoever is left out tonight. */
export function notShownInScene(campaign: Campaign, session: SessionLog, sceneOnStage: SceneCast | null): RosterIds {
  const { npcIds, locationIds } = leftOutOfScene(session, sceneOnStage);
  const unmet = (sceneOnStage?.npcIds ?? []).filter(id => sceneOnStage && isUnmetIn(campaign, session, sceneOnStage, id));
  return { npcIds: unique([...unmet, ...npcIds]), locationIds };
}

/** Who and where is planned for tonight but is in none of tonight's scenes. */
export function expectedTonight(campaign: Campaign, session: SessionPlan): RosterIds {
  const inScenes = idsInPlannedScenes(campaign, session);
  const unplaced = (ids: string[] | undefined) => unique((ids ?? []).filter(id => !inScenes.has(id)));
  return { npcIds: unplaced(session.plannedNpcIds), locationIds: unplaced(session.plannedLocationIds) };
}

/** The scenes on tonight's list, as they are written. */
const plannedScenes = (campaign: Campaign, session: SessionPlan): SceneCast[] =>
  (session.plannedSceneIds ?? []).flatMap(id => resolveSceneById(campaign, id)?.scene ?? []);

/**
 * The planned lists once tonight's scenes went from `before` to `after`: who and where the change brought in
 * joins, and who and where no scene has any more leaves. Someone still in a scene keeps the GM's own choice, on
 * the list or off it. A scene the lists never took in counts as brought in. Empty when the session has no lists.
 */
export function rosterAfter(
  session: SessionPlan, before: readonly SceneCast[], after: readonly SceneCast[],
): Partial<Pick<SessionLog, 'plannedNpcIds' | 'plannedLocationIds'>> {
  const listed = before.filter(scene => !neverListed(session, scene));
  const moved = (ids: string[], own: (scene: SceneCast) => string[]) => {
    const [was, is] = [new Set(listed.flatMap(own)), new Set(after.flatMap(own))];
    return unique([...ids.filter(id => is.has(id) || !was.has(id)), ...[...is].filter(id => !was.has(id))]);
  };
  return {
    ...(session.plannedNpcIds && { plannedNpcIds: moved(session.plannedNpcIds, scene => scene.npcIds ?? []) }),
    ...(session.plannedLocationIds && {
      plannedLocationIds: moved(session.plannedLocationIds, scene => (scene.locationId ? [scene.locationId] : [])),
    }),
  };
}

/** The planned lists once `scene` joins tonight, with its people and place. */
export function rosterWithScene(campaign: Campaign, session: SessionPlan, scene: SceneCast) {
  const scenes = plannedScenes(campaign, session);
  return rosterAfter(session, scenes, [...scenes, scene]);
}

/** And once a scene leaves it. */
export function rosterWithoutScene(campaign: Campaign, session: SessionPlan, sceneId: string) {
  const scenes = plannedScenes(campaign, session);
  return rosterAfter(session, scenes, scenes.filter(scene => scene.id !== sceneId));
}

/**
 * Before a scene takes `next`, brings whoever and wherever it gains onto the list of every prepared session that
 * plans it. So someone in the scene but not in a saved list was taken out in prep, never merely added since. Nobody
 * leaves: the list does not say whom the GM added by hand. A live session keeps its lists: the Stage says who is there.
 */
export function planSceneChange(campaign: Campaign, sceneId: string, next: Partial<SceneCast>): void {
  if (!('npcIds' in next) && !('locationId' in next)) return;
  for (const session of campaign.sessionLogs ?? []) {
    if (session.status !== 'planned' || !session.plannedSceneIds?.includes(sceneId)) continue;
    const scene = resolveSceneById(campaign, sceneId)?.scene;
    if (scene) Object.assign(session, rosterWithScene(campaign, session, { ...scene, ...next }));
  }
}

/** What the log calls a scene on the lines about someone made up in it. */
export const sceneWords = (scene: Scene): string => scene.title?.trim() || 'Untitled scene';

/** Whether tonight's log says someone walked onto the Stage. */
export const cameOnStage = (session: SessionLog, npcId: string): boolean =>
  listOf(session.structuredNotes).some(line => stageEventKind(line) === 'enter' && listOf(line.taggedEntityIds).includes(npcId));

/**
 * The scene someone was made up in tonight, while it still has them. The live log says so twice, on the line that
 * made them and on the one that put them on the Stage: each carries the scene's name, so either may be deleted. A
 * scene renamed since is found by who is in it.
 */
export function sceneMadeUpIn(campaign: Campaign, npcId: string): Scene | undefined {
  const lines = listOf(campaign.sessionLogs?.find(log => log.id === campaign.activeSessionId)?.structuredNotes)
    .filter(line => line.type === 'npc-created' || stageEventKind(line) === 'enter')
    .filter(line => listOf(line.taggedEntityIds).includes(npcId));
  const names = new Set(lines.flatMap(line => listOf(line.tags)));
  if (names.size === 0) return undefined;
  const scenes = campaign.adventures.flatMap(adventure => adventure.scenes);
  const named = scenes.filter(scene => names.has(sceneWords(scene)));
  const holding = (named.length > 0 ? named : scenes).filter(scene => scene.npcIds?.includes(npcId));
  return holding.length === 1 ? holding[0] : holding.find(scene => scene.id === campaign.activeSceneId);
}

/**
 * Takes someone made up at the table out of the scene again. They leave the lists of tonight and of every prepared
 * session that plans it, unless another of its scenes has them.
 */
export function takeOutOfScene(campaign: Campaign, scene: Scene, npcId: string): void {
  const npcIds = scene.npcIds.filter(id => id !== npcId);
  for (const session of campaign.sessionLogs ?? []) {
    if (session.status !== 'planned' && session.id !== campaign.activeSessionId) continue;
    const scenes = plannedScenes(campaign, session);
    Object.assign(session, rosterAfter(session, scenes, scenes.map(one => (one.id === scene.id ? { ...one, npcIds } : one))));
  }
  scene.npcIds = npcIds;
}

/** Tonight's list of people without someone. A session with no list gains one: everyone else in tonight's scenes. */
export function rosterWithoutNpc(campaign: Campaign, session: SessionPlan, npcId: string) {
  const tonight = session.plannedNpcIds ?? plannedScenes(campaign, session).flatMap(scene => scene.npcIds ?? []);
  return { plannedNpcIds: unique(tonight.filter(id => id !== npcId)) };
}
