/**
 * utils/build5e/import/index.ts — `importManifest`: a character manifest into a draft build and story.
 *
 * Step 1 spec, "Import: in the page, no AI, nothing saved until accepted". This is the pure core
 * of that import: it reads a parsed manifest (or its JSON text), runs the page parsers over the
 * page texts and answers a `ManifestDraft` for the review screen, or a plain `{ error }` when the
 * value is not a manifest it can read (a failure inside a parser answers an `{ error }` too, never
 * an exception). It saves nothing, changes nothing it is given and never sends the manifest anywhere.
 *
 * The pieces, each in its own file: `pages.ts` (the page texts), `sheetPages.ts` (page 1 and the
 * features pages), `spells.ts`, `story.ts`. Every line of every page ends up in exactly one place
 * (spec, "Line accounting"): a build field, the story draft, recognised boilerplate, or a "could
 * not place" issue; `report` counts them.
 *
 * **Issues** (the build's own list, never silent):
 *
 * - the manifest's `source_gaps` and `choice_gaps` become `manifest-gap` issues, except the choice
 *   gaps of a prepared caster's spell rows, which one `prepared` issue per prepared-caster class
 *   absorbs (and says how many). A prepared-caster class is a casting class whose list has spells
 *   from 1st level up in state `listed`; the issue's `path` is `spells.<className>`, which the
 *   Decisions tab's picker (`issueActions.preparedCaster`) reads. The gaps it absorbs are the
 *   `choice_missing` ones on that class's rows printed `O`, cantrips included, which the sheet
 *   holds as `prepared`, since a cantrip is known and the picker never offers one;
 * - each line no parser placed becomes an `unplaced` issue, verbatim, which Accept adds as a feature;
 * - an `other` issue for each play-time value that is not a default (page 1), each page 1 field the
 *   parser could not find, and each spell row whose name and source could not be told apart.
 *
 * Line ids are deterministic (the list, the page and the line, plus a suffix on repeats), so a
 * re-import keeps the graph's line node keys. Pure, apart from the time stamp on `imported.at`.
 *
 * **From a PDF.** `importPages(texts, source)` reads the same page texts straight from a D&D Beyond
 * PDF (`services/sheetReader.ts`: `pdftotext -raw`, one text a page, which is
 * what a manifest's page texts are) on the same path. Its draft is the manifest's, except for what
 * only a manifest holds: its `source_gaps` and `choice_gaps` (so no `manifest-gap` issues, and no
 * "the manifest lists n choice gaps" sentence on a `prepared` issue), its observed fields (so
 * `observedNotFound` is 0) and its id (`imported.manifestId` is empty; both readers keep that stamp).
 */
import type { BuildIssue, CastingLine, GapCategory, MechanicalBuild, SpellLine } from '../../../types/MechanicalBuild';
import type { StoryProfile } from '../../../types/index';
import { lineId, sourceOf, type Ledger } from './accounting';
import { pageTexts, splitLines, type PageText } from './pages';
import { parseSheetPages } from './sheetPages';
import { parseSpells, type SpellsResult } from './spells';
import { parseStory } from './story';

export interface ImportReport {
  /** Page texts read. */
  pages: number;
  /** Lines over all the pages; the next four add up to it. */
  lines: number;
  placed: number;
  story: number;
  boilerplate: number;
  unplaced: number;
  /** Build lines that carry an SRD rule id. */
  srdLinked: number;
  /** Observed fields whose text is on no page: the spec's cross-check. */
  observedNotFound: number;
}

export interface ManifestDraft {
  identity: { characterName: string; playerName: string };
  build: MechanicalBuild;
  story: StoryProfile;
  /** Plain-language notes on the story draft: what could not be sorted and went to its notes. */
  storyFlags: string[];
  report: ImportReport;
}

const GAP_CATEGORIES: readonly GapCategory[] = [
  'source_missing',
  'choice_missing',
  'edition_ambiguous',
  'unsupported_rule',
  'interaction_unresolved',
  'source_conflict',
];

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

// ---- the manifest's gaps -----------------------------------------------------------------------

interface Gap {
  path: string;
  category: GapCategory;
  detail: string;
}

function readGaps(manifest: Raw): Gap[] {
  const gaps: Gap[] = [];
  for (const key of ['source_gaps', 'choice_gaps'] as const) {
    const list = manifest[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!isObject(item) || typeof item.field_path !== 'string') continue;
      const category = GAP_CATEGORIES.includes(item.category as GapCategory) ? (item.category as GapCategory) : 'source_missing';
      const detail = typeof item.private_detail === 'string' && item.private_detail.trim() !== ''
        ? item.private_detail
        : `The manifest lists a gap at ${item.field_path}.`;
      gaps.push({ path: item.field_path, category, detail });
    }
  }
  return gaps;
}

/** `p<page> l<line>` from a gap path that ends in a page and line (`spells.p5.l16`). */
function sourceOfPath(path: string): string | undefined {
  const match = /\.p(\d+)\.l(\d+)$/.exec(path);
  return match ? sourceOf(Number(match[1]), Number(match[2])) : undefined;
}

// ---- small readers -----------------------------------------------------------------------------

type Imported = NonNullable<MechanicalBuild['imported']>;

/** A file's base name: the path it sat at is the owner's and never goes into the build. */
const baseName = (path: string): string => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

function importedStamp(manifest: Raw): Imported {
  const documents = Array.isArray(manifest.source_documents) ? manifest.source_documents : [];
  const document = documents.find(isObject);
  const path = document && typeof document.local_path === 'string' ? document.local_path : '';
  return {
    manifestId: typeof manifest.manifest_id === 'string' ? manifest.manifest_id : '',
    fileName: baseName(path),
    sha256: document && typeof document.sha256 === 'string' ? document.sha256 : '',
    at: new Date().toISOString(),
  };
}

/** True for a value the exporter built as a JSON object or list (an ability summary), which is no line of any page. */
function isDerivedJson(value: string): boolean {
  const text = value.trim();
  if (!/^[{[]/.test(text)) return false;
  try {
    return typeof JSON.parse(text) === 'object';
  } catch {
    return false;
  }
}

/**
 * How many observed fields have text that no page holds (whitespace aside). Empty values are not
 * counted, nor are JSON summaries the exporter built: a real export's ability totals are one, so
 * every sheet would otherwise report a miss that says nothing about the parse.
 */
function countObservedNotFound(manifest: Raw, pages: readonly PageText[]): number {
  const fields = Array.isArray(manifest.observed_fields) ? manifest.observed_fields : [];
  const haystacks = pages.map((page) => squash(page.text));
  let missing = 0;
  for (const field of fields) {
    if (!isObject(field) || typeof field.value !== 'string') continue;
    const needle = squash(field.value);
    if (needle === '' || isDerivedJson(needle)) continue;
    if (!haystacks.some((text) => text.includes(needle))) missing++;
  }
  return missing;
}

// Page 1 fields the parser reports as `missing`, in plain words. The play-time ones are not part of the build.
const MISSING_LABEL: Record<string, string> = {
  identity: 'the character and player names',
  characterName: 'the character name',
  playerName: 'the player name',
  classes: 'the class levels',
  species: 'the species',
  background: 'the background',
  abilities: 'the ability scores',
  saves: 'the saving throws',
  skills: 'the skills',
  passives: 'the passive scores',
  initiative: 'the initiative',
  ac: 'the armor class',
  proficiencyBonus: 'the proficiency bonus',
  speed: 'the speed',
  hpMax: 'the hit point maximum',
  hitDice: 'the hit dice',
};
const PLAY_TIME_FIELDS = new Set(['currentHp', 'temporaryHp', 'deathSaveSuccesses', 'deathSaveFailures', 'heroicInspiration']);

function missingIssues(missing: readonly string[]): BuildIssue[] {
  const issues: BuildIssue[] = [];
  for (const key of new Set(missing)) {
    if (PLAY_TIME_FIELDS.has(key) || key === 'subclass') continue;
    issues.push({
      id: `missing-${slug(key)}`,
      kind: 'other',
      category: 'source_missing',
      path: `sheet.${key}`,
      detail: `The importer could not find ${MISSING_LABEL[key] ?? key} on page 1, so the sheet shows an empty value. Enter it by hand.`,
      status: 'open',
    });
  }
  return issues;
}

// ---- prepared casters ---------------------------------------------------------------------------

/** Casting classes whose list has spells from 1st level up that are only listed: the ones the picker is for. */
function preparedClasses(casting: readonly CastingLine[], spells: readonly SpellLine[]): CastingLine[] {
  const seen = new Set<string>();
  return casting.filter((line) => {
    const key = line.className.trim().toLowerCase();
    if (seen.has(key)) return false;
    const listed = spells.some((spell) => spell.level >= 1 && spell.state === 'listed' && sameName(spell.from, line.className));
    if (listed) seen.add(key);
    return listed;
  });
}

/**
 * The listed spell a choice gap is about: its path names the spell page and line (`spells.p5.l16`), or
 * its observed field is the spell row's own text.
 */
function spellOfGap(
  gap: Gap,
  spellBySource: ReadonlyMap<string, SpellLine>,
  spellByRow: ReadonlyMap<string, SpellLine>,
  observed: ReadonlyMap<string, string>,
): SpellLine | undefined {
  const source = sourceOfPath(gap.path);
  if (source !== undefined) return spellBySource.get(source);
  const row = observed.get(gap.path);
  return row === undefined ? undefined : spellByRow.get(squash(row));
}

// ---- the import --------------------------------------------------------------------------------

const MANIFEST_UNREADABLE = 'This manifest has a page 1, but it is not a D&D Beyond character sheet the importer can read.';
const PDF_UNREADABLE = 'This PDF is not a D&D Beyond character sheet the importer can read.';
const PDF_NO_TEXT = 'This PDF has no text on its first page, so it is not a D&D Beyond character sheet the importer can read.';

/** Where a PDF's page texts came from: its base name and SHA-256. */
export interface PdfSource {
  fileName: string;
  sha256: string;
}

/**
 * The draft build and story for a manifest (a parsed value or its JSON text), or a plain `{ error }`
 * when it is not a character manifest the importer can read. Review focus 1: nothing is made for a
 * file that is not a manifest.
 */
export function importManifest(raw: unknown): ManifestDraft | { error: string } {
  return guarded('manifest', () => {
    const read = pageTexts(raw);
    if ('error' in read) return read;
    // `pageTexts` has parsed it: a string is JSON, anything else is the manifest object.
    const manifest = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Raw;
    return draftFrom(read.pages, manifest, importedStamp(manifest), MANIFEST_UNREADABLE);
  });
}

/**
 * The draft for a PDF's page texts (`texts[0]` is page 1, each as `pdftotext -raw` prints it), or a plain
 * `{ error }` when they are not a D&D Beyond sheet the importer can read. The same path as `importManifest`;
 * see the module doc for what only a manifest adds.
 */
export function importPages(texts: readonly string[], source: PdfSource): ManifestDraft | { error: string } {
  return guarded('PDF', () => {
    const pages = texts.map((text, index): PageText => ({ page: index + 1, text, lines: splitLines(text) }));
    if (pages.length === 0 || pages[0].text.trim() === '') return { error: PDF_NO_TEXT };
    const imported: Imported = { manifestId: '', fileName: baseName(source.fileName), sha256: source.sha256, at: new Date().toISOString() };
    return draftFrom(pages, {}, imported, PDF_UNREADABLE);
  });
}

function guarded(what: string, read: () => ManifestDraft | { error: string }): ManifestDraft | { error: string } {
  try {
    return read();
  } catch (failure) {
    // A parser's own invariant (a line claimed twice) or a manifest that throws when read: the caller still gets
    // a plain answer and nothing is saved.
    const why = failure instanceof Error ? ` (${failure.message})` : '';
    return { error: `The importer could not read this ${what}${why}.` };
  }
}

function resolveSpellsAndStory(
  pages: PageText[],
  parts: ReturnType<typeof parseSheetPages>,
): { spells: SpellsResult; storyResult: { story: StoryProfile; flags: string[] } } {
  if (parts.generic !== undefined) {
    return {
      spells: {
        casting: parts.generic.casting,
        printedCasting: parts.generic.printedCasting,
        slots: parts.generic.slots,
        spells: parts.generic.spells,
        uncertain: [],
        unplaced: [],
        ledgers: parts.ledgers,
      },
      storyResult: { story: parts.generic.story, flags: parts.generic.storyFlags },
    };
  }
  const { page1 } = parts;
  const spellPages = pages.filter((page) => parts.kinds.get(page.page) === 'spells');
  const knownSources = [
    ...parts.classes.flatMap((line) => (line.subclass ? [line.name, line.subclass] : [line.name])),
    ...parts.subclasses.map((hint) => hint.name),
    ...(page1.species ? [page1.species.name] : []),
    ...(page1.background ? [page1.background.name] : []),
    ...parts.features.map((line) => line.name),
    ...parts.resources.map((line) => line.name),
    ...parts.inventory.map((line) => line.name),
    ...page1.attacks.map((line) => line.name),
    ...parts.classSections,
    ...(parts.speciesHint ? [parts.speciesHint] : []),
  ];
  const spells = parseSpells(spellPages, { ledgers: parts.ledgers, knownSources });
  const [storyPage, ...laterStoryPages] = pages.filter((page) => parts.kinds.get(page.page) === 'story');
  const storyResult = parseStory(storyPage ?? { page: 0, text: '', lines: [] }, {
    ...(storyPage ? { ledger: parts.ledgers.get(storyPage.page) as Ledger } : {}),
    characterName: page1.identity.characterName,
    later: laterStoryPages.map((page) => ({ page, ledger: parts.ledgers.get(page.page) as Ledger })),
  });
  return { spells, storyResult };
}

/** The draft for the page texts; `manifest` adds its gaps and observed fields (`{}` for a PDF). */
function draftFrom(pages: PageText[], manifest: Raw, imported: Imported, unreadable: string): ManifestDraft | { error: string } {
  const parts = parseSheetPages(pages);
  const { page1 } = parts;
  if (page1.layout === 'unknown') return { error: unreadable };

  // The spell pages, helped by every name a spell can come from, on the sheet pages' own ledgers.
  const { spells, storyResult } = resolveSpellsAndStory(pages, parts);

  // Issues.
  const gaps = readGaps(manifest);
  const classes = preparedClasses(spells.casting, spells.spells);
  // A cantrip is known, never prepared, so the picker (issueActions) leaves it out and it must not read as
  // `listed`: a cantrip a prepared class prints as `O` is held as prepared. Which rows were printed `O` is kept.
  const printedListed = new Set(spells.spells.filter((spell) => spell.state === 'listed').map((spell) => spell.id));
  const heldSpells: SpellLine[] = spells.spells.map((spell) =>
    spell.level === 0 && spell.state === 'listed' && classes.some((line) => sameName(line.className, spell.from))
      ? { ...spell, state: 'prepared' }
      : spell,
  );
  const spellBySource = new Map(heldSpells.flatMap((spell) => (spell.source ? [[spell.source, spell] as const] : [])));
  const pageLines = new Map(pages.map((page) => [page.page, page.lines]));
  const spellByRow = new Map<string, SpellLine>();
  for (const spell of heldSpells) {
    const match = /^p(\d+) l(\d+)$/.exec(spell.source ?? '');
    const row = match ? pageLines.get(Number(match[1]))?.[Number(match[2]) - 1] : undefined;
    if (row !== undefined && !spellByRow.has(squash(row))) spellByRow.set(squash(row), spell);
  }
  const observed = new Map<string, string>();
  for (const field of Array.isArray(manifest.observed_fields) ? manifest.observed_fields : []) {
    if (isObject(field) && typeof field.field_path === 'string' && typeof field.value === 'string' && !observed.has(field.field_path)) {
      observed.set(field.field_path, field.value);
    }
  }

  const absorbed = new Map<string, number>(classes.map((line) => [line.className.trim().toLowerCase(), 0]));
  const gapIssues: BuildIssue[] = [];
  const gapIds = new Map<string, number>();
  for (const gap of gaps) {
    if (gap.category === 'choice_missing') {
      const spell = spellOfGap(gap, spellBySource, spellByRow, observed);
      const key = spell?.from.trim().toLowerCase();
      if (spell && printedListed.has(spell.id) && key !== undefined && absorbed.has(key)) {
        absorbed.set(key, (absorbed.get(key) ?? 0) + 1);
        continue;
      }
    }
    const n = (gapIds.get(gap.path) ?? 0) + 1;
    gapIds.set(gap.path, n);
    const source = sourceOfPath(gap.path);
    gapIssues.push({
      id: `gap-${gap.path}${n > 1 ? `~${n}` : ''}`,
      kind: 'manifest-gap',
      category: gap.category,
      path: gap.path,
      detail: gap.detail,
      ...(source !== undefined ? { source } : {}),
      status: 'open',
    });
  }

  const preparedIssues: BuildIssue[] = classes.map((line) => {
    const listed = heldSpells.filter((spell) => spell.level >= 1 && spell.state === 'listed' && sameName(spell.from, line.className));
    const gapCount = absorbed.get(line.className.trim().toLowerCase()) ?? 0;
    return {
      id: `prepared-${slug(line.className)}`,
      kind: 'prepared',
      category: 'choice_missing',
      path: `spells.${line.className}`,
      detail:
        `Choose the ${line.className} spells you have prepared. The sheet prints ${plural(listed.length, `${line.className} spell`)} ` +
        'from 1st level up and does not show which are prepared.' +
        (gapCount > 0 ? ` The manifest lists ${plural(gapCount, 'choice gap')} for these spells; this issue replaces them.` : ''),
      ...(line.source ? { source: line.source } : {}),
      status: 'open',
    };
  });

  const splitIssues: BuildIssue[] = spells.uncertain.map((row) => ({
    id: lineId('spellsplit', row.page, row.line),
    kind: 'other',
    category: 'source_missing',
    path: sourceOf(row.page, row.line),
    detail: `This spell row does not show where the spell's name ends and its source begins, so the split is a guess. Check the name and "from" of the spell: ${row.text}`,
    source: sourceOf(row.page, row.line),
    status: 'open',
  }));

  // Line accounting: a blank line says nothing and is boilerplate; every other line left is unplaced.
  const unplacedIssues: BuildIssue[] = [];
  let lineTotal = 0;
  const totals = { build: 0, story: 0, boilerplate: 0, unplaced: 0 };
  for (const page of [...pages].sort((a, b) => a.page - b.page)) {
    const ledger = parts.ledgers.get(page.page) as Ledger;
    for (const left of ledger.unclaimed()) if (left.text.trim() === '') ledger.claimIfFree(left.line, 'boilerplate');
    for (const left of ledger.unclaimed()) {
      const place = sourceOf(left.page, left.line);
      unplacedIssues.push({
        id: lineId('unplaced', left.page, left.line),
        kind: 'unplaced',
        category: 'source_missing',
        path: place,
        detail: left.text,
        source: place,
        proposal: 'Add it as a feature in Other.',
        status: 'open',
      });
    }
    const counts = ledger.counts();
    lineTotal += ledger.lineCount;
    totals.build += counts.build;
    totals.story += counts.story;
    totals.boilerplate += counts.boilerplate;
    totals.unplaced += counts.unplaced;
  }

  const issues = uniqueIds([
    ...preparedIssues,
    ...parts.issues,
    ...missingIssues(page1.missing),
    ...splitIssues,
    ...unplacedIssues,
    ...gapIssues,
  ]);

  const build: MechanicalBuild = {
    format: 'rw.pc-build-5e/1',
    imported,
    ...(page1.xp !== undefined ? { xp: page1.xp } : {}),
    classes: parts.classes,
    species: page1.species,
    background: page1.background,
    abilities: page1.abilities,
    saves: page1.saves,
    skills: page1.skills,
    hpMax: page1.hpMax,
    ac: page1.ac,
    speed: page1.speed,
    hitDice: page1.hitDice,
    senses: page1.senses,
    defenses: page1.defenses,
    proficiencies: parts.generic?.proficiencies ?? page1.proficiencies,
    features: parts.features,
    attacks: page1.attacks,
    casting: spells.casting,
    slots: spells.slots,
    spells: heldSpells,
    resources: parts.resources,
    inventory: parts.inventory,
    currency: parts.currency,
    printed: { ...page1.printed, casting: spells.printedCasting },
    issues,
    dismissedChecks: [],
  };

  const linked = [
    ...build.classes,
    ...(build.species ? [build.species] : []),
    ...(build.background ? [build.background] : []),
    ...build.features,
    ...build.attacks,
    ...build.spells,
    ...build.resources,
    ...build.inventory,
  ].filter((line) => line.ref !== undefined).length;

  return {
    identity: { ...page1.identity },
    build,
    story: storyResult.story,
    storyFlags: storyResult.flags,
    report: {
      pages: pages.length,
      lines: lineTotal,
      placed: totals.build,
      story: totals.story,
      boilerplate: totals.boilerplate,
      unplaced: totals.unplaced,
      srdLinked: linked,
      observedNotFound: countObservedNotFound(manifest, pages),
    },
  };
}

/** The issues with every id distinct: a repeat gets a `~n` suffix, as a line id does. */
function uniqueIds(issues: BuildIssue[]): BuildIssue[] {
  const seen = new Map<string, number>();
  return issues.map((issue) => {
    const n = (seen.get(issue.id) ?? 0) + 1;
    seen.set(issue.id, n);
    return n === 1 ? issue : { ...issue, id: `${issue.id}~${n}` };
  });
}

export {
  planBuildReimport,
  type AbilityScoreChange,
  type BuildReimportDiff,
  type BuildReimportPlan,
  type ImportedBuildInput,
  type PlanBuildReimportOptions,
  type ResourceUpdateSummary,
  type SlotUpdateSummary,
} from '../mergeReimport';
