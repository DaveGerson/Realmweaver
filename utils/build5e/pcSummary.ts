/**
 * utils/build5e/pcSummary.ts — the one summary of a PC's 5.5e build that lists, cards and pickers
 * read (plan S8): the class line, the total level and the hit point maximum, plus the species and
 * background names for the cards that show them.
 *
 * It answers null for a PC with no build, or with a stored build the page cannot read
 * (`readBuild`), so each reader keeps the `characterStatistics` fallback it had before. Pure.
 */
import type { ClassLevelLine } from '../../types/MechanicalBuild';
import { totalLevel } from './derive';
import { readBuild } from './readBuild';

export interface PcSummary {
  /** "Wizard 3 (Evoker) / Warlock 1"; "" when the build has
   * no class. */
  classLine: string;
  /** The sum of the class levels. */
  totalLevel: number;
  /** The build's hit point maximum; 0 when it has none. */
  hpMax: number;
  species: string;
  background: string;
}

function classPart(line: ClassLevelLine): string {
  const name = line.name.trim() || 'Class';
  const subclass = line.subclass?.trim();
  const level = Number.isFinite(line.level) && line.level > 0 ? ` ${line.level}` : '';
  return `${name}${level}${subclass ? ` (${subclass})` : ''}`;
}

/**
 * The summary of `pc`'s build, or null when it has no readable one. The stored value is unchecked
 * so it is typed `unknown`.
 */
export function pcSummary(pc: { mechanicalBuild?: unknown }): PcSummary | null {
  const build = readBuild(pc.mechanicalBuild);
  if (!build) return null;
  return {
    classLine: build.classes.map(classPart).join(' / '),
    totalLevel: totalLevel(build),
    hpMax: Number.isFinite(build.hpMax) && build.hpMax > 0 ? build.hpMax : 0,
    species: build.species?.name.trim() ?? '',
    background: build.background?.name.trim() ?? '',
  };
}
