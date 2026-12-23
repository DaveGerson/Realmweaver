/**
 * tests/build5e/syntheticManifests.test.ts — the importer's synthetic fixtures check out (step 1, S6).
 *
 * `tests/fixtures/build5e/syntheticManifests.ts` holds two invented characters as manifests. The
 * importer tests lean on them, so this file pins what they promise, using only things that do
 * not come from the importer: the printed totals agree with the fixed formulas (except the one
 * on purpose), every name that should be SRD is, the page texts carry the traps the `expected`
 * objects list, every observed field and gap is in the shape the engine's strict model wants
 * (checked by hand against `PrivateCharacterAcceptance`; see the fixture's header), and
 * nothing reads like a private path.
 */
import { describe, expect, it } from 'vitest';
import type { Ability } from '../../types/MechanicalBuild';
import { abilityMod, proficiencyBonus, SKILL_ABILITY } from '../../utils/build5e/derive';
import { srdRef } from '../../utils/build5e/srd';
import {
  ABILITY_ORDER,
  cloneManifest,
  PAGE1_LABELS,
  SKILL_ORDER,
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_CASTER_MANIFEST,
  SYNTHETIC_MANIFESTS,
  SYNTHETIC_MARTIAL_EXPECTED,
  SYNTHETIC_MARTIAL_MANIFEST,
  type SyntheticExpected,
  type SyntheticManifest,
} from '../fixtures/build5e/syntheticManifests';

const CASES: [string, SyntheticManifest, SyntheticExpected][] = [
  ['martial', SYNTHETIC_MARTIAL_MANIFEST, SYNTHETIC_MARTIAL_EXPECTED],
  ['caster', SYNTHETIC_CASTER_MANIFEST, SYNTHETIC_CASTER_EXPECTED],
];

const PROFICIENCY_SHARE = { none: 0, half: 0.5, proficient: 1, expertise: 2 } as const;

/** The page text a manifest keeps under page `n`, found by the spec's field paths. */
function pageText(manifest: SyntheticManifest, n: number): string | undefined {
  const path =
    n === 1 ? 'sheet.printed_computed_and_live_state' : n === 2 ? 'inventory.page_2.printed_evidence' : `evidence.page_${n}.complete_text`;
  return manifest.observed_fields.find((f) => f.field_path === path)?.value;
}

describe.each(CASES)('%s manifest: shape', (_name, manifest, expected) => {
  it('is a private-character-acceptance manifest with no build', () => {
    expect(manifest.format).toBe('rw.private-character-acceptance/1');
    expect(manifest.build).toBeNull();
    expect(manifest.manifest_id).toMatch(/^pc_[0-9a-f]{24}$/);
    expect(manifest.source_documents).toHaveLength(1);
    expect(manifest.source_documents[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.intended_ruleset).toBe('srd-5.2.1');
    expect(manifest.expected_mechanical_assertions).toEqual([]);
  });

  it('keeps one page text per page under the spec field paths, equal to expected.pages', () => {
    expected.pages.forEach((text, i) => {
      expect(pageText(manifest, i + 1)).toBe(text);
    });
    expect(pageText(manifest, expected.pages.length + 1)).toBeUndefined();
  });

  it('names a fake PDF whose base name is expected.fileName', () => {
    const path = manifest.source_documents[0].local_path;
    expect(path.slice(path.lastIndexOf('/') + 1)).toBe(expected.fileName);
    expect(expected.fileName).toMatch(/\.pdf$/);
    expect(path).not.toMatch(/^\/home\/|realmweaver|\.secrets|eval-private/i);
  });

  it('has page texts with no blank line and no trailing newline, and expected.totalLines counts them', () => {
    for (const text of expected.pages) {
      expect(text.endsWith('\n')).toBe(false);
      expect(text.split('\n').every((l) => l.trim() !== '' && l === l.trimEnd())).toBe(true);
    }
    expect(expected.totalLines).toBe(expected.pages.reduce((n, t) => n + t.split('\n').length, 0));
  });

  it('is frozen, and cloneManifest gives a mutable equal copy', () => {
    expect(Object.isFrozen(manifest)).toBe(true);
    expect(Object.isFrozen(manifest.observed_fields[0])).toBe(true);
    const copy = cloneManifest(manifest);
    expect(copy).toEqual(manifest);
    expect(copy).not.toBe(manifest);
    copy.format = 'rw.not-a-manifest/1' as never;
    expect(manifest.format).toBe('rw.private-character-acceptance/1');
    expect(Object.isFrozen(expected)).toBe(true);
  });

  it('gives each observed field one unresolved mapping citing its source, and one gap of that category', () => {
    const handle = manifest.source_documents[0].source_handle;
    const paths = manifest.observed_fields.map((f) => f.field_path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(manifest.reviewed_mappings.map((m) => m.field_path)).toEqual(paths);
    const gaps = [...manifest.source_gaps, ...manifest.choice_gaps];
    expect(gaps).toHaveLength(paths.length);
    for (const field of manifest.observed_fields) {
      expect(field.source_handle).toBe(handle);
      const mapping = manifest.reviewed_mappings.find((m) => m.field_path === field.field_path)!;
      expect(mapping.status).toBe('unresolved');
      expect(mapping.option_id).toBeNull();
      expect(mapping.source_refs).toEqual([{ source_handle: handle, locator: field.locator }]);
      const gap = gaps.filter((g) => g.field_path === field.field_path);
      expect(gap).toHaveLength(1);
      expect(gap[0].category).toBe(mapping.gap_category);
      expect(gap[0].source_handles).toEqual([handle]);
    }
    expect(manifest.choice_gaps.every((g) => g.category === 'choice_missing')).toBe(true);
    expect(manifest.source_gaps.every((g) => g.category !== 'choice_missing')).toBe(true);
  });

  it('counts its gaps and observed fields as expected.gaps says', () => {
    const missing = manifest.observed_fields.filter(
      (f) => !expected.pages.some((text) => text.includes(f.value)),
    );
    expect(expected.gaps.sourceGaps).toBe(manifest.source_gaps.length);
    expect(expected.gaps.choiceGaps).toBe(manifest.choice_gaps.length);
    expect(expected.gaps.observedFields).toBe(manifest.observed_fields.length);
    expect(expected.gaps.observedNotFound).toBe(missing.length);
    const absorbed = expected.spellChoiceGaps.reduce((n, c) => n + c.count, 0);
    expect(expected.gaps.preparedIssues).toBe(expected.preparedClasses.length);
    expect(expected.gaps.manifestGapIssues).toBe(manifest.source_gaps.length + manifest.choice_gaps.length - absorbed);
  });
});

describe.each(CASES)('%s manifest: printed totals', (_name, _manifest, expected) => {
  const level = expected.classes.reduce((n, c) => n + c.level, 0);
  const bonus = proficiencyBonus(level);

  it('prints the proficiency bonus, ability modifiers, saves and skills the fixed formulas give', () => {
    expect(expected.printed.proficiencyBonus).toBe(bonus);
    for (const a of ABILITY_ORDER) {
      expect(expected.printed.abilityMods[a]).toBe(abilityMod(expected.abilities[a]));
      expect(expected.printed.saves[a]).toBe(abilityMod(expected.abilities[a]) + (expected.saveProficiencies[a] ? bonus : 0));
    }
    for (const k of SKILL_ORDER) {
      const share = PROFICIENCY_SHARE[expected.skills[k]];
      expect(expected.printed.skills[k]).toBe(abilityMod(expected.abilities[SKILL_ABILITY[k]]) + Math.floor(bonus * share));
    }
  });

  it('prints the passives from the skill totals', () => {
    expect(expected.printed.passives).toEqual({
      perception: 10 + expected.printed.skills.perception,
      insight: 10 + expected.printed.skills.insight,
      investigation: 10 + expected.printed.skills.investigation,
    });
  });

  it('prints initiative as Dexterity, except where the fixture says a feat changes it', () => {
    const dex = abilityMod(expected.abilities.dex);
    const mismatches = expected.liveMismatches.filter((m) => m.check === 'initiative');
    if (mismatches.length === 0) {
      expect(expected.printed.initiative).toBe(dex);
    } else {
      expect(mismatches).toEqual([{ check: 'initiative', printed: expected.printed.initiative, computed: dex }]);
      expect(expected.printed.initiative).not.toBe(dex);
    }
    expect(expected.liveMismatches.every((m) => m.check === 'initiative')).toBe(true);
  });

  it('prints each casting class its save DC and attack bonus', () => {
    expect(expected.printed.casting.map((c) => c.className)).toEqual(expected.casting.map((c) => c.className));
    expected.casting.forEach((c, i) => {
      const mod = abilityMod(expected.abilities[c.ability]);
      expect(expected.printed.casting[i]).toEqual({ className: c.className, saveDc: 8 + bonus + mod, attackBonus: bonus + mod });
    });
  });

  it('prints every attack with a signed bonus and a damage', () => {
    for (const attack of expected.attacks) {
      expect(attack.toHit).toMatch(/^[+-]\d+$/);
      expect(attack.damage).not.toBe('');
    }
  });

  it('prints weapon and cantrip attack bonuses from the ability and proficiency that make them', () => {
    const toHit = (name: string) => expected.attacks.find((a) => a.name === name)?.toHit;
    const str = abilityMod(expected.abilities.str);
    const dex = abilityMod(expected.abilities.dex);
    const signedStr = (n: number) => (n < 0 ? `${n}` : `+${n}`);
    if (expected.casting.length === 0) {
      expect(toHit('Longsword')).toBe(signedStr(str + bonus));
      expect(toHit('Javelin')).toBe(signedStr(str + bonus));
      expect(toHit('Light Crossbow')).toBe(signedStr(dex + bonus));
      expect(toHit('Dagger')).toBe(signedStr(Math.max(str, dex) + bonus));
      expect(toHit('Unarmed Strike')).toBe(signedStr(str + bonus));
    } else {
      expect(toHit('Dagger')).toBe(signedStr(Math.max(str, dex) + bonus));
      expect(toHit('Quarterstaff')).toBe(signedStr(str + bonus));
      const [warlock, wizard] = expected.printed.casting;
      expect(toHit('Eldritch Blast')).toBe(signedStr(warlock.attackBonus));
      expect(toHit('Fire Bolt')).toBe(signedStr(warlock.attackBonus)); // the Tiefling's legacy casts with Charisma
      expect(toHit('Ray of Frost')).toBe(signedStr(wizard.attackBonus));
      expect(toHit('Shocking Grasp')).toBe(signedStr(wizard.attackBonus));
    }
  });
});

describe('martial manifest: content', () => {
  const text = SYNTHETIC_MARTIAL_EXPECTED.pages;

  it('is a single class with no spellcasting', () => {
    expect(SYNTHETIC_MARTIAL_EXPECTED.classes).toEqual([{ name: 'Fighter', subclass: 'Champion', level: 5 }]);
    expect(SYNTHETIC_MARTIAL_EXPECTED.casting).toEqual([]);
    expect(SYNTHETIC_MARTIAL_EXPECTED.slots).toEqual([]);
    expect(SYNTHETIC_MARTIAL_EXPECTED.spells).toEqual([]);
    expect(text).toHaveLength(4);
  });

  it('has the Alert initiative the fixed formula cannot get', () => {
    expect(SYNTHETIC_MARTIAL_EXPECTED.liveMismatches).toEqual([{ check: 'initiative', printed: 5, computed: 2 }]);
  });

  it('has AC from chain mail, a shield and the Defense feat', () => {
    expect(SYNTHETIC_MARTIAL_EXPECTED.ac).toBe(16 + 2 + 1);
    const names = SYNTHETIC_MARTIAL_EXPECTED.inventory.filter((i) => i.equipped).map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['Chain Mail', 'Shield']));
  });

  it('prints page 1 values in the order of its labels', () => {
    const lines = text[0].split('\n');
    expect(lines.slice(0, PAGE1_LABELS.length)).toEqual([...PAGE1_LABELS]);
    const values = lines.slice(PAGE1_LABELS.length);
    expect(values.slice(0, 7)).toEqual([
      'Hadrek Ambermoor',
      'Wren Pallister',
      'Criminal',
      'Dwarf',
      'Fighter 5',
      'Champion',
      '6,500',
    ]);
    // proficiency bonus, AC, initiative, speed, HP max, current HP, temp HP, hit dice, death saves, heroic inspiration
    expect(values.slice(7, 18)).toEqual(['+3', '19', '+5', '30 ft.', '54', '--', '--', '5d10', '0', '0', '0']);
    // each ability: modifier, then score
    expect(values.slice(18, 30)).toEqual(['+3', '17', '+2', '14', '+3', '16', '+0', '10', '+1', '12', '-1', '8']);
    expect(values.slice(30, 36)).toEqual(['+6', '+2', '+6', '+0', '+1', '-1']);
    // 18 skills, 3 passives, then senses, defenses, armor, weapons, tools, languages and the attack rows
    expect(values.slice(36 + 18, 36 + 21)).toEqual(['14', '10', '11']);
    expect(values.slice(36 + 21, 36 + 27)).toEqual([
      'Darkvision 120 ft.',
      'Poison Resistance',
      'Light Armor, Medium Armor, Heavy Armor, Shields',
      'Simple Weapons, Martial Weapons',
      'Thieves’ Tools',
      'Common, Dwarvish, Undercommon',
    ]);
    expect(values.slice(36 + 27)).toEqual(SYNTHETIC_MARTIAL_EXPECTED.attacks.map((a) => [a.name, a.toHit, a.damage, a.notes].filter(Boolean).join(' ')));
  });

  it('leaves every play-time value at its default', () => {
    expect(SYNTHETIC_MARTIAL_EXPECTED.playTimeNonDefault).toEqual([]);
    expect(text[0]).toContain('CURRENT HIT POINTS');
    expect(text[0].split('\n').slice(PAGE1_LABELS.length + 12, PAGE1_LABELS.length + 14)).toEqual(['--', '--']);
    // CONDITIONS is the last label and has no value after it
    expect(PAGE1_LABELS[PAGE1_LABELS.length - 1]).toBe('CONDITIONS');
  });

  it('prints the same name twice in blocks, inventory and attacks, and the text agrees', () => {
    const blockHeaders = text[2].split('\n').filter((l) => l.startsWith('* '));
    const count = (needle: string) => blockHeaders.filter((l) => l.startsWith(`* ${needle} • `)).length;
    expect(count('Second Wind')).toBe(2);
    expect(count('Action Surge')).toBe(2);
    expect(text[1].split('\n').filter((l) => l === 'P Dagger 1 1 lb.')).toHaveLength(2);
    expect(text[0].split('\n').filter((l) => l.startsWith('Dagger +6 '))).toHaveLength(2);
    for (const dup of SYNTHETIC_MARTIAL_EXPECTED.duplicates) {
      const list =
        dup.list === 'blocks'
          ? SYNTHETIC_MARTIAL_EXPECTED.blocks
          : dup.list === 'inventory'
            ? SYNTHETIC_MARTIAL_EXPECTED.inventory
            : SYNTHETIC_MARTIAL_EXPECTED.attacks;
      expect(list.filter((x) => x.name === dup.name)).toHaveLength(dup.count);
    }
  });

  it('sums the item weights to the weight carried, counts the attuned item, and prints the coin', () => {
    const lines = text[1].split('\n');
    const carried = lines.find((l) => l.startsWith('WEIGHT CARRIED '))!;
    const total = SYNTHETIC_MARTIAL_EXPECTED.inventory.reduce((n, i) => n + (i.weight === '--' ? 0 : parseFloat(i.weight)), 0);
    expect(carried).toBe(`WEIGHT CARRIED ${total} lb.`);
    expect(lines).toContain('ATTUNED ITEMS 1 / 3');
    expect(SYNTHETIC_MARTIAL_EXPECTED.inventory.filter((i) => i.attuned).map((i) => i.name)).toEqual(['Cloak of Elvenkind']);
    expect(lines.slice(9, 14)).toEqual(['1', '87', '0', '40', '12']);
    expect(SYNTHETIC_MARTIAL_EXPECTED.currency).toEqual({ pp: 1, gp: 87, ep: 0, sp: 40, cp: 12 });
  });

  it('has a mixed-column story line that no field takes, and routes every other story line', () => {
    const story = SYNTHETIC_MARTIAL_EXPECTED.story;
    expect(story.mixedLines).toEqual(['SKIN Weathered tan   He keeps a ledger of favours in a battered pocket book.']);
    expect(text[3].split('\n')).toContain(story.mixedLines[0]);
    expectStoryAccounted(SYNTHETIC_MARTIAL_EXPECTED);
  });
});

describe('caster manifest: content', () => {
  const E = SYNTHETIC_CASTER_EXPECTED;
  const text = E.pages;

  it('is two casting classes with pact slots', () => {
    expect(E.classes.map((c) => `${c.name} ${c.level}`)).toEqual(['Warlock 3', 'Wizard 4']);
    expect(E.casting).toEqual([
      { className: 'Warlock', ability: 'cha' },
      { className: 'Wizard', ability: 'int' },
    ]);
    expect(E.slots).toEqual([
      { level: 1, max: 4, pact: false },
      { level: 2, max: 3, pact: false },
      { level: 2, max: 2, pact: true },
    ]);
    expect(text).toHaveLength(5);
    expect(E.storyPage).toBe(5);
  });

  it('prints the casting header as classes, abilities, save DCs and attack bonuses', () => {
    const lines = text[3].split('\n');
    expect(lines).toContain('Warlock / Wizard CHA / INT 14 / 13 +6 / +5');
    expect(lines).toContain('=== CANTRIPS ===');
    expect(lines).toContain('=== 1st LEVEL === 4 Slots');
    expect(lines).toContain('=== 2nd LEVEL === 3 Slots + 2 Pact Slots');
  });

  it('prints every spell as a row in the spec order, and the rows are the expected list', () => {
    const rows = text[3].split('\n').filter((l) => /^[OP] /.test(l));
    expect(rows).toHaveLength(E.spells.length);
    E.spells.forEach((s, i) => {
      expect(rows[i].startsWith(`${s.state === 'always' ? 'P' : 'O'} ${s.printedName} ${s.from} ${s.saveOrAttack} ${s.castingTime} ${s.range} ${s.components} ${s.duration} ${s.book}`)).toBe(true);
      expect(rows[i].slice(rows[i].indexOf(s.book) + s.book.length).trim()).toBe(s.notes);
    });
    // 8 cantrips, then 1st level, then 2nd level, in header order
    expect(E.spells.map((s) => s.level)).toEqual([...E.spells.map((s) => s.level)].sort((a, b) => a - b));
    expect(E.spells.filter((s) => s.level === 0)).toHaveLength(8);
  });

  it('prints a ritual with the [R] mark and an `always` row with P', () => {
    const ritual = E.spells.filter((s) => s.printedName.endsWith(' [R]')).map((s) => s.name);
    expect(ritual).toEqual(['Comprehend Languages', 'Detect Magic', 'Find Familiar', 'Identify']);
    expect(text[3]).toContain('O Detect Magic [R] Wizard');
    expect(E.spells.filter((s) => s.state === 'always').every((s) => ['Warlock', 'Wizard', 'Tiefling', 'Fiend Patron'].includes(s.from))).toBe(true);
  });

  it('prints three names from two sources each, all kept', () => {
    const byName = new Map<string, string[]>();
    for (const s of E.spells) byName.set(s.name, [...(byName.get(s.name) ?? []), s.from]);
    const duplicated = [...byName].filter(([, from]) => from.length > 1).sort(([a], [b]) => a.localeCompare(b));
    expect(duplicated).toEqual([
      ['Burning Hands', ['Fiend Patron', 'Wizard']],
      ['Misty Step', ['Wizard', 'Warlock']],
      ['Scorching Ray', ['Fiend Patron', 'Wizard']],
    ]);
    expect(E.duplicates.filter((d) => d.list === 'spells').map((d) => d.name).sort()).toEqual(['Burning Hands', 'Misty Step', 'Scorching Ray']);
    // the same name and the same source, never twice
    const keys = E.spells.map((s) => `${s.name}|${s.from}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('counts the choice gaps a prepared issue absorbs from the listed spells of each prepared class', () => {
    for (const { className, count } of E.spellChoiceGaps) {
      expect(E.spells.filter((s) => s.from === className && s.state === 'listed')).toHaveLength(count);
    }
    expect(E.preparedClasses).toEqual(E.spellChoiceGaps.map((c) => c.className));
  });

  it('has an observed field on no page, on purpose', () => {
    const lost = SYNTHETIC_CASTER_MANIFEST.observed_fields.filter((f) => !text.some((t) => t.includes(f.value)));
    expect(lost.map((f) => f.field_path)).toEqual(['feature.pact_of_the_blade']);
  });

  it('has no unsortable story line and routes every story line', () => {
    expect(E.story.mixedLines).toEqual([]);
    expectStoryAccounted(E);
  });

  it('puts a legacy book code on an SRD name, and the other books are 2024', () => {
    expect(E.linkGateBlocked).toEqual(['Arcane Recovery']);
    const headers = text[2].split('\n').filter((l) => l.startsWith('* '));
    expect(headers.filter((l) => !l.includes('PHB-2024 '))).toEqual(['* Arcane Recovery • PHB-2014 115']);
  });

  it('sums the item weights to the weight carried and prints the attuned ring', () => {
    const lines = text[1].split('\n');
    const total = E.inventory.reduce((n, i) => n + (i.weight === '--' ? 0 : parseFloat(i.weight)), 0);
    expect(lines).toContain(`WEIGHT CARRIED ${total} lb.`);
    expect(lines).toContain('ATTUNED ITEMS 1 / 3');
    expect(lines).toContain('P Ring of Mind Shielding (Attuned) 1 --');
    expect(E.resources.find((r) => r.name === 'Wand of Magic Missiles')).toMatchObject({ max: 7, recharge: 'other' });
  });

  it('has the first-level and second-level slots Wizard 4 gives', () => {
    // full caster level 4: 4 first-level, 3 second-level slots; Warlock 3: two second-level pact slots
    expect(E.slots.filter((s) => !s.pact).map((s) => s.max)).toEqual([4, 3]);
    expect(E.slots.filter((s) => s.pact)).toEqual([{ level: 2, max: 2, pact: true }]);
  });
});

describe.each(CASES)('%s manifest: the page texts agree with the expected lists', (_name, _manifest, expected) => {
  it('prints each inventory item as a row', () => {
    const rows = expected.pages[1].split('\n').filter((l) => /^[PO] /.test(l));
    expect(rows).toEqual(
      expected.inventory.map((i) => `${i.equipped ? 'P' : 'O'} ${i.name}${i.attuned ? ' (Attuned)' : ''} ${i.quantity} ${i.weight}`),
    );
  });

  it('prints each block header and its text lines, in sections', () => {
    const lines = expected.pages[2].split('\n');
    const expectedLines: string[] = [];
    for (const [heading, group] of [
      ['CLASS FEATURES', 'class'],
      ['SPECIES TRAITS', 'species'],
      ['FEATS', 'feat'],
      ['ACTIONS', 'other'],
    ] as const) {
      expectedLines.push(`=== ${heading} ===`);
      for (const b of expected.blocks.filter((x) => x.group === group)) {
        expectedLines.push(`* ${b.name}${b.book ? ` • ${b.book}` : ''}`, ...b.textLines);
      }
    }
    expectedLines.push('=== RESOURCES ===');
    for (const r of expected.resources) expectedLines.push(`${r.name} ${r.max} ${r.printedRecharge}`);
    expectedLines.push(...expected.unplaced.filter((u) => u.page === 3).map((u) => u.text));
    expect(lines).toEqual(expectedLines);
    for (const b of expected.blocks) {
      expect(b.textLines.every((l) => !l.startsWith('* ') && !l.startsWith('=== '))).toBe(true);
    }
  });

  it('maps each printed recharge word to its recharge', () => {
    const map: Record<string, string> = { 'Short Rest': 'short', 'Long Rest': 'long', Dawn: 'other' };
    for (const r of expected.resources) expect(map[r.printedRecharge]).toBe(r.recharge);
  });

  it('lists each unplaced line at its position', () => {
    for (const u of expected.unplaced) {
      expect(expected.pages[u.page - 1].split('\n')[u.line - 1]).toBe(u.text);
    }
    expect(expected.unplaced).toHaveLength(1);
  });

  it('has a story page headed CHARACTER APPEARANCE and reaching CHARACTER BACKSTORY', () => {
    const lines = expected.pages[expected.storyPage - 1].split('\n');
    expect(lines[0]).toBe('CHARACTER APPEARANCE');
    expect(lines).toContain('CHARACTER BACKSTORY');
    expect(expected.storyPage).toBe(expected.pages.length);
  });
});

describe.each(CASES)('%s manifest: SRD names', (_name, _manifest, expected) => {
  it.each(expected.srdProbes.map((p) => [`${p.category}: ${p.name}`, p] as const))('%s', (_label, probe) => {
    expect(srdRef(probe.category, probe.name) !== undefined).toBe(probe.linked);
  });

  it('names the species, background, classes and subclasses as SRD 5.2.1 does', () => {
    expect(srdRef('species', expected.species)).toBeDefined();
    expect(srdRef('background', expected.background)).toBeDefined();
    for (const c of expected.classes) {
      expect(srdRef('class', c.name)).toBeDefined();
      expect(srdRef('subclass', c.subclass)).toBeDefined();
    }
  });

  it('reads feats and spells from the SRD only', () => {
    for (const b of expected.blocks.filter((x) => x.group === 'feat')) {
      expect(srdRef('feat', b.name)).toBeDefined();
    }
    for (const s of expected.spells) {
      expect(srdRef('spell', s.printedName), s.printedName).toBeDefined();
    }
  });

  it('gives a SRD-only 2024 book code to every block except the one deliberate legacy code', () => {
    for (const b of expected.blocks) {
      if (expected.linkGateBlocked.includes(b.name)) {
        expect(b.book).toMatch(/^PHB-2014 \d+$/);
      } else {
        expect(b.book).toMatch(/^PHB-2024 \d+$/);
      }
    }
  });
});

describe('both manifests', () => {
  it('are the two exported, martial first, with different ids and files', () => {
    expect(SYNTHETIC_MANIFESTS).toEqual([SYNTHETIC_MARTIAL_MANIFEST, SYNTHETIC_CASTER_MANIFEST]);
    expect(SYNTHETIC_MARTIAL_EXPECTED.manifestId).not.toBe(SYNTHETIC_CASTER_EXPECTED.manifestId);
    expect(SYNTHETIC_MARTIAL_EXPECTED.fileName).not.toBe(SYNTHETIC_CASTER_EXPECTED.fileName);
  });

  it('use the same page-1 labels, in the same fixed order', () => {
    const a = SYNTHETIC_MARTIAL_EXPECTED.pages[0].split('\n').slice(0, PAGE1_LABELS.length);
    const b = SYNTHETIC_CASTER_EXPECTED.pages[0].split('\n').slice(0, PAGE1_LABELS.length);
    expect(a).toEqual(b);
    expect(a).toEqual([...PAGE1_LABELS]);
  });

  it('carry no path, hash or name that points outside the fixture', () => {
    const blob = JSON.stringify(SYNTHETIC_MANIFESTS);
    expect(blob).not.toMatch(/\/home\/|\.realmweaver|eval-private|GEMINI|NEO4J|\.secrets/);
  });

  it('give abilities as the six final scores', () => {
    for (const e of [SYNTHETIC_MARTIAL_EXPECTED, SYNTHETIC_CASTER_EXPECTED]) {
      for (const a of ABILITY_ORDER as readonly Ability[]) {
        expect(Number.isInteger(e.abilities[a])).toBe(true);
      }
    }
  });
});

/**
 * Every line of the story page is a heading, a line routed to one field, or a mixed line: the
 * fixture's own accounting, before any importer sees it.
 */
function expectStoryAccounted(expected: SyntheticExpected): void {
  const story = expected.story;
  const headings = [
    'CHARACTER APPEARANCE',
    'PERSONALITY TRAITS',
    'IDEALS',
    'BONDS',
    'FLAWS',
    'ALLIES & ORGANIZATIONS',
    'CHARACTER BACKSTORY',
    'ADDITIONAL NOTES',
  ];
  const routed = [
    ...headings,
    ...story.personality,
    ...story.ideals,
    ...story.bonds,
    ...story.flaws,
    ...story.appearance,
    ...story.details,
    ...story.allies,
    ...story.backstory,
    ...story.notes,
    ...story.mixedLines,
  ];
  const page = expected.pages[expected.storyPage - 1].split('\n');
  expect([...routed].sort()).toEqual([...page].sort());
  // the labelled lines a field takes
  for (const label of ['GENDER ', 'AGE ', 'HEIGHT ', 'WEIGHT ', 'EYES ', 'HAIR ', 'SIZE ']) {
    expect(story.appearance.some((l) => l.startsWith(label)), label).toBe(true);
  }
  expect(story.details.map((l) => l.split(' ')[0])).toEqual(['ALIGNMENT', 'FAITH']);
}
