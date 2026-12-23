/**
 * utils/build5e/issueActions.ts — what the Decisions tab does to a build (plan S9c): settle or
 * reopen an issue, accept an issue (alone or a whole group), and make a prepared caster's spell
 * choice.
 *
 * - **Settle** marks an issue settled and changes nothing else: the owner has looked at it. A
 *   whole category settles at once (`settleGroup`), except `prepared` issues, which the picker
 *   settles. Manifest gaps never carry a proposal, so this is how a long run of them is cleared.
 * - **Accept** is for an `unplaced` line only: it adds the line's text, verbatim, as a feature in
 *   group `other` (the build's own rule, on `BuildIssue`), then settles the issue. No other kind
 *   of issue can be accepted, whatever its `proposal` says: there is nothing the page could add
 *   for it, and an Accept that only settled would read as if the proposal had been applied.
 * - **The prepared choice.** A prepared caster's whole class list is on the sheet (`SpellLine`
 *   state `listed`), and `always` marks the spells a feature grants. Choosing is moving a spell
 *   between `listed` and `prepared`; an `always` spell is fixed. Cantrips are known, never
 *   prepared, so the choice starts at level 1.
 * - **Which class a `prepared` issue is about.** The importer names it in the issue's `path`,
 *   `spells.<class name>`, matching a `casting` line's `className`. An issue whose path names no
 *   casting class falls back to the one casting class its `detail` text names.
 * - **What the importer must give the picker (S7a, S7b).** (1) Each `prepared` issue's `path` is
 *   `spells.<className>` of one casting line. (2) Each class-list spell's `SpellLine.from` is
 *   exactly that casting `className`. (3) Cantrips are never `listed` for a prepared class: they
 *   are known, so the picker leaves them out. `preparedContractGaps` counts the breaks of these,
 *   as scalars, so a test over a private build can print them without printing a line.
 *
 * Every function answers a new build and leaves the one given alone (the store freezes what it
 * keeps; `components/editors/characterSheet/useBuildDraft`), and gives the same build back when
 * nothing would change. Pure.
 */
import type {
  BuildIssue,
  CastingLine,
  GapCategory,
  MechanicalBuild,
  SpellLine,
  TextLine,
} from '../../types/MechanicalBuild';

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The name given to a feature made from an unplaced line: its first line, shortened. */
const FEATURE_NAME_LIMIT = 60;
const NO_TEXT_NAME = 'Unplaced line';

function featureName(text: string): string {
  const first = text.split('\n').find((line) => line.trim() !== '')?.trim() ?? '';
  if (first === '') return NO_TEXT_NAME;
  if (first.length <= FEATURE_NAME_LIMIT) return first;
  const cut = first.slice(0, FEATURE_NAME_LIMIT);
  const space = cut.lastIndexOf(' ');
  return `${(space > FEATURE_NAME_LIMIT / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** `p<page> l<line>`: a place in the PDF's text, the form a line's `source` takes. */
const PDF_PLACE = /^p\d+ l\d+$/;

const withIssueStatus = (build: MechanicalBuild, id: string, status: BuildIssue['status']): MechanicalBuild => ({
  ...build,
  issues: build.issues.map((issue) => (issue.id === id ? { ...issue, status } : issue)),
});

/** The build with the open issue `id` settled. A missing or already settled issue gives the same build back. */
export function settleIssue(build: MechanicalBuild, id: string): MechanicalBuild {
  const issue = build.issues.find((candidate) => candidate.id === id);
  return issue && issue.status === 'open' ? withIssueStatus(build, id, 'settled') : build;
}

/** The build with the settled issue `id` open again. A missing or already open issue gives the same build back. */
export function reopenIssue(build: MechanicalBuild, id: string): MechanicalBuild {
  const issue = build.issues.find((candidate) => candidate.id === id);
  return issue && issue.status === 'settled' ? withIssueStatus(build, id, 'open') : build;
}

/** Whether "Accept" does something for this issue: it is an open unplaced line, which accepting adds as a feature. */
export function canAccept(issue: BuildIssue): boolean {
  return issue.status === 'open' && issue.kind === 'unplaced';
}

/** The open unplaced issues of `category`, which Accept adds as features, in build order. */
export function acceptableIssues(build: MechanicalBuild, category: GapCategory): BuildIssue[] {
  return build.issues.filter((issue) => issue.category === category && canAccept(issue));
}

/**
 * An id for the feature an accepted issue adds: stable for the issue, and no line's id already.
 * `exists` is true when the issue's feature is already there: a feature in group `other` with the
 * issue's text whose id is `accepted-<issue id>`, with or without the `-n` suffix a taken id gets
 * (so an id held by a line of another list cannot make a reopen-and-accept add it twice).
 */
function featureIdFor(build: MechanicalBuild, issue: BuildIssue): { id: string; exists: boolean } {
  const base = `accepted-${issue.id}`;
  const made = new RegExp(`^${escapeRegExp(base)}(-\\d+)?$`);
  if (build.features.some((feature) => made.test(feature.id) && feature.group === 'other' && feature.text === issue.detail)) {
    return { id: base, exists: true };
  }
  const taken = new Set<string>([
    ...build.classes.map((line) => line.id),
    ...(build.species ? [build.species.id] : []),
    ...(build.background ? [build.background.id] : []),
    ...build.features.map((line) => line.id),
    ...build.attacks.map((line) => line.id),
    ...build.casting.map((line) => line.id),
    ...build.slots.map((line) => line.id),
    ...build.spells.map((line) => line.id),
    ...build.resources.map((line) => line.id),
    ...build.inventory.map((line) => line.id),
    ...build.issues.map((i) => i.id),
  ]);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return { id, exists: false };
}

/**
 * The build with unplaced issue `id` accepted: its text is added as a feature in group `other`
 * (once, however often the issue is reopened and accepted again) and the issue is settled. An
 * issue that cannot be accepted (`canAccept`) or is missing gives the same build back.
 */
export function acceptIssue(build: MechanicalBuild, id: string): MechanicalBuild {
  const issue = build.issues.find((candidate) => candidate.id === id);
  if (!issue || !canAccept(issue)) return build;
  const settled = withIssueStatus(build, id, 'settled');
  const { id: featureId, exists } = featureIdFor(build, issue);
  if (exists) return settled;
  const source = issue.source ?? (PDF_PLACE.test(issue.path) ? issue.path : undefined);
  const feature: TextLine = {
    id: featureId,
    ...(source ? { source } : {}),
    name: featureName(issue.detail),
    group: 'other',
    text: issue.detail,
  };
  return { ...settled, features: [...build.features, feature] };
}

/** The build with every issue `acceptableIssues` lists for `category` accepted. No such issue: the same build back. */
export function acceptGroup(build: MechanicalBuild, category: GapCategory): MechanicalBuild {
  const issues = acceptableIssues(build, category);
  return issues.reduce((now, issue) => acceptIssue(now, issue.id), build);
}

/** The open issues of `category` that "Settle all" closes: every kind but `prepared`, which the picker settles. In build order. */
export function settleableIssues(build: MechanicalBuild, category: GapCategory): BuildIssue[] {
  return build.issues.filter((issue) => issue.category === category && issue.status === 'open' && issue.kind !== 'prepared');
}

/**
 * The build with every issue `settleableIssues` lists for `category` settled, nothing else changed
 * (an unplaced line is not turned into a feature: that is Accept). No such issue: the same build back.
 */
export function settleGroup(build: MechanicalBuild, category: GapCategory): MechanicalBuild {
  const ids = new Set(settleableIssues(build, category).map((issue) => issue.id));
  if (ids.size === 0) return build;
  return { ...build, issues: build.issues.map((issue) => (ids.has(issue.id) ? { ...issue, status: 'settled' as const } : issue)) };
}

/**
 * The casting class a `prepared` issue is about, or undefined when it cannot be told. First by the
 * issue's path (`spells.<class name>`), then by the one casting class its text names.
 */
export function preparedCaster(build: MechanicalBuild, issue: BuildIssue): CastingLine | undefined {
  const named = /^spells\.(.+)$/i.exec(issue.path.trim());
  if (named) {
    const byPath = build.casting.find((line) => sameName(line.className, named[1]));
    if (byPath) return byPath;
  }
  const mentioned = build.casting.filter((line) => {
    const name = line.className.trim();
    if (name === '') return false;
    const word = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, 'iu');
    return word.test(issue.detail);
  });
  const names = new Set(mentioned.map((line) => line.className.trim().toLowerCase()));
  return names.size === 1 ? mentioned[0] : undefined;
}

/** The class's own spells the prepared choice offers: from that class, above cantrip level, in build order. */
export function classPickerSpells(build: MechanicalBuild, className: string): SpellLine[] {
  return build.spells.filter((spell) => spell.level >= 1 && sameName(spell.from, className));
}

/** How many of the class's spells are prepared, and how many are always prepared (granted, not chosen). */
export function preparedCounts(build: MechanicalBuild, className: string): { prepared: number; always: number } {
  const counts = { prepared: 0, always: 0 };
  for (const spell of classPickerSpells(build, className)) {
    if (spell.state === 'prepared') counts.prepared += 1;
    else if (spell.state === 'always') counts.always += 1;
  }
  return counts;
}

/**
 * The build with spell `id` prepared or listed again, the line marked edited. An `always` spell is
 * granted, not chosen, and stays as it is; a spell already in the state asked for, or a missing
 * one, gives the same build back.
 */
export function setSpellPrepared(build: MechanicalBuild, id: string, prepared: boolean): MechanicalBuild {
  const spell = build.spells.find((candidate) => candidate.id === id);
  const state: SpellLine['state'] = prepared ? 'prepared' : 'listed';
  if (!spell || spell.state === 'always' || spell.state === state) return build;
  return { ...build, spells: build.spells.map((line) => (line.id === id ? { ...line, state, edited: true } : line)) };
}

/**
 * The Spells tab's toggle: `setSpellPrepared`, and the choosing is the decision. The spell's class
 * has its open `prepared` issue settled with the first toggle, so ticking a spell on the sheet is all it takes; a caster who
 * prepares nothing ticks one and unticks it. Only what the picker offers can be toggled: a spell
 * from 1st level up that is not `always`. Anything else, a missing spell, or the state it already
 * has, gives the same build back, and a class with no `prepared` issue just has the spell toggled.
 */
export function togglePreparedSpell(build: MechanicalBuild, id: string, prepared: boolean): MechanicalBuild {
  const spell = build.spells.find((candidate) => candidate.id === id);
  if (!spell || spell.level < 1) return build;
  const next = setSpellPrepared(build, id, prepared);
  if (next === build) return build;
  const className = build.casting.find((line) => sameName(line.className, spell.from))?.className ?? spell.from;
  return build.issues.reduce((now, issue) => {
    if (issue.kind !== 'prepared' || issue.status !== 'open') return now;
    const caster = preparedCaster(build, issue);
    return caster && sameName(caster.className, className) ? settleIssue(now, issue.id) : now;
  }, next);
}

/**
 * Whether a build gives the picker what it needs (the contract the importer keeps): scalars only,
 * so a test over a private build can print them. `preparedIssues` is how many `prepared` issues
 * there are (any status); `unresolved` those `preparedCaster` cannot tie to a casting class;
 * `emptyPicker` those whose class has no spell from 1st level to choose among; `cantripsListed` the
 * cantrips of a prepared class left in the `listed` state, which the picker never offers.
 */
export function preparedContractGaps(build: MechanicalBuild): {
  preparedIssues: number;
  unresolved: number;
  emptyPicker: number;
  cantripsListed: number;
} {
  const gaps = { preparedIssues: 0, unresolved: 0, emptyPicker: 0, cantripsListed: 0 };
  const classes = new Set<string>();
  for (const issue of build.issues) {
    if (issue.kind !== 'prepared') continue;
    gaps.preparedIssues += 1;
    const caster = preparedCaster(build, issue);
    if (!caster) {
      gaps.unresolved += 1;
      continue;
    }
    classes.add(caster.className.trim().toLowerCase());
    if (classPickerSpells(build, caster.className).length === 0) gaps.emptyPicker += 1;
  }
  gaps.cantripsListed = build.spells.filter(
    (spell) => spell.level === 0 && spell.state === 'listed' && classes.has(spell.from.trim().toLowerCase()),
  ).length;
  return gaps;
}
