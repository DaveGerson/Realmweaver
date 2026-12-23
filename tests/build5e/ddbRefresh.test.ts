import { describe, expect, it } from 'vitest';
import { parseDdbCharacterId } from '../../utils/build5e/ddb/link';
import { planDdbRefresh } from '../../utils/build5e/ddb/refresh';
import { COUNTER_MAX, COUNTER_NAME_MAX, MAX_COUNTERS } from '../../utils/build5e/editSheet';
import { readBuild } from '../../utils/build5e/readBuild';
import { createStoryProfile } from '../../utils/storyProfile';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

const name = 'Test Wizard';
const data = {
  id: 1234,
  name,
  classes: [
    { id: 87, level: 3, definition: { name: 'Wizard' } },
    { id: 94, level: 1, definition: { name: 'Warlock' } },
  ],
  classSpells: [{
    characterClassId: 87,
    spells: [
      { id: 61, prepared: true, definition: { name: 'Magic Missile', level: 1 } },
      { id: 62, prepared: false, definition: { name: 'Shield', level: 1 } },
      { id: 63, prepared: true, definition: {
        name: 'Light', level: 0, description: 'raw prose', range: { origin: 'Self', aoeType: 'Sphere', aoeValue: 10 },
      } },
    ],
  }],
  spells: { feat: [{ id: 64, prepared: true, definition: { name: 'Hex', level: 1 } }] },
  actions: { class: [
    { id: 21, name: 'Arcane Recovery', limitedUse: { maxUses: 1 } },
    { id: 22, name: 'Luck', limitedUse: { maxUses: 4 } },
    { id: 23, name: 'Boon', limitedUse: { maxUses: 3, numberUsed: 1, resetType: 1 } },
    { id: 24, name: 'Faith', limitedUse: { maxUses: 0, useProficiencyBonus: true } },
  ] },
  inventory: [
    { id: 31, definition: { name: 'Backpack' }, equipped: false, quantity: 10 },
    { id: 32, definition: { name: 'Lighthouse Key' }, equipped: true },
    { id: 33, definition: { name: 'Ring of Tides' }, limitedUse: { maxUses: 5 }, isAttuned: false },
    { id: 34, definition: { name: 'Rope', weight: 5 }, quantity: 2 },
  ],
  currencies: { gp: 0 },
  traits: { ideals: '<p>Share &amp; le&#97;rn</p>', flaws: 'Old flaw' },
  notes: { backstory: 'Confidential story' },
};
const build = sheetBuild({ counters: [{ id: 'luck', name: 'Luck', current: 1, max: 3 }] });

describe('D&D Beyond supplemental refresh', () => {
  it('admits only counters the sheet can edit and reports skipped limits without dropping local rows', () => {
    const counters = Array.from({ length: MAX_COUNTERS - 1 }, (_, i) => ({
      id: 'local-' + i, name: 'Local ' + i, current: 1, max: 2,
    }));
    const source = {
      ...data,
      actions: { class: [
        { id: 1, name: 'Excessive', limitedUse: { maxUses: COUNTER_MAX + 1 } },
        { id: 2, name: 'a'.repeat(COUNTER_NAME_MAX + 1), limitedUse: { maxUses: 1 } },
        { id: 3, name: 'b'.repeat(COUNTER_NAME_MAX), limitedUse: { maxUses: COUNTER_MAX, numberUsed: 1 } },
        { id: 4, name: 'No room', limitedUse: { maxUses: 3 } },
      ] },
      inventory: [],
    };
    const plan = planDdbRefresh({ build: sheetBuild({ counters }), name, input: source });
    expect(plan.build.counters).toHaveLength(MAX_COUNTERS);
    expect(plan.build.counters?.slice(0, -1)).toEqual(counters);
    expect(plan.build.counters?.at(-1)).toMatchObject({ current: COUNTER_MAX - 1, max: COUNTER_MAX });
    expect(plan.warnings.join(' ')).toContain('Excessive');
    expect(plan.warnings.join(' ')).toContain(COUNTER_NAME_MAX + ' characters');
    expect(plan.warnings.join(' ')).toContain('No room');
    expect(planDdbRefresh({ build: plan.build, name, input: source }).changes).toEqual([]);
  });

  it('reduces public sheet links to only a numeric ID', () => {
    for (const input of ['1234', 'https://ddb.ac/characters/1234', 'https://www.dndbeyond.com/characters/1234?foo=bar',
      'https://dndbeyond.com/profile/example/characters/1234/', 'https://character-service.dndbeyond.com/character/v5/character/1234']) {
      expect(parseDdbCharacterId(input)).toBe('1234');
    }
    for (const input of ['abc', '0', '1.2', 'https://other.example/characters/1234', 'https://user@ddb.ac/characters/1234',
      'https://ddb.ac/characters/abc', 'http://ddb.ac/characters/1234', 'https://ddb.ac/evil/../characters/1234']) {
      expect(parseDdbCharacterId(input)).toBeNull();
    }
  });

  it('matches identity before carrying over anything and detects a mismatched fetch or linked character', () => {
    const linked = { ...build, ddbCharacterId: '5678' };
    const repeated = { ...data, classes: [data.classes[0], data.classes[0]] };
    expect(() => planDdbRefresh({ build, name, input: repeated })).toThrow(/class or level/i);
    const reordered = { ...data, classes: [...data.classes].reverse() };
    expect(planDdbRefresh({ build, name, input: reordered }).build.classes).toEqual(build.classes);
    expect(() => planDdbRefresh({ build, name, input: {} })).toThrow(/character/);
    expect(() => planDdbRefresh({ build, name: 'Another', input: data })).toThrow(/name/);
    expect(() => planDdbRefresh({ build, name, input: data, requestedId: '999' })).toThrow(/ID/);
    expect(() => planDdbRefresh({ build: linked, name, input: data })).toThrow(/ID/);
    expect(() => planDdbRefresh({ build: linked, name, input: { ...data, id: undefined } })).toThrow(/ID/);
  });

  it('adds only missing uses, gear and spell rows, retaining current numbers, edited lines and duplicate spell sources', () => {
    const current = sheetBuild({
      counters: build.counters,
      spells: build.spells.map((s) => s.name === 'Shield' ? { ...s, edited: true } : s),
      resources: [...build.resources, { id: 'ring', name: 'Ring of Tides Charges', max: 5, recharge: 'long', note: '' }],
    });
    const args = { build: current, name, input: { data }, requestedId: '1234' };
    const { build: next, warnings, changes } = planDdbRefresh(args);
    expect(next.ddbCharacterId).toBe('1234');
    expect(next.xp).toBe(build.xp);
    expect(next.currency).toEqual(build.currency);
    expect(next.counters).toEqual([build.counters![0], { id: expect.any(String), name: 'Boon', current: 2, max: 3, recharge: 'short' }]);
    expect(next.resources).toEqual(current.resources);
    expect(next.spells.find((s) => s.name === 'Shield')).toEqual(current.spells[1]);
    expect(next.spells.filter((s) => s.name === 'Hex')).toEqual(build.spells.filter((s) => s.name === 'Hex'));
    expect(next.spells.find((s) => s.name === 'Magic Missile')).toEqual({ ...build.spells[2], state: 'prepared' });
    expect(next.issues.find((issue) => issue.kind === 'prepared')?.status).toBe('settled');
    expect(next.spells.at(-1)).toMatchObject({ name: 'Light', level: 0, range: 'Self (10 ft. Sphere)' });
    expect(next.inventory[0]).toEqual({ ...build.inventory[0], equipped: false });
    expect(next.inventory[1]).toEqual(build.inventory[1]);
    expect(next.inventory[2]).toEqual({ ...build.inventory[2], attuned: false });
    expect(next.inventory[3]).toMatchObject({ name: 'Rope', quantity: 2 });
    expect(current.inventory[0].equipped).toBe(true);
    expect(warnings.join(' ')).toMatch(/Faith/);
    expect(changes.join(' ')).toMatch(/Magic Missile/);
    expect(JSON.stringify(next)).not.toContain('raw prose');
    expect(readBuild(next)).toEqual(next);
    expect(planDdbRefresh({ ...args, build: next })).toMatchObject({ build: next, changes: [] });
  });

  it('keeps earned XP, reports removed or ambiguous lines and never silently rematches changed DDB IDs', () => {
    const linked = planDdbRefresh({ build, name, input: data, requestedId: '1234' }).build;
    const changed = {
      ...data, currentXp: 0, classSpells: [], actions: {},
      inventory: [
        { id: 55, equipped: true, definition: { name: 'Rope' } },
        { id: 56, equipped: true, definition: { name: 'Backpack' } },
        { id: 57, equipped: false, definition: { name: 'Backpack' } },
      ],
    };
    const plan = planDdbRefresh({ build: linked, name, input: changed });
    expect(plan.build).toEqual(linked);
    expect(plan.changes).toEqual([]);
    expect(plan.warnings.join(' ')).toMatch(/XP/);
    for (const row of ['Light', 'Boon', 'Rope', 'Backpack']) expect(plan.warnings.join(' ')).toContain(row);
  });

  it('keeps a milestone label and requires a PDF before a level update', () => {
    const current = sheetBuild({ xp: 'Milestone' });
    expect(planDdbRefresh({ build: current, name, input: { ...data, currentXp: 10000 } }).build.xp).toBe('Milestone');
    expect(() => planDdbRefresh({ build, name, input: { ...data, classes: data.classes.slice(0, 1) } })).toThrow(/PDF/);
  });

  it('uses pasted JSON locally, fills only empty story fields when opted in and never stores the character ID', () => {
    const story = { ...createStoryProfile(), flaws: 'Keep my flaw' };
    const args = { build, name, input: { ...data, currentXp: 3000 } };
    expect(planDdbRefresh(args).story).toBeUndefined();
    const plan = planDdbRefresh({ ...args, story });
    expect(plan.story).toMatchObject({ ideals: 'Share & learn', flaws: 'Keep my flaw', backstory: 'Confidential story' });
    expect(plan.build.xp).toBe(3000);
    expect(plan.build.ddbCharacterId).toBeUndefined();
    expect(story.ideals).toBe('');
  });
});
