/**
 * Combat Tracker rows from what a record or a scene's prepared fight (`EncounterPlan`) says.
 *
 * A number that is not on file is never made up: such a row stands at 0 of 0 HP (`hpNotOnFile`).
 */
import type { Combatant, CombatantType, Encounter, EncounterPlan, Location, NPC, PlannedGroup, PlayerCharacter, Scene, Zone } from '@/types/index';
import { pcSummary } from './build5e/pcSummary';
import { readBuild } from './build5e/readBuild';
import { attachEncounterPlan } from './encounterZones';
import { estimatePcHp } from './entityUtils';
import { newId } from './newId';
import { resolveNpcCombatStats, type ResolvedNpcCombatStats } from './npcCombatStats';
import { recordLabels } from './recordLabels';

/** What a new tracker row starts from. */
export interface NewCombatantData {
  npcId?: string;
  pcId?: string;
  name: string;
  type: CombatantType;
  /** Absent when no HP is on file. */
  hp?: number;
  initiative: number;
  ac?: number;
  cr?: string;
  level?: number;
  notes?: string;
}

/** Only the numbers that are really there. */
const numbersOnFile = ({ hp, ac, cr }: ResolvedNpcCombatStats): Pick<NewCombatantData, 'hp' | 'ac' | 'cr'> => ({
  ...(hp !== null ? { hp } : {}),
  ...(ac !== null ? { ac } : {}),
  ...(cr !== null ? { cr } : {}),
});

/**
 * A person's or creature's row: the record it links to, the numbers its stat block or notes give, and their traits
 * as the first note.
 */
export function combatantDataFromNpc(npc: NPC): NewCombatantData {
  return {
    npcId: npc.id,
    name: npc.name,
    type: npc.kind === 'creature' ? 'monster' : 'npc',
    initiative: 0,
    ...numbersOnFile(resolveNpcCombatStats(npc)),
    ...(npc.traits ? { notes: npc.traits } : {}),
  };
}

/** A row's numbers in one line. HP nobody has written down is said to be missing, never made up. */
const numbersOf = ({ ac, hp, cr }: Pick<NewCombatantData, 'ac' | 'hp' | 'cr'>): string =>
  [ac !== undefined && `AC ${ac}`, hp !== undefined ? `${hp} HP` : 'HP not on file', cr && `CR ${cr}`].filter(Boolean).join(', ');

/** A record's numbers in one line. */
export const numbersLine = (npc: NPC): string => numbersOf(combatantDataFromNpc(npc));

/** A hero's row: the character it is, and the HP, level and AC on their sheet. The older statistics page has a level but no AC. */
export function combatantDataFromPc(pc: PlayerCharacter): NewCombatantData {
  const level = pcSummary(pc)?.totalLevel || pc.characterStatistics?.classes?.level;
  const ac = readBuild(pc.mechanicalBuild)?.ac;
  return {
    pcId: pc.id,
    name: pc.characterSocial.characterName,
    type: 'pc',
    hp: estimatePcHp(pc),
    initiative: 0,
    ...(level && level > 0 ? { level } : {}),
    ...(ac && ac > 0 ? { ac } : {}),
  };
}

/** A new row for the tracker: full HP, no conditions, and only the numbers the record really gives. */
export function buildCombatant(data: NewCombatantData): Combatant {
  const hp = data.hp ?? 0;
  const newCombatant: Combatant = {
    id: newId(),
    name: data.name,
    type: data.type,
    hp,
    maxHp: hp,
    initiative: data.initiative,
    notes: data.notes ?? '',
    conditions: [],
  };
  if (data.npcId) newCombatant.npcId = data.npcId;
  if (data.pcId) newCombatant.pcId = data.pcId;
  if (data.ac !== undefined) newCombatant.ac = data.ac;
  if (data.cr) newCombatant.cr = data.cr;
  if (data.level !== undefined) newCombatant.level = data.level;
  return newCombatant;
}

/** True for a row whose HP nobody has written down yet. It is not a foe who is down. */
export const hpNotOnFile = ({ hp, maxHp }: Pick<Combatant, 'hp' | 'maxHp'>): boolean => hp <= 0 && maxHp <= 0;

const sameWords = (text: string): string => text.trim().toLowerCase();

/** The name for one more of them: the first keeps its own, the next is "Dock Guard 2", then 3. */
export function numberedName(name: string, combatants: readonly Pick<Combatant, 'name'>[]): string {
  const taken = new Set(combatants.map(row => sameWords(row.name)));
  let label = name;
  for (let n = 2; taken.has(sameWords(label)); n++) label = `${name} ${n}`;
  return label;
}

/** A name as the ids in an AI DM app's plan spell it. */
const hostSlug = (text: string): string =>
  sameWords(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');

/** Whether `id` is the `npc.<name>` id, with or without the record's own id, that older plans stored. */
function isHostId(id: string, npc: NPC): boolean {
  const base = `npc.${hostSlug(npc.name)}`;
  return id === base || id === `${base}-${hostSlug(npc.id)}`;
}

/**
 * Every record a planned foe's words could mean: that name, else one of several records of a name
 * as the rosters number them ("Dock Guard #2"), else the id an older plan stored. More than one
 * means the name is shared and the GM has to say which.
 */
export function creaturesNamed(template: string, npcs: readonly NPC[]): NPC[] {
  const words = sameWords(template);
  if (!words) return [];
  const labels = recordLabels(npcs);
  const readings: ((npc: NPC) => boolean)[] = [
    npc => sameWords(npc.name) === words,
    npc => sameWords(labels.get(npc.id) ?? '') === words,
    npc => isHostId(words, npc),
  ];
  return readings.map(reading => npcs.filter(reading)).find(found => found.length > 0) ?? [];
}

/** The one record a planned foe's words name, or undefined when none does or several share the name. */
export function findPlannedCreature(template: string, npcs: readonly NPC[]): NPC | undefined {
  const found = creaturesNamed(template, npcs);
  return found.length === 1 ? found[0] : undefined;
}

/** What a group's rows start from: its record, the creature written into the plan, or a bare name. */
function groupData({ template, custom }: PlannedGroup, npcs: readonly NPC[]): NewCombatantData | null {
  if (custom) {
    const name = typeof custom.name === 'string' && custom.name.trim() ? custom.name.trim() : 'Unnamed foe';
    return { name, type: 'monster', initiative: 0, ...numbersOnFile(resolveNpcCombatStats({ stats: '', statBlock: custom })) };
  }
  const words = template?.trim();
  if (!words) return null;
  const npc = findPlannedCreature(words, npcs);
  return npc ? combatantDataFromNpc(npc) : { name: words, type: 'monster', initiative: 0 };
}

/** The side a group fights on when it is neither the enemies nor the party, as the GM named it. */
const ownSide = ({ side }: PlannedGroup): string => (side === 'enemies' || side === 'party' ? '' : side.trim());

const withoutStop = (words: string | undefined): string | undefined => words?.trim().replace(/\.$/, '');

/** What the plan tells the GM about a group beyond its numbers, in words for the row's notes: its own side and its secrets. */
function planNotes(group: PlannedGroup): string {
  const side = withoutStop(ownSide(group));
  const loyalty = withoutStop(group.hiddenAllegiance);
  return [side && `Side: ${side}.`, group.disguised && 'In disguise.', loyalty && `Secretly with ${loyalty}.`].filter(Boolean).join(' ');
}

/**
 * A prepared fight's foes and allies as new rows, numbered on from whoever is `onBoard` already. Their notes are the
 * plan's words alone, without the person's traits: `toldByPlan` passes them on to someone who is there already.
 */
export function plannedCombatants(
  plan: Pick<EncounterPlan, 'groups'>, npcs: readonly NPC[], onBoard: readonly Pick<Combatant, 'name'>[] = [],
): Combatant[] {
  const rows: Combatant[] = [];
  for (const group of plan.groups) {
    const data = groupData(group, npcs);
    if (!data) continue;
    for (let i = 0; i < (group.count ?? 1); i++) {
      const name = numberedName(group.names?.[i]?.trim() || data.name, [...onBoard, ...rows]);
      rows.push({
        ...buildCombatant({ ...data, name }),
        ...(group.side === 'party' ? { ally: true } : {}),
        notes: planNotes(group),
      });
    }
  }
  return rows;
}

/** A group's name on screen: its record's name, the creature written into the plan, or the GM's own words. */
function groupName(group: PlannedGroup, npcs: readonly NPC[]): string {
  const name = groupData(group, npcs)?.name ?? '';
  const count = group.count ?? 1;
  const side = group.side === 'party' ? 'with the party' : ownSide(group);
  return [count > 1 && `${count} x`, name, side && `(${side})`].filter(Boolean).join(' ');
}

/** Who is in a prepared fight, in one line: "3 x Dock Guard, Vesk (the harbour watch)". Empty when nobody is named yet. */
export const plannedFoesLine = (plan: Pick<EncounterPlan, 'groups'>, npcs: readonly NPC[]): string =>
  plan.groups.filter(group => groupData(group, npcs)).map(group => groupName(group, npcs)).join(', ');

/**
 * Who is in a prepared fight, a line each, with the numbers on file and what the plan keeps secret of them:
 * "3 x Dock Guard: AC 13, 11 HP, CR 1/4". A name no record answers to stands alone. The GM's own reading.
 */
export function plannedFoeLines(plan: Pick<EncounterPlan, 'groups'>, npcs: readonly NPC[]): string[] {
  return plan.groups.flatMap(group => {
    const data = groupData(group, npcs);
    if (!data) return [];
    const numbers = data.npcId || group.custom ? numbersOf(data) : '';
    const secrets = planNotes({ ...group, side: 'enemies' });
    return [[[groupName(group, npcs), numbers].filter(Boolean).join(': '), secrets].filter(Boolean).join('. ')];
  });
}

/** The zones a scene's prepared fight is fought across: the plan's own place, else the scene's. */
export function plannedZones(scene: Pick<Scene, 'encounter' | 'locationId'> | null, places: readonly Location[]): Zone[] {
  const placeId = scene?.encounter?.locationId ?? scene?.locationId;
  return places.find(place => place.id === placeId)?.zones ?? [];
}

/** Where a scene's prepared fight stands at the table tonight. */
export type PreparedFightState =
  /** Nothing is being fought, or every foe of the fight on the board is down: it can start. */
  | 'ready'
  /** Another fight is running: its foes can join. */
  | 'other-fight'
  /** It is the fight on the board. */
  | 'running'
  /** It was fought earlier this session. */
  | 'fought';

const hasOthers = (fight: Encounter): boolean => fight.combatants.some(row => row.type !== 'pc');

const isFoe = (row: Combatant): boolean => row.type !== 'pc' && !row.ally;

/** Whether anyone is left to fight: neither a hero nor marked as on their side. */
const hasFoes = (fight: Encounter): boolean => fight.combatants.some(isFoe);

/** Whether a fight had foes and none of them is up: it is over, though nobody ended it. One with no HP on file is up. */
export const allFoesDown = (fight: Encounter): boolean =>
  hasFoes(fight) && !fight.combatants.some(row => isFoe(row) && (row.hp > 0 || hpNotOnFile(row)));

/** Whether anything has happened on a board: someone other than the heroes is there, or a turn has passed. */
export const fightHasBegun = (fight: Encounter): boolean =>
  hasOthers(fight) || (fight.combatants.length > 0 && (fight.round > 1 || fight.turnIndex > 0));

/**
 * The plan split by who is on the board already. A person is there once, whichever fight brought them; a creature's
 * record is one of many alike, so one more of it is always someone new.
 */
function splitSeated(plan: EncounterPlan, npcs: readonly NPC[], combatants: readonly Combatant[]) {
  const onBoard = new Set(combatants.map(row => row.npcId).filter(Boolean));
  const isSeated = (group: PlannedGroup) => {
    const data = (group.count ?? 1) === 1 ? groupData(group, npcs) : null;
    return data?.type === 'npc' && onBoard.has(data.npcId);
  };
  return {
    seated: { groups: plan.groups.filter(isSeated) },
    others: { groups: plan.groups.filter(group => !isSeated(group)) },
  };
}

/** Whether a fight is this scene's prepared one, or took it in while it ran. */
const isFightOf = (sceneId: string, fight: Encounter): boolean =>
  (!!fight.encounterPlan && fight.sceneId === sceneId) || !!fight.joinedSceneIds?.includes(sceneId);

/** Where a scene's prepared fight stands, from the fight on the board and the ones this session ended. */
export function preparedFightState(
  plan: EncounterPlan, sceneId: string, npcs: readonly NPC[], running: Encounter | undefined, fought: readonly Encounter[],
): PreparedFightState {
  // With only the heroes left it can start again, unless the plan names nobody who could be there.
  if (running && isFightOf(sceneId, running) && (hasOthers(running) || !plannedFoesLine(plan, npcs))) return 'running';
  if (running && hasFoes(running) && !allFoesDown(running)) return 'other-fight';
  return fought.some(fight => isFightOf(sceneId, fight)) ? 'fought' : 'ready';
}

/** Where a prepared fight starts from: the records it names, its place's zones, and the scene and session it is in. */
export interface PlannedFightContext {
  npcs: readonly NPC[];
  zones?: readonly Zone[];
  sceneId: string;
  sessionId: string;
}

/** Someone on the board already, with the side and the notes the plan gives them. */
function toldByPlan(row: Combatant, planned: Combatant | undefined): Combatant {
  if (!planned) return row;
  const { ally, notes: told } = planned;
  const isNews = told && !row.notes?.includes(told);
  return { ...row, ...(ally && { ally }), ...(isNews && { notes: [told, row.notes].filter(Boolean).join(' ') }) };
}

/**
 * The board a prepared fight joins. With no foe left the last fight is over: whoever is there starts a new one at
 * round 1, without the plan, brief and zones of the old.
 */
function boardToJoin(encounter: Encounter): Encounter {
  if (hasFoes(encounter)) return encounter;
  const { id, combatants, encounterPlan, seatedPcIds } = encounter;
  const start = { round: 1, turnIndex: 0 };
  // Zones and words the GM put on a board without a plan are not an old fight's.
  if (!encounterPlan) return { ...encounter, ...start };
  return { id, ...start, combatants: combatants.map(row => ({ ...row, zoneId: undefined })), ...(seatedPcIds && { seatedPcIds }) };
}

/**
 * A prepared fight brought onto the board. Its foes and allies join whoever is there, and its
 * place's zones join the fight's own. The fight takes the plan, its scene and its brief, unless it
 * is already running from another plan: it keeps that one, and records this scene as one that joined.
 */
export function startPlannedFight(encounter: Encounter, plan: EncounterPlan, context: PlannedFightContext): Encounter {
  const { npcs, zones = [], sceneId, sessionId } = context;
  const board = boardToJoin(encounter);
  const ownZones = board.zones ?? [];
  const ownIds = new Set(ownZones.map(zone => zone.id));
  const allZones = [...ownZones, ...zones.filter(zone => !ownIds.has(zone.id))];
  const { seated, others } = splitSeated(plan, npcs, board.combatants);
  const told = new Map(plannedCombatants(seated, npcs).map(row => [row.npcId, row]));
  const there = board.combatants.map(row => toldByPlan(row, told.get(row.npcId)));
  const joined: Encounter = { ...board, sessionId, combatants: [...there, ...plannedCombatants(others, npcs, there)] };
  if (board.encounterPlan) {
    return attachEncounterPlan({ ...joined, joinedSceneIds: [...(board.joinedSceneIds ?? []), sceneId] }, null, allZones);
  }
  return attachEncounterPlan({ ...joined, sceneId }, plan, allZones);
}
