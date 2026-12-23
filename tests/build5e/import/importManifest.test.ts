/**
 * tests/build5e/import/importManifest.test.ts — `importManifest`, the whole import (step 1, S7b).
 *
 * Plan S7b "Tests": a synthetic end-to-end that gives exact builds and stories, review focus 1 (a
 * file that is not a manifest gives a plain error and saves nothing) and `storyFlags`. Also here:
 * the issues (the manifest's gaps, one `prepared` issue per prepared-caster class that absorbs that
 * class's spell choice gaps, each line no parser placed, each guessed spell split), the line
 * accounting over the whole manifest, the `observedNotFound` cross-check and deterministic ids.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import { importManifest, type ManifestDraft } from '../../../utils/build5e/import';
import { pageKind, pageTexts } from '../../../utils/build5e/import/pages';
import { parseSheetPages } from '../../../utils/build5e/import/sheetPages';
import { parseStory } from '../../../utils/build5e/import/story';
import { classPickerSpells, preparedCaster, preparedContractGaps } from '../../../utils/build5e/issueActions';
import { readBuild } from '../../../utils/build5e/readBuild';
import { readStoryProfile } from '../../../utils/storyProfile';
import {
  asCaster,
  positionedManifest,
  positionedStoryPage,
  positionedStoryValues,
  SHEET_HEADER,
  SHEET_PAGE_1,
  SHEET_PAGE_2,
  SHEET_PAGE_3,
  SHEET_PAGE_EQUIPMENT,
  SHEET_SPELL_PAGE,
  STORY_LABEL_ZONE,
} from './positionedPage';
import {
  cloneManifest,
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_CASTER_MANIFEST,
  SYNTHETIC_MARTIAL_EXPECTED,
  SYNTHETIC_MARTIAL_MANIFEST,
  type SyntheticExpected,
  type SyntheticManifest,
} from '../../fixtures/build5e/syntheticManifests';

const NOW = '2026-10-16T09:30:00.000Z';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => {
  vi.useRealTimers();
});

function draftOf(manifest: unknown): ManifestDraft {
  const result = importManifest(manifest);
  if ('error' in result) throw new Error(result.error);
  return result;
}

const CASES: [string, SyntheticManifest, SyntheticExpected][] = [
  ['martial', SYNTHETIC_MARTIAL_MANIFEST, SYNTHETIC_MARTIAL_EXPECTED],
  ['caster', SYNTHETIC_CASTER_MANIFEST, SYNTHETIC_CASTER_EXPECTED],
];

/** The notes the importer keeps for an expected spell: a ritual whose time cell has no `+` starts them with `Ritual`. */
function importedNotes(spell: { printedName: string; castingTime: string; notes: string }): string {
  if (!spell.printedName.endsWith(' [R]') || spell.castingTime.includes('+')) return spell.notes;
  return spell.notes === '' ? 'Ritual' : `Ritual, ${spell.notes}`;
}

function everyLine(build: MechanicalBuild): { id: string; ref?: string }[] {
  return [
    ...build.classes,
    ...(build.species ? [build.species] : []),
    ...(build.background ? [build.background] : []),
    ...build.features,
    ...build.attacks,
    ...build.casting,
    ...build.slots,
    ...build.spells,
    ...build.resources,
    ...build.inventory,
  ];
}

/**
 * A lower bound from the fixture's own data: the classes, species, background, blocks, attacks, spells and
 * inventory whose name has a linked probe of the right kind, minus the names a 2014 book holds back
 * (`srdProbes`, `linkGateBlocked`). The probes are a sample, so the true count is higher.
 */
function probedLinked(expected: SyntheticExpected): number {
  const gate = new Set(expected.linkGateBlocked);
  const linked = (kinds: readonly SyntheticExpected['srdProbes'][number]['category'][], name: string): boolean =>
    !gate.has(name) && expected.srdProbes.some((probe) => kinds.includes(probe.category) && probe.name.replace(/ \[R\]$/, '') === name && probe.linked);
  return (
    expected.classes.filter((line) => linked(['class'], line.name)).length +
    (linked(['species'], expected.species) ? 1 : 0) +
    (linked(['background'], expected.background) ? 1 : 0) +
    expected.blocks.filter((line) => linked(['class', 'subclass', 'species', 'feat'], line.name)).length +
    expected.attacks.filter((line) => linked(['equipment', 'magic_item'], line.name)).length +
    expected.spells.filter((line) => linked(['spell'], line.name)).length +
    expected.inventory.filter((line) => linked(['equipment', 'magic_item'], line.name)).length
  );
}

/**
 * How many lines of each list carry an SRD rule id, pinned from a reviewed run so that the report's total is
 * checked against numbers the report did not produce. The link tests of each list (blocks, spells, inventory,
 * page 1) check every line against the name index; a change here means the index or a parser moved.
 */
const SRD_LINKED: Record<string, Record<string, number>> = {
  martial: { classes: 1, species: 1, background: 1, features: 12, attacks: 5, spells: 0, resources: 0, inventory: 19 },
  caster: { classes: 2, species: 1, background: 1, features: 13, attacks: 6, spells: 34, resources: 0, inventory: 15 },
};

describe.each(CASES)('the synthetic %s, end to end', (name, manifest, expected) => {
  const draft = draftOf(manifest);
  const { build } = draft;

  it('reads the identity', () => {
    expect(draft.identity).toEqual(expected.identity);
  });

  it('stamps the build with the manifest id, the PDF base name only, its SHA-256 and the time of the import', () => {
    expect(build.format).toBe('rw.pc-build-5e/1');
    // The describe body ran before the test's clock was set, so import again inside the test.
    const stamp = draftOf(manifest).build.imported;
    expect(stamp).toEqual({ manifestId: expected.manifestId, fileName: expected.fileName, sha256: expected.sha256, at: NOW });
    expect(stamp?.fileName).not.toContain('/');
    expect(build.imported?.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it('reads the core of the build: experience, classes, species, background, scores, saves and skills', () => {
    expect(build.xp).toBe(expected.xp);
    expect(build.classes.map(({ name, subclass, level }) => ({ name, subclass, level }))).toEqual(
      expected.classes.map(({ name, subclass, level }) => ({ name, subclass, level })),
    );
    expect(build.species?.name).toBe(expected.species);
    expect(build.background?.name).toBe(expected.background);
    expect(build.abilities).toEqual(expected.abilities);
    expect(build.saves).toEqual(expected.saveProficiencies);
    expect(build.skills).toEqual(expected.skills);
  });

  it('reads the numbers and lists of page 1', () => {
    expect(build.hpMax).toBe(expected.hpMax);
    expect(build.ac).toBe(expected.ac);
    expect(build.speed).toBe(expected.speed);
    expect(build.hitDice).toBe(expected.hitDice);
    expect(build.senses).toEqual(expected.senses);
    expect(build.defenses).toEqual(expected.defenses);
    expect(build.proficiencies).toEqual(expected.proficiencies);
    expect(build.attacks.map(({ name, toHit, damage, notes }) => ({ name, toHit, damage, notes }))).toEqual(expected.attacks);
  });

  it('keeps the printed totals, the casting classes with theirs', () => {
    expect(build.printed).toEqual(expected.printed);
  });

  it('reads the blocks, resources, inventory and currency', () => {
    expect(build.features.map((f) => ({ group: f.group, name: f.name, book: f.book, textLines: f.text === '' ? [] : f.text.split('\n') }))).toEqual(
      expected.blocks,
    );
    expect(build.resources.map(({ name, max, recharge }) => ({ name, max, recharge }))).toEqual(
      expected.resources.map(({ name, max, recharge }) => ({ name, max, recharge })),
    );
    expect(build.inventory.map(({ name, quantity, weight, equipped, attuned }) => ({ name, quantity, weight, equipped, attuned }))).toEqual(
      expected.inventory,
    );
    expect(build.currency).toEqual(expected.currency);
  });

  it('reads the casting classes, the slots and every spell row', () => {
    expect(build.casting.map(({ className, ability }) => ({ className, ability }))).toEqual(expected.casting);
    expect(build.slots.map(({ level, max, pact }) => ({ level, max, pact }))).toEqual(expected.slots);
    expect(
      build.spells.map(({ name, level, from, state, saveOrAttack, castingTime, range, components, duration, book, notes }) => ({
        name, level, from, state, saveOrAttack, castingTime, range, components, duration, book, notes,
      })),
    ).toEqual(
      expected.spells.map((s) => ({
        name: s.name, level: s.level, from: s.from, state: s.state, saveOrAttack: s.saveOrAttack, castingTime: s.castingTime,
        range: s.range, components: s.components, duration: s.duration, book: s.book, notes: importedNotes(s),
      })),
    );
  });

  it('keeps the same name printed twice as two lines with distinct ids (review focus 2)', () => {
    const lists = {
      blocks: build.features.map((l) => l.name),
      inventory: build.inventory.map((l) => l.name),
      attacks: build.attacks.map((l) => l.name),
      spells: build.spells.map((l) => l.name),
    };
    for (const dup of expected.duplicates) {
      expect(lists[dup.list].filter((name) => name === dup.name), `${dup.list} ${dup.name}`).toHaveLength(dup.count);
    }
    const ids = everyLine(build).map((line) => line.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('reads the story page into the story profile, and flags what it could not sort', () => {
    const want = expected.story;
    const join = (lines: string[]): string => lines.join('\n');
    expect(draft.story.personality).toBe(join(want.personality));
    expect(draft.story.ideals).toBe(join(want.ideals));
    expect(draft.story.bonds).toBe(join(want.bonds));
    expect(draft.story.flaws).toBe(join(want.flaws));
    expect(draft.story.appearance).toBe(join(want.appearance));
    expect(draft.story.details).toBe(join(want.details));
    expect(draft.story.allies).toBe(join(want.allies));
    expect(draft.story.backstory).toBe(join(want.backstory));
    expect(draft.story.notes).toBe(join([...want.notes, ...want.mixedLines]));
    expect(draft.story.sharedWithDm).toBe(true);
    expect(readStoryProfile(draft.story)).toEqual(draft.story);
    expect(draft.storyFlags).toHaveLength(want.mixedLines.length);
    want.mixedLines.forEach((text, k) => expect(draft.storyFlags[k]).toContain(text));
  });

  it('never stores a story line as a build issue', () => {
    for (const text of [...expected.story.mixedLines, ...expected.story.notes]) {
      expect(build.issues.some((issue) => issue.detail.includes(text)), text).toBe(false);
    }
  });

  it('is a build the page reads back unchanged', () => {
    expect(readBuild(JSON.parse(JSON.stringify(build)))).toEqual(build);
  });

  it('accounts for every line of every page: build + story + boilerplate + unplaced = all lines', () => {
    const r = draft.report;
    expect(r.pages).toBe(expected.pages.length);
    expect(r.lines).toBe(expected.totalLines);
    expect(r.placed + r.story + r.boilerplate + r.unplaced).toBe(r.lines);
    expect(r.unplaced).toBe(expected.unplaced.length);
    expect(r.story).toBeGreaterThan(0);
  });

  it('counts the SRD-linked lines, list by list, and the cross-check misses', () => {
    const linkedIn = (lines: readonly { ref?: string }[]): number => lines.filter((line) => line.ref !== undefined).length;
    const perList = {
      classes: linkedIn(build.classes),
      species: linkedIn(build.species ? [build.species] : []),
      background: linkedIn(build.background ? [build.background] : []),
      features: linkedIn(build.features),
      attacks: linkedIn(build.attacks),
      spells: linkedIn(build.spells),
      resources: linkedIn(build.resources),
      inventory: linkedIn(build.inventory),
    };
    expect(perList).toEqual(SRD_LINKED[name]);
    expect(draft.report.srdLinked).toBe(Object.values(SRD_LINKED[name]).reduce((sum, n) => sum + n, 0));
    expect(draft.report.srdLinked).toBe(everyLine(build).filter((line) => line.ref !== undefined).length);
    expect(draft.report.srdLinked).toBeGreaterThanOrEqual(probedLinked(expected));
    expect(draft.report.observedNotFound).toBe(expected.gaps.observedNotFound);
  });

  it('lists each unplaced line verbatim, with its place, as an unplaced issue that Accept can add as a feature', () => {
    const issues = build.issues.filter((issue) => issue.kind === 'unplaced');
    expect(issues.map((issue) => ({ page: issue.path, detail: issue.detail }))).toEqual(
      expected.unplaced.map((u) => ({ page: `p${u.page} l${u.line}`, detail: u.text })),
    );
    for (const issue of issues) {
      expect(issue.source).toBe(issue.path);
      expect(issue.status).toBe('open');
      expect(issue.proposal).toMatch(/feature/i);
    }
  });

  it("turns each of the manifest's gaps into a manifest-gap issue unless a prepared issue absorbs it", () => {
    const issues = build.issues.filter((issue) => issue.kind === 'manifest-gap');
    expect(issues).toHaveLength(expected.gaps.manifestGapIssues);
    const absorbed = expected.gaps.sourceGaps + expected.gaps.choiceGaps - expected.gaps.manifestGapIssues;
    expect(absorbed).toBe(expected.spellChoiceGaps.reduce((sum, c) => sum + c.count, 0));
    for (const issue of issues) {
      expect(issue.status).toBe('open');
      expect(issue.path).not.toBe('');
      expect(issue.detail).not.toBe('');
    }
  });

  it('gives every issue a distinct id', () => {
    const ids = build.issues.map((issue) => issue.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('adds up: the issues are the manifest gaps, the prepared issues and the unplaced lines', () => {
    expect(build.issues).toHaveLength(expected.gaps.manifestGapIssues + expected.gaps.preparedIssues + expected.unplaced.length);
  });
});

describe('the synthetic manifests: manifest gaps', () => {
  it("keeps each gap's path, category and detail", () => {
    const draft = draftOf(SYNTHETIC_MARTIAL_MANIFEST);
    const gaps = [...SYNTHETIC_MARTIAL_MANIFEST.source_gaps, ...SYNTHETIC_MARTIAL_MANIFEST.choice_gaps];
    const issues = draft.build.issues.filter((issue) => issue.kind === 'manifest-gap');
    expect(issues.map((issue) => ({ path: issue.path, category: issue.category, detail: issue.detail }))).toEqual(
      gaps.map((gap) => ({ path: gap.field_path, category: gap.category, detail: gap.private_detail })),
    );
  });

  it('reads a gap path that names a page and line (`spells.p5.l16`) as the issue\'s source', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.source_gaps.push({
      field_path: 'features.p3.l7',
      category: 'edition_ambiguous',
      private_detail: 'Two editions print this line.',
      source_handles: [],
      rule_ids: [],
    });
    const issue = draftOf(manifest).build.issues.find((i) => i.path === 'features.p3.l7');
    expect(issue?.source).toBe('p3 l7');
    expect(issue?.category).toBe('edition_ambiguous');
  });

  it('reads a gap category the engine does not have as source_missing, keeping the gap', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    (manifest.source_gaps[0] as { category: string }).category = 'something_new';
    const issue = draftOf(manifest).build.issues.find((i) => i.path === manifest.source_gaps[0].field_path);
    expect(issue?.category).toBe('source_missing');
  });

  it('keeps two gaps with the same path as two issues with distinct ids', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.source_gaps.push({ ...manifest.source_gaps[0] });
    const issues = draftOf(manifest).build.issues.filter((i) => i.path === manifest.source_gaps[0].field_path);
    expect(issues).toHaveLength(2);
    expect(issues[0].id).not.toBe(issues[1].id);
  });
});

describe('the synthetic caster: prepared issues', () => {
  const { build } = draftOf(SYNTHETIC_CASTER_MANIFEST);
  const prepared = build.issues.filter((issue) => issue.kind === 'prepared');

  it('makes one prepared issue per prepared-caster class, in casting order', () => {
    expect(prepared.map((issue) => issue.path)).toEqual(SYNTHETIC_CASTER_EXPECTED.preparedClasses.map((name) => `spells.${name}`));
    for (const issue of prepared) {
      expect(issue.category).toBe('choice_missing');
      expect(issue.status).toBe('open');
    }
  });

  it("absorbs each class's spell choice gaps and says how many", () => {
    for (const { className, count } of SYNTHETIC_CASTER_EXPECTED.spellChoiceGaps) {
      const issue = prepared.find((i) => i.path === `spells.${className}`);
      expect(issue?.detail).toContain(className);
      expect(issue?.detail).toContain(`${count} choice gap`);
    }
    const spellGapPaths = build.issues.filter((issue) => issue.kind === 'manifest-gap' && issue.path.startsWith('spell.'));
    // Only the always-prepared spells (a source gap each) remain as manifest gaps.
    const always = SYNTHETIC_CASTER_EXPECTED.spells.filter((spell) => spell.state === 'always').length;
    expect(spellGapPaths).toHaveLength(always);
    expect(spellGapPaths.every((issue) => issue.category === 'unsupported_rule')).toBe(true);
  });

  it('gives the picker what it needs: each issue names a casting class whose list has spells to choose among', () => {
    expect(preparedContractGaps(build)).toEqual({ preparedIssues: 2, unresolved: 0, emptyPicker: 0, cantripsListed: 0 });
    for (const issue of prepared) {
      const caster = preparedCaster(build, issue);
      expect(caster).toBeDefined();
      expect(classPickerSpells(build, caster?.className ?? '').length).toBeGreaterThan(0);
    }
  });

  it('makes none for the martial', () => {
    expect(draftOf(SYNTHETIC_MARTIAL_MANIFEST).build.issues.some((issue) => issue.kind === 'prepared')).toBe(false);
  });

  it('makes none for a casting class with no class list to choose from', () => {
    const manifest = cloneManifest(SYNTHETIC_CASTER_MANIFEST);
    const field = manifest.observed_fields.find((f) => f.field_path === 'evidence.page_4.complete_text');
    if (!field) throw new Error('no spell page');
    // Every Warlock row becomes an always-prepared one.
    field.value = field.value
      .split('\n')
      .map((line) => (/^O .* Warlock /.test(line) ? line.replace(/^O /, 'P ') : line))
      .join('\n');
    const kinds = draftOf(manifest).build.issues.filter((i) => i.kind === 'prepared').map((i) => i.path);
    expect(kinds).toEqual(['spells.Wizard']);
  });
});

describe('a spell choice gap named by page and line (the path a real export uses)', () => {
  /**
   * The caster with each of its Wizard `choice_missing` gaps rewritten from the spell row's observed-field path
   * (`spell.1.wizard.magic-missile`) to the row's page and line (`spells.p4.l<line>`), as a real export names
   * most of them. The observed fields stay, so only the gap's own path says which row it is about.
   */
  function casterWithLineGaps(only?: number): { manifest: SyntheticManifest; paths: string[] } {
    const manifest = cloneManifest(SYNTHETIC_CASTER_MANIFEST);
    const page = manifest.observed_fields.find((f) => f.field_path === 'evidence.page_4.complete_text');
    if (!page) throw new Error('no spell page');
    const pageLines = page.value.split('\n');
    const used = new Set<number>();
    const paths: string[] = [];
    for (const gap of manifest.choice_gaps) {
      if (only !== undefined && paths.length >= only) break;
      const row = manifest.observed_fields.find((f) => f.field_path === gap.field_path);
      if (!row || !/^O .* Wizard /.test(row.value)) continue;
      const at = pageLines.findIndex((text, k) => text === row.value && !used.has(k));
      if (at < 0) throw new Error('the row is not on the spell page');
      used.add(at);
      gap.field_path = `spells.p4.l${at + 1}`;
      paths.push(gap.field_path);
    }
    return { manifest, paths };
  }

  it('absorbs them into the Wizard prepared issue, as it does a gap named by the row itself', () => {
    const { manifest, paths } = casterWithLineGaps();
    expect(paths).toHaveLength(17);
    const { build } = draftOf(manifest);
    for (const path of paths) {
      expect(build.issues.some((issue) => issue.kind === 'manifest-gap' && issue.path === path), path).toBe(false);
    }
    const wizard = build.issues.find((issue) => issue.kind === 'prepared' && issue.path === 'spells.Wizard');
    expect(wizard?.detail).toContain('17 choice gaps');
    // The same issues as with the observed-field paths, and nothing else is absorbed or lost.
    expect(build.issues.filter((issue) => issue.kind === 'manifest-gap')).toHaveLength(SYNTHETIC_CASTER_EXPECTED.gaps.manifestGapIssues);
  });

  it('absorbs a single one and leaves the others to the paths that name them', () => {
    const { manifest, paths } = casterWithLineGaps(1);
    expect(paths).toHaveLength(1);
    const { build } = draftOf(manifest);
    expect(build.issues.some((issue) => issue.path === paths[0])).toBe(false);
    const wizard = build.issues.find((issue) => issue.kind === 'prepared' && issue.path === 'spells.Wizard');
    expect(wizard?.detail).toContain('17 choice gaps');
  });

  it('keeps a gap whose page and line is not a spell row as a manifest-gap issue, with that place as its source', () => {
    const { manifest } = casterWithLineGaps();
    manifest.choice_gaps.push({
      field_path: 'spells.p4.l1',
      category: 'choice_missing',
      private_detail: 'The choice behind the page title is not printed.',
      source_handles: [],
      rule_ids: [],
    });
    const issue = draftOf(manifest).build.issues.find((i) => i.kind === 'manifest-gap' && i.path === 'spells.p4.l1');
    expect(issue?.source).toBe('p4 l1');
    expect(issue?.category).toBe('choice_missing');
  });
});

describe('a cantrip of a prepared class (the picker contract)', () => {
  /** The caster with Ray of Frost, a Wizard cantrip, printed `O` (on the class list) and its gap a choice gap, as a real export does. */
  function casterWithListedCantrip(): SyntheticManifest {
    const manifest = cloneManifest(SYNTHETIC_CASTER_MANIFEST);
    const page = manifest.observed_fields.find((f) => f.field_path === 'evidence.page_4.complete_text');
    const row = manifest.observed_fields.find((f) => f.field_path === 'spell.0.wizard.ray-of-frost');
    if (!page || !row) throw new Error('fixture changed');
    const listed = row.value.replace(/^P /, 'O ');
    page.value = page.value.replace(row.value, listed);
    row.value = listed;
    const at = manifest.source_gaps.findIndex((g) => g.field_path === row.field_path);
    const [gap] = manifest.source_gaps.splice(at, 1);
    manifest.choice_gaps.push({ ...gap, category: 'choice_missing' });
    return manifest;
  }

  it('is held as prepared, never listed: a cantrip is known, so the picker leaves it out', () => {
    const { build } = draftOf(casterWithListedCantrip());
    const cantrip = build.spells.find((spell) => spell.name === 'Ray of Frost');
    expect(cantrip?.level).toBe(0);
    expect(cantrip?.state).toBe('prepared');
    expect(preparedContractGaps(build).cantripsListed).toBe(0);
    // The leveled list is unchanged: the Wizard still has its listed spells to choose among.
    expect(classPickerSpells(build, 'Wizard').every((spell) => spell.level >= 1)).toBe(true);
    expect(build.spells.filter((spell) => spell.from === 'Wizard' && spell.level >= 1 && spell.state === 'listed')).toHaveLength(
      SYNTHETIC_CASTER_EXPECTED.spellChoiceGaps.find((c) => c.className === 'Wizard')?.count,
    );
  });

  it("is still printed `O`, so the class's prepared issue absorbs its choice gap too", () => {
    const { build } = draftOf(casterWithListedCantrip());
    const wizard = build.issues.find((issue) => issue.kind === 'prepared' && issue.path === 'spells.Wizard');
    expect(wizard?.detail).toContain('18 choice gaps');
    expect(build.issues.some((issue) => issue.kind === 'manifest-gap' && issue.path === 'spell.0.wizard.ray-of-frost')).toBe(false);
  });

  it('leaves the cantrips of the other classes as they were read', () => {
    const { build } = draftOf(casterWithListedCantrip());
    const others = build.spells.filter((spell) => spell.level === 0 && spell.name !== 'Ray of Frost');
    expect(others.every((spell) => spell.state === 'always')).toBe(true);
  });
});

describe('a manifest with two story pages', () => {
  /** The caster with a second story page (page 6) after its story page: a backstory that overflowed. */
  function withSecondStoryPage(): SyntheticManifest {
    const manifest = cloneManifest(SYNTHETIC_CASTER_MANIFEST);
    manifest.observed_fields.push({
      field_path: 'evidence.page_6.complete_text',
      kind: 'other',
      source_handle: manifest.source_documents[0].source_handle,
      locator: 'page 6',
      value: ['CHARACTER APPEARANCE', 'CHARACTER BACKSTORY', 'The tale goes on past the first page.', 'ADDITIONAL NOTES', 'A last line for the table.'].join('\n'),
    });
    return manifest;
  }

  it('appends the second page to the notes, flagged, and lists none of its lines as unplaced', () => {
    const draft = draftOf(withSecondStoryPage());
    const base = draftOf(SYNTHETIC_CASTER_MANIFEST);
    expect(draft.story.notes).toBe(`${base.story.notes}\nThe tale goes on past the first page.\nA last line for the table.`);
    expect(draft.storyFlags).toHaveLength(base.storyFlags.length + 1);
    expect(draft.storyFlags[draft.storyFlags.length - 1]).toContain('Page 6');
    expect(draft.build.issues.some((issue) => issue.kind === 'unplaced' && issue.path.startsWith('p6 '))).toBe(false);
    expect(draft.build.issues).toHaveLength(base.build.issues.length);
    expect(readStoryProfile(draft.story)).toEqual(draft.story);
  });

  it('counts the second page in the accounting: the headings are boilerplate and the text story', () => {
    const draft = draftOf(withSecondStoryPage());
    const base = draftOf(SYNTHETIC_CASTER_MANIFEST).report;
    expect(draft.report.pages).toBe(base.pages + 1);
    expect(draft.report.lines).toBe(base.lines + 5);
    expect(draft.report.story).toBe(base.story + 2);
    expect(draft.report.boilerplate).toBe(base.boilerplate + 3);
    expect(draft.report.unplaced).toBe(base.unplaced);
  });
});

describe('a spell row whose source cannot be told from its name', () => {
  it('keeps the guessed spell and lists the row as an `other` issue with its place', () => {
    const manifest = cloneManifest(SYNTHETIC_CASTER_MANIFEST);
    const field = manifest.observed_fields.find((f) => f.field_path === 'evidence.page_4.complete_text');
    if (!field) throw new Error('no spell page');
    const lines = field.value.split('\n');
    const at = lines.findIndex((line) => line.startsWith('O Hex Warlock '));
    expect(at).toBeGreaterThan(0);
    lines[at] = lines[at].replace('O Hex Warlock ', 'O Hex Mystic Tome ');
    field.value = lines.join('\n');
    const draft = draftOf(manifest);
    expect(draft.build.spells.some((spell) => spell.source === `p4 l${at + 1}`)).toBe(true);
    const issue = draft.build.issues.find((i) => i.kind === 'other' && i.source === `p4 l${at + 1}`);
    expect(issue).toBeDefined();
    expect(issue?.category).toBe('source_missing');
    expect(issue?.detail).toContain('Hex');
  });
});

describe('a page 1 value the sheet parser could not find', () => {
  it('lists the field as an `other` issue instead of showing its placeholder silently', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    const field = manifest.observed_fields.find((f) => f.field_path === 'sheet.printed_computed_and_live_state');
    if (!field) throw new Error('no page 1');
    const lines = field.value.split('\n');
    const at = lines.indexOf(SYNTHETIC_MARTIAL_EXPECTED.hitDice);
    expect(at).toBeGreaterThan(0);
    lines[at] = 'unreadable';
    field.value = lines.join('\n');
    const draft = draftOf(manifest);
    const issue = draft.build.issues.find((i) => i.kind === 'other' && i.path === 'sheet.hitDice');
    expect(issue).toBeDefined();
    expect(issue?.category).toBe('source_missing');
    expect(issue?.detail.toLowerCase()).toContain('hit dice');
    expect(draft.build.hitDice).toBe('');
  });
});

describe('ids and re-import', () => {
  it('gives the same line ids and issue ids on a second import of the same manifest', () => {
    const first = draftOf(SYNTHETIC_CASTER_MANIFEST).build;
    vi.setSystemTime(new Date('2026-10-17T12:00:00.000Z'));
    const second = draftOf(SYNTHETIC_CASTER_MANIFEST).build;
    expect(second.imported?.at).toBe('2026-10-17T12:00:00.000Z');
    expect({ ...second, imported: undefined }).toEqual({ ...first, imported: undefined });
  });

  it('does not change the manifest it is given', () => {
    const manifest = cloneManifest(SYNTHETIC_CASTER_MANIFEST);
    const before = JSON.stringify(manifest);
    importManifest(manifest);
    expect(JSON.stringify(manifest)).toBe(before);
  });

  it('reads a manifest given as JSON text the same as the parsed value', () => {
    const fromText = draftOf(JSON.stringify(SYNTHETIC_MARTIAL_MANIFEST));
    expect(fromText).toEqual(draftOf(SYNTHETIC_MARTIAL_MANIFEST));
  });
});

describe('the observedNotFound cross-check', () => {
  it('counts an observed field whose text is on no page', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.observed_fields.push({
      field_path: 'feature.made_up',
      kind: 'feature',
      source_handle: manifest.source_documents[0].source_handle,
      locator: 'page 3',
      value: '* A Feature The Pages Never Printed • PHB-2024 1',
    });
    expect(draftOf(manifest).report.observedNotFound).toBe(1);
  });

  it('does not count an empty value, and ignores a difference in spacing', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    const source_handle = manifest.source_documents[0].source_handle;
    manifest.observed_fields.push({ field_path: 'feature.blank', kind: 'feature', source_handle, locator: 'page 3', value: '   ' });
    manifest.observed_fields.push({ field_path: 'identity.spaced', kind: 'identity', source_handle, locator: 'page 1', value: 'Hadrek   Ambermoor' });
    expect(draftOf(manifest).report.observedNotFound).toBe(0);
  });
});

describe('a manifest with damaged pages', () => {
  const PAGE_FIELD = /^(?:sheet\.|inventory\.page_2|evidence\.page_\d+\.complete_text)/;
  const DAMAGE: [string, (lines: string[], at: number) => string[]][] = [
    ['a line deleted', (lines, at) => lines.filter((_, k) => k !== at)],
    ['a line repeated', (lines, at) => [...lines.slice(0, at + 1), lines[at], ...lines.slice(at + 1)]],
    ['two lines swapped', (lines, at) => {
      const copy = [...lines];
      if (at + 1 < copy.length) [copy[at], copy[at + 1]] = [copy[at + 1], copy[at]];
      return copy;
    }],
    ['a line blanked', (lines, at) => lines.map((line, k) => (k === at ? '' : line))],
    ['the page cut short', (lines, at) => lines.slice(0, at)],
  ];

  it('never throws, and what it does read still accounts for every line', () => {
    let drafts = 0;
    let errors = 0;
    for (const base of [SYNTHETIC_MARTIAL_MANIFEST, SYNTHETIC_CASTER_MANIFEST]) {
      for (const field of base.observed_fields.filter((f) => PAGE_FIELD.test(f.field_path))) {
        const lines = field.value.split('\n');
        for (let at = 0; at < lines.length; at++) {
          for (const [, damage] of DAMAGE) {
            const manifest = cloneManifest(base);
            const target = manifest.observed_fields.find((f) => f.field_path === field.field_path);
            if (!target) throw new Error('fixture changed');
            target.value = damage(lines, at).join('\n');
            const result = importManifest(manifest);
            if ('error' in result) {
              // Only the two honest answers: page 1 is gone or is not a sheet. A parser that crashed ("could not
              // read this manifest") is a bug the guard would otherwise hide.
              expect(result.error, `${field.field_path} ${at}`).not.toMatch(/could not read this manifest/i);
              expect(result.error, `${field.field_path} ${at}`).toMatch(/no page 1 text|not a D&D Beyond character sheet/);
              errors++;
              continue;
            }
            drafts++;
            const r = result.report;
            expect(r.placed + r.story + r.boilerplate + r.unplaced, `${field.field_path} ${at}`).toBe(r.lines);
            expect(readBuild(JSON.parse(JSON.stringify(result.build)))).toEqual(result.build);
            expect(readStoryProfile(result.story)).toEqual(result.story);
          }
        }
      }
    }
    expect(drafts).toBeGreaterThan(1000);
    expect(errors).toBeGreaterThan(0);
    // Every line of two sheets with every kind of damage: longer than the default limit.
  }, 30_000);

  it('answers a plain error, not an exception, when reading the manifest fails part way', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    const fields = manifest.observed_fields;
    let reads = 0;
    Object.defineProperty(manifest, 'observed_fields', {
      get() {
        reads++;
        if (reads > 1) throw new Error('disk fell off');
        return fields;
      },
    });
    const result = importManifest(manifest);
    expect('error' in result).toBe(true);
    if ('error' in result) expect(result.error).toMatch(/could not read this manifest/i);
  });
});

describe('the observedNotFound cross-check and derived values', () => {
  it('does not count an observed field whose value is a JSON summary the exporter built: it is not text of any page', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    const source_handle = manifest.source_documents[0].source_handle;
    manifest.observed_fields.push({
      field_path: 'abilities.printed_totals',
      kind: 'ability',
      source_handle,
      locator: 'page 1',
      value: '{"charisma": 8, "strength": 17}',
    });
    manifest.observed_fields.push({ field_path: 'list.summary', kind: 'other', source_handle, locator: 'page 1', value: '["a", "b"]' });
    expect(draftOf(manifest).report.observedNotFound).toBe(0);
  });

  it('still counts a text value that only looks a little like JSON', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.observed_fields.push({
      field_path: 'feature.braces',
      kind: 'feature',
      source_handle: manifest.source_documents[0].source_handle,
      locator: 'page 3',
      value: '{ Not Json, a feature the pages never printed',
    });
    expect(draftOf(manifest).report.observedNotFound).toBe(1);
  });
});

describe('a file that is not a manifest (review focus 1)', () => {
  function errorOf(value: unknown): string {
    const result = importManifest(value);
    if (!('error' in result)) throw new Error('expected an error');
    expect('build' in result).toBe(false);
    expect('story' in result).toBe(false);
    return result.error;
  }

  it('says so for text that is not JSON', () => {
    expect(errorOf('{ this is not json')).toMatch(/not a character manifest/i);
    expect(errorOf('{ this is not json')).toMatch(/JSON/);
  });

  it.each([null, undefined, 42, true, [], ['rw.private-character-acceptance/1']])('says so for %j', (value) => {
    expect(errorOf(value)).toMatch(/not a character manifest/i);
  });

  it('says so for a wrong format, naming the format it wants', () => {
    const manifest = { ...cloneManifest(SYNTHETIC_MARTIAL_MANIFEST), format: 'rw.something-else/2' };
    expect(errorOf(manifest)).toContain('rw.private-character-acceptance/1');
    expect(errorOf(JSON.stringify(manifest))).toContain('rw.private-character-acceptance/1');
  });

  it('says so for a manifest with no page texts', () => {
    expect(errorOf({ format: 'rw.private-character-acceptance/1', observed_fields: [] })).toMatch(/page 1/);
    expect(errorOf({ format: 'rw.private-character-acceptance/1' })).toMatch(/no page texts/);
    expect(errorOf({ format: 'rw.private-character-acceptance/1', observed_fields: [{ field_path: 'x', value: 'y' }] })).toMatch(/page 1/);
  });

  it('says so when page 1 is not a sheet the importer can read', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    const field = manifest.observed_fields.find((f) => f.field_path === 'sheet.printed_computed_and_live_state');
    if (!field) throw new Error('no page 1');
    field.value = 'This is a page of prose, not a character sheet.';
    expect(errorOf(manifest)).toMatch(/page 1/);
    expect(errorOf(manifest)).toMatch(/character sheet/i);
  });

  it('reads a manifest with no story page: the story draft is empty and nothing is flagged', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.observed_fields = manifest.observed_fields.filter((f) => f.field_path !== 'evidence.page_4.complete_text');
    const draft = draftOf(manifest);
    expect(draft.story).toEqual({ version: 1, background: '', origin: '', ideals: '', bonds: '', flaws: '', sharedWithDm: true, ties: [] });
    expect(draft.storyFlags).toEqual([]);
  });
});

describe('a manifest in the real export layout', () => {
  // All six real exports print every label first and the values after them, with no label beside any value, on
  // the sheet and on the story page. Invented here, from the shared pages (positionedPage.ts): a whole sheet
  // (pages 1 to 3) and a story page 4 in that layout, whose first value repeats the character's name.
  const NAME = SHEET_HEADER[0];
  const SHEET_ONLY = [SHEET_PAGE_1, SHEET_PAGE_2, SHEET_PAGE_3];
  const storyLines = positionedStoryPage(4, NAME).lines;
  const draft = draftOf(positionedManifest([...SHEET_ONLY, storyLines]));
  const sheetOnly = draftOf(positionedManifest(SHEET_ONLY));

  it('is read as the positioned layout on the sheet and on the story page', () => {
    const read = pageTexts(positionedManifest([...SHEET_ONLY, storyLines]));
    if ('error' in read) throw new Error(read.error);
    expect(parseSheetPages(read.pages).page1.layout).toBe('positioned');
    const storyPage = read.pages[3];
    expect(pageKind(storyPage)).toBe('story');
    expect(parseStory(storyPage, { characterName: NAME }).layout).toBe('positioned');
  });

  it('reads the name from page 1 and sorts the story page by it', () => {
    expect(draft.identity.characterName).toBe(NAME);
    // The values after the name and the size, in print order, are the notes: nothing else on the page is sortable.
    expect(draft.story.notes).toBe(positionedStoryValues(NAME).slice(2).join('\n'));
    expect(draft.story.appearance).toBe('SIZE Small');
    for (const field of ['personality', 'allies', 'backstory', 'details'] as const) expect(field in draft.story).toBe(false);
    expect([draft.story.ideals, draft.story.bonds, draft.story.flaws]).toEqual(['', '', '']);
    expect(draft.story.sharedWithDm).toBe(true);
  });

  it('flags once that the values could not be sorted', () => {
    expect(draft.storyFlags).toHaveLength(1);
    expect(draft.storyFlags[0].toLowerCase()).toContain('notes');
    expect(sheetOnly.storyFlags).toEqual([]);
  });

  it('claims the labels and the line that repeats the name as boilerplate, and the other values as story', () => {
    const values = positionedStoryValues(NAME);
    // Against the same sheet without the story page: the labels and the name line are boilerplate, the size and the
    // other values are story, and nothing on the page is left unplaced.
    expect(draft.report.pages).toBe(sheetOnly.report.pages + 1);
    expect(draft.report.lines).toBe(sheetOnly.report.lines + storyLines.length);
    expect(draft.report.boilerplate).toBe(sheetOnly.report.boilerplate + STORY_LABEL_ZONE.length + 1);
    expect(draft.report.story).toBe(sheetOnly.report.story + values.length - 1);
    expect(draft.report.placed).toBe(sheetOnly.report.placed);
    expect(draft.report.unplaced).toBe(sheetOnly.report.unplaced);
    expect(draft.story.notes).not.toContain(NAME);
  });

  it('lists no line of the story page as an unplaced issue', () => {
    expect(draft.build.issues.some((issue) => issue.kind === 'unplaced' && issue.path.startsWith('p4 '))).toBe(false);
    expect(draft.build.issues).toHaveLength(sheetOnly.build.issues.length);
  });

  it('accounts for every line of every page: placed + story + boilerplate + unplaced = all lines', () => {
    const r = draft.report;
    expect(r.placed + r.story + r.boilerplate + r.unplaced).toBe(r.lines);
    expect(r.lines).toBe(SHEET_PAGE_1.length + SHEET_PAGE_2.length + SHEET_PAGE_3.length + storyLines.length);
  });

  it('is a story profile and a build the page reads back unchanged', () => {
    expect(readStoryProfile(draft.story)).toEqual(draft.story);
    expect(readBuild(JSON.parse(JSON.stringify(draft.build)))).toEqual(draft.build);
  });
});

describe('a manifest with a page of overflow equipment (the final review)', () => {
  // Page 4 prints the labels D&D Beyond prints for overflow equipment and no coin block; one of its lines holds two
  // rows. Read through importManifest, so the block parser, the inventory parser and the issues are composed.
  const story = positionedStoryPage(5, SHEET_HEADER[0]).lines;
  const draft = draftOf(positionedManifest([SHEET_PAGE_1, SHEET_PAGE_2, SHEET_PAGE_3, SHEET_PAGE_EQUIPMENT, story]));

  it('adds every row of the page to the inventory, a line of two rows as two items', () => {
    expect(draft.build.inventory.slice(4).map((i) => [i.name, i.quantity, i.weight, i.source])).toEqual([
      ['Lantern, Hooded', 1, '2 lb.', 'p4 l11'],
      ['Ink (1 ounce bottle)', 1, '--', 'p4 l12'],
      ['Parchment (one sheet)', 10, '--', 'p4 l12'],
      ['Rope, Hempen (50 feet)', 1, '10 lb.', 'p4 l13'],
      ['Handaxe', 1, '2 lb.', 'p4 l14'],
      ['Handaxe', 1, '2 lb.', 'p4 l15'],
    ]);
    expect(new Set(draft.build.inventory.map((i) => i.id)).size).toBe(draft.build.inventory.length);
  });

  it('keeps the coins of page 2 and writes no item text into a feature', () => {
    expect(draft.build.currency).toEqual({ cp: 5, ep: 0, pp: 0, gp: 140, sp: 11 });
    expect(draft.build.features.find((f) => f.name === 'Keen Eye')?.text).toBe('You notice what others miss.');
    for (const feature of draft.build.features) expect(feature.text).not.toMatch(/ lb\.$|--$/m);
  });

  it('places every line of every page', () => {
    expect(draft.report.unplaced).toBe(0);
    expect(draft.build.issues.filter((issue) => issue.kind === 'unplaced')).toEqual([]);
    const r = draft.report;
    expect(r.placed + r.story + r.boilerplate + r.unplaced).toBe(r.lines);
  });

  it('says once that the export does not say which items are equipped, and nothing about the coins', () => {
    const equipped = draft.build.issues.filter((issue) => issue.path === 'inventory.equipped');
    expect(equipped).toHaveLength(1);
    expect(equipped[0]).toMatchObject({ kind: 'other', status: 'open' });
    expect(draft.build.issues.filter((issue) => issue.path === 'currency')).toEqual([]);
  });

  it('raises an other issue, and keeps the first coins, when a later page prints different ones', () => {
    const later = [
      'ADDITIONAL EQUIPMENT',
      'CP',
      'EP',
      'PP',
      'GP',
      'SP',
      'SPECIES',
      ...SHEET_HEADER,
      '0',
      '0',
      '0',
      '0',
      '0',
      'Lantern, Hooded 1 2 lb.',
    ];
    const clash = draftOf(positionedManifest([SHEET_PAGE_1, SHEET_PAGE_2, SHEET_PAGE_3, later]));
    expect(clash.build.currency).toEqual({ cp: 5, ep: 0, pp: 0, gp: 140, sp: 11 });
    expect(clash.build.issues.filter((issue) => issue.path === 'currency')).toHaveLength(1);
    expect(clash.build.inventory.map((i) => i.name)).toContain('Lantern, Hooded');
    expect(clash.report.unplaced).toBe(0);
  });
});

describe('a manifest with a spell page in the real export layout (the final review)', () => {
  // Wizard 3 / Warlock 1 with the page 4 spell page of positionedPage.ts: the casting header, a pact slot heading, a
  // cantrip from a feature, and the choice gaps a real manifest lists for the rows printed `O`, by page and line.
  const sheet = [asCaster(SHEET_PAGE_1), asCaster(SHEET_PAGE_2), asCaster(SHEET_PAGE_3), [...SHEET_SPELL_PAGE]];
  const rowLine = (start: string): number => SHEET_SPELL_PAGE.findIndex((line) => line.startsWith(start)) + 1;
  const gap = (field_path: string) => ({ field_path, category: 'choice_missing', private_detail: 'Choose.', source_handles: ['src-invented'], rule_ids: [] });
  const manifest = positionedManifest(sheet) as Record<string, unknown>;
  manifest.choice_gaps = ['O Fire Bolt', 'O Magic Missile', 'O Shield', 'O Hold Person'].map((row) => gap(`spells.p4.l${rowLine(row)}`));
  const draft = draftOf(manifest);
  const { build } = draft;

  it('reads both casting lines from the header, with the DC and attack the page prints', () => {
    expect(build.casting.map(({ className, ability }) => ({ className, ability }))).toEqual([
      { className: 'Wizard', ability: 'int' },
      { className: 'Warlock', ability: 'cha' },
    ]);
    expect(build.printed.casting).toEqual([
      { className: 'Wizard', saveDc: 13, attackBonus: 5 },
      { className: 'Warlock', saveDc: 12, attackBonus: 4 },
    ]);
  });

  it('reads the slots of each level, the pact slot flagged', () => {
    expect(build.slots.map(({ level, max, pact }) => ({ level, max, pact }))).toEqual([
      { level: 1, max: 4, pact: false },
      { level: 2, max: 2, pact: false },
      { level: 2, max: 1, pact: true },
    ]);
  });

  it('settles where the source begins from the feature names, so no split is a guess', () => {
    const light = build.spells.find((spell) => spell.name === 'Light');
    expect(light).toMatchObject({ from: 'Gnomish Cunning', state: 'always', level: 0 });
    expect(build.issues.filter((issue) => issue.id.startsWith('spellsplit'))).toEqual([]);
  });

  it('holds a cantrip a prepared class prints as listed as prepared, and the rest as listed', () => {
    expect(build.spells.map((spell) => [spell.name, spell.state])).toEqual([
      ['Fire Bolt', 'prepared'],
      ['Light', 'always'],
      ['Magic Missile', 'listed'],
      ['Shield', 'listed'],
      ['Hold Person', 'listed'],
    ]);
  });

  it('asks once per prepared class, and the choice gaps of its rows (the cantrip too) are absorbed into it', () => {
    const prepared = build.issues.filter((issue) => issue.kind === 'prepared');
    expect(prepared.map((issue) => issue.path)).toEqual(['spells.Wizard', 'spells.Warlock']);
    expect(prepared[0].detail).toContain('3 choice gaps');
    expect(prepared[1].detail).toContain('1 choice gap');
    expect(build.issues.filter((issue) => issue.kind === 'manifest-gap')).toEqual([]);
    expect(preparedCaster(build, prepared[0])?.className).toBe('Wizard');
    expect(preparedCaster(build, prepared[1])?.className).toBe('Warlock');
  });

  it('places every line of the spell page, labels and header included', () => {
    expect(draft.report.unplaced).toBe(0);
    const r = draft.report;
    expect(r.placed + r.story + r.boilerplate + r.unplaced).toBe(r.lines);
    expect(r.lines).toBe(asCaster(SHEET_PAGE_1).length + SHEET_PAGE_2.length + SHEET_PAGE_3.length + SHEET_SPELL_PAGE.length);
  });
});

describe('a manifest whose page texts carry the marks of another extractor (the final review)', () => {
  const story = positionedStoryPage(4, SHEET_HEADER[0]).lines;
  const clean = draftOf(positionedManifest([SHEET_PAGE_1, SHEET_PAGE_2, SHEET_PAGE_3, story]));

  it('reads the same sheet when page 1 starts with a byte order mark and every line ends in spaces', () => {
    const marked = [SHEET_PAGE_1, SHEET_PAGE_2, SHEET_PAGE_3, story].map((lines, k) => lines.map((line, i) => (k === 0 && i === 0 ? `\uFEFF${line}  ` : `${line}  `)));
    const draft = draftOf(positionedManifest(marked));
    // `clean` was read at load time, before the clock was fixed: leave the import's time stamp out.
    expect({ ...draft.build, imported: undefined }).toEqual({ ...clean.build, imported: undefined });
    expect(draft.story).toEqual(clean.story);
    expect(draft.report).toEqual(clean.report);
  });

  it('reads page 1 after blank lines: the sheet is the same, the blank lines are boilerplate and nothing is unplaced', () => {
    const draft = draftOf(positionedManifest([['', '', ...SHEET_PAGE_1], SHEET_PAGE_2, SHEET_PAGE_3, story]));
    expect(draft.identity).toEqual(clean.identity);
    expect(draft.build.classes.map((line) => line.name)).toEqual(clean.build.classes.map((line) => line.name));
    expect(draft.build.abilities).toEqual(clean.build.abilities);
    expect(draft.report.unplaced).toBe(0);
    expect(draft.report.boilerplate).toBe(clean.report.boilerplate + 2);
  });
});

describe('a limited-use feature printed on page 1 and again as a block (the final review)', () => {
  const block = (uses: string): string[] => ['ADDITIONAL FEATURES & TRAITS', '* Arcane Recovery • PHB-2024 41', 'You regain spell slots.', uses];
  const read = (uses: string) => draftOf(positionedManifest([SHEET_PAGE_1, SHEET_PAGE_2, SHEET_PAGE_3, block(uses)]));

  it('is one resource line when the two agree, carrying the other source in its note, with no issue', () => {
    const draft = read('| 1 / Long Rest');
    const lines = draft.build.resources.filter((r) => r.name === 'Arcane Recovery');
    expect(lines).toHaveLength(1);
    expect(lines[0].note).toMatch(/also printed at p1 l\d+/i);
    expect(draft.build.issues.filter((issue) => issue.path.startsWith('resources.'))).toEqual([]);
    // Both feature texts stay: only the tracked resource is one.
    expect(draft.build.features.filter((f) => f.name === 'Arcane Recovery')).toHaveLength(2);
    expect(draft.report.unplaced).toBe(0);
  });

  it('stays two lines and raises one other issue when they disagree', () => {
    const draft = read('| 3 / Short Rest');
    expect(draft.build.resources.filter((r) => r.name === 'Arcane Recovery')).toHaveLength(2);
    const issues = draft.build.issues.filter((issue) => issue.path === 'resources.Arcane Recovery');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: 'other', status: 'open' });
  });
});
