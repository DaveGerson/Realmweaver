/**
 * utils/build5e/checks.ts — the sheet's live checks: where the PDF's printed total and the
 * fixed formula (`utils/build5e/derive`) disagree.
 *
 * A check exists only where the PDF printed a total, and is listed only while the two numbers
 * differ. The owner may dismiss one; the dismissal stores the two values it accepted
 * (`build.dismissedChecks`) and holds only while both are unchanged, so editing a score or
 * the printed total brings the check back. Pure: a build in, a list or a new build out.
 */
import type { MechanicalBuild } from '../../types/MechanicalBuild';
import { computed, PASSIVE_SKILLS } from './derive';
import { ABILITY_NAME, skillLabel } from './labels';
import { ABILITIES, SKILL_KEYS } from './readBuild';

export interface LiveCheck {
  /**
   * The check's stable key, stored in `dismissedChecks`: `proficiencyBonus`, `abilityMod:<ability>`,
   * `save:<ability>`, `skill:<skill>`, `passive:<skill>`, `initiative`, and
   * `casting:<casting line id>:saveDc` / `:attackBonus`.
   */
  check: string;
  label: string;
  printed: number;
  computed: number;
}

/**
 * The join between a printed casting row and a casting line is the class name, trimmed and without
 * regard to case: `printed.casting` has a row for a line when its `className` is the line's. A row
 * that names no casting line is skipped. The importer writes each row with its line's class name,
 * and the sheet's casting edits (`utils/build5e/editSheet`: `editCasting`, `setPrinted`) keep the
 * join when a class is renamed or a printed casting total is corrected.
 */
const sameClass = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Every mismatch between a printed total and its formula, dismissed or not, in sheet order. */
function mismatches(build: MechanicalBuild): LiveCheck[] {
  const now = computed(build);
  const printed = build.printed;
  const out: LiveCheck[] = [];
  const compare = (check: string, label: string, printedValue: number | undefined, computedValue: number) => {
    if (typeof printedValue === 'number' && Number.isFinite(printedValue) && printedValue !== computedValue) {
      out.push({ check, label, printed: printedValue, computed: computedValue });
    }
  };

  compare('proficiencyBonus', 'Proficiency bonus', printed.proficiencyBonus, now.proficiencyBonus);
  for (const ability of ABILITIES) {
    compare(`abilityMod:${ability}`, `${ABILITY_NAME[ability]} modifier`, printed.abilityMods[ability], now.abilityMods[ability]);
  }
  for (const ability of ABILITIES) {
    compare(`save:${ability}`, `${ABILITY_NAME[ability]} saving throw`, printed.saves[ability], now.saves[ability]);
  }
  for (const key of SKILL_KEYS) {
    compare(`skill:${key}`, skillLabel(key), printed.skills[key], now.skills[key]);
  }
  for (const key of PASSIVE_SKILLS) {
    compare(`passive:${key}`, `Passive ${skillLabel(key)}`, printed.passives[key], now.passives[key]);
  }
  compare('initiative', 'Initiative', printed.initiative, now.initiative);
  build.casting.forEach((line, i) => {
    const row = printed.casting.find((entry) => sameClass(entry.className, line.className));
    if (!row) return;
    compare(`casting:${line.id}:saveDc`, `${line.className} spell save DC`, row.saveDc, now.casting[i].saveDc);
    compare(`casting:${line.id}:attackBonus`, `${line.className} spell attack bonus`, row.attackBonus, now.casting[i].attackBonus);
  });
  return out;
}

const accepted = (build: MechanicalBuild, found: LiveCheck): boolean =>
  build.dismissedChecks.some(
    (done) => done.check === found.check && done.printed === found.printed && done.computed === found.computed,
  );

/** The mismatches the owner has not dismissed at their current values. */
export function liveChecks(build: MechanicalBuild): LiveCheck[] {
  return mismatches(build).filter((found) => !accepted(build, found));
}

/** The mismatches the owner has dismissed that still hold at their dismissed values (what "Show again" restores). */
export function dismissedLiveChecks(build: MechanicalBuild): LiveCheck[] {
  return mismatches(build).filter((found) => accepted(build, found));
}

/** A printed total the sheet shows beside its own number, and whether the owner has accepted it. */
export interface PrintedMark {
  printed: number;
  /** True once the owner dismissed the check at these values: the mark stays, quieter, and the check is not listed. */
  accepted: boolean;
}

/**
 * Every printed total that differs from its formula, keyed by the check's key, for the "PDF +n"
 * marks on the Sheet and Spells tabs. A dismissed check is in it too, with `accepted` set: the
 * dismissal means "I accept that the PDF and the formula differ", and the PDF's number is the one
 * play uses, so the sheet must still show it. The Decisions list and the tab
 * count read `liveChecks` instead, which leaves a dismissed check out.
 */
export function printedMarks(build: MechanicalBuild): Map<string, PrintedMark> {
  return new Map(
    mismatches(build).map((found) => [found.check, { printed: found.printed, accepted: accepted(build, found) }]),
  );
}

/**
 * The build with every dismissal of `check` removed, so the check is listed again if it is still a
 * mismatch. A check with no dismissal gives the same build back. The build given is never changed.
 */
export function restoreCheck(build: MechanicalBuild, check: string): MechanicalBuild {
  if (!build.dismissedChecks.some((done) => done.check === check)) return build;
  return { ...build, dismissedChecks: build.dismissedChecks.filter((done) => done.check !== check) };
}

/**
 * The build with `check` dismissed at its current printed and computed values, replacing any
 * earlier dismissal of that check. A key that is not a mismatch now, or whose current values
 * are already dismissed, gives the same build back. The build given is never changed.
 */
export function dismissCheck(build: MechanicalBuild, check: string): MechanicalBuild {
  const found = mismatches(build).find((candidate) => candidate.check === check);
  if (!found || accepted(build, found)) return build;
  return {
    ...build,
    dismissedChecks: [
      ...build.dismissedChecks.filter((done) => done.check !== check),
      { check, printed: found.printed, computed: found.computed },
    ],
  };
}
