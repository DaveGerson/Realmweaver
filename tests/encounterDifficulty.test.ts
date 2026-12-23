import { describe, it, expect } from 'vitest';
import {
  calculateEncounterDifficulty,
  formatChallengeRating,
  getPartyBudgets,
  parseChallengeRating,
  xpForChallengeRating,
  XP_BY_CR,
} from '../utils/encounterDifficulty';
import shared from './fixtures/encounter-difficulty-cases.json';

describe('parseChallengeRating', () => {
  it.each([
    [0, 0],
    [2, 2],
    [0.25, 0.25],
    ['1/8', 0.125],
    ['1/4', 0.25],
    ['1 / 2', 0.5],
    ['0.5', 0.5],
    ['CR 1/2', 0.5],
    ['cr: 5', 5],
    ['Challenge 3', 3],
    ['Challenge Rating 30', 30],
    [' 7 ', 7],
  ] as const)('parses %p as %p', (input, expected) => {
    expect(parseChallengeRating(input)).toBe(expected);
  });

  it.each([['abc'], [''], ['31'], [-1], ['1/3'], ['1/0'], [NaN], [null], [undefined]])(
    'rejects %p',
    input => {
      expect(parseChallengeRating(input as never)).toBeNull();
    }
  );
});

describe('xpForChallengeRating / formatChallengeRating', () => {
  it('returns the XP award by CR', () => {
    expect(xpForChallengeRating(0)).toBe(10);
    expect(xpForChallengeRating('1/8')).toBe(25);
    expect(xpForChallengeRating('1/4')).toBe(50);
    expect(xpForChallengeRating('1/2')).toBe(100);
    expect(xpForChallengeRating(1)).toBe(200);
    expect(xpForChallengeRating(5)).toBe(1800);
    expect(xpForChallengeRating(20)).toBe(25000);
    expect(xpForChallengeRating(30)).toBe(155000);
    expect(xpForChallengeRating('nope')).toBeNull();
  });

  it('covers every CR 0–30 plus the three fractions', () => {
    expect(Object.keys(XP_BY_CR)).toHaveLength(34);
  });

  it('formats fractional CRs as stat blocks do', () => {
    expect(formatChallengeRating(0.125)).toBe('1/8');
    expect(formatChallengeRating(0.25)).toBe('1/4');
    expect(formatChallengeRating(0.5)).toBe('1/2');
    expect(formatChallengeRating(12)).toBe('12');
  });
});

describe('the engine and the Combat Tracker rate a fight alike', () => {
  it('has the engine\'s budget for every level and its XP for every CR', () => {
    for (const [level, row] of Object.entries(shared.budgets)) {
      const [low, moderate, high] = row;
      expect(getPartyBudgets([Number(level)])).toEqual({ low, moderate, high });
    }
    expect(Object.keys(shared.budgets)).toHaveLength(20);
    for (const [cr, xp] of Object.entries(shared.xpByCr)) expect(xpForChallengeRating(cr)).toBe(xp);
    expect(Object.keys(shared.xpByCr)).toHaveLength(Object.keys(XP_BY_CR).length);
  });

  it.each(shared.cases)('$name: $band', ({ partyLevels, foes, xp, band }) => {
    const result = calculateEncounterDifficulty({ partyLevels, monsterCRs: foes });
    expect({ xp: result.xp, rating: result.rating }).toEqual({ xp, rating: band });
  });
});

describe('getPartyBudgets', () => {
  it('sums the budgets of a mixed party', () => {
    expect(getPartyBudgets([1, 5])).toEqual({ low: 550, moderate: 825, high: 1200 });
  });

  it('clamps out-of-range levels to 1–20', () => {
    expect(getPartyBudgets([0])).toEqual(getPartyBudgets([1]));
    expect(getPartyBudgets([25])).toEqual(getPartyBudgets([20]));
    expect(getPartyBudgets([4.6])).toEqual(getPartyBudgets([5]));
  });
});

describe('calculateEncounterDifficulty', () => {
  it('leaves out a CR it cannot read, and says which', () => {
    const result = calculateEncounterDifficulty({ partyLevels: [3, 3, 3, 3], monsterCRs: [1, 'boss', ''] });
    expect(result.monsterCount).toBe(1);
    expect(result.xp).toBe(200);
    expect(result.ignoredCRs).toEqual(['boss', '']);
  });

  it("returns rating 'none' without monsters or without a party", () => {
    expect(calculateEncounterDifficulty({ partyLevels: [3], monsterCRs: [] }).rating).toBe('none');
    expect(calculateEncounterDifficulty({ partyLevels: [], monsterCRs: [5] }).rating).toBe('none');
  });
});
