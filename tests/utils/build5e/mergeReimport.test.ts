import { describe, expect, it } from 'vitest';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import type { PlayerCharacter, StoryProfile } from '../../../types/index';
import { addLine } from '../../../utils/build5e/editLists';
import { importPages, type ManifestDraft } from '../../../utils/build5e/import';
import { planBuildReimport } from '../../../utils/build5e/mergeReimport';
import { updateFromDraft } from '../../../utils/build5e/importPlan';
import { readBuild, unreadLines } from '../../../utils/build5e/readBuild';
import { createStoryProfile } from '../../../utils/storyProfile';
import { sheetBuild, sheetPc } from '../../fixtures/build5e/sheetBuild';
import { SYNTHETIC_MARTIAL_EXPECTED } from '../../fixtures/build5e/syntheticManifests';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
  }
  return value;
}

/** Builds a synthetic Level 5 Wizard / Warlock `ManifestDraft` (total level 4 -> 5, +8 Max HP). */
function makeLevelUpCasterDraft(overrides: Partial<MechanicalBuild> = {}): ManifestDraft {
  const base = sheetBuild({
    imported: {
      manifestId: '',
      fileName: 'test-wizard-lvl5.pdf',
      sha256: 'b'.repeat(64),
      at: '2026-11-01T12:00:00.000Z',
    },
    xp: '6500 XP',
    classes: [
      {
        id: 'class-p1l3',
        source: 'p1 l3',
        ref: 'srd521.class.wizard',
        book: 'PHB-2024 172',
        name: 'Wizard',
        subclass: 'Evoker',
        level: 4,
      },
      {
        id: 'class-p1l3~2',
        source: 'p1 l3',
        name: 'Warlock',
        subclass: 'Fiend Patron',
        level: 1,
      },
    ],
    abilities: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 14 },
    saves: { str: false, dex: false, con: true, int: true, wis: true, cha: false },
    skills: {
      ...sheetBuild().skills,
      perception: 'proficient',
    },
    hpMax: 30,
    ac: 13,
    speed: '35 ft.',
    hitDice: '4d6 + 1d8',
    printed: {
      abilityMods: { int: 4, dex: 2, con: 2 },
      saves: { int: 7, wis: 4, con: 5 },
      skills: {},
      passives: { perception: 14, insight: 12, investigation: 17 },
      proficiencyBonus: 3,
      ac: 13,
      casting: [
        { className: 'Wizard', saveDc: 15, attackBonus: 7 },
        { className: 'Warlock', saveDc: 13, attackBonus: 5 },
      ],
    },
    features: [
      ...sheetBuild().features,
      {
        id: 'feature-p2l15',
        source: 'p2 l15',
        group: 'feat',
        name: 'War Caster',
        book: 'PHB-2024 209',
        text: 'Advantage on Constitution saves to maintain Concentration.',
      },
      {
        id: 'feature-p2l18',
        source: 'p2 l18',
        group: 'class',
        name: 'Ability Score Improvement',
        book: 'PHB-2024 173',
        text: 'Increase Intelligence and Constitution.',
      },
    ],
    slots: [
      { id: 'slot-p3l6', level: 1, max: 4, pact: false },
      { id: 'slot-p3l14', level: 2, max: 3, pact: false },
      { id: 'slot-p3l20', level: 1, max: 1, pact: true },
    ],
    spells: [
      ...sheetBuild().spells.map((s) =>
        // Simulate D&D Beyond PDF printing class spells >= 1st level as `O` (`listed`) unless newly prepared/always.
        s.name === 'Shield' ? { ...s, state: 'listed' as const } : s,
      ),
      {
        id: 'spell-p3l28',
        source: 'p3 l28',
        name: 'Misty Step',
        ref: 'srd521.spell.misty_step',
        book: 'PHB-2024 299',
        level: 2,
        from: 'Wizard',
        state: 'prepared',
        saveOrAttack: '',
        castingTime: '1BA',
        range: 'Self',
        components: 'V',
        duration: 'Instantaneous',
        notes: '',
      },
      {
        id: 'spell-p3l29',
        source: 'p3 l29',
        name: 'Scorching Ray',
        ref: 'srd521.spell.scorching_ray',
        book: 'PHB-2024 313',
        level: 2,
        from: 'Fiend Patron',
        state: 'always',
        saveOrAttack: '+5',
        castingTime: '1A',
        range: '120 ft.',
        components: 'V/S',
        duration: 'Instantaneous',
        notes: '',
      },
    ],
    resources: [
      {
        id: 'resource-p2l20',
        source: 'p2 l20',
        name: 'Arcane Recovery',
        max: 2,
        recharge: 'long',
        note: 'Recover up to 2 slot levels on a Short Rest',
      },
      {
        id: 'resource-p2l21',
        source: 'p2 l21',
        name: 'Dark One’s Blessing',
        max: 4,
        recharge: 'other',
        note: 'Temporary HP when reducing a foe to 0 HP',
      },
    ],
    // Simulate D&D Beyond 2024 PDF export with no equipped column (all items `equipped: false` + `inventory.equipped` issue)
    // and where a mundane PDF item ("Rations") was sold/dropped before exporting.
    inventory: [
      {
        id: 'bl-item-1',
        source: 'p2 l30',
        name: 'Backpack',
        ref: 'srd521.equipment.backpack',
        quantity: 1,
        weight: '5 lb.',
        equipped: false,
        attuned: false,
        storyItem: false,
      },
      {
        id: 'bl-item-3',
        source: 'p2 l32',
        name: 'Ring of Tides',
        book: 'DMG-2024 300',
        quantity: 1,
        weight: '--',
        equipped: false,
        attuned: false,
        storyItem: false,
      },
    ],
    issues: [
      {
        id: 'prepared-wizard',
        kind: 'prepared',
        category: 'choice_missing',
        path: 'spells.Wizard',
        detail: 'Choose the Wizard spells you have prepared.',
        status: 'open',
      },
      {
        id: 'equip-unknown',
        kind: 'other',
        category: 'source_missing',
        path: 'inventory.equipped',
        detail: 'The PDF prints no equipped column.',
        status: 'open',
      },
    ],
    ...overrides,
  });

  const story: StoryProfile = {
    ...createStoryProfile(),
    sharedWithDm: true,
    background: 'Sage of the Lantern Archive',
    ideals: 'Knowledge belongs in open hands.',
    bonds: 'The Salt Tower library.',
    flaws: 'Always reads the forbidden footnote.',
    backstory: 'Imported PDF backstory text that should not overwrite campaign prose.',
    notes: 'Imported PDF notes.',
  };

  return {
    identity: { characterName: 'PDF Renamed Wizard', playerName: 'PDF Player' },
    build: base,
    story,
    storyFlags: [],
    report: {
      pages: 5,
      lines: 120,
      placed: 95,
      story: 12,
      boilerplate: 13,
      unplaced: 0,
      srdLinked: 14,
      observedNotFound: 0,
    },
  };
}

describe('planBuildReimport (utils/build5e/mergeReimport)', () => {
  it('updates leveled 5.5e numbers, slots, resources, features, and spells while preserving Quartermaster & manual lines', () => {
    // Existing Level 4 build with:
    // - A sold baseline PDF item ("Rations", `source: 'p2 l35'`) that was dropped in Level 5
    // - A Quartermaster `house.*` forged item + weapon + resource + feature
    // - A manually added player item via `addLine`
    // - A `storyItem: true` item ("Lighthouse Key") from the earlier PDF
    // - Settled `prepared` Wizard issue and `Shield` chosen as `prepared`
    let existingBuild = sheetBuild({
      inventory: [
        ...sheetBuild().inventory,
        {
          id: 'bl-item-rations',
          source: 'p2 l35',
          name: 'Rations',
          quantity: 5,
          weight: '10 lb.',
          equipped: false,
          attuned: false,
          storyItem: false,
        },
        {
          id: 'inv-sunblade-of-dawn',
          ref: 'house.sunblade_of_dawn',
          edited: true,
          name: 'Sunblade of Dawn',
          quantity: 1,
          weight: '3 lb.',
          equipped: true,
          attuned: true,
          storyItem: true,
        },
      ],
      attacks: [
        ...sheetBuild().attacks,
        {
          id: 'atk-sunblade-of-dawn',
          ref: 'house.sunblade_of_dawn',
          edited: true,
          name: 'Sunblade of Dawn',
          toHit: '+7',
          damage: '1d8+4 radiant',
          notes: 'Finesse, Versatile (1d10)',
        },
      ],
      resources: [
        ...sheetBuild().resources,
        {
          id: 'res-sunblade-charges',
          edited: true,
          name: 'Sunblade Charges',
          max: 3,
          recharge: 'long',
          note: 'Regains expended charges at dawn',
        },
      ],
      features: [
        ...sheetBuild().features,
        {
          id: 'feat-harbor-boon',
          edited: true,
          group: 'other',
          name: 'Harbor Warden Boon',
          text: 'Advantage on checks to navigate coastal fog.',
        },
      ],
      spells: [
        ...sheetBuild().spells,
        {
          id: 'spell-tidecall',
          ref: 'house.tidecall',
          edited: true,
          name: 'Tidecall',
          level: 1,
          from: 'Quartermaster',
          state: 'always',
          saveOrAttack: 'STR 13',
          castingTime: '1A',
          range: '60 ft.',
          components: 'V/S',
          duration: 'Instantaneous',
          notes: '1/LR',
        },
      ],
      issues: sheetBuild().issues.map((issue) =>
        issue.kind === 'prepared' ? { ...issue, status: 'settled' as const } : issue,
      ),
    });
    existingBuild = addLine(existingBuild, 'inventory', {
      name: 'Guild Signet Ring',
      quantity: 1,
      weight: '--',
      equipped: true,
      attuned: false,
      storyItem: false,
    });

    const existingPc = deepFreeze({
      ...sheetPc(existingBuild),
      id: 'pc-discovery-anchor-1',
      playerFlags: ['loves arcane mysteries'],
      characterSocial: {
        ...sheetPc().characterSocial,
        characterName: 'Aurelia Dawnweaver',
        backstory: 'Apprenticed beneath the Brass Observatory.',
      },
      storyProfile: {
        ...createStoryProfile(),
        sharedWithDm: true,
        backstory: 'Swore an oath at Session 3.',
        notes: 'Carries the Archmage cipher.',
        ties: [
          {
            id: 'tie-archmage',
            label: 'Archmage Velis',
            relationship: 'Mentor',
            note: 'Missing since the eclipse.',
            sharedWithDm: true,
            localEntityId: 'npc-velis-1',
          },
        ],
      },
      portraitUrl: '/portraits/aurelia.webp',
      aliases: ['Lia', 'The Lantern Bearer'],
    } as PlayerCharacter & { portraitUrl: string; aliases: string[] });

    const draft = deepFreeze(makeLevelUpCasterDraft());
    const { mergedBuild, mergedPcPatch, diffSummary } = planBuildReimport(existingPc, draft);

    // 1. Leveled numbers, slots, resources, features & spells updated from PDF
    expect(diffSummary.oldLevel).toBe(4);
    expect(diffSummary.newLevel).toBe(5);
    expect(diffSummary.levelDelta).toBe(1);
    expect(diffSummary.oldMaxHp).toBe(22);
    expect(diffSummary.newMaxHp).toBe(30);
    expect(diffSummary.maxHpDelta).toBe(8);
    expect(diffSummary.oldProficiencyBonus).toBe(2);
    expect(diffSummary.newProficiencyBonus).toBe(3);
    expect(diffSummary.abilityChanges).toEqual([
      { ability: 'con', from: 13, to: 14, delta: 1 },
      { ability: 'int', from: 16, to: 18, delta: 2 },
    ]);
    expect(diffSummary.addedFeatures).toEqual(['War Caster', 'Ability Score Improvement']);
    expect(diffSummary.addedSpells).toEqual(['Misty Step', 'Scorching Ray']);
    expect(diffSummary.updatedSlots).toEqual([{ level: 2, pact: false, oldMax: null, newMax: 3 }]);
    expect(diffSummary.updatedResources).toEqual([
      { name: 'Arcane Recovery', oldMax: 1, newMax: 2, recharge: 'long' },
      { name: 'Dark One’s Blessing', oldMax: null, newMax: 4, recharge: 'other' },
    ]);

    expect(mergedBuild.hpMax).toBe(30);
    expect(mergedBuild.ac).toBe(13);
    expect(mergedBuild.speed).toBe('35 ft.');
    expect(mergedBuild.hitDice).toBe('4d6 + 1d8');
    expect(mergedBuild.saves.con).toBe(true);
    expect(mergedBuild.skills.perception).toBe('proficient');

    // 2. Custom / Quartermaster / manual / story lines preserved; dropped baseline PDF item removed
    const invNames = mergedBuild.inventory.map((i) => i.name);
    expect(invNames).toContain('Sunblade of Dawn');
    expect(invNames).toContain('Guild Signet Ring');
    expect(invNames).toContain('Lighthouse Key');
    expect(invNames).not.toContain('Rations');
    expect(diffSummary.preservedCustomItems).toEqual([
      'Lighthouse Key',
      'Sunblade of Dawn',
      'Guild Signet Ring',
    ]);

    expect(mergedBuild.attacks.map((a) => a.name)).toContain('Sunblade of Dawn');
    expect(mergedBuild.resources.map((r) => r.name)).toContain('Sunblade Charges');
    expect(mergedBuild.features.map((f) => f.name)).toContain('Harbor Warden Boon');
    expect(mergedBuild.spells.map((s) => s.name)).toContain('Tidecall');

    // 3. Ambiguous PDF switches (`listed` spell, missing equipped column) preserved; newly prepared respected
    const shield = mergedBuild.spells.find((s) => s.name === 'Shield')!;
    const mistyStep = mergedBuild.spells.find((s) => s.name === 'Misty Step')!;
    const scorchingRay = mergedBuild.spells.find((s) => s.name === 'Scorching Ray')!;
    expect(shield.state).toBe('prepared');
    expect(mistyStep.state).toBe('prepared');
    expect(scorchingRay.state).toBe('always');
    expect(diffSummary.preservedPreparedSpells).toContain('Shield');

    const backpack = mergedBuild.inventory.find((i) => i.name === 'Backpack')!;
    const ring = mergedBuild.inventory.find((i) => i.name === 'Ring of Tides')!;
    expect(backpack.equipped).toBe(true);
    expect(ring.equipped).toBe(true);
    expect(ring.attuned).toBe(true);
    expect(diffSummary.preservedEquippedItems).toEqual(['Backpack', 'Ring of Tides']);

    // Settled `prepared` issue stays settled so character remains admission-ready
    const prepIssue = mergedBuild.issues.find((i) => i.kind === 'prepared')!;
    expect(prepIssue.status).toBe('settled');

    // 4. Twin-reader invariant: `readBuild` drops 0 lines
    expect(unreadLines(mergedBuild)).toBe(0);
    expect(readBuild(mergedBuild)).toEqual(mergedBuild);

    // 5. Narrative & SessionLog discovery identity untouched by default
    expect(Object.keys(mergedPcPatch)).toEqual(['mechanicalBuild']);
    const updatedPc = { ...existingPc, ...mergedPcPatch };
    expect(updatedPc.id).toBe('pc-discovery-anchor-1');
    expect(updatedPc.characterSocial.characterName).toBe('Aurelia Dawnweaver');
    expect(updatedPc.characterSocial.backstory).toBe('Apprenticed beneath the Brass Observatory.');
    expect(updatedPc.storyProfile).toEqual(existingPc.storyProfile);
    expect((updatedPc as { portraitUrl?: string }).portraitUrl).toBe('/portraits/aurelia.webp');
    expect((updatedPc as { aliases?: string[] }).aliases).toEqual(['Lia', 'The Lantern Bearer']);
    expect(updatedPc.playerFlags).toEqual(['loves arcane mysteries']);
  });

  it('parses a real synthetic D&D Beyond 5.5e PDF (`importPages`) for a Fighter 4 -> 5 level-up and survives chained re-imports', () => {
    const imported = importPages(SYNTHETIC_MARTIAL_EXPECTED.pages, {
      fileName: 'hadrek-fighter5.pdf',
      sha256: 'c'.repeat(64),
    });
    expect('error' in imported).toBe(false);
    if ('error' in imported) return;

    // Build a Fighter 4 baseline from the imported Fighter 5 build, plus a Quartermaster item whose id collides!
    const collidingId = imported.build.inventory[0].id;
    const fighter4: MechanicalBuild = {
      ...imported.build,
      classes: imported.build.classes.map((c) => ({ ...c, level: 4 })),
      hpMax: imported.build.hpMax - 9,
      hitDice: '4d10',
      features: imported.build.features.filter((f) => f.name !== 'Extra Attack'),
      resources: imported.build.resources.map((r) =>
        r.name === 'Second Wind' ? { ...r, max: 2 } : r,
      ),
      inventory: [
        ...imported.build.inventory.slice(1),
        {
          id: collidingId,
          // Older PDF story item whose id (`imp-*`) is reused by a different row in the new PDF:
          source: 'p2 l9',
          name: 'Wayfinder Compass',
          quantity: 1,
          weight: '1 lb.',
          equipped: false,
          attuned: false,
          storyItem: true,
        },
        {
          id: 'house.stormforged_buckler',
          ref: 'house.stormforged_buckler',
          name: 'Stormforged Buckler',
          quantity: 1,
          weight: '6 lb.',
          equipped: true,
          attuned: false,
          storyItem: false,
        },
      ],
    };

    const pc4 = sheetPc(fighter4, { id: 'pc-hadrek' });
    const step5 = planBuildReimport(pc4, imported);

    expect(step5.diffSummary.oldLevel).toBe(4);
    expect(step5.diffSummary.newLevel).toBe(5);
    expect(step5.diffSummary.maxHpDelta).toBe(9);
    expect(step5.diffSummary.addedFeatures).toContain('Extra Attack');
    expect(step5.diffSummary.updatedResources).toContainEqual({
      name: 'Second Wind',
      oldMax: 2,
      newMax: 3,
      recharge: 'long',
    });
    expect(step5.diffSummary.preservedCustomItems).toEqual([
      'Wayfinder Compass',
      'Stormforged Buckler',
    ]);
    expect(unreadLines(step5.mergedBuild)).toBe(0);

    // Chained Level 5 -> Level 6 re-import keeps both preserved items without duplicating or dropping them!
    const fighter6Build: MechanicalBuild = {
      ...imported.build,
      classes: imported.build.classes.map((c) => ({ ...c, level: 6 })),
      hpMax: 58,
      hitDice: '6d10',
    };
    const pc5 = { ...pc4, ...step5.mergedPcPatch };
    const step6 = planBuildReimport(pc5, fighter6Build);

    expect(step6.diffSummary.oldLevel).toBe(5);
    expect(step6.diffSummary.newLevel).toBe(6);
    expect(step6.mergedBuild.inventory.filter((i) => i.name === 'Wayfinder Compass')).toHaveLength(1);
    expect(step6.mergedBuild.inventory.filter((i) => i.name === 'Stormforged Buckler')).toHaveLength(1);
    expect(unreadLines(step6.mergedBuild)).toBe(0);
  });

  it('fills only blank story fields when `overwriteEmptyStory: true`, never overwriting written text, ties, portrait, aliases, or id', () => {
    const pc = {
      ...sheetPc(),
      id: 'pc-story-safe',
      playerName: 'Unknown Player',
      characterSocial: {
        ...sheetPc().characterSocial,
        characterName: 'Existing Hero',
        backstory: 'Campaign-written backstory stays.',
        ideals: '',
      },
      storyProfile: {
        ...createStoryProfile(),
        sharedWithDm: false,
        backstory: 'Campaign storyProfile backstory stays.',
        ideals: '',
        notes: '',
        ties: [
          {
            id: 'tie-1',
            label: 'Captain Rowan',
            relationship: 'Ally',
            note: 'Saved at Redford.',
            sharedWithDm: true,
            localEntityId: 'npc-rowan',
          },
        ],
      },
      portraitUrl: '/img/hero.png',
      aliases: ['Redford Shield'],
    } as PlayerCharacter & { portraitUrl: string; aliases: string[] };

    const draft = makeLevelUpCasterDraft();
    const { mergedPcPatch } = planBuildReimport(pc, draft, { overwriteEmptyStory: true });

    const next = { ...pc, ...mergedPcPatch };
    expect(next.id).toBe('pc-story-safe');
    expect(next.playerName).toBe('PDF Player'); // filled placeholder
    expect(next.characterSocial.characterName).toBe('Existing Hero'); // non-empty kept
    expect(next.characterSocial.backstory).toBe('Campaign-written backstory stays.'); // non-empty kept
    expect(next.characterSocial.ideals).toBe('Knowledge belongs in open hands.'); // empty filled
    expect(next.storyProfile?.backstory).toBe('Campaign storyProfile backstory stays.'); // non-empty kept
    expect(next.storyProfile?.ideals).toBe('Knowledge belongs in open hands.'); // empty filled
    expect(next.storyProfile?.notes).toBe('Imported PDF notes.'); // empty filled
    expect(next.storyProfile?.ties).toEqual(pc.storyProfile.ties); // GM ties untouched
    expect((next as { portraitUrl?: string }).portraitUrl).toBe('/img/hero.png');
    expect((next as { aliases?: string[] }).aliases).toEqual(['Redford Shield']);
  });

  it.each([
    [3100, 0, 3100],
    [3100, '2,700 XP', 3100],
    ['3,100 XP', 3000, '3,100 XP'],
    ['Milestone', 6500, 'Milestone'],
    [3100, '6,500 XP', '6,500 XP'],
  ] as const)('refreshing %s from %s XP preserves progress in both PDF paths', (current, incoming, expected) => {
    const pc = sheetPc(sheetBuild({ xp: current }));
    const draft = makeLevelUpCasterDraft({ xp: incoming });
    expect(planBuildReimport(pc, draft).mergedBuild.xp).toBe(expected);
    expect(updateFromDraft(pc, draft, { replaceStory: false }).mechanicalBuild.xp).toBe(expected);
  });

  it('refuses a different linked character even when the draft uses the same name', () => {
    const pc = sheetPc(sheetBuild({ ddbCharacterId: '1234' }));
    const draft = makeLevelUpCasterDraft({ ddbCharacterId: '5678' });
    draft.identity.characterName = pc.characterSocial.characterName;
    expect(() => planBuildReimport(pc, draft)).toThrow(/different D&D Beyond character/);
    expect(() => updateFromDraft(pc, draft, { replaceStory: true })).toThrow(/different D&D Beyond character/);
    expect(pc.mechanicalBuild?.ddbCharacterId).toBe('1234');
  });

  it('keeps XP, a partly used counter and earned coins when refreshing a PC or levelling up in Play', () => {
    const current = sheetBuild({ ddbCharacterId: '1234', xp: 3100, counters: [{ id: 'luck', name: 'Luck', max: 3, current: 1, recharge: 'short' }] });
    const pc = sheetPc(current);
    const draft = makeLevelUpCasterDraft({ currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 } });
    delete draft.build.xp;
    for (const build of [
      planBuildReimport(pc, draft).mergedBuild,
      updateFromDraft(pc, draft, { replaceStory: false }).mechanicalBuild,
    ]) {
      expect(build.hpMax).toBe(30);
      expect(build.counters).toEqual(current.counters);
      expect(build.xp).toBe(3100);
      expect(build.ddbCharacterId).toBe('1234');
      expect(build.currency).toEqual(current.currency);
    }
  });

  it('preserves play-earned coins when the newly exported PDF prints zero currency across all denominations', () => {
    const pc = sheetPc(sheetBuild({ currency: { cp: 12, sp: 30, ep: 0, gp: 450, pp: 2 } }));
    const draft = makeLevelUpCasterDraft({ currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 } });
    const { mergedBuild } = planBuildReimport(pc, draft);
    expect(mergedBuild.currency).toEqual({ cp: 12, sp: 30, ep: 0, gp: 450, pp: 2 });
  });

  it('preserves non-house story item refs and house/loot/rec handles across PDF reimport', () => {
    const pc = sheetPc(
      sheetBuild({
        inventory: [
          {
            id: 'inv-amber-wand',
            ref: 'transfer-wand',
            name: 'Amber Wand',
            quantity: 1,
            weight: '1 lb.',
            equipped: false,
            attuned: false,
            storyItem: true,
          },
          {
            id: 'house.starlight_ring',
            name: 'Starlight Ring',
            quantity: 1,
            weight: '--',
            equipped: true,
            attuned: true,
            storyItem: true,
          },
        ],
      }),
    );
    const draft = makeLevelUpCasterDraft({
      inventory: [
        {
          id: 'pdf-wand',
          name: 'Amber Wand',
          quantity: 1,
          weight: '1 lb.',
          equipped: false,
          attuned: false,
          storyItem: false,
        },
        {
          id: 'pdf-ring',
          name: 'Starlight Ring',
          quantity: 1,
          weight: '--',
          equipped: false,
          attuned: false,
          storyItem: false,
        },
      ],
    });
    const { mergedBuild } = planBuildReimport(pc, draft);
    const wand = mergedBuild.inventory.find((i) => i.name === 'Amber Wand');
    const ring = mergedBuild.inventory.find((i) => i.name === 'Starlight Ring');
    expect(wand?.ref).toBe('transfer-wand');
    expect(wand?.storyItem).toBe(true);
    expect(ring?.ref).toBe('house.starlight_ring');
    expect(ring?.storyItem).toBe(true);
  });
});
