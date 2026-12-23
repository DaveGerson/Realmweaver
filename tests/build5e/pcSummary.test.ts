/**
 * tests/build5e/pcSummary.test.ts — the one summary of a PC's build that lists, cards and
 * pickers read (plan S8): a class line, the total level and the hit point maximum.
 * `pcSummary` answers null for a PC without a readable build, so every reader keeps its own
 * legacy fallback (the `characterStatistics` it read before).
 */
import { describe, expect, it } from 'vitest';
import { pcSummary } from '../../utils/build5e/pcSummary';
import { sheetBuild, sheetPc } from '../fixtures/build5e/sheetBuild';

describe('pcSummary', () => {
  it('names each class with its level and then its subclass, as the host does, and totals the levels', () => {
    expect(pcSummary(sheetPc())).toMatchObject({
      classLine: 'Wizard 3 (Evoker) / Warlock 1',
      totalLevel: 4,
      hpMax: 22,
    });
  });

  it('reads one class without a subclass as "Name level"', () => {
    const build = sheetBuild({ classes: [{ id: 'bl-class-1', name: 'Fighter', level: 5 }] });
    expect(pcSummary(sheetPc(build))).toMatchObject({ classLine: 'Fighter 5', totalLevel: 5 });
  });

  it('carries the species and background names for cards that show them', () => {
    expect(pcSummary(sheetPc())).toMatchObject({ species: 'Human', background: 'Sage' });
    const bare = sheetBuild({ species: null, background: null });
    expect(pcSummary(sheetPc(bare))).toMatchObject({ species: '', background: '' });
  });

  it('is null for a PC with no build', () => {
    expect(pcSummary(sheetPc(null))).toBeNull();
    expect(pcSummary({ mechanicalBuild: null })).toBeNull();
  });

  it('is null for a build the page cannot read (never a half summary)', () => {
    expect(pcSummary({ mechanicalBuild: { format: 'rw.pc-build-5e/9' } })).toBeNull();
    expect(pcSummary({ mechanicalBuild: 'nonsense' })).toBeNull();
  });

  it('gives an empty class line and level 0 for a build with no classes', () => {
    const build = sheetBuild({ classes: [] });
    expect(pcSummary(sheetPc(build))).toMatchObject({ classLine: '', totalLevel: 0 });
  });

  it('leaves out the level of a class line that has none, and names a nameless class "Class"', () => {
    const build = sheetBuild({
      classes: [
        { id: 'bl-class-1', name: 'Rogue', level: 0 },
        { id: 'bl-class-2', name: '  ', level: 2 },
      ],
    });
    expect(pcSummary(sheetPc(build))?.classLine).toBe('Rogue / Class 2');
  });

  it('reads "Fighter 5 (Champion)", the host\'s wording, and keeps a level-less subclass', () => {
    const build = sheetBuild({
      classes: [
        { id: 'bl-class-1', name: 'Fighter', subclass: 'Champion', level: 5 },
        { id: 'bl-class-2', name: 'Wizard', subclass: 'Evoker', level: 0 },
      ],
    });
    expect(pcSummary(sheetPc(build))?.classLine).toBe('Fighter 5 (Champion) / Wizard (Evoker)');
  });

  it('reads a missing or negative hit point maximum as 0', () => {
    expect(pcSummary(sheetPc(sheetBuild({ hpMax: -4 })))?.hpMax).toBe(0);
    expect(pcSummary(sheetPc(sheetBuild({ hpMax: 0 })))?.hpMax).toBe(0);
  });
});
