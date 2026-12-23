import { describe, expect, it } from 'vitest';
import { readBuild } from '@/utils/build5e/readBuild';
import { identityOnly, SRD_CLASSES, srdDraft } from '@/utils/build5e/systemConversion';
import { initialNativeSheet } from '@/utils/nativeSheet';
import { createDefaultPlayerCharacter } from '@/utils/entityUtils';

describe('portable characters at a 2024 table', () => {
  it('starts each SRD class with playable, editable numbers through level 20', () => {
    for (const name of SRD_CLASSES) {
      for (let level = 1; level <= 20; level++) {
        const b = readBuild(srdDraft(name, level));
        expect(b?.classes[0]).toMatchObject({ name, level });
        expect(b?.hpMax).toBeGreaterThan(0);
        expect(b?.ac).toBeGreaterThan(0);
      }
    }
    expect(srdDraft('Monk', 1, { str: 8, dex: 1, con: 10, wis: 1, int: 12, cha: 14 }).ac).toBe(5);
    expect(srdDraft('Wizard', 5).slots.map((s) => s.max)).toEqual([4, 3, 2]);
    expect(srdDraft('Warlock', 3).slots[0]).toMatchObject({ level: 2, max: 2, pact: true });
    expect(srdDraft('Barbarian', 1).hpMax).toBeGreaterThan(srdDraft('Wizard', 1).hpMax);
    expect(() => srdDraft('Rogue', 21)).toThrow();
  });
  it('moves only identity and story when a hero changes systems', () => {
    const pc = { ...createDefaultPlayerCharacter(), id: 'copy' };
    pc.characterSocial.characterName = 'Vale';
    pc.mechanicalBuild = srdDraft('Wizard', 5);
    pc.mechanicalBuild.species = { id: 'sp-1', name: 'Elf' };
    pc.storyProfile = {
      version: 1,
      background: '',
      origin: '',
      ideals: '',
      bonds: '',
      flaws: '',
      backstory: 'From the coast',
      sharedWithDm: true,
      ties: [],
    };
    const sheet = initialNativeSheet('blades-in-the-dark');
    sheet.gear = ['Salt pouch'];
    sheet.tracks.stress = 5;
    pc.nativeSheets = { [sheet.system]: sheet };
    const next = identityOnly(pc, 'draw-steel');
    expect(next.characterSocial.characterName).toEqual('Vale');
    expect(next.characterSocial.species).toBe('Elf');
    expect(next.storyProfile?.backstory).toEqual('From the coast');
    expect(next.nativeSheets?.['draw-steel']?.gear).toEqual([]);
    expect(next.mechanicalBuild).toBeUndefined();
    expect(next.nativeSheets?.['blades-in-the-dark']).toBeUndefined();
    expect(pc.mechanicalBuild.hpMax).toBeGreaterThan(0);
    expect(sheet.tracks.stress).toBe(5);
  });
});
