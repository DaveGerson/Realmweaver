import { expect, it } from 'vitest';
import { classCasting, classSlots } from '@/utils/build5e/ddb/classMagic';

it('combines 2024 caster levels but keeps Pact Magic separate', () => {
  const classes = [{ name: 'Ranger', level: 3 }, { name: 'Wizard', level: 3 }, { name: 'Warlock', level: 3 }];
  expect(classSlots(classes).map(s => [s.level, s.max, s.pact])).toEqual([
    [1, 4, false], [2, 3, false], [3, 2, false], [2, 2, true],
  ]);
  expect(classCasting(classes).map(c => c.ability)).toEqual(['wis', 'int', 'cha']);
});

it('uses the single class table for a lone third caster, and no slots for pure martial classes', () => {
  const fighter = { name: 'Fighter', level: 4 };
  expect(classSlots([fighter])).toEqual([]);
  expect(classSlots([{ ...fighter, subclass: 'Eldritch Knight' }])).toMatchObject([{ level: 1, max: 3 }]);
  expect(classSlots([{ name: 'Cleric', level: 20 }]).map(s => s.max)).toEqual([4,3,3,3,3,2,2,1,1]);
  expect(classSlots([{ name: 'Paladin', level: 1 }])).toMatchObject([{ level: 1, max: 2 }]);
});
