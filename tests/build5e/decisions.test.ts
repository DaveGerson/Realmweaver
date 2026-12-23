/**
 * tests/build5e/decisions.test.ts — what the Decisions tab and its tab label count (plan S8):
 * the build's open issues grouped by the engine's gap categories, its settled issues, and the
 * number of things waiting for the owner (open issues plus live checks).
 */
import { describe, expect, it } from 'vitest';
import { CATEGORY_LABEL, decisionCount, issueGroups, settledIssues } from '../../utils/build5e/decisions';
import { sheetBuild } from '../fixtures/build5e/sheetBuild';

describe('issueGroups', () => {
  it('groups the open issues by category, in the engine\'s category order, leaving settled ones out', () => {
    const groups = issueGroups(sheetBuild());
    expect(groups.map((g) => g.category)).toEqual(['source_missing', 'choice_missing', 'interaction_unresolved']);
    expect(groups.map((g) => g.issues.map((i) => i.id))).toEqual([['bl-issue-1'], ['bl-issue-2'], ['bl-issue-3']]);
  });

  it('labels each category in plain words', () => {
    const groups = issueGroups(sheetBuild());
    expect(groups.map((g) => g.label)).toEqual(groups.map((g) => CATEGORY_LABEL[g.category]));
    for (const label of Object.values(CATEGORY_LABEL)) expect(label.length).toBeGreaterThan(8);
  });

  it('keeps several issues of one category together, in build order', () => {
    const build = sheetBuild({
      issues: [
        { id: 'a', kind: 'unplaced', category: 'source_missing', path: 'p1 l1', detail: 'one', status: 'open' },
        { id: 'b', kind: 'manifest-gap', category: 'choice_missing', path: 'x', detail: 'two', status: 'open' },
        { id: 'c', kind: 'unplaced', category: 'source_missing', path: 'p2 l2', detail: 'three', status: 'open' },
      ],
    });
    expect(issueGroups(build).map((g) => [g.category, g.issues.map((i) => i.id)])).toEqual([
      ['source_missing', ['a', 'c']],
      ['choice_missing', ['b']],
    ]);
  });

  it('is empty when no issue is open', () => {
    expect(issueGroups(sheetBuild({ issues: [] }))).toEqual([]);
  });
});

describe('settledIssues', () => {
  it('lists the issues already settled', () => {
    expect(settledIssues(sheetBuild()).map((i) => i.id)).toEqual(['bl-issue-4']);
  });
});

describe('decisionCount', () => {
  it('adds the open issues to the live checks', () => {
    // Three open issues, and the printed Intelligence modifier (+4) against its formula (+3).
    expect(decisionCount(sheetBuild())).toBe(4);
  });

  it('is 0 for a build with nothing open and nothing printed that disagrees', () => {
    expect(decisionCount(sheetBuild({ issues: [], printed: { abilityMods: {}, saves: {}, skills: {}, passives: {}, casting: [] } }))).toBe(0);
  });

  it('drops a live check the owner has dismissed at its current values', () => {
    const build = sheetBuild({ dismissedChecks: [{ check: 'abilityMod:int', printed: 4, computed: 3 }] });
    expect(decisionCount(build)).toBe(3);
  });
});
