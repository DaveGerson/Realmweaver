/** New rows for the combat tracker, built from the records they come from. */
import type { Combatant, CombatantType, NPC } from '../types/index';
import { newId } from './newId';
import { resolveNpcCombatStats } from './npcCombatStats';

export interface NewCombatantData {
  npcId?: string;
  name: string;
  type: CombatantType;
  hp: number;
  initiative: number;
  ac?: number;
  cr?: string;
  level?: number;
}

export function combatantDataFromNpc(npc: NPC): NewCombatantData {
  const resolved = resolveNpcCombatStats(npc);
  return {
    npcId: npc.id,
    name: npc.name,
    type: npc.kind === 'creature' ? 'monster' : 'npc',
    hp: resolved.hp ?? 10,
    initiative: 0,
    ...(resolved.ac !== null ? { ac: resolved.ac } : {}),
    ...(resolved.cr !== null ? { cr: resolved.cr } : {}),
  };
}

/** A new row for the tracker: full HP, no conditions, and only the numbers the record really gives. */
export function buildCombatant(data: NewCombatantData): Combatant {
  const newCombatant: Combatant = {
    id: newId(),
    name: data.name,
    type: data.type,
    hp: data.hp,
    maxHp: data.hp,
    initiative: data.initiative,
    notes: '',
    conditions: [],
  };
  if (data.npcId) newCombatant.npcId = data.npcId;
  if (data.ac !== undefined) newCombatant.ac = data.ac;
  if (data.cr) newCombatant.cr = data.cr;
  if (data.level !== undefined) newCombatant.level = data.level;
  return newCombatant;
}
