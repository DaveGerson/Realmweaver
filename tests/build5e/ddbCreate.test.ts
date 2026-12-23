import { describe, expect, it } from 'vitest';
import { createDdbDraft } from '@/utils/build5e/ddb/create';
import { planDdbRefresh } from '@/utils/build5e/ddb/refresh';
import { readBuild } from '@/utils/build5e/readBuild';
import { readStoryProfile } from '@/utils/storyProfile';

function traveler() {
  return {
    id: 481, name: 'Ori', username: 'PRIVATE HANDLE', readonlyUrl: 'https://invalid.example/no-import',
    classes: [{ id: 9, level: 3, definition: { name: 'Wizard', hitDice: 6 } }],
    stats: [8, 14, 13, 16, 11, 10].map((value, index) => ({ id: index + 1, value })),
    baseHitPoints: 14, removedHitPoints: 8, currentXp: 950, currencies: { gp: 3, sp: 8 },
    background: { definition: { name: 'Sage' } },
    race: { fullName: 'Elf', weightSpeeds: { normal: { walk: 30 } } },
    traits: { ideals: '<p>Keep learning.</p>' },
    classSpells: [{ characterClassId: 9, spells: [
      { id: 29, prepared: true, definition: { name: 'Shield', level: 1 } },
      { id: 30, prepared: false, definition: { name: 'Light', level: 0 } },
    ] }],
    actions: { feat: [{ id: 91, name: 'Luck', limitedUse: { maxUses: 3, numberUsed: 1, resetType: 2 } }] },
    inventory: [
      { id: 21, quantity: 2, definition: { name: 'Rope' } },
      { id: 22, quantity: 1, definition: { name: 'Rope' } },
    ],
  };
}

describe('Create a 2024 sheet directly from a D&D Beyond v5 export', () => {
  it('makes a linked, editable draft without a PDF and round-trips through both page readers', () => {
    const { identity, build, story } = createDdbDraft({ success: true, data: traveler() }, '481');
    expect(identity).toEqual({ characterName: 'Ori', playerName: '' });
    expect(build).toMatchObject({
      ddbCharacterId: '481', species: { name: 'Elf' }, background: { name: 'Sage' },
      hpMax: 17, ac: 12, speed: '30 ft.', hitDice: '3d6', xp: 950, currency: { gp: 3, sp: 8 },
      spells: [{ name: 'Shield', state: 'prepared' }, { name: 'Light', state: 'always' }],
      inventory: [{ quantity: 2 }, { quantity: 1 }],
      counters: [{ name: 'Luck', max: 3, current: 2, recharge: 'long' }],
    });
    expect(story.ideals).toBe('Keep learning.');
    expect(readStoryProfile(story)).toEqual(story);
    expect(readBuild(build)).toEqual(build);
    expect(JSON.stringify({ identity, build, story })).not.toMatch(/PRIVATE HANDLE|invalid\.example/);
  });
});

it('applies selected stat increases, attunement, starting saves and expertise before deriving numbers', () => {
  const d = traveler();
  const build = createDdbDraft({
    ...d,
    bonusStats: [{ id: 4, value: 1 }], overrideStats: [{ id: 6, value: 17 }],
    classes: [
      { ...d.classes[0], isStartingClass: true, classFeatures: [{ definition: { id: 101, requiredLevel: 1 } }] },
      { level: 1, isStartingClass: false, definition: { name: 'Fighter', hitDice: 10 },
        classFeatures: [{ definition: { id: 211 } }, { definition: { id: 214, requiredLevel: 4 } }] },
    ],
    inventory: [
      { id: 73, equipped: true, isAttuned: true, definition: { id: 18, name: 'Belt' } },
      { id: 74, equipped: true, isAttuned: false, definition: { id: 19, name: 'Ring' } },
    ],
    modifiers: {
      class: [
        { type: 'proficiency', subType: 'intelligence-saving-throws', availableToMulticlass: false, componentId: 101 },
        { type: 'proficiency', subType: 'strength-saving-throws', availableToMulticlass: false, componentId: 211 },
        { type: 'bonus', subType: 'wisdom-score', componentId: 214, value: 2 },
      ],
      background: [
        { type: 'bonus', subType: 'intelligence-score', value: 1, isGranted: false },
        { type: 'bonus', subType: 'constitution-score', value: 1 },
        { type: 'expertise', subType: 'sleight-of-hand' },
      ],
      item: [
        { type: 'set', subType: 'strength-score', componentId: 18, requiresAttunement: true, value: 19 },
        { type: 'set', subType: 'wisdom-score', componentId: 19, requiresAttunement: true, value: 18 },
      ],
    },
  }).build;
  expect(build.abilities).toEqual({ str: 19, dex: 14, con: 14, int: 18, wis: 11, cha: 17 });
  expect(build.saves).toMatchObject({ int: true, str: false });
  expect(build.skills.sleight_of_hand).toBe('expertise');
  expect(build.hpMax).toBe(22);
  expect(build.hitDice).toBe('3d6 + 1d10');
});

it('uses max HP, equipped armor with the correct ability cap, and an explicit AC override', () => {
  const data = { ...traveler(),
    bonusHitPoints: 2, overrideStats: [{ id: 2, value: 18 }],
    modifiers: {
      feat: [{ type: 'bonus', subType: 'hit-points-per-level', value: 2 }],
      race: [{ type: 'set-base', subType: 'darkvision', value: 60 }, { type: 'resistance', subType: 'fire' }],
    },
    inventory: [
      { id: 1, equipped: true, definition: { name: 'Scale Mail', armorClass: 14, armorTypeId: 2 } },
      { id: 2, equipped: true, definition: { name: 'Shield', armorClass: 2, armorTypeId: 4 } },
    ],
  };
  const { build } = createDdbDraft(data);
  expect(build).toMatchObject({ ac: 18, hpMax: 25, senses: ['Darkvision 60 ft.'], defenses: ['Resistances: Fire'] });
  expect(build.ddbCharacterId).toBeUndefined();
  expect(createDdbDraft({ ...data, overrideHitPoints: 33, characterValues: [{ typeId: 1, value: 20 }] }).build)
    .toMatchObject({ hpMax: 33, ac: 20 });
});

it('carries currently granted features and a scaled pool without also adding the pool as a custom counter', () => {
  const d = traveler();
  const { build } = createDdbDraft({
    ...d, classes: [{
      ...d.classes[0], classFeatures: [
        { definition: { id: 30, name: 'Study', requiredLevel: 2, snippet: '<p>Check the notes.</p>' } },
        { definition: { id: 31, name: 'Later', requiredLevel: 5 } },
      ],
    }],
    feats: [{ definition: { id: 2, name: 'Alert', sourceId: 145 } }],
    actions: { class: [
      { id: 1, componentId: 30, name: 'Study', limitedUse: { useProficiencyBonus: true, maxUses: 0, resetType: 1 } },
    ] },
  });
  expect(build.features).toMatchObject([
    { name: 'Study', group: 'class', text: 'Check the notes.' },
    { name: 'Alert', group: 'feat' },
  ]);
  expect(build.resources).toMatchObject([{ name: 'Study', max: 2, recharge: 'short' }]);
  expect(build.counters ?? []).toHaveLength(0);
});

it('uses an equipped weapon profile and applies only its own magic and active proficiency', () => {
  const dagger = { id: 43, name: 'Bright Knife', type: 'Dagger', categoryId: 1,
    damage: { diceString: '1d4' }, damageType: 'Piercing', properties: [{ name: 'Finesse' }],
    grantedModifiers: [{ type: 'bonus', subType: 'magic', value: 1 }],
  };
  const { build } = createDdbDraft({
    ...traveler(), modifiers: { class: [{ type: 'proficiency', subType: 'simple-weapons' }] },
    inventory: [
      { id: 1, equipped: true, definition: dagger },
      { id: 2, equipped: false, definition: { ...dagger, name: 'Spare' } },
    ],
  });
  expect(build.attacks[0]).toMatchObject({ name: 'Bright Knife', toHit: '+5', damage: '1d4+3 Piercing' });
  expect(build.attacks.map(a => a.name)).not.toContain('Spare');
  expect(build.attacks.some(a => a.name === 'Unarmed Strike')).toBe(true);
});

it('never double-counts a legacy species increase alongside the 2024 background choice', () => {
  const d = traveler();
  const input = {
    ...d,
    background: { definition: { name: 'Sage', grantedFeats: [{ name: 'Ability Score Increases', featIds: [5] }] } },
    inventory: [{ id: 17, equipped: true, isAttuned: true, definition: { id: 2, name: 'Gift' } }],
    modifiers: {
      feat: [{ componentId: 5, type: 'bonus', subType: 'wisdom-score', value: 2 }],
      race: [{ type: 'bonus', subType: 'dexterity-score', value: 2 }],
      item: [{ type: 'set', subType: 'strength-score', value: 19, componentId: 2,
        restriction: 'No effect if your score is already 19 or higher.', requiresAttunement: true }],
    },
  };
  expect(createDdbDraft(input).build.abilities).toMatchObject({ dex: 14, wis: 13, str: 19 });
  expect(createDdbDraft({ ...input, background: undefined }).build.abilities.dex).toBe(16);
});

it('rejects partial source sheets and mismatched linked IDs before giving the player a draft', () => {
  const d = traveler();
  expect(() => createDdbDraft({ success: false, data: d })).toThrow(/v5/);
  expect(() => createDdbDraft(d, '482')).toThrow(/ID/);
  expect(() => createDdbDraft({ ...d, classes: [d.classes[0], d.classes[0]] })).toThrow(/distinct/);
  expect(() => createDdbDraft({ ...d, stats: d.stats.slice(1) })).toThrow(/six/);
  expect(() => createDdbDraft({ ...d, baseHitPoints: undefined })).toThrow(/maximum HP/);
});

it('does not turn an empty proficiency selector into training with unknown equipment', () => {
  const { build } = createDdbDraft({
    ...traveler(), modifiers: { class: [{ type: 'proficiency' }] },
    inventory: [{ id: 1, equipped: true, definition: {
      name: 'Snowball', damage: { diceString: '1d4' }, damageType: 'Cold', attackType: 2,
    } }],
  });
  expect(build.attacks[0].toHit).toBe('+2');
});

it('imports flat initiative and passive bonuses alongside skill effects, skipping conditional bonuses', () => {
  const { build } = createDdbDraft({
    ...traveler(), modifiers: { feat: [
      { type: 'bonus', subType: 'initiative', value: 2 },
      { type: 'bonus', subType: 'initiative', value: 5, restriction: 'At night' },
      { type: 'bonus', subType: 'perception', value: 1 },
      { type: 'bonus', subType: 'passive-perception', value: 2 },
      { type: 'bonus', subType: 'ability-checks', value: 1 },
    ] },
  });
  expect(build.printed.initiative).toBe(5);
  expect(build.printed.skills.perception).toBe(2);
  expect(build.printed.passives).toEqual({ perception: 14, insight: 11, investigation: 14 });
  expect(readBuild(build)?.printed).toEqual(build.printed);
});

it('adds proficiency for 2024 Alert only once, while respecting legacy flat bonuses', () => {
  const data = {
    ...traveler(), classes: [{ id: 9, level: 5, definition: { name: 'Wizard', hitDice: 6 } }],
    feats: [{ definition: { name: 'Alert', id: 17, sourceId: 145 } }],
  };
  expect(createDdbDraft(data).build.printed.initiative).toBe(5);
  const proficiency = { type: 'proficiency', subType: 'initiative', componentId: 17 };
  const flat = { type: 'bonus', subType: 'initiative', componentId: 17, value: 3 };
  for (const mod of [proficiency, flat]) {
    const { build } = createDdbDraft({ ...data, modifiers: { feat: [mod] } });
    expect(build.printed.initiative).toBe(5);
    expect(build.proficiencies.tools).not.toContain('initiative');
  }
  const legacy = createDdbDraft({
    ...data, feats: [{ definition: { name: 'Alert', id: 17, isLegacy: true, sourceId: 2 } }],
    modifiers: { feat: [{ ...flat, value: 5 }] },
  });
  expect(legacy.build.printed.initiative).toBe(7);
});

it('keeps the chosen gear name and the Dual Wield damage rule on the matching instance only', () => {
  const blade = { id: 9, name: 'Dagger', type: 'Dagger', categoryId: 1, damage: { diceString: '1d4' },
    damageType: 'Piercing', properties: [{ name: 'Finesse' }, { name: 'Light' }] };
  const data = {
    ...traveler(), inventory: [1, 2].map(id => ({ id, entityTypeId: 7, equipped: true, definition: blade })),
    characterValues: [
      { typeId: 8, valueId: '2', valueTypeId: 7, value: 'Midnight' },
      { typeId: 18, valueId: '2', valueTypeId: 7, value: true },
      { typeId: 8, valueId: '1', valueTypeId: 99, value: 'Unrelated' },
      { typeId: 18, valueId: '1', valueTypeId: 7, value: false },
    ],
  };
  const { build } = createDdbDraft(data);
  expect(build.inventory.map(item => item.name)).toEqual(['Dagger', 'Midnight']);
  expect(build.attacks[0]).toMatchObject({ name: 'Dagger', damage: '1d4+2 Piercing' });
  expect(build.attacks[1]).toMatchObject({ name: 'Midnight', damage: '1d4 Piercing', notes: expect.stringContaining('Dual Wield') });
  const trained = createDdbDraft({ ...data, feats: [{ definition: { name: 'Two-Weapon Fighting' } }] });
  expect(trained.build.attacks[1].damage).toBe('1d4+2 Piercing');
  const plan = planDdbRefresh({ build, input: data, name: data.name });
  expect(plan).toMatchObject({ build, changes: [], warnings: [] });
  expect(data.inventory[1].definition.name).toBe('Dagger');
});

it('retains a separate item grant alongside the same class spell without preparing the item spell', () => {
  const base = traveler();
  const itemSpell = { ...base.classSpells[0].spells[0], id: 33, componentId: 42, prepared: false };
  const data = {
    ...base, inventory: [{ id: 21, definition: { id: 42, name: 'Wardstone' } }],
    spells: { item: [itemSpell] },
  };
  const { build } = createDdbDraft(data);
  expect(build.spells.filter(row => row.name === 'Shield')).toMatchObject([
    { from: 'Wizard', state: 'prepared' }, { from: 'Wardstone', state: 'listed' },
  ]);
  expect(planDdbRefresh({ build, input: data, name: data.name })).toMatchObject({ build, changes: [], warnings: [] });
  expect(readBuild(build)).toEqual(build);
});

it('shows an attack action as a feature and a roll, leaving non-attack and save-only actions out of the roll list', () => {
  const burst = {
    id: 12, name: 'Echo', displayAsAttack: true, attackTypeRange: 2, isProficient: true,
    damageTypeId: 13, abilityModifierStatId: 4, dice: { diceString: '1d8' }, snippet: 'A <b>burst</b> of sound.',
  };
  const { build } = createDdbDraft({
    ...traveler(), actions: { class: [
      burst, { ...burst, id: 13, name: 'Ripple', saveStatId: 1 },
      { ...burst, id: 14, name: 'Muted', displayAsAttack: false },
    ] },
  });
  expect(build.features.map(f => f.name)).toEqual(['Echo', 'Ripple']);
  expect(build.features[0].text).toBe('A burst of sound.');
  expect(build.attacks.map(a => a.name)).toEqual(['Unarmed Strike', 'Echo']);
  expect(build.attacks[1]).toMatchObject({ toHit: '+5', damage: '1d8+3 Force' });
  expect(readBuild(build)).toEqual(build);
});

it('defaults martial attack actions to the Martial Arts die and does not duplicate Unarmed Strike', () => {
  const jab = {
    name: 'Jab', displayAsAttack: true, attackTypeRange: 1, isProficient: true,
    damageTypeId: 1, isMartialArts: true, snippet: 'A follow-up strike.',
  };
  const { build } = createDdbDraft({
    ...traveler(), classes: [{ id: 9, level: 5, definition: { name: 'Monk', hitDice: 8 } }],
    actions: { class: [jab, { ...jab, name: 'Unarmed Strike' }] },
  });
  expect(build.attacks.map(a => a.name)).toEqual(['Unarmed Strike', 'Jab']);
  expect(build.attacks[1]).toMatchObject({ toHit: '+5', damage: '1d8+2 Bludgeoning' });
  expect(build.features.map(f => f.name)).toEqual(['Jab']);
});

it('links a renamed magic item to its existing tracker for both the original and displayed action names', () => {
  const limitedUse = { maxUses: 7, numberUsed: 2 };
  const wand = { id: 41, definition: { name: 'Wand of Magic Missiles', sourceId: 146 }, limitedUse };
  const data = {
    ...traveler(), inventory: [wand],
    characterValues: [{ typeId: 8, valueId: '41', value: 'Wisp' }],
    actions: { item: [
      { id: 1, name: 'Wand of Magic Missiles Charges', limitedUse },
      { id: 2, name: 'Wisp Charges', limitedUse },
      { id: 3, name: 'Other', limitedUse },
    ] },
  };
  expect(createDdbDraft({ ...data, actions: {} }).build.counters ?? []).toEqual([]);
  const { build } = createDdbDraft(data);
  expect(build.inventory[0]).toMatchObject({ name: 'Wisp', ref: expect.stringMatching(/^srd521\.magic_item\./) });
  expect(build.counters).toEqual([expect.objectContaining({ name: 'Other', current: 5, max: 7 })]);
  const changed = { ...data, characterValues: [{ typeId: 8, valueId: '41', value: 'New name' }],
    actions: { item: [...data.actions.item, { id: 4, name: 'New name Uses', limitedUse }] } };
  expect(planDdbRefresh({ name: data.name, input: changed, build }).build).toEqual(build);
});

it.each(['Wardstone', 'Wizard'])('keeps preparation when an item called %s reuses a class spell id', (itemName) => {
  const base = traveler();
  const data = { ...base, inventory: [{ id: 21, definition: { id: 42, name: itemName } }] };
  const { build } = createDdbDraft(data);
  const itemSpell = { ...base.classSpells[0].spells[0], componentId: 42, prepared: false };
  const group = base.classSpells[0];
  const input = { ...data, classSpells: [{ ...group, spells: group.spells.slice(1) }], spells: { item: [itemSpell] } };
  const plan = planDdbRefresh({ name: data.name, input, build });
  expect(plan.build.spells).toEqual(build.spells);
  expect(plan.changes).toEqual([]);
  expect(plan.warnings.join(' ')).toMatch(/Shield.*source changed/i);
});
