import { describe, expect, it } from 'vitest';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';
import { auditDdbRefresh } from '@/utils/build5e/ddb/audit';
import { createDdbDraft } from '@/utils/build5e/ddb/create';
import { reviewDdbSelection } from '@/utils/build5e/ddb/selection';

const name = 'Aster';
const input = {
  name, id: 43, currentXp: 2700, baseHitPoints: 12,
  classes: [{ id: 7, definition: { name: 'Wizard' }, level: 3 }, { id: 8, definition: { name: 'Warlock' }, level: 1 }],
  stats: [8, 14, 13, 16, 11, 10].map((value, index) => ({ id: index + 1, value })),
  currencies: { gp: 14 },
  inventory: [{ id: 55, quantity: 4, equipped: false, definition: { name: 'Backpack' } }],
  classSpells: [{ characterClassId: 7, spells: [
    { id: 91, prepared: false, definition: { name: 'Shield', level: 1 } },
  ] }],
  notes: { backstory: 'Private journal' }, username: 'Private username',
};

describe('D&D Beyond comparison', () => {
  it('keeps a newer local hero intact and shows both sides even when levels prevent a refresh', () => {
    const build = sheetBuild({ hpMax: 39, ac: 19, xp: 5000 });
    const before = structuredClone(build);
    const older = { ...input, classes: [{ ...input.classes[0], level: 2 }, input.classes[1]] };
    const audit = auditDdbRefresh({ build, name, input: older, requestedId: '43' });
    expect(audit.blocked).toMatch(/class or level/i);
    expect(audit.plan).toBeUndefined();
    expect(audit.differences).toEqual(expect.arrayContaining([
      { group: 'Classes', field: 'Wizard', local: 'Level 3 · Evoker', ddb: 'Level 2' },
      { group: 'Vitals', field: 'Max HP', local: '39', ddb: '15' },
      { group: 'Vitals', field: 'Armor class', local: '19', ddb: '12' },
      { group: 'Abilities', field: 'Wisdom', local: '12', ddb: '11' },
      { group: 'Coins', field: 'GP', local: '120', ddb: '14' },
      expect.objectContaining({ group: 'Attacks', field: 'Quarterstaff', ddb: null }),
      expect.objectContaining({ group: 'Gear', field: 'Backpack', ddb: '4 × carried' }),
      expect.objectContaining({ group: 'Gear', field: 'Lighthouse Key', ddb: null }),
      expect.objectContaining({ group: 'Spells', field: 'Shield · Wizard', ddb: 'Level 1 · listed' }),
      expect.objectContaining({ group: 'Skills', field: 'Arcana', local: expect.stringContaining('proficient') }),
    ]));
    expect(JSON.stringify(audit)).not.toContain('Private');
    expect(build).toEqual(before);
  });
});

it('rejects other identities and malformed IDs before returning even a blocked comparison', () => {
  const otherLevel = { ...input, classes: [input.classes[0]] };
  const build = sheetBuild();
  expect(() => auditDdbRefresh({ name, build, input: { ...otherLevel, name: 'Another' } })).toThrow(/name/);
  expect(() => auditDdbRefresh({ name, build, input: otherLevel, requestedId: '44' })).toThrow(/ID/);
  expect(() => auditDdbRefresh({ name, build: { ...build, ddbCharacterId: '44' }, input: otherLevel })).toThrow(/ID/);
  expect(() => auditDdbRefresh({ name, build, input: { ...otherLevel, id: 'invalid' } })).toThrow(/ID/);
});

it('ignores reordered equivalent rows, while preserving spell sources and repeated item quantities', () => {
  const exportData = {
    ...input,
    inventory: [...input.inventory, { ...input.inventory[0], id: 56, quantity: 9 }],
    classSpells: [
      ...input.classSpells,
      { characterClassId: 8, spells: [{ id: 97, prepared: true, definition: { name: 'Shield', level: 1 } }] },
    ],
  };
  const { build } = createDdbDraft(exportData, '43');
  build.xp = '2,700 XP';
  build.inventory.reverse();
  build.classes.reverse();
  const compare = () => auditDdbRefresh({ name, build, input: exportData });
  expect(compare().differences).toEqual([]);
  build.inventory[0].quantity = 6;
  build.spells[1].state = 'listed';
  const { differences, plan } = compare();
  expect(differences).toEqual(expect.arrayContaining([
    { group: 'Gear', field: 'Backpack · item #56', local: '6 × carried', ddb: '9 × carried' },
    { group: 'Spells', field: 'Shield · Warlock', local: 'Level 1 · listed', ddb: 'Level 1 · prepared' },
  ]));
  expect(differences).toHaveLength(2);
  expect(reviewDdbSelection(build, plan!, new Set()).selection.build).toEqual(build);
});

it('exposes swapped equipment on identical stacks, even when the two lists have the same totals', () => {
  const data = {
    ...input, inventory: [input.inventory[0], { ...input.inventory[0], id: 56, equipped: true }],
  };
  const { build } = createDdbDraft(data);
  build.inventory.reverse();
  for (const row of build.inventory) row.equipped = !row.equipped;
  const audit = auditDdbRefresh({ name, build, input: data });
  expect(audit.differences).toEqual([
    { group: 'Gear', field: 'Backpack · item #56', local: '4 × carried', ddb: '4 × equipped' },
    { group: 'Gear', field: 'Backpack · item #55', local: '4 × equipped', ddb: '4 × carried' },
  ]);
});

it('matches shared item IDs before comparing remaining PDF stacks by name and quantity', () => {
  const data = {
    ...input, inventory: [...input.inventory, { ...input.inventory[0], id: 56, quantity: 9 }],
  };
  const { build } = createDdbDraft(data);
  build.inventory[0].id = 'pdf-3';
  build.inventory.reverse();
  const compare = () => auditDdbRefresh({ name, build, input: data }).differences;
  expect(compare()).toEqual([]);
  build.inventory[0].quantity = 4;
  build.inventory[1].quantity = 9;
  expect(compare()).toEqual([
    { group: 'Gear', field: 'Backpack · item #56', local: '4 × carried', ddb: '9 × carried' },
    { group: 'Gear', field: 'Backpack', local: '9 × carried', ddb: '4 × carried' },
  ]);
});

it('keeps compatible partial exports usable without claiming totals were compared', () => {
  const subset = { name, classes: input.classes, inventory: input.inventory };
  const audit = auditDdbRefresh({ name, build: sheetBuild(), input: subset });
  expect(audit.unavailable).toMatch(/six ability scores/);
  expect(audit.plan?.changes).toContain('Unequip Backpack');
  expect(audit.differences).toEqual([]);
});

it('still shows a readable class difference if the rest of the source is incomplete', () => {
  const older = { name, classes: [{ ...input.classes[0], level: 1 }] };
  const audit = auditDdbRefresh({ name, build: sheetBuild(), input: { data: older } });
  expect(audit.plan).toBeUndefined();
  expect(audit.unavailable).toBeTruthy();
  expect(audit.differences).toEqual([{
    group: 'Classes', field: 'Class levels', local: 'Wizard 3 / Warlock 1', ddb: 'Wizard 1',
  }]);
});
