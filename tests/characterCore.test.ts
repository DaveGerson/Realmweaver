import { describe, expect, it } from 'vitest';
import type { PlayerCharacter } from '../types';
import {
  applyCoreIdentityToPc,
  createCharacterFork,
  extractCharacterCoreFromPc,
} from '../utils/characterCore';

function samplePc(): PlayerCharacter {
  return {
    id: 'pc-lyra',
    playerName: 'Alex',
    characterSocial: {
      characterName: 'Lyra Vance',
      background: 'Sage',
      species: 'Elf',
      personality: 'Curious and relentless',
      appearance: 'Silver cloak',
      backstory: 'Exiled archivist from the glass spire',
      ideals: 'Truth above comfort',
      bonds: 'Owes a debt to the Lantern Guild',
      flaws: 'Never turns down a sealed ledger',
    },
    characterStatistics: {
      classes: { charClass: 'Wizard', level: 5 },
      attributes: {
        strength: 8,
        dexterity: 14,
        constitution: 12,
        intelligence: 18,
        wisdom: 13,
        charisma: 10,
      },
      skills: {
        acrobatics: 'none',
        animal_handling: 'none',
        arcana: 'proficient',
        athletics: 'none',
        deception: 'none',
        history: 'proficient',
        insight: 'none',
        intimidation: 'none',
        investigation: 'expertise',
        medicine: 'none',
        nature: 'none',
        perception: 'none',
        performance: 'none',
        persuasion: 'none',
        religion: 'none',
        sleight_of_hand: 'none',
        stealth: 'none',
        survival: 'none',
      },
      actions: ['Fire Bolt'],
      specialActions: ['Arcane Recovery'],
    },
  };
}

describe('P4 Character Core & Character Fork', () => {
  it('extracts a portable CharacterCore and forks it independently across Game Systems', () => {
    const pc = samplePc();
    const core = extractCharacterCoreFromPc(pc, '2026-11-28T00:00:00.000Z');
    expect(core.id).toBe('core:pc-lyra');
    expect(core.name).toBe('Lyra Vance');
    expect(core.playerName).toBe('Alex');

    const dndFork = createCharacterFork(core, {
      gameSystemId: 'dnd5e-2024',
      campaignId: 'camp-1',
      tableId: 'table-main',
      sheetData: { level: 5, hp: 28 },
      nowIso: '2026-11-28T00:00:00.000Z',
    });
    const bladesFork = createCharacterFork(core, {
      gameSystemId: 'blades-in-the-dark',
      campaignId: 'camp-heist',
      tableId: 'table-prologue',
      sheetData: { playbook: 'Whisper', stress: 2 },
      nowIso: '2026-11-28T00:00:00.000Z',
    });

    expect(dndFork.coreId).toBe(core.id);
    expect(bladesFork.coreId).toBe(core.id);
    expect(dndFork.gameSystemId).toBe('dnd5e-2024');
    expect(bladesFork.gameSystemId).toBe('blades-in-the-dark');

    // Mutating one fork's sheetData never leaks into the other.
    dndFork.sheetData.hp = 12;
    expect(bladesFork.sheetData).toEqual({ playbook: 'Whisper', stress: 2 });
  });

  it('projects CharacterCore narrative edits onto a PC without altering mechanics', () => {
    const pc = samplePc();
    const core = extractCharacterCoreFromPc(pc, '2026-11-28T00:00:00.000Z');
    const updated = applyCoreIdentityToPc(pc, {
      ...core,
      name: 'Lyra of the Glass Spire',
      bonds: 'Sworn ally of the Lantern Guild',
    });
    expect(updated.characterSocial.characterName).toBe('Lyra of the Glass Spire');
    expect(updated.characterSocial.bonds).toBe('Sworn ally of the Lantern Guild');
    expect(updated.characterStatistics).toEqual(pc.characterStatistics);
  });

  it('deep-clones nested sheetData and PC subtrees and stays idempotent across round-trips', () => {
    const sharedInput = {
      stats: { hp: 28, spellSlots: { 1: 4, 2: 3 } },
      inventory: [{ id: 'item-1', name: 'Amber Wand', charges: 5 }],
    };
    const pcWithStory: PlayerCharacter = {
      ...samplePc(),
      playerFlags: ['mystery', 'lore'],
      storyProfile: {
        version: 1,
        background: 'Sage',
        origin: 'Glass Spire',
        ideals: 'Truth above comfort',
        bonds: 'Story bond overrides social bond',
        flaws: 'Story flaw',
        sharedWithDm: true,
        ties: [
          {
            id: 'tie-1',
            label: 'Master Orin',
            relationship: 'Mentor',
            note: 'Missing since the siege',
            sharedWithDm: true,
            loreRef: { snapshotHash: 'snap-1', entityId: 'npc-orin' },
          },
        ],
      },
    };

    const t0 = '2026-11-28T00:00:00.000Z';
    const core1 = extractCharacterCoreFromPc(pcWithStory, t0);
    expect(core1.bonds).toBe('Story bond overrides social bond');
    expect(core1.backstory).toBe('Exiled archivist from the glass spire');

    const forkA = createCharacterFork(core1, {
      gameSystemId: '  DND5E-2024  ',
      tableId: '   ',
      campaignId: '   ',
      notes: '   ',
      sheetData: sharedInput,
      nowIso: t0,
    });
    const forkB = createCharacterFork(core1, {
      gameSystemId: '',
      tableId: 'table-2',
      notes: 'Prologue flashback',
      sheetData: sharedInput,
      nowIso: t0,
    });

    expect(forkA.id).toBe('fork:core:pc-lyra:dnd5e-2024');
    expect(forkA.tableId).toBeUndefined();
    expect(forkA.campaignId).toBeUndefined();
    expect(forkA.notes).toBeUndefined();
    expect(forkB.id).toBe('fork:core:pc-lyra:table-2');
    expect(forkB.gameSystemId).toBe('dnd5e-2024');
    expect(forkB.notes).toBe('Prologue flashback');

    // Deep mutation on forkA and original input must NEVER leak into forkB.
    (forkA.sheetData.stats as { hp: number; spellSlots: Record<number, number> }).hp = 1;
    (forkA.sheetData.stats as { spellSlots: Record<number, number> }).spellSlots[1] = 0;
    (forkA.sheetData.inventory as Array<{ charges: number }>)[0].charges = 0;
    sharedInput.stats.hp = 999;
    sharedInput.inventory.push({ id: 'item-2', name: 'Leak', charges: 1 });

    expect(forkB.sheetData).toEqual({
      stats: { hp: 28, spellSlots: { 1: 4, 2: 3 } },
      inventory: [{ id: 'item-1', name: 'Amber Wand', charges: 5 }],
    });

    // Idempotency: extract -> apply -> extract -> apply stabilizes cleanly and isolates nested arrays.
    const pc1 = applyCoreIdentityToPc(pcWithStory, core1);
    const core2 = extractCharacterCoreFromPc(pc1, t0);
    const pc2 = applyCoreIdentityToPc(pc1, core2);
    expect(core2).toEqual(core1);
    expect(pc2).toEqual(pc1);

    pc1.characterStatistics.actions.push('Shield');
    pc1.playerFlags?.push('intrigue');
    if (pc1.storyProfile?.ties[0]?.loreRef) {
      pc1.storyProfile.ties[0].loreRef.entityId = 'mutated';
    }
    expect(pcWithStory.characterStatistics.actions).toEqual(['Fire Bolt']);
    expect(pcWithStory.playerFlags).toEqual(['mystery', 'lore']);
    expect(pcWithStory.storyProfile?.ties[0]?.loreRef?.entityId).toBe('npc-orin');

    // Missing optional fields & already-prefixed core id stay total and idempotent.
    const barePc: PlayerCharacter = {
      ...samplePc(),
      id: 'core:pc-guest',
      playerName: '   ',
    };
    const bareCore = extractCharacterCoreFromPc(barePc, t0);
    expect(bareCore.id).toBe('core:pc-guest');
    expect(bareCore.playerName).toBeUndefined();
    const bareApplied = applyCoreIdentityToPc(barePc, bareCore);
    expect(bareApplied.storyProfile).toBeUndefined();
    expect(extractCharacterCoreFromPc(bareApplied, t0)).toEqual(bareCore);
  });
});
