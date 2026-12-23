/** Bringing a scene's prepared fight into the combat tracker. */
import type { Combatant, Encounter, EncounterPlan, NPC, PlannedGroup, Zone } from '../types/index';
import { buildCombatant, combatantDataFromNpc } from './combatants';
import { attachEncounterPlan } from './encounterZones';

const slug = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');

/** How a plan names a campaign's own person or creature. The AI DM app writes and reads the same form. */
export const templateFor = (npc: Pick<NPC, 'name'>): string => `npc.${slug(npc.name)}`;

/** The record a group is made of, when the campaign has one by that name. */
export function plannedRecord(group: PlannedGroup, npcs: readonly NPC[]): NPC | undefined {
  const wanted = slug((group.template ?? '').replace(/^npc\./, ''));
  return wanted ? npcs.find(npc => slug(npc.name) === wanted) : undefined;
}

/** What to call a group: its record's name, its own block's name, or what the GM typed. */
export function groupName(group: PlannedGroup, npcs: readonly NPC[]): string {
  const record = plannedRecord(group, npcs);
  if (record) return record.name;
  if (typeof group.custom?.name === 'string' && group.custom.name.trim()) return group.custom.name;
  return (group.template ?? '').trim() || 'Unnamed foe';
}

const isPartySide = (side: string) => ['party', 'allies', 'ally'].includes(side.trim().toLowerCase());
const positive = (value: unknown): number | undefined => (typeof value === 'number' && value > 0 ? value : undefined);

function combatantsOf(group: PlannedGroup, npcs: readonly NPC[], present: readonly Combatant[]): Combatant[] {
  const record = plannedRecord(group, npcs);
  const name = groupName(group, npcs);
  const count = group.count ?? 1;
  // Someone already standing in the scene is one of the planned creatures, not an extra one.
  const here = record ? present.filter(c => c.npcId === record.id).length : 0;
  const data = record
    ? combatantDataFromNpc(record)
    : { name, type: 'monster' as const, hp: positive(group.custom?.hp) ?? 10, initiative: 0, ac: positive(group.custom?.ac) };
  return Array.from({ length: Math.max(0, count - here) }, (_, index) => {
    const nth = here + index;
    const combatant = buildCombatant({ ...data, name: group.names?.[nth] ?? (count > 1 ? `${name} ${nth + 1}` : name) });
    return isPartySide(group.side) ? { ...combatant, ally: true } : combatant;
  });
}

/** The fight with the plan's creatures added, its brief, phases and twists attached, and the place's zones laid out. */
export function stagePlannedFight(
  encounter: Encounter, plan: EncounterPlan, npcs: readonly NPC[], zones?: readonly Zone[],
): Encounter {
  const added = plan.groups.flatMap(group => combatantsOf(group, npcs, encounter.combatants));
  return attachEncounterPlan({ ...encounter, combatants: [...encounter.combatants, ...added] }, plan, encounter.zones?.length ? undefined : zones);
}
