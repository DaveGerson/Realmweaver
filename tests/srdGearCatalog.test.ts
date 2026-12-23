import { describe, expect, it } from 'vitest';
import type { MechanicalBuild } from '../types/MechanicalBuild';
import { readBuild } from '../utils/build5e/readBuild';
import { srdRef } from '../utils/build5e/srd';
import {
  SRD_ADVENTURING_GEAR,
  SRD_ARMORS,
  SRD_GEAR_CATALOG,
  SRD_SHIELD,
  SRD_WEAPONS,
  findSrdGearByName,
  searchSrdGear,
  suggestAttackForWeapon,
  suggestSpellAttack,
} from '../utils/build5e/srdGear';

const SAMPLE_BUILD: MechanicalBuild = readBuild({
  format: 'rw.pc-build-5e/1',
  classes: [{ id: 'c1', name: 'Fighter', level: 5 }],
  abilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
  casting: [{ id: 'cast1', className: 'Wizard', ability: 'int' }],
  hpMax: 44,
  ac: 18,
  speed: '30 ft',
  hitDice: '5d10',
})!;

describe('SRD 5.2.1 static equipment catalog', () => {
  it('contains all 12 armors, Shield, all 38 weapons, and >= 30 common gear items', () => {
    expect(SRD_ARMORS).toHaveLength(12);
    expect(SRD_SHIELD.name).toBe('Shield');
    expect(SRD_SHIELD.acBonus).toBe(2);
    expect(SRD_WEAPONS).toHaveLength(38);
    expect(SRD_ADVENTURING_GEAR.length).toBeGreaterThanOrEqual(30);
    expect(SRD_GEAR_CATALOG.length).toBe(12 + 1 + 38 + SRD_ADVENTURING_GEAR.length);
  });

  it('links every armor, shield, and weapon ref to srdNames.json', () => {
    for (const armor of SRD_ARMORS) {
      expect(armor.ref, armor.name).toBe(srdRef('equipment', armor.name));
    }
    expect(SRD_SHIELD.ref).toBe(srdRef('equipment', 'Shield'));
    for (const weapon of SRD_WEAPONS) {
      expect(weapon.ref, weapon.name).toBe(srdRef('equipment', weapon.name));
    }
    expect(findSrdGearByName('Bag of Holding')?.ref).toBe(srdRef('magic_item', 'Bag of Holding'));
  });

  it('ranks exact and prefix matches cleanly via searchSrdGear', () => {
    const bowHits = searchSrdGear('longbow', 5);
    expect(bowHits[0]?.name).toBe('Longbow');

    const potionHits = searchSrdGear('potion', 6);
    expect(potionHits.some((p) => p.name === 'Potion of Healing')).toBe(true);
    expect(potionHits.some((p) => p.name === 'Potion of Greater Healing')).toBe(true);
  });

  it('suggests accurate to-hit, damage, and 2024 mastery notes for melee, finesse, and ranged weapons', () => {
    const longsword = findSrdGearByName('Longsword');
    expect(longsword?.kind).toBe('weapon');
    if (longsword?.kind === 'weapon') {
      const atk = suggestAttackForWeapon(longsword, SAMPLE_BUILD);
      expect(atk).toEqual({
        name: 'Longsword',
        toHit: '+6',
        damage: '1d8+3 slashing',
        notes: 'Versatile (1d10), Mastery: Sap',
      });
    }

    const longbow = findSrdGearByName('Longbow');
    expect(longbow?.kind).toBe('weapon');
    if (longbow?.kind === 'weapon') {
      const atk = suggestAttackForWeapon(longbow, SAMPLE_BUILD);
      expect(atk).toEqual({
        name: 'Longbow',
        toHit: '+5',
        damage: '1d8+2 piercing',
        notes: 'Ammunition (150/600 ft), Heavy, Two-Handed, Mastery: Slow',
      });
    }

    const dagger = findSrdGearByName('Dagger');
    expect(dagger?.kind).toBe('weapon');
    if (dagger?.kind === 'weapon') {
      // STR (+3) > DEX (+2), so finesse uses +3
      expect(suggestAttackForWeapon(dagger, SAMPLE_BUILD).toHit).toBe('+6');
    }

    expect(suggestSpellAttack(SAMPLE_BUILD)).toEqual({
      toHit: '+3',
      notes: 'Spell attack',
    });
  });
});
