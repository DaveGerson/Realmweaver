/**
 * utils/build5e/outsideSrd.ts — the Decisions tab's "Outside the SRD" list (step 1 spec, "Listed
 * on the sheet"): every line of a build that has no SRD link (`ref`), grouped by the book it
 * names. A linked line is not yet engine support either; this list only says which lines the SRD
 * catalog could not name, so the owner knows what step 2 must rule on. Pure; the build is only read.
 */
import type { MechanicalBuild, NamedLine, TextLine } from '../../types/MechanicalBuild';

/** The group of lines that print no book. */
export const NO_BOOK = 'No book printed';

export interface OutsideLine {
  id: string;
  name: string;
  /** What sort of line: "Class", "Species trait", "Feat", "Spell", "Item", … */
  kind: string;
  /** `p<page> l<line>` in the manifest, when the importer placed it. */
  source?: string;
}

export interface OutsideGroup {
  /** The book code without its page ("PHB-2024"), or `NO_BOOK`. */
  book: string;
  lines: OutsideLine[];
}

/** "PHB-2024 101" -> "PHB-2024"; "Homebrew" -> "Homebrew"; nothing -> `NO_BOOK`. */
export function bookCode(book: string | undefined): string {
  const trimmed = book?.trim();
  if (!trimmed) return NO_BOOK;
  return trimmed.replace(/\s+\d+(?:\s*[-–]\s*\d+)?$/, '').trim() || trimmed;
}

const FEATURE_KIND: Record<TextLine['group'], string> = {
  class: 'Class feature',
  species: 'Species trait',
  background: 'Background feature',
  feat: 'Feat',
  other: 'Feature',
};

/** Every named line of the build in sheet order, each with its kind. */
function allLines(build: MechanicalBuild): { line: NamedLine; kind: string }[] {
  const out: { line: NamedLine; kind: string }[] = [];
  for (const line of build.classes) out.push({ line, kind: 'Class' });
  if (build.species) out.push({ line: build.species, kind: 'Species' });
  if (build.background) out.push({ line: build.background, kind: 'Background' });
  for (const line of build.features) out.push({ line, kind: FEATURE_KIND[line.group] ?? 'Feature' });
  for (const line of build.attacks) out.push({ line, kind: 'Attack' });
  for (const line of build.spells) out.push({ line, kind: 'Spell' });
  for (const line of build.resources) out.push({ line, kind: 'Resource' });
  for (const line of build.inventory) out.push({ line, kind: 'Item' });
  return out;
}

/** How many named lines the build has: the whole that `outsideSrd` is a part of. */
export const lineCount = (build: MechanicalBuild): number => allLines(build).length;

/** The lines with no SRD link, grouped by book code (alphabetical, `NO_BOOK` last), in build order. */
export function outsideSrd(build: MechanicalBuild): OutsideGroup[] {
  const groups = new Map<string, OutsideLine[]>();
  for (const { line, kind } of allLines(build)) {
    if (line.ref) continue;
    const book = bookCode(line.book);
    const out: OutsideLine = { id: line.id, name: line.name, kind };
    if (line.source) out.source = line.source;
    const bucket = groups.get(book);
    if (bucket) bucket.push(out);
    else groups.set(book, [out]);
  }
  return [...groups.entries()]
    .map(([book, lines]) => ({ book, lines }))
    .sort((a, b) => {
      if (a.book === NO_BOOK) return 1;
      if (b.book === NO_BOOK) return -1;
      return a.book.localeCompare(b.book);
    });
}
