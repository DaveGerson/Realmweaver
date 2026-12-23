/**
 * utils/build5e/decisions.ts — what waits for the owner on a sheet (step 1 spec, "Listed on the
 * sheet"): the build's open issues grouped by the engine's six gap categories, its settled issues,
 * and one number for the Decisions tab: open issues plus live checks (`utils/build5e/checks`).
 * Pure; the build is only read.
 */
import type { BuildIssue, GapCategory, MechanicalBuild } from '../../types/MechanicalBuild';
import { liveChecks } from './checks';

/** Plain-language names of the engine's gap categories, in the order the tab lists them. */
export const CATEGORY_LABEL: Record<GapCategory, string> = {
  source_missing: 'Missing from the source',
  choice_missing: 'A choice is open',
  edition_ambiguous: 'The edition is unclear',
  unsupported_rule: 'The rules engine does not support it',
  interaction_unresolved: 'How it works together is not settled',
  source_conflict: 'The source disagrees with itself',
};

export const CATEGORY_ORDER = Object.keys(CATEGORY_LABEL) as GapCategory[];

export interface IssueGroup {
  category: GapCategory;
  label: string;
  issues: BuildIssue[];
}

/** The open issues, one group per category that has any (category order, build order within). */
export function issueGroups(build: MechanicalBuild): IssueGroup[] {
  return CATEGORY_ORDER.flatMap((category) => {
    const issues = build.issues.filter((issue) => issue.status === 'open' && issue.category === category);
    return issues.length > 0 ? [{ category, label: CATEGORY_LABEL[category], issues }] : [];
  });
}

export function settledIssues(build: MechanicalBuild): BuildIssue[] {
  return build.issues.filter((issue) => issue.status === 'settled');
}

/** Open issues plus live checks: the number on the Decisions tab. */
export function decisionCount(build: MechanicalBuild): number {
  return build.issues.filter((issue) => issue.status === 'open').length + liveChecks(build).length;
}
