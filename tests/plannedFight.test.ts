import { describe, expect, it } from 'vitest';
import type { Encounter, EncounterPlan, NPC, Zone } from '../types/index';
import { createDefaultNpc } from '../utils/entityUtils';
import { buildCombatant, combatantDataFromNpc } from '../utils/combatants';
import { groupName, plannedRecord, stagePlannedFight, templateFor } from '../utils/plannedFight';

const npc = (id: string, name: string, over: Partial<NPC> = {}): NPC => ({ ...createDefaultNpc(), id, name, ...over });
const captain = npc('cap', 'Reaver Captain', { statBlock: { format: 'rw.stat-block-5e/1', name: 'Reaver Captain', cr: '3', ac: { value: 15 }, hp: { average: 52 } } });
const guide = npc('guide', "Old Mab's Boy");
const npcs = [captain, guide];

const plan = (groups: EncounterPlan['groups'], over: Partial<EncounterPlan> = {}): EncounterPlan =>
  ({ format: 'rw.encounter-plan/1', title: 'The rope bridge', groups, ...over });
const fight = (over: Partial<Encounter> = {}): Encounter => ({ id: 'enc', round: 1, turnIndex: 0, combatants: [], ...over });

describe('bringing a prepared fight into the tracker', () => {
  it('finds the record a group is made of, whatever its punctuation', () => {
    expect(plannedRecord({ template: templateFor(guide), side: 'allies' }, npcs)?.id).toBe('guide');
    expect(plannedRecord({ template: 'npc.nobody', side: 'enemies' }, npcs)).toBeUndefined();
    expect(groupName({ side: 'enemies' }, npcs)).toBe('Unnamed foe');
  });

  it('adds each creature with the numbers its record gives, and marks the party’s allies', () => {
    const { combatants, encounterPlan } = stagePlannedFight(fight(), plan([
      { template: templateFor(captain), side: 'enemies' },
      { template: 'Marsh reaver', count: 2, side: 'enemies' },
      { template: templateFor(guide), side: 'allies' },
    ]), npcs);
    expect(combatants.map(c => c.name)).toEqual(['Reaver Captain', 'Marsh reaver 1', 'Marsh reaver 2', "Old Mab's Boy"]);
    expect(combatants[0]).toMatchObject({ npcId: 'cap', hp: 52, maxHp: 52, ac: 15, cr: '3' });
    expect(combatants.map(c => c.ally === true)).toEqual([false, false, false, true]);
    expect(encounterPlan?.title).toBe('The rope bridge');
  });

  it('does not add someone who is already in the fight a second time', () => {
    const here = buildCombatant(combatantDataFromNpc(captain));
    const { combatants } = stagePlannedFight(fight({ combatants: [here] }), plan([{ template: templateFor(captain), side: 'enemies' }]), npcs);
    expect(combatants).toEqual([here]);
  });

  it('lays out the place’s zones, but keeps a battlefield the GM already set up', () => {
    const zones = [{ id: 'z1', label: 'the bridge', tags: [] }] as unknown as Zone[];
    const mine = [{ id: 'z9', label: 'the bank', tags: [] }] as unknown as Zone[];
    const labels = (encounter: Encounter) => encounter.zones?.map(zone => zone.label);
    expect(labels(stagePlannedFight(fight(), plan([]), npcs, zones))).toEqual(['the bridge']);
    expect(labels(stagePlannedFight(fight({ zones: mine }), plan([]), npcs, zones))).toEqual(['the bank']);
  });
});
