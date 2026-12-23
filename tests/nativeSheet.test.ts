import { describe, expect, it } from 'vitest';
import {
  exportNativeCharacter,
  importNativeCharacter,
  initialNativeSheet,
  nativeSheetErrors,
  readNativeSheet,
} from '../utils/nativeSheet';

describe('portable character sheets', () => {
  it.each(['kids-on-bikes', 'blades-in-the-dark', 'draw-steel'] as const)('round-trips a %s character without campaign internals', (system) => {
    const sheet = initialNativeSheet(system);
    sheet.gear.push('Lantern');
    sheet.abilities.push('Sense nearby magic');
    sheet.notes = 'The old district';
    const traits = { appearance: 'Bright eyes', ideals: 'Fairness', notes: 'Quiet', origin: 'River', allies: 'Rooks', details: 'Hopeful' };
    const original = { name: 'Rae', playerName: 'Jo', story: 'Lost at dawn', background: 'Sailor', traits, sheet };
    const local = { ...original, traits: { ...traits, ties: ['hidden'] }, id: 'do not transport', gmNotes: 'hidden' };
    const json = exportNativeCharacter(local);
    expect(importNativeCharacter(json)).toEqual(original);
    expect(json).not.toContain('hidden');
    expect(json).not.toContain('do not transport');
  });

  it('rejects a duplicate stat die, an unknown system and a missing action', () => {
    const kid = initialNativeSheet('kids-on-bikes');
    kid.stats.brawn = kid.stats.grit;
    expect(readNativeSheet(kid)).toBeNull();
    expect(nativeSheetErrors(kid).join(' ')).toMatch(/once/);
    expect(readNativeSheet({ ...kid, system: 'future' })).toBeNull();
    const scoundrel = initialNativeSheet('blades-in-the-dark');
    delete scoundrel.stats.prowl;
    expect(() => exportNativeCharacter({ name: 'Rae', sheet: scoundrel })).toThrow(/Prowl/);
  });

  it('allows negative stamina and negative heroic resources but rejects overfilled tracks', () => {
    const hero = initialNativeSheet('draw-steel');
    hero.tracks.stamina = -1;
    hero.tracks.heroicResource = -3;
    expect(readNativeSheet(hero)).toEqual(hero);
    hero.tracks.recoveries = hero.tracks.maxRecoveries + 1;
    expect(readNativeSheet(hero)).toBeNull();
  });

  it('refuses malformed exports without guessing which system they belong to', () => {
    const character = { name: 'Zed', sheet: initialNativeSheet('blades-in-the-dark') };
    const json = exportNativeCharacter(character);
    const raw = JSON.parse(json);
    expect(() => importNativeCharacter('[')).toThrow(/JSON/);
    expect(() => importNativeCharacter(JSON.stringify({ ...raw, name: ' ' }))).toThrow(/name/i);
    expect(() => importNativeCharacter(JSON.stringify({ ...raw, format: 'rw.unknown/1' }))).toThrow();
    expect(readNativeSheet({ ...raw.sheet, gear: [{ name: 'Stash' }] })).toBeNull();
    expect(readNativeSheet({ ...raw.sheet, tracks: { ...raw.sheet.tracks, stress: '3' } })).toBeNull();
    expect(readNativeSheet({ ...raw.sheet, stats: { ...raw.sheet.stats, hunt: 5 } })).toBeNull();
  });
});
