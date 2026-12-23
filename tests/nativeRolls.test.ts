import { describe, expect, it, vi } from 'vitest';
import { initialNativeSheet } from '../utils/nativeSheet';
import { bladesRoll, kidCheck, powerRoll, resistanceRating } from '../utils/nativeSheet/rolls';

describe('sheet rolls', () => {
  it('uses the lower of two dice at zero dots and never awards a critical at zero', () => {
    expect(bladesRoll(0, () => 6).result).toBe('Full success');
    expect(bladesRoll(0, vi.fn().mockReturnValueOnce(6).mockReturnValueOnce(2)).total).toBe(2);
    expect(bladesRoll(2, () => 6).result).toBe('Critical');
    expect(bladesRoll(2, () => 5).result).toMatch(/consequence/);
  });

  it('counts actions with a first dot in each resistance', () => {
    const sheet = initialNativeSheet('blades-in-the-dark');
    Object.assign(sheet.stats, { finesse: 3, skirmish: 2, study: 2 });
    expect(resistanceRating(sheet, 'Prowess')).toBe(2);
    expect(resistanceRating(sheet, 'Resolve')).toBe(0);
    expect(bladesRoll(2, () => 6, true).result).toMatch(/Clear 1 stress/);
    expect(bladesRoll(1, () => 4, true).result).toMatch(/2 stress/);
  });

  it('explodes only on the face value, then adds age once', () => {
    const die = vi.fn().mockReturnValueOnce(6).mockReturnValueOnce(6).mockReturnValueOnce(5);
    expect(kidCheck(6, 'Teen', 'fight', false, die)).toMatchObject({ dice: [6, 6, 5], total: 18 });
    expect(kidCheck(6, 'Adult', 'fight', false, () => 5).total).toBe(5);
    expect(kidCheck(20, 'Adult', 'brains', true, die)).toMatchObject({ dice: [], total: 11 });
    expect(die).toHaveBeenCalledTimes(3);
  });

  it('resolves tier boundaries, shifts double edges, and keeps natural 19 at tier 3', () => {
    expect(powerRoll(1, 0, false, () => 5).result).toBe('Tier 1');
    expect(powerRoll(0, 0, true, () => 5).result).toBe('Tier 2');
    expect(powerRoll(1, 1, false, () => 7)).toMatchObject({ total: 17, result: 'Tier 3' });
    expect(powerRoll(-2, 2, false, () => 5)).toMatchObject({ total: 8, result: 'Tier 2' });
    expect(powerRoll(4, -2, false, () => 7).result).toBe('Tier 2');
    const natural = vi.fn().mockReturnValueOnce(9).mockReturnValueOnce(10);
    expect(powerRoll(-4, -2, false, natural).result).toContain('Tier 3');
  });
});
