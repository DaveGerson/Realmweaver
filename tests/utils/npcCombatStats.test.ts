import { describe, expect, it } from 'vitest';
import {
  createBlankStatBlock,
  parseNpcCombatStats,
  resolveNpcCombatStats,
  upgradeLegacyStatBlock,
} from '@/utils/npcCombatStats';
import { STAT_BLOCK_FORMAT, readStatBlock } from '@/utils/statBlock5e/readStatBlock';

describe('npcCombatStats', () => {
  it('parses AC, HP, and CR from freeform stats text', () => {
    expect(parseNpcCombatStats('AC 15, HP 38, CR 1/2')).toEqual({ ac: 15, hp: 38, cr: '1/2' });
    expect(parseNpcCombatStats('Hit Points: 90, Armor Class 17, Challenge 5')).toEqual({
      hp: 90,
      ac: 17,
      cr: '5',
    });
    expect(parseNpcCombatStats(undefined)).toEqual({ hp: null, ac: null, cr: null });
  });

  it('prefers structured rw.stat-block-5e/1 numbers and falls back cleanly', () => {
    const typed = resolveNpcCombatStats({
      stats: 'AC 10, HP 5',
      statBlock: {
        format: STAT_BLOCK_FORMAT,
        name: 'Iron Sentinel',
        size: 'medium',
        creatureType: 'Construct',
        cr: '3',
        ac: { value: 18, text: 'plate' },
        hp: { average: 64 },
      },
    });
    expect(typed).toEqual({
      ac: 18,
      hp: 64,
      cr: '3',
      creatureType: 'Construct',
      isStructured: true,
    });

    const legacy = resolveNpcCombatStats({
      stats: 'CR 1/4',
      statBlock: { ac: 13, hp: 22, type: 'Beast' },
    });
    expect(legacy).toEqual({
      ac: 13,
      hp: 22,
      cr: '1/4',
      creatureType: 'Beast',
      isStructured: true,
    });
  });

  it.each(['hp_max', 'base_hp_max', 'maxHp', 'max_hp', 'hitPoints', 'hit_points'])(
    'uses the printed maximum before %s and an older maximum before stale prose',
    alias => {
      const old = { name: 'Tin Wren', [alias]: 32, currentHp: 24 };
      const resolve = (fields: Record<string, unknown>) =>
        resolveNpcCombatStats({ statBlock: { ...old, ...fields }, stats: 'HP 43' }).hp;
      expect(resolve({ hp: 61 })).toBe(61);
      expect(resolve({ hp: { average: 61, formula: '8d10 + 17' } })).toBe(61);
      expect(resolve({})).toBe(32);
      const edited = readStatBlock(old);
      expect(edited).not.toBeNull();
      expect(resolveNpcCombatStats({ statBlock: { ...edited, ac: { value: 16 } }, stats: 'HP 43' }).hp).toBe(32);
      expect(resolve({ hp: { current: 4 } })).toBe(32);
      expect(resolve({ hp: 0 })).toBe(32);
      expect(resolve({ [alias]: { average: 32 } })).toBe(32);
      expect(resolve({ [alias]: 10_001 })).toBe(43);
      expect(resolve({ [alias]: undefined, currentHp: 18 })).toBe(43);
    },
  );

  it.each([
    [{ key: 'hp_max', text: '32' }, { key: 'maxHp', text: '62' }],
    [{ key: 'hp_max', text: '32' }, { key: 'hp', text: '4' }],
    [{ key: 'hp', text: '4' }],
    [{ key: 'maxHp', text: 'ask the GM' }],
  ])('does not restore an ambiguous or rejected HP note from %j', (...unparsed) => {
    const statBlock = { format: STAT_BLOCK_FORMAT, name: 'Wren', unparsed };
    expect(resolveNpcCombatStats({ statBlock, stats: 'HP 43' }).hp).toBe(43);
  });

  it('creates valid blank 5.5e blocks and upgrades legacy nameless blobs', () => {
    const blank = createBlankStatBlock('Harbor Watch');
    expect(blank.format).toBe(STAT_BLOCK_FORMAT);
    expect(blank.name).toBe('Harbor Watch');
    expect(readStatBlock(blank)).not.toBeNull();

    const upgraded = upgradeLegacyStatBlock(
      { ac: 15, hp: 42, cr: '2', creatureType: 'Monstrosity', actions: ['Bite: +5 to hit'] },
      'Mire Stalker',
    );
    expect(upgraded).toMatchObject({
      format: STAT_BLOCK_FORMAT,
      name: 'Mire Stalker',
      ac: { value: 15 },
      hp: { average: 42 },
      cr: '2',
    });
    expect(readStatBlock(upgraded)).not.toBeNull();
  });

  it('upgrades mixed typed/scalar legacy blocks without losing AC/HP to unparsed', () => {
    const mixed = upgradeLegacyStatBlock(
      {
        format: STAT_BLOCK_FORMAT,
        name: 'A'.repeat(160),
        ac: 15,
        hp: 42,
        cr: '2',
        source: { kind: 'imported', ref: 'srd' },
      },
      'Mire Stalker',
    );
    if (!mixed) throw new Error('Could not upgrade the mixed legacy record');
    expect(mixed.format).toBe(STAT_BLOCK_FORMAT);
    expect(mixed.name.length).toBe(160);
    expect(mixed.ac).toEqual({ value: 15 });
    expect(mixed.hp).toEqual({ average: 42 });
    expect(mixed.source).toEqual({ kind: 'imported', ref: 'srd' });
    expect(mixed.unparsed).toBeUndefined();

    const olderVersion = upgradeLegacyStatBlock(
      { format: 'rw.stat-block/0', ac: 14, hp: 30, creatureType: 'Undead' },
      'Dock Ghoul',
    );
    expect(olderVersion).toMatchObject({ ac: { value: 14 }, hp: { average: 30 }, creatureType: 'Undead' });
  });

  it('refuses to truncate or replace a name that cannot round-trip', () => {
    for (const name of ['A'.repeat(161), { label: 'Moth' }, 2]) {
      expect(upgradeLegacyStatBlock({ name, hp: 2 }, 'Replacement')).toBeNull();
    }
    expect(upgradeLegacyStatBlock({ hp: 2 }, 'A'.repeat(161))).toBeNull();
    const name = '🌟'.repeat(160);
    expect(upgradeLegacyStatBlock({ hp: 2 }, name)?.name).toBe(name);
  });

  it.each([
    [0.125, '1/8'],
    [0.25, '1/4'],
    [0.5, '1/2'],
  ] as const)('keeps numeric CR %s ahead of stale prose across a GM upgrade', (cr, printed) => {
    const raw = { format: STAT_BLOCK_FORMAT, ac: 13, hp: 10, cr };
    const stats = 'CR 4';
    const before = resolveNpcCombatStats({ statBlock: raw, stats });
    expect(before.cr).toBe(printed);
    const upgraded = upgradeLegacyStatBlock(raw, 'Glass Tern');
    if (!upgraded) throw new Error('Expected a readable fractional CR');
    expect(upgraded.cr).toBe(printed);
    expect(resolveNpcCombatStats({ statBlock: upgraded, stats })).toEqual(before);
    expect(readStatBlock({ name: 'Glass Tern', ac: 13, hp: 10, cr })?.cr).toBe(printed);
  });

  it('prefers zeroes and numeric challenge in tagged facets over stale summary prose', () => {
    expect(resolveNpcCombatStats({
      stats: 'AC 14, HP 11, CR 4',
      statBlock: { format: STAT_BLOCK_FORMAT, name: 'Glass Wisp', ac: 0, hp: 0, cr: 0 },
    })).toMatchObject({ ac: 0, hp: 0, cr: '0', isStructured: true });
  });

  it('keeps the typed section, provenance and both old and new unknowns in a mixed upgrade', () => {
    const raw = {
      format: STAT_BLOCK_FORMAT,
      ac: 16,
      hp: { average: 37, formula: '5d10 + 10' },
      legendary: { actions: [{ name: 'Toll', text: 'Strike the bell.', cost: 2 }] },
      legendaryActions: [{ name: 'Clang', text: 'Shatter a glass.' }],
      source: { kind: 'imported', ref: 'quay' },
      unparsed: [{ key: 'kept', text: 'true' }],
    };
    const upgraded = upgradeLegacyStatBlock(raw, 'Bell warden');
    expect(upgraded).toEqual({
      format: STAT_BLOCK_FORMAT, name: 'Bell warden', ac: { value: 16 }, hp: raw.hp,
      legendary: raw.legendary, source: raw.source,
      unparsed: [...raw.unparsed, { key: 'legendaryActions', text: JSON.stringify(raw.legendaryActions) }],
    });
    expect(readStatBlock(upgraded)).toEqual(upgraded);
  });
});
