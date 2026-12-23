import { rollDice } from '../diceUtils';
import { RESISTANCES, type NativeSheet } from './fields';

type Die = (sides: number) => number;
const roll: Die = sides => rollDice({ count: 1, sides, modifier: 0 }).total;

/** Visible local roll. A roll never spends a resource by itself or enters campaign history. */
export interface SheetRoll {
  dice: number[];
  total: number;
  calculation: string;
  result: string;
  bonusDie?: number;
}

/** Each non-empty action contributes one die to its attribute. */
export function resistanceRating(sheet: NativeSheet, attribute: keyof typeof RESISTANCES): number {
  return RESISTANCES[attribute].filter(action => sheet.stats[action] > 0).length;
}

function actionResult(high: number): string {
  if (high === 6) return 'Full success';
  return high >= 4 ? 'Success with a consequence' : 'Bad outcome';
}

function resistanceResult(high: number, critical: boolean): string {
  return critical ? 'Clear 1 stress' : 'Take ' + (6 - high) + ' stress';
}

/** A zero-die pool keeps the lower face and cannot score a critical. */
export function bladesRoll(count: number, die: Die = roll, resistance = false): SheetRoll {
  const zero = count <= 0;
  const dice = Array.from({ length: zero ? 2 : count }, () => die(6));
  const total = zero ? Math.min(...dice) : Math.max(...dice);
  const critical = !zero && dice.filter(face => face === 6).length > 1;
  const result = critical ? 'Critical' : actionResult(total);
  return {
    dice, total,
    calculation: zero ? '0d · lower of 2d6' : count + 'd6 · highest',
    result: resistance ? resistanceResult(total, critical) : result,
  };
}

const ageBonuses: Record<string, string[]> = {
  Kid: ['charm', 'flight'], Teen: ['brawn', 'fight'], Adult: ['brains', 'grit'],
};

/** Ten automatic explosions, then let the player continue the same check. */
export function rollKidDice(check: SheetRoll, die: Die = roll): SheetRoll {
  const sides = check.bonusDie;
  if (!sides) return check;
  const batch = [die(sides)];
  while (batch.length <= 10 && batch.at(-1) === sides) batch.push(die(sides));
  return {
    ...check,
    dice: [...check.dice, ...batch],
    total: batch.reduce((sum, face) => sum + face, check.total),
    bonusDie: batch.at(-1) === sides ? sides : undefined,
  };
}

/** Apply age once per check, regardless of how many faces explode. */
export function kidCheck(sides: number, age: string, stat: string, planned: boolean, die: Die = roll): SheetRoll {
  const bonus = ageBonuses[age]?.includes(stat) ? 1 : 0;
  const calculation = (planned ? 'Half d' : 'd') + sides + (bonus ? ' + 1 age' : '');
  if (planned) return { dice: [], calculation, total: sides / 2 + bonus, result: 'Planned action' };
  return rollKidDice({ dice: [], calculation, total: bonus, bonusDie: sides, result: 'Snap decision' }, die);
}

function signed(n: number): string {
  return n >= 0 ? ' + ' + n : ' − ' + Math.abs(n);
}

/** Net edges and banes are chosen after cancellation. A double changes the tier, never the total. */
export function powerRoll(score: number, edge: number, skill: boolean, die: Die = roll): SheetRoll {
  const dice = [die(10), die(10)];
  const natural = dice[0] + dice[1];
  const extra = Math.abs(edge) === 1 ? 2 * edge : 0;
  const total = natural + score + extra + (skill ? 2 : 0);
  const base = total < 12 ? 1 : total < 17 ? 2 : 3;
  const shift = Math.abs(edge) === 2 ? Math.sign(edge) : 0;
  const tier = Math.max(1, Math.min(3, base + shift));
  const calculation = '2d10' + signed(score) + (skill ? ' + 2 skill' : '') + (extra ? signed(extra) : '');
  return { dice, total, calculation, result: natural >= 19 ? 'Tier 3 · natural ' + natural : 'Tier ' + tier };
}
