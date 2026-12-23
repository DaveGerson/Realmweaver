/**
 * tests/build5e/issueActions.test.ts — what the Decisions tab does to a build (plan S9c):
 * settling and reopening an issue, accepting an issue (an unplaced line becomes a feature),
 * accepting a whole group, and a prepared caster's spell choice. Pure; invented data only
 * (tests/fixtures/build5e/sheetBuild.ts).
 */
import { describe, expect, it } from 'vitest';
import type { BuildIssue, MechanicalBuild, SpellLine } from '../../types/MechanicalBuild';
import {
  acceptGroup,
  acceptIssue,
  acceptableIssues,
  canAccept,
  classPickerSpells,
  preparedCaster,
  preparedContractGaps,
  preparedCounts,
  reopenIssue,
  setSpellPrepared,
  settleGroup,
  settleIssue,
  settleableIssues,
  togglePreparedSpell,
} from '../../utils/build5e/issueActions';
import { readBuild } from '../../utils/build5e/readBuild';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

const issueOf = (build: MechanicalBuild, id: string): BuildIssue => build.issues.find((i) => i.id === id)!;
const spellOf = (build: MechanicalBuild, id: string): SpellLine => build.spells.find((s) => s.id === id)!;

const unplaced = (id: string, detail: string, extra: Partial<BuildIssue> = {}): BuildIssue => ({
  id, kind: 'unplaced', category: 'source_missing', path: 'p3 l40', source: 'p3 l40', detail, status: 'open', ...extra,
});

describe('settleIssue and reopenIssue', () => {
  it('settles one open issue and leaves every other issue as it was', () => {
    const before = sheetBuild();
    const after = settleIssue(before, 'bl-issue-1');
    expect(issueOf(after, 'bl-issue-1').status).toBe('settled');
    expect(after.issues.map((i) => i.status)).toEqual(['settled', 'open', 'open', 'settled']);
    expect(after.issues[1]).toBe(before.issues[1]);
  });

  it('never changes the build it was given', () => {
    const before = sheetBuild();
    const snapshot = JSON.stringify(before);
    settleIssue(before, 'bl-issue-1');
    acceptIssue(before, 'bl-issue-3');
    acceptGroup(before, 'interaction_unresolved');
    settleGroup(before, 'source_missing');
    setSpellPrepared(before, 'bl-spell-3', true);
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('gives the same build back for an issue that is missing or already settled', () => {
    const build = sheetBuild();
    expect(settleIssue(build, 'no-such-issue')).toBe(build);
    expect(settleIssue(build, 'bl-issue-4')).toBe(build);
  });

  it('reopens a settled issue, and gives the same build back for one that is already open', () => {
    const build = sheetBuild();
    const reopened = reopenIssue(build, 'bl-issue-4');
    expect(issueOf(reopened, 'bl-issue-4').status).toBe('open');
    expect(reopenIssue(build, 'bl-issue-1')).toBe(build);
    expect(reopenIssue(build, 'no-such-issue')).toBe(build);
  });
});

describe('canAccept', () => {
  it('is true for an open unplaced line, with or without a proposal', () => {
    const build = sheetBuild();
    expect(canAccept(issueOf(build, 'bl-issue-3'))).toBe(true);
    expect(canAccept(unplaced('u', 'no proposal at all'))).toBe(true);
  });

  it('is false for any other kind, even one that proposes something: accepting would change nothing', () => {
    const build = sheetBuild();
    expect(canAccept({ ...issueOf(build, 'bl-issue-1'), proposal: 'Leave it blank.' })).toBe(false);
    expect(canAccept(issueOf(build, 'bl-issue-1'))).toBe(false);
    expect(canAccept({ ...issueOf(build, 'bl-issue-4'), status: 'open', proposal: 'Use the larger.' })).toBe(false);
  });

  it('is false for a prepared-spell issue (it is settled with the picker) and for a settled issue', () => {
    const build = sheetBuild();
    expect(canAccept(issueOf(build, 'bl-issue-2'))).toBe(false);
    expect(canAccept({ ...issueOf(build, 'bl-issue-3'), status: 'settled' })).toBe(false);
  });
});

describe('acceptIssue', () => {
  it('adds an unplaced line\'s text, verbatim, as a feature in group "other", and settles the issue', () => {
    const before = sheetBuild();
    const after = acceptIssue(before, 'bl-issue-3');
    expect(issueOf(after, 'bl-issue-3').status).toBe('settled');
    expect(after.features).toHaveLength(before.features.length + 1);
    const added = after.features[after.features.length - 1];
    expect(added).toMatchObject({ group: 'other', text: 'Tide-bound: Mirror of Salt', source: 'p3 l40' });
    expect(added.name).toBe('Tide-bound: Mirror of Salt');
    expect(added.id).toBeTruthy();
    expect(before.features.map((f) => f.id)).not.toContain(added.id);
  });

  it('keeps the whole text of a long or multi-line unplaced line and gives the feature a short name from its first line', () => {
    const long = `${'Saltwater '.repeat(12).trim()}\nSecond line of the same block`;
    const build = sheetBuild({ issues: [unplaced('u1', long)] });
    const added = acceptIssue(build, 'u1').features.at(-1)!;
    expect(added.text).toBe(long);
    expect(added.name.length).toBeLessThanOrEqual(61);
    expect(added.name.endsWith('…')).toBe(true);
    expect(added.name).not.toContain('\n');
    expect(long.startsWith(added.name.slice(0, -1))).toBe(true);
  });

  it('names a feature for an unplaced line that has only blank text', () => {
    const added = acceptIssue(sheetBuild({ issues: [unplaced('u1', '  ')] }), 'u1').features.at(-1)!;
    expect(added.name.length).toBeGreaterThan(0);
  });

  it('takes the source from the issue, else from its path when the path is a place in the PDF, else none', () => {
    const build = sheetBuild({
      issues: [
        unplaced('a', 'one', { source: 'p4 l2', path: 'p9 l9' }),
        unplaced('b', 'two', { source: undefined, path: 'p5 l7' }),
        unplaced('c', 'three', { source: undefined, path: 'features' }),
      ],
    });
    const after = acceptGroup(build, 'source_missing');
    const added = after.features.slice(-3);
    expect(added.map((f) => f.source)).toEqual(['p4 l2', 'p5 l7', undefined]);
  });

  it('gives each added feature its own id, never one a line already has', () => {
    const build = sheetBuild({ issues: [unplaced('a', 'one'), unplaced('b', 'two')] });
    const after = acceptGroup(build, 'source_missing');
    const ids = [...after.features, ...after.attacks, ...after.spells, ...after.inventory, ...after.resources].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('adds the feature once however often the issue is accepted and reopened', () => {
    const once = acceptIssue(sheetBuild(), 'bl-issue-3');
    const again = acceptIssue(reopenIssue(once, 'bl-issue-3'), 'bl-issue-3');
    expect(again.features).toHaveLength(once.features.length);
    expect(issueOf(again, 'bl-issue-3').status).toBe('settled');
  });

  it('does nothing to an issue that is not unplaced but proposes something: Accept would only look like it applied it', () => {
    const build = sheetBuild({
      issues: [{ id: 'g', kind: 'manifest-gap', category: 'edition_ambiguous', path: 'classes[0]', detail: 'Edition unclear.', proposal: 'Treat as 2024.', status: 'open' }],
    });
    expect(acceptIssue(build, 'g')).toBe(build);
  });

  it('adds the feature once even when a line that is not a feature already holds the id it would take', () => {
    const base = sheetBuild({ issues: [unplaced('u1', 'Alpha line')] });
    const squatter = { ...base.inventory[0], id: 'accepted-u1' };
    const build = { ...base, inventory: [...base.inventory, squatter] };
    const once = acceptIssue(build, 'u1');
    expect(once.features.at(-1)!.id).not.toBe('accepted-u1');
    const again = acceptIssue(reopenIssue(once, 'u1'), 'u1');
    expect(again.features).toHaveLength(once.features.length);
    expect(again.features.filter((f) => f.text === 'Alpha line')).toHaveLength(1);
  });

  it('does not take another issue\'s feature for its own when their ids only look alike', () => {
    const build = sheetBuild({ issues: [unplaced('a', 'Alpha line'), unplaced('a-2', 'Other line')] });
    const first = acceptIssue(build, 'a-2');
    expect(first.features.at(-1)!.id).toBe('accepted-a-2');
    const second = acceptIssue(first, 'a');
    expect(second.features.map((f) => f.text).slice(-2)).toEqual(['Other line', 'Alpha line']);
  });

  it('does nothing to an issue that cannot be accepted, or is missing, or is settled', () => {
    const build = sheetBuild();
    expect(acceptIssue(build, 'bl-issue-1')).toBe(build); // a manifest gap with no proposal
    expect(acceptIssue(build, 'bl-issue-2')).toBe(build); // prepared: the picker settles it
    expect(acceptIssue(build, 'bl-issue-4')).toBe(build); // already settled
    expect(acceptIssue(build, 'no-such-issue')).toBe(build);
  });

  it('gives a build that the sheet reads back whole', () => {
    const after = acceptIssue(sheetBuild(), 'bl-issue-3');
    expect(readBuild(JSON.parse(JSON.stringify(after)))).toEqual(after);
  });
});

describe('acceptableIssues and acceptGroup', () => {
  const build = (): MechanicalBuild => sheetBuild({
    issues: [
      unplaced('a', 'Alpha line'),
      { id: 'p', kind: 'prepared', category: 'source_missing', path: 'spells.Wizard', detail: 'Choose the Wizard’s prepared spells.', proposal: 'Pick 5 spells.', status: 'open' },
      unplaced('b', 'Beta line'),
      { id: 'g1', kind: 'manifest-gap', category: 'source_missing', path: 'x', detail: 'No proposal here.', status: 'open' },
      { id: 'g2', kind: 'manifest-gap', category: 'source_missing', path: 'y', detail: 'Has one.', proposal: 'Leave as printed.', status: 'open' },
      unplaced('c', 'Gamma line', { category: 'choice_missing' }),
      unplaced('d', 'Delta line', { status: 'settled' }),
    ],
  });

  it('lists the open unplaced issues of a category, in build order (a proposal on another kind is not listed)', () => {
    expect(acceptableIssues(build(), 'source_missing').map((i) => i.id)).toEqual(['a', 'b']);
    expect(acceptableIssues(build(), 'choice_missing').map((i) => i.id)).toEqual(['c']);
    expect(acceptableIssues(build(), 'source_conflict')).toEqual([]);
  });

  it('accepts every acceptable issue of the group at once, and nothing in another group', () => {
    const before = build();
    const after = acceptGroup(before, 'source_missing');
    expect(after.issues.map((i) => [i.id, i.status])).toEqual([
      ['a', 'settled'], ['p', 'open'], ['b', 'settled'], ['g1', 'open'], ['g2', 'open'], ['c', 'open'], ['d', 'settled'],
    ]);
    expect(after.features.slice(before.features.length).map((f) => f.text)).toEqual(['Alpha line', 'Beta line']);
  });

  it('gives the same build back when nothing in the group can be accepted', () => {
    const before = build();
    expect(acceptGroup(before, 'source_conflict')).toBe(before);
    expect(acceptGroup(sheetBuild({ issues: [] }), 'source_missing').issues).toEqual([]);
  });
});

describe('settleableIssues and settleGroup', () => {
  const build = (): MechanicalBuild => sheetBuild({
    issues: [
      { id: 'g1', kind: 'manifest-gap', category: 'unsupported_rule', path: 'spells[0]', detail: 'Always-prepared spell one.', status: 'open' },
      { id: 'p', kind: 'prepared', category: 'unsupported_rule', path: 'spells.Wizard', detail: 'Choose the Wizard’s prepared spells.', status: 'open' },
      { id: 'g2', kind: 'manifest-gap', category: 'unsupported_rule', path: 'spells[1]', detail: 'Always-prepared spell two.', proposal: 'Leave it.', status: 'open' },
      unplaced('u', 'An unplaced line', { category: 'unsupported_rule' }),
      { id: 'o', kind: 'other', category: 'unsupported_rule', path: 'x', detail: 'Already looked at.', status: 'settled' },
      { id: 'other-category', kind: 'manifest-gap', category: 'source_missing', path: 'y', detail: 'Elsewhere.', status: 'open' },
    ],
  });

  it('lists the open issues of a category except prepared ones, whatever their kind or proposal, in build order', () => {
    expect(settleableIssues(build(), 'unsupported_rule').map((i) => i.id)).toEqual(['g1', 'g2', 'u']);
    expect(settleableIssues(build(), 'source_missing').map((i) => i.id)).toEqual(['other-category']);
    expect(settleableIssues(build(), 'source_conflict')).toEqual([]);
  });

  it('settles every one of them, and leaves a prepared issue, a settled one and another category alone', () => {
    const before = build();
    const after = settleGroup(before, 'unsupported_rule');
    expect(after.issues.map((i) => [i.id, i.status])).toEqual([
      ['g1', 'settled'], ['p', 'open'], ['g2', 'settled'], ['u', 'settled'], ['o', 'settled'], ['other-category', 'open'],
    ]);
    expect(after.issues[1]).toBe(before.issues[1]);
    expect(after.issues[5]).toBe(before.issues[5]);
  });

  it('only marks issues settled: no line is added or changed, and an unplaced line is not turned into a feature', () => {
    const before = build();
    const after = settleGroup(before, 'unsupported_rule');
    expect({ ...after, issues: before.issues }).toEqual(before);
    expect(after.features).toBe(before.features);
  });

  it('gives the same build back when nothing in the category can be settled', () => {
    const before = build();
    expect(settleGroup(before, 'source_conflict')).toBe(before);
    const onlyPrepared = sheetBuild({ issues: [before.issues[1]] });
    expect(settleGroup(onlyPrepared, 'unsupported_rule')).toBe(onlyPrepared);
    expect(settleGroup(sheetBuild({ issues: [] }), 'source_missing').issues).toEqual([]);
  });

  it('is undone one issue at a time with reopenIssue', () => {
    const after = settleGroup(build(), 'unsupported_rule');
    expect(issueOf(reopenIssue(after, 'g1'), 'g1').status).toBe('open');
  });
});

describe('preparedCaster', () => {
  it('finds the casting class a prepared issue is about from its path, "spells.<class>"', () => {
    const build = sheetBuild();
    expect(preparedCaster(build, issueOf(build, 'bl-issue-2'))?.className).toBe('Wizard');
    const warlock = { ...issueOf(build, 'bl-issue-2'), path: 'spells.warlock ' };
    expect(preparedCaster(build, warlock)?.className).toBe('Warlock');
  });

  it('falls back to the one casting class the issue\'s text names', () => {
    const build = sheetBuild();
    const named = { ...issueOf(build, 'bl-issue-2'), path: 'spells', detail: 'Choose the Warlock’s prepared spells.' };
    expect(preparedCaster(build, named)?.className).toBe('Warlock');
  });

  it('finds none when the path names no casting class and the text names none or several', () => {
    const build = sheetBuild();
    const base = issueOf(build, 'bl-issue-2');
    expect(preparedCaster(build, { ...base, path: 'spells', detail: 'Choose some spells.' })).toBeUndefined();
    expect(preparedCaster(build, { ...base, path: 'spells', detail: 'Wizard and Warlock both.' })).toBeUndefined();
    expect(preparedCaster(build, { ...base, path: 'spells.Cleric', detail: 'Choose some spells.' })).toBeUndefined();
  });

  it('reads a class name that holds regular-expression characters as plain text', () => {
    const build = sheetBuild({ casting: [{ id: 'c', className: 'Odd (Class)+', ability: 'wis' }] });
    const issue = { ...issueOf(build, 'bl-issue-2'), path: 'spells', detail: 'Choose the Odd (Class)+ spells.' };
    expect(preparedCaster(build, issue)?.className).toBe('Odd (Class)+');
  });
});

describe('the prepared-spell choice', () => {
  it('offers the class\'s own spells above cantrip level, in the build\'s order, keeping an always-prepared spell in the list', () => {
    const build = sheetBuild();
    expect(classPickerSpells(build, 'Wizard').map((s) => s.id)).toEqual(['bl-spell-2', 'bl-spell-3', 'bl-spell-6']);
    expect(classPickerSpells(build, 'warlock').map((s) => s.id)).toEqual(['bl-spell-4']);
    expect(classPickerSpells(build, 'Cleric')).toEqual([]);
  });

  it('counts the spells prepared, and the ones always prepared, apart', () => {
    const build = sheetBuild({
      spells: sheetBuild().spells.map((s) => (s.id === 'bl-spell-6' ? { ...s, state: 'always' as const } : s)),
    });
    expect(preparedCounts(build, 'Wizard')).toEqual({ prepared: 1, always: 1 });
    expect(preparedCounts(build, 'Warlock')).toEqual({ prepared: 0, always: 0 });
  });

  it('prepares a listed spell and lists a prepared one again, marking only that line edited', () => {
    const before = sheetBuild();
    const prepared = setSpellPrepared(before, 'bl-spell-3', true);
    expect(spellOf(prepared, 'bl-spell-3')).toMatchObject({ state: 'prepared', edited: true, source: 'p3 l9' });
    expect(spellOf(prepared, 'bl-spell-6')).toBe(spellOf(before, 'bl-spell-6'));
    expect(preparedCounts(prepared, 'Wizard').prepared).toBe(2);

    const listed = setSpellPrepared(prepared, 'bl-spell-2', false);
    expect(spellOf(listed, 'bl-spell-2')).toMatchObject({ state: 'listed', edited: true });
    expect(preparedCounts(listed, 'Wizard').prepared).toBe(1);
  });

  it('leaves an always-prepared spell as it is, and gives the same build back when the state would not change or the spell is missing', () => {
    const build = sheetBuild();
    expect(setSpellPrepared(build, 'bl-spell-5', false)).toBe(build); // always (a feat's spell)
    expect(setSpellPrepared(build, 'bl-spell-2', true)).toBe(build);  // already prepared
    expect(setSpellPrepared(build, 'bl-spell-3', false)).toBe(build); // already listed
    expect(setSpellPrepared(build, 'no-such-spell', true)).toBe(build);
  });

  it('keeps the same spell printed twice as two lines, changing only the one chosen', () => {
    const base = sheetBuild();
    const twice = sheetBuild({ spells: [...base.spells, { ...spellOf(base, 'bl-spell-3'), id: 'bl-spell-3b', source: 'p3 l31' }] });
    const after = setSpellPrepared(twice, 'bl-spell-3b', true);
    expect(spellOf(after, 'bl-spell-3').state).toBe('listed');
    expect(spellOf(after, 'bl-spell-3b').state).toBe('prepared');
  });
});

describe('preparedContractGaps (what the importer must give for the picker to work)', () => {
  it('finds nothing wrong with a build whose prepared issue names its class and whose class spells are in the list', () => {
    expect(preparedContractGaps(sheetBuild())).toEqual({ preparedIssues: 1, unresolved: 0, emptyPicker: 0, cantripsListed: 0 });
  });

  it('counts a prepared issue that names no casting class, and one whose class has no spell from 1st level', () => {
    const base = sheetBuild();
    const vague = { ...issueOf(base, 'bl-issue-2'), path: 'spells', detail: 'Choose some prepared spells.' };
    const empty: BuildIssue = { id: 'e', kind: 'prepared', category: 'choice_missing', path: 'spells.Warlock', detail: 'Choose the Warlock’s prepared spells.', status: 'open' };
    const noWarlockSpells = base.spells.filter((s) => s.id !== 'bl-spell-4');
    expect(preparedContractGaps(sheetBuild({ issues: [vague] }))).toEqual({ preparedIssues: 1, unresolved: 1, emptyPicker: 0, cantripsListed: 0 });
    expect(preparedContractGaps(sheetBuild({ issues: [empty], spells: noWarlockSpells }))).toEqual({ preparedIssues: 1, unresolved: 0, emptyPicker: 1, cantripsListed: 0 });
  });

  it('counts a cantrip left in the list state for a prepared class: the picker would never offer it', () => {
    const base = sheetBuild();
    const listedCantrip = { ...spellOf(base, 'bl-spell-1'), id: 'c', state: 'listed' as const };
    expect(preparedContractGaps(sheetBuild({ spells: [...base.spells, listedCantrip] })).cantripsListed).toBe(1);
    // An always-prepared cantrip (a feature's) is correct, and another class's cantrip is not counted.
    expect(preparedContractGaps(base).cantripsListed).toBe(0);
    expect(preparedContractGaps(sheetBuild({ spells: [...base.spells, { ...listedCantrip, from: 'Fey Touched' }] })).cantripsListed).toBe(0);
  });

  it('reads settled prepared issues too, and a build with none as clean', () => {
    const base = sheetBuild();
    const settled = base.issues.map((i) => (i.id === 'bl-issue-2' ? { ...i, status: 'settled' as const } : i));
    expect(preparedContractGaps(sheetBuild({ issues: settled })).preparedIssues).toBe(1);
    expect(preparedContractGaps(sheetBuild({ issues: [] }))).toEqual({ preparedIssues: 0, unresolved: 0, emptyPicker: 0, cantripsListed: 0 });
  });
});

describe('togglePreparedSpell (the Spells tab toggle)', () => {
  it('prepares a listed spell, marks it edited and settles its class\'s open prepared issue', () => {
    const before = sheetBuild();
    const after = togglePreparedSpell(before, 'bl-spell-3', true); // Magic Missile, a Wizard spell
    expect(spellOf(after, 'bl-spell-3')).toMatchObject({ state: 'prepared', edited: true });
    expect(issueOf(after, 'bl-issue-2').status).toBe('settled');
    expect(issueOf(after, 'bl-issue-1').status).toBe('open'); // no other issue moves
    expect(issueOf(after, 'bl-issue-3').status).toBe('open');
    expect(after.spells.filter((s) => s.edited).map((s) => s.id)).toEqual(['bl-spell-3']);
    expect(before).toEqual(sheetBuild()); // the build it was given is left alone
  });

  it('settles on the way back too: preparing nothing is a choice, made by ticking and unticking', () => {
    const after = togglePreparedSpell(sheetBuild(), 'bl-spell-2', false); // Shield, prepared -> listed
    expect(spellOf(after, 'bl-spell-2').state).toBe('listed');
    expect(issueOf(after, 'bl-issue-2').status).toBe('settled');
  });

  it('settles only the issue of the spell\'s own class', () => {
    const warlockIssue: BuildIssue = {
      id: 'bl-issue-w', kind: 'prepared', category: 'choice_missing', path: 'spells.Warlock', detail: 'Choose the Warlock\'s prepared spells.', status: 'open',
    };
    const two = { ...sheetBuild(), issues: [...sheetBuild().issues, warlockIssue] };
    const after = togglePreparedSpell(two, 'bl-spell-3', true);
    expect(issueOf(after, 'bl-issue-2').status).toBe('settled');
    expect(issueOf(after, 'bl-issue-w').status).toBe('open');
    const warlock = togglePreparedSpell(two, 'bl-spell-4', true); // Hex, a Warlock spell
    expect(issueOf(warlock, 'bl-issue-w').status).toBe('settled');
    expect(issueOf(warlock, 'bl-issue-2').status).toBe('open');
  });

  it('toggles a spell whose class has no prepared issue and settles nothing', () => {
    const before = sheetBuild(); // no Warlock issue
    const after = togglePreparedSpell(before, 'bl-spell-4', true);
    expect(spellOf(after, 'bl-spell-4')).toMatchObject({ state: 'prepared', edited: true });
    expect(after.issues).toEqual(before.issues);
  });

  it('leaves an issue that is already settled alone', () => {
    const settled = settleIssue(sheetBuild(), 'bl-issue-2');
    const after = togglePreparedSpell(settled, 'bl-spell-3', true);
    expect(issueOf(after, 'bl-issue-2').status).toBe('settled');
  });

  it('gives the same build back for an always spell, a cantrip, a missing spell or the state it already has', () => {
    const before = sheetBuild();
    expect(togglePreparedSpell(before, 'bl-spell-5', false)).toBe(before); // always (Fey Touched)
    expect(togglePreparedSpell(before, 'bl-spell-1', false)).toBe(before); // a cantrip is known, never toggled here
    expect(togglePreparedSpell(before, 'nope', true)).toBe(before);
    expect(togglePreparedSpell(before, 'bl-spell-2', true)).toBe(before); // already prepared: no choice was made
  });

  it('changes the one line chosen when the same spell is printed twice', () => {
    const after = togglePreparedSpell(sheetBuild(), 'bl-spell-4', true); // Hex from the Warlock, not from Fey Touched
    expect(after.spells.filter((s) => s.name === 'Hex').map((s) => s.state)).toEqual(['prepared', 'always']);
  });

  it('gives a build the sheet reads back whole', () => {
    const after = togglePreparedSpell(sheetBuild(), 'bl-spell-3', true);
    expect(readBuild(JSON.parse(JSON.stringify(after)))).toEqual(after);
  });
});

