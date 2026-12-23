/**
 * tests/build5e/editSheet.test.ts — plan S9a: the pure edits the Sheet tab makes to a build.
 * Each edit answers a new build and never changes the one given (the store freezes what it is
 * handed, so a mutating edit would throw on the second use). Invented data only.
 */
import { describe, expect, it } from 'vitest';
import type { MechanicalBuild } from '../../types/MechanicalBuild';
import {
  addCasting,
  addSlot,
  COIN_MAX,
  editCasting,
  editSlot,
  parseScore,
  PRINTED_MAX,
  PRINTED_MIN,
  removeCasting,
  removeSlot,
  setAbilityScore,
  setCombatNumber,
  setCombatText,
  setCurrency,
  setPrinted,
  setProficiencyList,
  setSaveProficiency,
  setSkillLevel,
  setTextList,
} from '../../utils/build5e/editSheet';
import { dismissCheck, dismissedLiveChecks, liveChecks, printedMarks, restoreCheck } from '../../utils/build5e/checks';
import { classPickerSpells, preparedCaster, preparedContractGaps } from '../../utils/build5e/issueActions';
import { readBuild } from '../../utils/build5e/readBuild';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

/** Deep-freeze, as the store does to what it keeps: an edit that mutates its input throws. */
function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

describe('the Sheet tab\'s edits', () => {
  it('sets one ability score and leaves everything else as it was', () => {
    const before = frozen(sheetBuild());
    const after = setAbilityScore(before, 'str', 18);
    expect(after.abilities).toEqual({ ...before.abilities, str: 18 });
    expect({ ...after, abilities: before.abilities }).toEqual(before);
    expect(after.classes).toBe(before.classes);
  });

  it('sets and clears a save proficiency', () => {
    const before = frozen(sheetBuild());
    expect(setSaveProficiency(before, 'str', true).saves).toEqual({ ...before.saves, str: true });
    expect(setSaveProficiency(before, 'int', false).saves).toEqual({ ...before.saves, int: false });
  });

  it('sets a skill to each of the four levels', () => {
    const before = frozen(sheetBuild());
    for (const level of ['none', 'half', 'proficient', 'expertise'] as const) {
      expect(setSkillLevel(before, 'stealth', level).skills.stealth).toBe(level);
    }
    expect(setSkillLevel(before, 'stealth', 'half').skills.arcana).toBe('proficient');
  });

  it('sets armor class and the hit point maximum', () => {
    const before = frozen(sheetBuild());
    expect(setCombatNumber(before, 'ac', 17)).toMatchObject({ ac: 17, hpMax: before.hpMax });
    expect(setCombatNumber(before, 'hpMax', 40)).toMatchObject({ hpMax: 40, ac: before.ac });
  });

  it('carries an armor class correction to the printed armor class too, so what the game plays from agrees', () => {
    const before = frozen(sheetBuild());
    const printed = { ...before, printed: { ...before.printed, ac: 15 } };
    const after = setCombatNumber(frozen(printed), 'ac', 17);
    expect(after).toMatchObject({ ac: 17, printed: { ac: 17 } });
    expect(printed.printed.ac).toBe(15);
    expect(setCombatNumber(frozen(printed), 'hpMax', 40).printed.ac).toBe(15);
  });

  it('adds no printed armor class to a build that printed none', () => {
    const bare = frozen({ ...sheetBuild(), printed: { abilityMods: {}, saves: {}, skills: {}, passives: {}, casting: [] } });
    expect('ac' in setCombatNumber(bare, 'ac', 17).printed).toBe(false);
  });

  it('sets speed and hit dice as typed', () => {
    const before = frozen(sheetBuild());
    expect(setCombatText(before, 'speed', '35 ft., fly 30 ft.').speed).toBe('35 ft., fly 30 ft.');
    expect(setCombatText(before, 'hitDice', '4d8').hitDice).toBe('4d8');
  });

  it('sets experience, and removes the key when it is cleared', () => {
    const before = frozen(sheetBuild());
    expect(setCombatText(before, 'xp', '6500 XP').xp).toBe('6500 XP');
    const cleared = setCombatText(before, 'xp', '');
    expect('xp' in cleared).toBe(false);
  });

  it('sets the senses and defenses, and each proficiency list', () => {
    const before = frozen(sheetBuild());
    expect(setTextList(before, 'senses', ['Darkvision 60 ft.']).senses).toEqual(['Darkvision 60 ft.']);
    expect(setTextList(before, 'defenses', []).defenses).toEqual([]);
    for (const kind of ['armor', 'weapons', 'tools', 'languages'] as const) {
      const after = setProficiencyList(before, kind, ['One', 'Two']);
      expect(after.proficiencies[kind]).toEqual(['One', 'Two']);
      for (const other of ['armor', 'weapons', 'tools', 'languages'] as const) {
        if (other !== kind) expect(after.proficiencies[other]).toBe(before.proficiencies[other]);
      }
    }
  });
});

describe('parseScore', () => {
  it('reads a whole number inside the range', () => {
    expect(parseScore('18', 1, 30)).toBe(18);
    expect(parseScore(' 7 ', 1, 30)).toBe(7);
    expect(parseScore('1', 1, 30)).toBe(1);
    expect(parseScore('30', 1, 30)).toBe(30);
  });

  it('refuses text that is not a whole number, or is outside the range', () => {
    for (const bad of ['', ' ', '-', 'abc', '1.5', '1e1', '0', '31', '-3', '1 8']) {
      expect(parseScore(bad, 1, 30), JSON.stringify(bad)).toBeNull();
    }
  });

  it('allows a negative number where the range does', () => {
    expect(parseScore('-2', -5, 5)).toBe(-2);
  });
});

describe('restoring a dismissed check', () => {
  // The sheet fixture prints Intelligence +4 where the formula gives +3: one live check.
  const found = () => sheetBuild();

  it('lists a dismissed check while its two values hold, and not before or after', () => {
    const b = found();
    expect(dismissedLiveChecks(b)).toEqual([]);
    const dismissed = dismissCheck(b, 'abilityMod:int');
    expect(dismissedLiveChecks(dismissed)).toEqual([
      { check: 'abilityMod:int', label: 'Intelligence modifier', printed: 4, computed: 3 },
    ]);
    const changed = setAbilityScore(dismissed, 'int', 18);
    expect(dismissedLiveChecks(changed).map((c) => c.check)).not.toContain('abilityMod:int');
  });

  it('brings a dismissed check back when it is restored', () => {
    const dismissed = dismissCheck(found(), 'abilityMod:int');
    expect(liveChecks(dismissed)).toEqual([]);
    const restored = restoreCheck(dismissed, 'abilityMod:int');
    expect(liveChecks(restored).map((c) => c.check)).toEqual(['abilityMod:int']);
    expect(restored.dismissedChecks).toEqual([]);
  });

  it('restores only the named check, and gives the same build back when there is nothing to restore', () => {
    const b = found();
    expect(restoreCheck(b, 'abilityMod:int')).toBe(b);
    const two = dismissCheck(
      { ...b, printed: { ...b.printed, initiative: 5 } } as MechanicalBuild,
      'abilityMod:int',
    );
    const both = dismissCheck(two, 'initiative');
    expect(both.dismissedChecks).toHaveLength(2);
    expect(restoreCheck(both, 'initiative').dismissedChecks.map((d) => d.check)).toEqual(['abilityMod:int']);
  });
});

describe('the printed marks the sheet shows', () => {
  // The sheet fixture prints Intelligence +4 where the formula gives +3: one mismatch.
  const withInitiative = (): MechanicalBuild => {
    const b = sheetBuild();
    return { ...b, printed: { ...b.printed, initiative: 5 } };
  };

  it('has an entry for every mismatch, none accepted until it is dismissed', () => {
    const marks = printedMarks(withInitiative());
    expect([...marks]).toEqual([
      ['abilityMod:int', { printed: 4, accepted: false }],
      ['initiative', { printed: 5, accepted: false }],
    ]);
  });

  it('keeps a dismissed mismatch, marked accepted, while the live list leaves it out', () => {
    const dismissed = dismissCheck(withInitiative(), 'initiative');
    expect(liveChecks(dismissed).map((c) => c.check)).toEqual(['abilityMod:int']);
    expect(printedMarks(dismissed).get('initiative')).toEqual({ printed: 5, accepted: true });
    expect(printedMarks(dismissed).get('abilityMod:int')).toEqual({ printed: 4, accepted: false });
  });

  it('drops a mark once the formula agrees with the PDF, accepted or not', () => {
    const dismissed = dismissCheck(withInitiative(), 'abilityMod:int');
    const agreed = setAbilityScore(dismissed, 'int', 18);
    expect(printedMarks(agreed).has('abilityMod:int')).toBe(false);
  });

  it('shows the dismissed check as live again once the values change, and as live again when restored', () => {
    const dismissed = dismissCheck(withInitiative(), 'abilityMod:int');
    // Intelligence 12 is +1: a different pair than the dismissed +4 / +3, so the dismissal no longer holds.
    expect(printedMarks(setAbilityScore(dismissed, 'int', 12)).get('abilityMod:int')).toEqual({ printed: 4, accepted: false });
    expect(printedMarks(restoreCheck(dismissed, 'abilityMod:int')).get('abilityMod:int')).toEqual({ printed: 4, accepted: false });
  });
});

describe('coin', () => {
  it('sets one coin and leaves the other four and the rest of the build as they were', () => {
    const before = frozen(sheetBuild());
    const after = setCurrency(before, 'gp', 250);
    expect(after.currency).toEqual({ ...before.currency, gp: 250 });
    expect({ ...after, currency: before.currency }).toEqual(before);
    expect(after.inventory).toBe(before.inventory);
  });

  it(`takes 0 and ${COIN_MAX} and nothing outside them`, () => {
    const before = frozen(sheetBuild());
    expect(setCurrency(before, 'sp', 0).currency.sp).toBe(0);
    expect(setCurrency(before, 'pp', COIN_MAX).currency.pp).toBe(COIN_MAX);
    for (const bad of [-1, COIN_MAX + 1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(setCurrency(before, 'gp', bad), String(bad)).toBe(before);
    }
  });

  it('gives the same build back for a coin the build does not have, or for the amount it already holds', () => {
    const before = frozen(sheetBuild());
    expect(setCurrency(before, 'gold' as never, 5)).toBe(before);
    expect(setCurrency(before, 'gp', before.currency.gp)).toBe(before);
  });
});

/** The invented caster with a printed casting row per class: Wizard DC 14 / +6, Warlock DC 13 / +5. */
function casterBuild(patch: Partial<MechanicalBuild> = {}): MechanicalBuild {
  const base = sheetBuild();
  return sheetBuild({
    printed: {
      ...base.printed,
      casting: [
        { className: 'Wizard', saveDc: 14, attackBonus: 6 },
        { className: 'Warlock', saveDc: 13, attackBonus: 5 },
      ],
    },
    ...patch,
  });
}
const castingChecks = (b: MechanicalBuild): string[] => liveChecks(b).map((c) => c.check).filter((c) => c.startsWith('casting:'));

describe('casting lines', () => {
  it('adds a line with an id of its own, edited, with no source, and trims the class name', () => {
    const before = frozen(sheetBuild());
    const after = addCasting(before, { className: '  Cleric ', ability: 'wis' });
    expect(after.casting).toHaveLength(3);
    expect(after.casting[2]).toEqual({ id: 'casting-added-1', className: 'Cleric', ability: 'wis', edited: true });
    expect(after.casting.slice(0, 2)).toEqual(before.casting);
    expect(addCasting(after, { className: 'Druid', ability: 'wis' }).casting[3].id).toBe('casting-added-2');
  });

  it('adds nothing without a class name or with an ability that is not one', () => {
    const before = frozen(sheetBuild());
    expect(addCasting(before, { className: '   ', ability: 'int' })).toBe(before);
    expect(addCasting(before, { className: 'Cleric', ability: 'luck' as never })).toBe(before);
  });

  it('edits the ability: the line keeps its id and source, is marked edited, and nothing else moves', () => {
    const before = frozen(casterBuild());
    const after = editCasting(before, 'bl-cast-wizard', { ability: 'wis' });
    expect(after.casting[0]).toEqual({ ...before.casting[0], ability: 'wis', edited: true });
    expect(after.casting[1]).toBe(before.casting[1]);
    expect({ ...after, casting: before.casting }).toEqual(before);
  });

  it('gives the same build back for a missing line, nothing that differs, a blank name or an ability that is not one', () => {
    const before = frozen(casterBuild());
    expect(editCasting(before, 'nope', { ability: 'wis' })).toBe(before);
    expect(editCasting(before, 'bl-cast-wizard', { className: 'Wizard', ability: 'int' })).toBe(before);
    expect(editCasting(before, 'bl-cast-wizard', { className: '  ' })).toBe(before);
    expect(editCasting(before, 'bl-cast-wizard', { ability: 'luck' as never })).toBe(before);
    // A bad field refuses the whole edit, not just itself.
    expect(editCasting(before, 'bl-cast-wizard', { className: 'Sorcerer', ability: 'luck' as never })).toBe(before);
  });

  it('removes the one line', () => {
    const before = frozen(casterBuild());
    const after = removeCasting(before, 'bl-cast-warlock');
    expect(after.casting.map((l) => l.id)).toEqual(['bl-cast-wizard']);
    expect(removeCasting(before, 'nope')).toBe(before);
  });

  describe('renaming a class', () => {
    const renamed = (from: MechanicalBuild = frozen(casterBuild())) => editCasting(from, 'bl-cast-wizard', { className: ' Sorcerer ' });

    it('renames the line, trimmed, and marks only it edited', () => {
      const before = casterBuild();
      const after = renamed();
      expect(after.casting[0]).toEqual({ ...before.casting[0], className: 'Sorcerer', edited: true });
      expect(after.casting[1]).toEqual(before.casting[1]);
    });

    it('takes the printed casting row along, so the class keeps its one save DC check and one attack bonus check', () => {
      const before = casterBuild();
      expect(castingChecks(before).sort()).toEqual([
        'casting:bl-cast-warlock:attackBonus', 'casting:bl-cast-warlock:saveDc',
        'casting:bl-cast-wizard:attackBonus', 'casting:bl-cast-wizard:saveDc',
      ]);
      const after = renamed();
      expect(after.printed.casting).toEqual([
        { className: 'Sorcerer', saveDc: 14, attackBonus: 6 },
        { className: 'Warlock', saveDc: 13, attackBonus: 5 },
      ]);
      expect(castingChecks(after).sort()).toEqual(castingChecks(before).sort());
      const sorcerer = liveChecks(after).filter((c) => c.check.startsWith('casting:bl-cast-wizard'));
      expect(sorcerer.map((c) => c.label)).toEqual(['Sorcerer spell save DC', 'Sorcerer spell attack bonus']);
    });

    it('keeps a dismissed casting check dismissed, since it is kept by the line and not its name', () => {
      const dismissed = dismissCheck(casterBuild(), 'casting:bl-cast-wizard:saveDc');
      const after = editCasting(dismissed, 'bl-cast-wizard', { className: 'Sorcerer' });
      expect(castingChecks(after)).not.toContain('casting:bl-cast-wizard:saveDc');
      expect(dismissedLiveChecks(after).map((c) => c.check)).toEqual(['casting:bl-cast-wizard:saveDc']);
    });

    it('renames the prepared issue\'s path, so the issue still resolves to its class', () => {
      const before = casterBuild();
      const after = renamed();
      const issue = after.issues.find((i) => i.id === 'bl-issue-2')!;
      expect(issue.path).toBe('spells.Sorcerer');
      expect(preparedCaster(after, issue)?.id).toBe('bl-cast-wizard');
      expect(after.issues.filter((i) => i.id !== 'bl-issue-2')).toEqual(before.issues.filter((i) => i.id !== 'bl-issue-2'));
    });

    it('keeps the prepared-spell picker joined: the class\'s own spells follow the name, other spells stay', () => {
      const before = frozen(casterBuild());
      expect(classPickerSpells(before, 'Wizard').map((s) => s.id)).toEqual(['bl-spell-2', 'bl-spell-3', 'bl-spell-6']);
      const after = renamed(before);
      expect(classPickerSpells(after, 'Sorcerer').map((s) => s.id)).toEqual(['bl-spell-2', 'bl-spell-3', 'bl-spell-6']);
      expect(classPickerSpells(after, 'Wizard')).toEqual([]);
      expect(after.spells.filter((s) => s.from === 'Sorcerer').map((s) => s.id)).toEqual(['bl-spell-1', 'bl-spell-2', 'bl-spell-3', 'bl-spell-6']);
      // A spell from another class or from a feature is not touched, and the same object comes back.
      expect(after.spells[3]).toBe(before.spells[3]);
      expect(after.spells[4]).toBe(before.spells[4]);
      expect(preparedContractGaps(after)).toEqual(preparedContractGaps(before));
    });

    it('reads a rename that only changes the case as the same class', () => {
      const after = editCasting(casterBuild(), 'bl-cast-wizard', { className: 'wizard' });
      expect(after.casting[0].className).toBe('wizard');
      expect(after.printed.casting[0].className).toBe('wizard');
      expect(after.issues.find((i) => i.id === 'bl-issue-2')!.path).toBe('spells.wizard');
      expect(castingChecks(after)).toHaveLength(4);
    });

    it('leaves the rows, the issue and the spells alone while another line still goes by the old name, and gives the new name its own row', () => {
      const twins = addCasting(casterBuild(), { className: 'Wizard', ability: 'cha' });
      const after = editCasting(twins, 'casting-added-1', { className: 'Sorcerer' });
      expect(after.printed.casting.map((r) => r.className)).toEqual(['Wizard', 'Warlock', 'Sorcerer']);
      expect(after.printed.casting[2]).toEqual({ className: 'Sorcerer', saveDc: 14, attackBonus: 6 });
      expect(after.issues.find((i) => i.id === 'bl-issue-2')!.path).toBe('spells.Wizard');
      expect(after.spells).toEqual(twins.spells);
    });

    it('changes nothing else when the class has no printed row, no issue and no spell', () => {
      const bare = sheetBuild({ printed: { ...sheetBuild().printed, casting: [] }, issues: [], spells: [] });
      const after = editCasting(bare, 'bl-cast-warlock', { className: 'Cleric' });
      expect({ ...after, casting: bare.casting }).toEqual(bare);
    });
  });
});

describe('spell slots', () => {
  it('adds a slot line with an id of its own, edited, with no source', () => {
    const before = frozen(sheetBuild());
    const after = addSlot(before, { level: 2, max: 3, pact: false });
    expect(after.slots).toHaveLength(3);
    expect(after.slots[2]).toEqual({ id: 'slot-added-1', level: 2, max: 3, pact: false, edited: true });
    expect(after.slots.slice(0, 2)).toEqual(before.slots);
    expect(addSlot(after, { level: 3, max: 2, pact: true }).slots[3].id).toBe('slot-added-2');
  });

  it('takes levels 1 to 9 and a maximum of 0 to 9, and nothing outside them', () => {
    const before = frozen(sheetBuild());
    expect(addSlot(before, { level: 1, max: 0, pact: false }).slots[2]).toMatchObject({ level: 1, max: 0 });
    expect(addSlot(before, { level: 9, max: 9, pact: true }).slots[2]).toMatchObject({ level: 9, max: 9, pact: true });
    for (const level of [0, 10, -1, 1.5, Number.NaN]) {
      expect(addSlot(before, { level, max: 2, pact: false }), `level ${level}`).toBe(before);
    }
    for (const max of [-1, 10, 2.5, Number.NaN]) {
      expect(addSlot(before, { level: 2, max, pact: false }), `max ${max}`).toBe(before);
    }
    expect(addSlot(before, { level: 2, max: 2, pact: 'yes' as never })).toBe(before);
  });

  it('edits the count: the line keeps its id and source, is marked edited, and nothing else moves', () => {
    const base = sheetBuild();
    const before = frozen({ ...base, slots: [{ ...base.slots[0], source: 'p3 l15' }, base.slots[1]] });
    const after = editSlot(before, 'bl-slot-1', { max: 3 });
    expect(after.slots[0]).toEqual({ ...before.slots[0], max: 3, edited: true });
    expect(after.slots[0].source).toBe('p3 l15');
    expect(after.slots[1]).toBe(before.slots[1]);
    expect({ ...after, slots: before.slots }).toEqual(before);
  });

  it('edits the level and the pact flag', () => {
    const before = frozen(sheetBuild());
    expect(editSlot(before, 'bl-slot-2', { level: 2 }).slots[1]).toEqual({ ...before.slots[1], level: 2, edited: true });
    expect(editSlot(before, 'bl-slot-1', { pact: true }).slots[0]).toEqual({ ...before.slots[0], pact: true, edited: true });
    expect(editSlot(before, 'bl-slot-2', { level: 3, max: 2, pact: false }).slots[1]).toEqual({
      id: 'bl-slot-2', level: 3, max: 2, pact: false, edited: true,
    });
  });

  it('gives the same build back for a missing line, nothing that differs, or any value outside its range', () => {
    const before = frozen(sheetBuild());
    expect(editSlot(before, 'nope', { max: 3 })).toBe(before);
    expect(editSlot(before, 'bl-slot-1', { level: 1, max: 4, pact: false })).toBe(before);
    expect(editSlot(before, 'bl-slot-1', { level: 10 })).toBe(before);
    expect(editSlot(before, 'bl-slot-1', { level: 0 })).toBe(before);
    expect(editSlot(before, 'bl-slot-1', { max: 10 })).toBe(before);
    expect(editSlot(before, 'bl-slot-1', { max: -1 })).toBe(before);
    expect(editSlot(before, 'bl-slot-1', { max: 1.5 })).toBe(before);
    expect(editSlot(before, 'bl-slot-1', { pact: 1 as never })).toBe(before);
    // A bad field refuses the whole edit.
    expect(editSlot(before, 'bl-slot-1', { max: 2, level: 12 })).toBe(before);
  });

  it('removes the one line', () => {
    const before = frozen(sheetBuild());
    expect(removeSlot(before, 'bl-slot-1').slots.map((l) => l.id)).toEqual(['bl-slot-2']);
    expect(removeSlot(before, 'nope')).toBe(before);
  });
});

describe('the printed totals', () => {
  const key = (build: MechanicalBuild) => liveChecks(build).map((c) => c.check);

  it('sets each kind of printed total where the checks read it', () => {
    const before = frozen(casterBuild());
    expect(setPrinted(before, 'proficiencyBonus', 3).printed.proficiencyBonus).toBe(3);
    expect(setPrinted(before, 'initiative', 4).printed.initiative).toBe(4);
    expect(setPrinted(before, 'abilityMod:int', 5).printed.abilityMods).toEqual({ int: 5, dex: 2 });
    expect(setPrinted(before, 'save:dex', 6).printed.saves).toEqual({ dex: 6 });
    expect(setPrinted(before, 'skill:stealth', 7).printed.skills).toEqual({ stealth: 7 });
    expect(setPrinted(before, 'passive:perception', 12).printed.passives).toEqual({ perception: 12 });
    expect(setPrinted(before, 'casting:bl-cast-wizard:saveDc', 15).printed.casting[0]).toEqual({ className: 'Wizard', saveDc: 15, attackBonus: 6 });
    expect(setPrinted(before, 'casting:bl-cast-warlock:attackBonus', 7).printed.casting[1]).toEqual({ className: 'Warlock', saveDc: 13, attackBonus: 7 });
  });

  it('changes only the one total, and leaves a line of the build alone', () => {
    const before = frozen(casterBuild());
    const after = setPrinted(before, 'save:dex', 6);
    expect({ ...after, printed: before.printed }).toEqual(before);
    expect(after.printed.abilityMods).toBe(before.printed.abilityMods);
    expect(after.classes).toBe(before.classes);
  });

  it('shows the corrected number in the check, and settles the check once it equals the formula', () => {
    const before = frozen(casterBuild());
    const fixed = setPrinted(before, 'abilityMod:int', 3);
    expect(key(before)).toContain('abilityMod:int');
    expect(key(fixed)).not.toContain('abilityMod:int');
    expect(printedMarks(fixed).has('abilityMod:int')).toBe(false);
    expect(liveChecks(setPrinted(before, 'abilityMod:int', 6)).find((c) => c.check === 'abilityMod:int')).toMatchObject({ printed: 6, computed: 3 });
  });

  it('removes a total when given none, so the formula plays; the check goes with it', () => {
    const before = frozen(casterBuild());
    const after = setPrinted(before, 'abilityMod:int', undefined);
    expect(after.printed.abilityMods).toEqual({ dex: 2 });
    expect(key(after)).not.toContain('abilityMod:int');
    expect(setPrinted(after, 'abilityMod:int', undefined)).toBe(after);
    expect(setPrinted(before, 'proficiencyBonus', undefined).printed).not.toHaveProperty('proficiencyBonus');
    expect(setPrinted(before, 'initiative', undefined)).toBe(before);
  });

  it('removes one casting number and keeps the other; the row goes once it holds neither', () => {
    const before = frozen(casterBuild());
    const noDc = setPrinted(before, 'casting:bl-cast-wizard:saveDc', undefined);
    expect(noDc.printed.casting[0]).toEqual({ className: 'Wizard', attackBonus: 6 });
    expect(castingChecks(noDc)).toContain('casting:bl-cast-wizard:attackBonus');
    expect(castingChecks(noDc)).not.toContain('casting:bl-cast-wizard:saveDc');
    const none = setPrinted(noDc, 'casting:bl-cast-wizard:attackBonus', undefined);
    expect(none.printed.casting.map((r) => r.className)).toEqual(['Warlock']);
  });

  it('writes a casting row for a class that has none', () => {
    const before = frozen(sheetBuild());
    expect(before.printed.casting).toEqual([]);
    const after = setPrinted(before, 'casting:bl-cast-warlock:saveDc', 15);
    expect(after.printed.casting).toEqual([{ className: 'Warlock', saveDc: 15 }]);
    expect(castingChecks(after)).toEqual(['casting:bl-cast-warlock:saveDc']);
    expect(setPrinted(before, 'casting:bl-cast-warlock:saveDc', undefined)).toBe(before);
  });

  it(`takes whole numbers from ${PRINTED_MIN} to ${PRINTED_MAX}, and nothing outside them`, () => {
    const before = frozen(casterBuild());
    expect(setPrinted(before, 'skill:arcana', PRINTED_MIN).printed.skills.arcana).toBe(PRINTED_MIN);
    expect(setPrinted(before, 'skill:arcana', PRINTED_MAX).printed.skills.arcana).toBe(PRINTED_MAX);
    for (const bad of [PRINTED_MIN - 1, PRINTED_MAX + 1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(setPrinted(before, 'skill:arcana', bad), String(bad)).toBe(before);
    }
  });

  it('gives the same build back for a key it does not know, a line that is not there, or the number already printed', () => {
    const before = frozen(casterBuild());
    for (const bad of [
      'ac', 'foo', '', 'save:luck', 'skill:flying', 'passive:arcana', 'abilityMod:', 'casting:nope:saveDc',
      'casting:bl-cast-wizard:other', 'casting:bl-cast-wizard', 'save:__proto__', 'skill:constructor',
    ]) {
      expect(setPrinted(before, bad, 5), bad).toBe(before);
    }
    expect(setPrinted(before, 'abilityMod:int', 4)).toBe(before);
    expect(setPrinted(before, 'casting:bl-cast-wizard:saveDc', 14)).toBe(before);
  });

  it('brings back a dismissal recorded against the old number, and a dismissal holds again at the old number', () => {
    const base = frozen(sheetBuild({ printed: { ...sheetBuild().printed, saves: { dex: 5 } } }));
    expect(key(base)).toContain('save:dex');
    const dismissed = dismissCheck(base, 'save:dex');
    expect(key(dismissed)).not.toContain('save:dex');
    const corrected = setPrinted(dismissed, 'save:dex', 6);
    expect(corrected.printed.saves.dex).toBe(6);
    expect(liveChecks(corrected).find((c) => c.check === 'save:dex')).toMatchObject({ printed: 6, computed: 2 });
    // The dismissal is the owner's word about 5 and 2; at those numbers it still holds.
    expect(key(setPrinted(corrected, 'save:dex', 5))).not.toContain('save:dex');
  });
});

describe('the corrected build stays in the build format', () => {
  it('reads back unchanged through the page reader, with every new edit applied', () => {
    let build = casterBuild();
    build = setCurrency(build, 'gp', 999);
    build = addCasting(build, { className: 'Cleric', ability: 'wis' });
    build = editCasting(build, 'bl-cast-wizard', { className: 'Sorcerer', ability: 'cha' });
    build = removeCasting(build, 'bl-cast-warlock');
    build = addSlot(build, { level: 3, max: 2, pact: false });
    build = editSlot(build, 'bl-slot-2', { max: 2, pact: true });
    build = removeSlot(build, 'bl-slot-1');
    build = setPrinted(build, 'save:dex', 4);
    build = setPrinted(build, 'casting:casting-added-1:saveDc', 14);
    build = setPrinted(build, 'initiative', undefined);
    expect(readBuild(JSON.parse(JSON.stringify(build)))).toEqual(build);
    expect(Object.keys(build).sort()).toEqual(Object.keys(casterBuild()).sort());
  });
});
