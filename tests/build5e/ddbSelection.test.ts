import { describe, expect, it } from 'vitest';
import { planDdbRefresh } from '../../utils/build5e/ddb/refresh';
import { reviewDdbSelection } from '../../utils/build5e/ddb/selection';
import { createStoryProfile } from '../../utils/storyProfile';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

const character = {
  name: 'Test Wizard', id: 421, currentXp: 4000,
  classes: [
    { id: 11, definition: { name: 'Wizard' }, level: 3 },
    { id: 12, definition: { name: 'Warlock' }, level: 1 },
  ],
  classSpells: [{ characterClassId: 11, spells: [
    { id: 1, definition: { name: 'Shield', level: 1 }, prepared: false },
    { id: 2, definition: { name: 'Magic Missile', level: 1 }, prepared: true },
    { id: 3, definition: { name: 'Light', level: 0 } },
  ] }],
  inventory: [
    { id: 11, definition: { name: 'Ring of Tides' }, equipped: false, isAttuned: false },
    { id: 12, definition: { name: 'Rope' }, quantity: 2 },
  ],
  actions: { class: [{ id: 5, name: 'Luck', limitedUse: { maxUses: 4, numberUsed: 2 } }] },
  traits: { ideals: 'Find the truth', bonds: 'Friends first' },
};

function review() {
  const build = sheetBuild({ counters: [{ id: 'boon', name: 'Boon', current: 0, max: 3 }] });
  const story = createStoryProfile();
  const plan = planDdbRefresh({ build, name: character.name, requestedId: '421', input: character, story });
  const select = (...keys: string[]) => reviewDdbSelection(build, plan, new Set(keys), story);
  return { build, story, plan, select };
}

describe('choosing which D&D Beyond changes to keep', () => {
  it('allows just one new counter without importing a stale spell list, equipment or a public link', () => {
    const { build, select } = review();
    const { rows, selection } = select();
    expect(selection.build).toEqual(build);
    expect(selection.changes).toEqual([]);
    expect(selection.story).toBeUndefined();
    const luck = rows.find((r) => r.title === 'Luck')!;
    const next = select(luck.key).selection;
    expect(next.build).toEqual({ ...build, counters: [
      ...build.counters!, { id: 'ddb-counter-5', name: 'Luck', current: 2, max: 4, recharge: 'none' },
    ] });
    expect(next.story).toBeUndefined();
    expect(next.changes).toHaveLength(1);
    expect(build.counters).toHaveLength(1);
  });

  it('applies one gear switch and one story field without changing other fields on either row', () => {
    const { build, story, select } = review();
    const { rows } = select();
    const equipped = rows.find((r) => r.title === 'Ring of Tides' && /equipped/.test(r.detail))!;
    const ideals = rows.find((r) => r.title === 'Ideals')!;
    const { selection } = select(equipped.key, ideals.key);
    const inventory = build.inventory.map((item, i) => i === 2 ? { ...item, equipped: false } : item);
    expect(selection.build).toEqual({ ...build, inventory });
    expect(selection.story).toEqual({ ...story, ideals: 'Find the truth', sharedWithDm: true });
    expect(select(equipped.key).selection.story).toBeUndefined();
    expect(story.sharedWithDm).toBe(false);
  });

  it('keeps spell changes independent and cannot resolve a class from a skipped prepared spell', () => {
    const { build, select } = review();
    const { rows } = select();
    const confirm = rows.find((r) => r.title === 'Confirm Wizard preparation')!;
    const spell = rows.find((r) => r.title.startsWith('Magic Missile'))!;
    const grant = rows.find((r) => r.title.startsWith('Light'))!;
    expect(select(confirm.key, grant.key).selection.build.issues).toEqual(build.issues);
    expect(select(spell.key).selection.build.issues).toEqual(build.issues);
    const result = select(confirm.key, spell.key).selection;
    expect(result.changes).toHaveLength(2);
    expect(result.build.issues[1].status).toBe('settled');
    expect(result.build.spells[1].state).toBe('prepared');
    expect(result.build.spells[2].state).toBe('prepared');
    expect(result.build.spells).toHaveLength(build.spells.length);
  });

  it('can link without accepting XP and accept XP without linking, then decline an unlink', () => {
    const { build, select } = review();
    const { rows } = select();
    const linked = select(rows.find((r) => r.title === 'Public character link')!.key).selection.build;
    expect(linked).toEqual({ ...build, ddbCharacterId: '421' });
    expect(select(rows.find((r) => r.title === 'XP')!.key).selection.build).toEqual({ ...build, xp: 4000 });
    const unlink = { build, changes: ['Remove link'], warnings: [] };
    const decision = reviewDdbSelection(linked, unlink, new Set());
    expect(decision.selection.build).toEqual(linked);
    expect(reviewDdbSelection(linked, unlink, new Set([decision.rows[0].key])).selection.build).toEqual(build);
  });

  it('keeps learned class spells usable despite a false prepared flag, without guessing for spellbooks or missing flags', () => {
    const build = sheetBuild({ spells: [] });
    const learned = { canCastSpells: true, knowsAllSpells: false, spellPrepareType: null };
    const input = {
      ...character,
      classes: [
        { id: 11, level: 3, definition: { name: 'Wizard', ...learned, spellPrepareType: 1 } },
        { id: 12, level: 1, definition: { name: 'Warlock', ...learned } },
      ],
      classSpells: [
        { characterClassId: 11, spells: [{ id: 1, definition: { name: 'Shield', level: 1 }, prepared: false }] },
        { characterClassId: 12, spells: [{ id: 2, definition: { name: 'Hex', level: 1 }, prepared: false }] },
      ],
      spells: { feat: [{ id: 3, definition: { name: 'Sleep', level: 1 }, prepared: false }] },
    };
    const args = { build, name: character.name, input };
    const plan = planDdbRefresh(args);
    expect(plan.build.spells.map((spell) => spell.state)).toEqual(['listed', 'prepared', 'listed']);
    expect(planDdbRefresh({ ...args, build: plan.build }).changes).toEqual([]);
    const unknown = planDdbRefresh({ ...args, input: { ...input, classes: character.classes } });
    expect(unknown.build.spells.map((spell) => spell.state)).toEqual(['listed', 'listed', 'listed']);
  });

  it('preserves full review parity across additions and updates when everything is explicitly checked', () => {
    const { plan, select } = review();
    const { rows } = select();
    const { selection } = select(...rows.map((row) => row.key));
    expect(selection.changes).toHaveLength(plan.changes.length);
    expect(selection.build).toEqual(plan.build);
    expect(selection.story).toEqual(plan.story);
  });
});
