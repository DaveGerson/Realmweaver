/**
 * SPEC: utils/plannedFight.ts, a prepared fight's foes as Combat Tracker rows.
 *
 * 1. A foe named in the plan brings its record's numbers and link; an older plan's `npc.x` id
 *    still finds its record; a name two records share is never guessed.
 * 2. A name with no record, and a record with no HP, say "not on file" (0 of 0), never a made-up 10.
 * 3. Copies are told apart by number, counting whoever is already in the fight.
 * 4. A disguise, a hidden allegiance or a side of its own goes into the GM's notes on that foe.
 * 5. Starting it adds to the fight that is there: nobody twice, and a second plan leaves the first in place.
 * 6. With no foe left on the board it is a new fight: the heroes stay, and nothing of the old one does. With every foe
 *    down the fight is over too; one whose HP is not on file is not down.
 * 7. A scene's fight that joins another scene's is recorded on it: it is running, and was fought, whoever is taken off
 *    or added since. The same kind of foe in another fight says nothing, and nor does another fight in the same place.
 * 8. A person's row is the same however they came in: their numbers, and their traits as a note.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Combatant, EncounterPlan, NPC, PlannedGroup } from '../types/index';
import { createDefaultNpc } from '../utils/entityUtils';
import {
  allFoesDown, buildCombatant, combatantDataFromNpc, creaturesNamed, findPlannedCreature, hpNotOnFile, numberedName, numbersLine, plannedCombatants,
  plannedFoesLine, preparedFightState, startPlannedFight,
} from '../utils/plannedFight';
import { STAT_BLOCK_FORMAT } from '../utils/statBlock5e/readStatBlock';

const person = (id: string, name: string, over: Partial<NPC> = {}): NPC => ({ ...createDefaultNpc(), id, name, ...over });
const guard = person('guard-1', 'Dock Guard', {
  kind: 'creature', statBlock: { format: STAT_BLOCK_FORMAT, name: 'Dock Guard', cr: '1/2', ac: { value: 15 }, hp: { average: 19 } },
});
const vesk = person('vesk-9', 'Vesk', { stats: 'AC 17, HP 65, CR 5' });
const innkeeper = person('inn-1', 'Old Pell');
const roster = [guard, vesk, innkeeper];

const fight = (...groups: PlannedGroup[]): EncounterPlan => ({ format: 'rw.encounter-plan/1', title: 'On the quay', groups });
const foe = (group: Partial<PlannedGroup>): PlannedGroup => ({ side: 'enemies', ...group });

describe('findPlannedCreature', () => {
  it('finds a record by its plain name, whatever the case', () => {
    expect(findPlannedCreature(' dock guard ', roster)?.id).toBe('guard-1');
  });

  it('still finds the record an older plan stored by id', () => {
    expect(findPlannedCreature('npc.dock-guard', roster)?.id).toBe('guard-1');
    expect(findPlannedCreature('npc.old-pell-inn-1', roster)?.id).toBe('inn-1');
    const accented = person('a', 'Señor Fjörn');
    expect(findPlannedCreature('npc.se-or-fj-rn', [accented])?.id).toBe('a');
    const long = person('b', 'The Keeper of the Drowned Lamp and the Last Ledger of Saltmere');
    expect(findPlannedCreature('npc.the-keeper-of-the-drowned-lamp-and-the-last-ledg', [long])?.id).toBe('b');
  });

  it('does not guess between two records of one name, and takes the one the words tell apart', () => {
    const twins = [...roster, person('guard-2', 'Dock Guard')];
    expect(findPlannedCreature('Dock Guard', twins)).toBeUndefined();
    expect(creaturesNamed('Dock Guard', twins).map(npc => npc.id)).toEqual(['guard-1', 'guard-2']);
    expect(findPlannedCreature('Dock Guard #2', twins)?.id).toBe('guard-2');
    expect(findPlannedCreature('npc.dock-guard-guard-2', twins)?.id).toBe('guard-2');
  });

  it('finds nothing for a blank or unknown name', () => {
    expect(findPlannedCreature('  ', [...roster, person('x', '')])).toBeUndefined();
    expect(findPlannedCreature('town thug', roster)).toBeUndefined();
  });
});

interface NameCase { why: string; npcs: { id: string; name: string; stats: string }[]; template: string; records: string[] }
const { cases } = JSON.parse(
  readFileSync(fileURLToPath(new URL('./fixtures/planned-foes.json', import.meta.url)), 'utf8'),
) as { cases: NameCase[] };

describe('the words of a planned foe', () => {
  it.each(cases)('$why', ({ npcs, template, records }) => {
    const people = npcs.map(({ id, name, stats }) => person(id, name, { stats }));
    expect(creaturesNamed(template, people).map(npc => npc.id)).toEqual(records);
  });
});

describe('numberedName', () => {
  it('leaves the first name alone and gives the next the first free number', () => {
    expect(numberedName('Dock Guard', [])).toBe('Dock Guard');
    expect(numberedName('Dock Guard', [{ name: 'dock guard' }])).toBe('Dock Guard 2');
    expect(numberedName('Dock Guard', [{ name: 'Dock Guard' }, { name: 'Dock Guard 3' }])).toBe('Dock Guard 2');
    expect(numberedName('Dock Guard', [{ name: 'Dock Guard' }, { name: 'Dock Guard 2' }])).toBe('Dock Guard 3');
  });
});

describe('HP that is not on file', () => {
  it('comes in as 0 of 0 and says so, never as 10', () => {
    const row = buildCombatant(combatantDataFromNpc(innkeeper));
    expect(row).toMatchObject({ npcId: 'inn-1', hp: 0, maxHp: 0 });
    expect(hpNotOnFile(row)).toBe(true);
  });

  it('is not the same as a foe who is down', () => {
    expect(hpNotOnFile({ hp: 0, maxHp: 19 })).toBe(false);
    expect(hpNotOnFile(buildCombatant(combatantDataFromNpc(guard)))).toBe(false);
  });
});

describe('numbersLine', () => {
  it('says the numbers on file, and that HP nobody wrote down is not', () => {
    expect([guard, vesk].map(numbersLine)).toEqual(['AC 15, 19 HP, CR 1/2', 'AC 17, 65 HP, CR 5']);
    expect(numbersLine(innkeeper)).toBe('HP not on file');
    expect(numbersLine(person('m', 'Mireille', { stats: 'AC 12' }))).toBe('AC 12, HP not on file');
  });
});

describe('plannedCombatants', () => {
  it('makes one numbered row per creature, each with its record\'s numbers and link', () => {
    const rows = plannedCombatants(fight(foe({ template: 'Dock Guard', count: 3 }), foe({ template: 'Vesk' })), roster);
    expect(rows.map(row => row.name)).toEqual(['Dock Guard', 'Dock Guard 2', 'Dock Guard 3', 'Vesk']);
    for (const row of rows.slice(0, 3)) {
      expect(row).toMatchObject({ npcId: 'guard-1', type: 'monster', ac: 15, hp: 19, maxHp: 19, cr: '1/2' });
    }
    expect(rows[3]).toMatchObject({ npcId: 'vesk-9', type: 'npc', ac: 17, hp: 65, cr: '5' });
    expect(new Set(rows.map(row => row.id)).size).toBe(4);
  });

  it('counts on from whoever is already in the fight', () => {
    const rows = plannedCombatants(fight(foe({ template: 'Dock Guard', count: 2 })), roster, [{ name: 'Dock Guard' }]);
    expect(rows.map(row => row.name)).toEqual(['Dock Guard 2', 'Dock Guard 3']);
  });

  it('uses the names the plan gives, then numbers the rest', () => {
    const rows = plannedCombatants(fight(foe({ template: 'Dock Guard', count: 3, names: ['Sergeant Ode', ' '] })), roster);
    expect(rows.map(row => row.name)).toEqual(['Sergeant Ode', 'Dock Guard', 'Dock Guard 2']);
  });

  it('keeps a foe known only by name, with no numbers', () => {
    const [thug] = plannedCombatants(fight(foe({ template: ' town thug ' })), roster);
    expect(thug).toMatchObject({ name: 'town thug', type: 'monster' });
    expect(hpNotOnFile(thug)).toBe(true);
    expect(thug.npcId ?? thug.ac ?? thug.cr).toBeUndefined();
  });

  it('reads the numbers of a creature written into the plan', () => {
    const [drake, shade] = plannedCombatants(fight(
      foe({ custom: { name: 'Harbour Drake', hp_max: 52, ac: 15, cr: '2' } }), foe({ custom: { name: 'Shade' } }),
    ), roster);
    expect(drake).toMatchObject({ name: 'Harbour Drake', hp: 52, maxHp: 52, ac: 15, cr: '2' });
    expect(shade.name).toBe('Shade');
    expect(hpNotOnFile(shade)).toBe(true);
  });

  it('leaves out a group nobody has named yet', () => {
    expect(plannedCombatants(fight(foe({ template: '' }), foe({ template: '  ', count: 3 })), roster)).toEqual([]);
  });

  it('marks who fights beside the party', () => {
    const [ally, enemy] = plannedCombatants(fight({ side: 'party', template: 'Vesk' }, foe({ template: 'Dock Guard' })), roster);
    expect(ally.ally).toBe(true);
    expect(enemy.ally).toBeUndefined();
  });

  it('tells the GM about a disguise or hidden allegiance in the notes, and hides nobody', () => {
    const [spy, turncoat, plain] = plannedCombatants(fight(
      foe({ template: 'Vesk', disguised: true, hiddenAllegiance: 'the Ash Court' }),
      foe({ template: 'Dock Guard', hiddenAllegiance: 'the Ash Court.' }),
      foe({ template: 'Old Pell' }),
    ), roster);
    expect(spy.notes).toBe('In disguise. Secretly with the Ash Court.');
    expect(turncoat.notes).toBe('Secretly with the Ash Court.');
    expect(plain.notes).toBe('');
    expect([spy, turncoat].some(row => row.hidden)).toBe(false);
  });

  it('names a side of its own in the notes, before any secret, and leaves the two usual sides alone', () => {
    const [watch, turncoat, enemy, ally] = plannedCombatants(fight(
      { template: 'Dock Guard', side: 'the harbour watch' },
      { template: 'Vesk', side: ' the harbour watch ', hiddenAllegiance: 'the Ash Court' },
      foe({ template: 'Old Pell' }),
      { template: 'Old Pell', side: 'party' },
    ), roster);
    expect(watch.notes).toContain('the harbour watch');
    expect(watch.ally).toBeUndefined();
    expect(turncoat.notes).toMatch(/the harbour watch\..*Secretly with the Ash Court\./);
    expect([enemy.notes, ally.notes]).toEqual(['', '']);
  });

  it('keeps a person\'s traits out of a prepared row, whose notes are the plan\'s alone', () => {
    const [row] = plannedCombatants(fight(foe({ template: 'Vesk' })), [person('v', 'Vesk', { traits: 'Grins at threats.' })]);
    expect(row.notes).toBe('');
  });
});

describe('a person\'s row', () => {
  it('starts with their traits as the note, and with none when nobody wrote any', () => {
    expect(buildCombatant(combatantDataFromNpc(person('v', 'Vesk', { traits: 'Grins at threats.' }))).notes).toBe('Grins at threats.');
    expect(buildCombatant(combatantDataFromNpc(innkeeper)).notes).toBe('');
  });
});

describe('startPlannedFight', () => {
  const plan = fight(foe({ template: 'Dock Guard', count: 2 }), foe({ template: 'Vesk' }));
  const place = { npcs: roster, sceneId: 'quay', sessionId: 'night-4' };
  const empty = { id: 'e', round: 1, turnIndex: 0, combatants: [] };

  it('leaves out a lone person who is there already, but not one more of a crowd', () => {
    const seated = { ...empty, combatants: [buildCombatant(combatantDataFromNpc(vesk)), buildCombatant(combatantDataFromNpc(guard))] };
    const { combatants } = startPlannedFight(seated, plan, place);
    expect(combatants.map(row => row.name)).toEqual(['Vesk', 'Dock Guard', 'Dock Guard 2', 'Dock Guard 3']);
  });

  it('lets a second prepared fight join without taking over the first one\'s plan or scene', () => {
    const first = startPlannedFight(empty, plan, place);
    const second = { ...fight(foe({ template: 'Old Pell' })), title: 'Reinforcements' };
    expect(preparedFightState(second, 'roof', roster, first, [])).toBe('other-fight');
    const both = startPlannedFight(first, second, { ...place, sceneId: 'roof' });
    expect(both).toMatchObject({ sceneId: 'quay', encounterPlan: { title: 'On the quay' } });
    expect(both.combatants.map(row => row.name)).toContain('Old Pell');
    expect(preparedFightState(second, 'roof', roster, both, [])).toBe('running');
    expect(preparedFightState(plan, 'quay', roster, both, [])).toBe('running');
    // Once that fight has ended, both were fought.
    expect(preparedFightState(second, 'roof', roster, undefined, [both])).toBe('fought');
    expect(preparedFightState(plan, 'quay', roster, undefined, [both])).toBe('fought');
    expect(preparedFightState(second, 'roof', roster, undefined, [first])).toBe('ready');
  });

  it('stays joined when one of its foes is taken off, during the fight and after it', () => {
    const second = fight(foe({ template: 'Dock Guard', count: 2 }), foe({ template: 'Old Pell' }));
    const both = startPlannedFight(startPlannedFight(empty, plan, place), second, { ...place, sceneId: 'roof' });
    for (const gone of ['Dock Guard 4', 'Old Pell']) {
      const fewer = { ...both, combatants: both.combatants.filter(row => row.name !== gone) };
      expect(fewer.combatants).toHaveLength(5);
      expect(preparedFightState(second, 'roof', roster, fewer, [])).toBe('running');
      expect(preparedFightState(second, 'roof', roster, undefined, [fewer])).toBe('fought');
    }
    const heroesLeft = { ...both, combatants: [buildCombatant({ name: 'Tamsin Vale', type: 'pc', initiative: 0, hp: 20 })] };
    expect(preparedFightState(second, 'roof', roster, undefined, [heroesLeft])).toBe('fought');
  });

  it('is still to be fought when more of the same creature came to another scene\'s fight', () => {
    const stair = fight(foe({ template: 'Dock Guard', count: 2 }));
    const cellar = startPlannedFight(empty, plan, place);
    const reinforced = {
      ...cellar, combatants: [...cellar.combatants, ...[3, 4].map(n => buildCombatant({ ...combatantDataFromNpc(guard), name: `Dock Guard ${n}` }))],
    };
    expect(preparedFightState(stair, 'tower', roster, reinforced, [])).toBe('other-fight');
    expect(preparedFightState(stair, 'tower', roster, undefined, [reinforced])).toBe('ready');
  });

  it('remembers each scene whose fight joined, and forgets them when a new fight starts on the board', () => {
    const [second, third] = [fight(foe({ template: 'Old Pell' })), fight(foe({ template: 'town thug' }))];
    const joined = startPlannedFight(startPlannedFight(empty, plan, place), second, { ...place, sceneId: 'roof' });
    const all = startPlannedFight(joined, third, { ...place, sceneId: 'cellar' });
    expect(all).toMatchObject({ sceneId: 'quay', joinedSceneIds: ['roof', 'cellar'] });
    expect(startPlannedFight(empty, plan, place).joinedSceneIds).toBeUndefined();
    const next = startPlannedFight({ ...all, combatants: [] }, third, { ...place, sceneId: 'cellar' });
    expect(next.sceneId).toBe('cellar');
    expect(next.joinedSceneIds).toBeUndefined();
  });

  it('is still to be fought when someone in it was only in another scene\'s own fight', () => {
    const duel = { ...fight(foe({ template: 'Vesk' })), title: 'The duel' };
    const quay = startPlannedFight(empty, plan, place);
    expect(preparedFightState(duel, 'roof', roster, undefined, [quay])).toBe('ready');
  });

  it('can start again once its foes were all taken off the board', () => {
    const started = startPlannedFight(empty, plan, place);
    expect(preparedFightState(plan, 'quay', roster, { ...started, combatants: [] }, [])).toBe('ready');
  });

  it('does not call the scene fought because the heroes stood there without a foe', () => {
    const heroes = { ...empty, sceneId: 'quay', combatants: [buildCombatant({ name: 'Tamsin Vale', type: 'pc', initiative: 0, hp: 20 })] };
    expect(preparedFightState(plan, 'quay', roster, undefined, [heroes])).toBe('ready');
    expect(preparedFightState(plan, 'quay', roster, undefined, [startPlannedFight(heroes, plan, place)])).toBe('fought');
  });

  describe('with no foe left on the board', () => {
    const tamsin = { ...buildCombatant({ name: 'Tamsin Vale', type: 'pc', initiative: 14, hp: 20 }), hp: 6, zoneId: 'pier' };
    const zone = (id: string) => ({ id, label: id, tags: [], adjacent: [], seen: true });
    const warehouse = { ...fight(foe({ template: 'Dock Guard' })), title: 'Warehouse ambush', stakes: 'The crates.' };
    const there = { npcs: roster, sceneId: 'warehouse', sessionId: 'night-4', zones: [zone('loft')] };

    it('is a new fight for the heroes who are there, with nothing of the last one', () => {
      const started = startPlannedFight({ ...empty, combatants: [tamsin] }, plan, { ...place, zones: [zone('pier')] });
      const cleared = { ...started, round: 3, turnIndex: 1, combatants: started.combatants.filter(row => row.type === 'pc') };
      const next = startPlannedFight(cleared, warehouse, there);
      expect(next).toMatchObject({ sceneId: 'warehouse', round: 1, turnIndex: 0, encounterPlan: { title: 'Warehouse ambush' } });
      expect(next.combatants.map(row => row.name)).toEqual(['Tamsin Vale', 'Dock Guard']);
      expect(next.combatants[0]).toMatchObject({ hp: 6, maxHp: 20, initiative: 14, zoneId: undefined });
      expect(next.zones?.map(one => one.id)).toEqual(['loft']);
      expect(next.tacticsBrief).toContain('The crates.');
      expect(next.tacticsBrief).not.toContain('On the quay');
      expect(preparedFightState(warehouse, 'warehouse', roster, next, [])).toBe('running');
      expect(preparedFightState(plan, 'quay', roster, next, [])).toBe('other-fight');
    });

    it('is a new fight too when only the party\'s ally is left beside them', () => {
      const pell: PlannedGroup = { template: 'Old Pell', side: 'party' };
      const started = startPlannedFight({ ...empty, combatants: [tamsin] }, fight(pell, foe({ template: 'Dock Guard' })), place);
      expect(preparedFightState(warehouse, 'warehouse', roster, started, [])).toBe('other-fight');
      const won = { ...started, round: 4, combatants: started.combatants.filter(row => row.type !== 'monster') };
      expect(preparedFightState(warehouse, 'warehouse', roster, won, [])).toBe('ready');
      const next = startPlannedFight(won, warehouse, there);
      expect(next).toMatchObject({ sceneId: 'warehouse', round: 1 });
      expect(next.combatants.map(row => row.name)).toEqual(['Tamsin Vale', 'Old Pell', 'Dock Guard']);
    });

    it('starts at round 1 after an improvised fight, and keeps the zones the GM drew', () => {
      const improvised = { ...empty, round: 5, turnIndex: 1, combatants: [tamsin], zones: [zone('pier')] };
      const next = startPlannedFight(improvised, warehouse, there);
      expect(next).toMatchObject({ round: 1, turnIndex: 0 });
      expect(next.zones?.map(one => one.id)).toEqual(['pier', 'loft']);
      expect(next.combatants[0].zoneId).toBe('pier');
    });
  });

  it.each(['Dock Guard', 'town thug'])('can bring in another scene\'s %s while the first fight has some, and only once', template => {
    const first = startPlannedFight(empty, fight(foe({ template, count: 3 }), foe({ template: 'Vesk' })), place);
    const second = fight(foe({ template, count: 2 }), foe({ template: 'Vesk' }));
    expect(preparedFightState(second, 'roof', roster, first, [])).toBe('other-fight');
    const both = startPlannedFight(first, second, { ...place, sceneId: 'roof' });
    expect(both.combatants).toHaveLength(6);
    expect(preparedFightState(second, 'roof', roster, both, [])).toBe('running');
  });

  it('is over once every foe is down, whoever stands beside the heroes, but not when a foe\'s HP is not on file', () => {
    const second = fight(foe({ template: 'Vesk' }));
    const started = startPlannedFight(empty, plan, place);
    const downed = { ...started, combatants: started.combatants.map(row => ({ ...row, hp: 0 })) };
    const beside = (over: Partial<Combatant>) => ({
      ...downed, combatants: [...downed.combatants, { ...buildCombatant({ name: 'Old Pell', type: 'npc', initiative: 0, hp: 9 }), ...over }],
    });
    expect(allFoesDown(started)).toBe(false);
    expect(allFoesDown(empty)).toBe(false);
    expect(allFoesDown(downed)).toBe(true);
    expect(preparedFightState(second, 'roof', roster, downed, [])).toBe('ready');
    expect(preparedFightState(second, 'roof', roster, beside({ ally: true }), [])).toBe('ready');
    expect(preparedFightState(second, 'roof', roster, beside({}), [])).toBe('other-fight');
    expect(preparedFightState(second, 'roof', roster, beside({ hp: 0, maxHp: 0 }), [])).toBe('other-fight');
    // Its own scene still has it on the board.
    expect(preparedFightState(plan, 'quay', roster, downed, [])).toBe('running');
  });

  it('does not take a plan that names nobody yet for the fight on the board', () => {
    const running = startPlannedFight(empty, plan, place);
    expect(preparedFightState(fight(foe({ template: ' ' })), 'roof', roster, running, [])).toBe('other-fight');
  });

  it('brings in a lone creature when one of its kind is there already, up or down', () => {
    const down = { ...buildCombatant(combatantDataFromNpc(guard)), hp: 0 };
    const { combatants } = startPlannedFight({ ...empty, combatants: [down] }, fight(foe({ template: 'Dock Guard' })), place);
    expect(combatants.map(row => [row.name, row.hp])).toEqual([['Dock Guard', 0], ['Dock Guard 2', 19]]);
  });

  it('tells someone who is there already their side and their secret, once, beside the GM\'s own note', () => {
    const spy = fight({ template: 'Vesk', side: 'party', hiddenAllegiance: 'the Tide' }, foe({ template: 'Dock Guard', count: 2 }));
    const seated = { ...buildCombatant(combatantDataFromNpc(vesk)), hp: 30, notes: 'limps' };
    const started = startPlannedFight({ ...empty, combatants: [seated] }, spy, place);
    expect(started.combatants).toHaveLength(3);
    expect(started.combatants[0]).toMatchObject({ id: seated.id, hp: 30, ally: true, notes: 'Secretly with the Tide. limps' });
    expect(startPlannedFight(started, spy, place).combatants[0].notes).toBe('Secretly with the Tide. limps');
  });

  it('is not called fought for another fight in the same scene, and joins the one that is running', () => {
    const sailor = buildCombatant({ name: 'Drunk sailor', type: 'monster', initiative: 0, hp: 9 });
    const scuffle = { ...empty, sceneId: 'quay', combatants: [sailor] };
    expect(preparedFightState(plan, 'quay', roster, undefined, [scuffle])).toBe('ready');
    const fought = startPlannedFight(empty, plan, place);
    expect(preparedFightState(plan, 'quay', roster, scuffle, [fought])).toBe('other-fight');
    expect(preparedFightState(plan, 'quay', roster, { ...empty, sceneId: 'quay' }, [scuffle, fought])).toBe('fought');
  });

  it('names who is in it in one line, with allies marked and blanks left out', () => {
    const line = plannedFoesLine(fight(
      foe({ template: 'npc.dock-guard', count: 3 }), foe({ template: ' ' }), { template: 'Vesk', side: 'party' }, foe({ template: 'town thug' }),
    ), roster);
    expect(line).toBe('3 x Dock Guard, Vesk (with the party), town thug');
  });

  it('names the side of a third party in that line', () => {
    const line = plannedFoesLine(fight({ template: 'Dock Guard', count: 2, side: 'the harbour watch' }, foe({ template: 'Vesk' })), roster);
    expect(line).toBe('2 x Dock Guard (the harbour watch), Vesk');
  });
});
