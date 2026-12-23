/**
 * tests/build5e/import/importPages.test.ts — `importPages`: a D&D Beyond PDF's page texts (as the host's
 * `POST /api/world/characters/pdf-pages` answers them) into the same draft `importManifest` makes.
 *
 * The synthetic manifests are invented. Their page texts, read as a PDF's, give the manifest's draft apart
 * from what only a manifest holds (`manifestOnly`): the provenance stamp, the manifest's gaps and the
 * observed-field cross-check.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importManifest, importPages, type ManifestDraft } from '../../../utils/build5e/import';
import { pageTexts } from '../../../utils/build5e/import/pages';
import { readBuild } from '../../../utils/build5e/readBuild';
import { SYNTHETIC_CASTER_MANIFEST, SYNTHETIC_MARTIAL_MANIFEST, type SyntheticManifest } from '../../fixtures/build5e/syntheticManifests';
import { manifestOnly } from '../manifestOnly';

const NOW = '2026-10-17T09:30:00.000Z';
const SHA = 'b'.repeat(64);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => {
  vi.useRealTimers();
});

function draft(result: ManifestDraft | { error: string }): ManifestDraft {
  if ('error' in result) throw new Error(result.error);
  return result;
}

/** A manifest's page texts in page order, as a PDF of it would print them (no page missing). */
function textsOf(manifest: SyntheticManifest): string[] {
  const read = pageTexts(manifest);
  if ('error' in read) throw new Error(read.error);
  expect(read.pages.map((page) => page.page)).toEqual(read.pages.map((_, index) => index + 1));
  return read.pages.map((page) => page.text);
}

describe.each([
  ['martial', SYNTHETIC_MARTIAL_MANIFEST],
  ['caster', SYNTHETIC_CASTER_MANIFEST],
])('importPages on the %s manifest’s page texts', (_name, manifest) => {
  it('gives importManifest’s draft, apart from what only a manifest holds', () => {
    const fromPdf = draft(importPages(textsOf(manifest), { fileName: 'invented-sheet.pdf', sha256: SHA }));
    const fromManifest = draft(importManifest(manifest));
    expect(manifestOnly(fromPdf)).toEqual(manifestOnly(fromManifest));
    // The comparison is not empty-handed: the manifest has gaps the PDF can't have.
    expect(fromManifest.build.issues.filter((issue) => issue.kind === 'manifest-gap').length).toBeGreaterThan(0);
    expect(fromPdf.build.issues.length).toBeLessThan(fromManifest.build.issues.length);
    // A manifest without gaps gives the very same draft, provenance aside.
    const noGaps = draft(importManifest({ ...manifest, source_gaps: [], choice_gaps: [] }));
    expect({ ...fromPdf, build: { ...fromPdf.build, imported: undefined } }).toEqual({
      ...noGaps,
      build: { ...noGaps.build, imported: undefined },
      report: { ...noGaps.report, observedNotFound: 0 },
    });
  });

  it('stamps the PDF’s base name and SHA-256 with no manifest id, and the stamp reads back', () => {
    const fromPdf = draft(importPages(textsOf(manifest), { fileName: '/home/someone/sheets/invented-sheet.pdf', sha256: SHA }));
    expect(fromPdf.build.imported).toEqual({ manifestId: '', fileName: 'invented-sheet.pdf', sha256: SHA, at: NOW });
    expect(fromPdf.report.observedNotFound).toBe(0);
    expect(fromPdf.build.issues.some((issue) => issue.kind === 'manifest-gap')).toBe(false);
    expect(readBuild(fromPdf.build)?.imported).toEqual(fromPdf.build.imported);
  });
});

describe('importPages refuses what is not a D&D Beyond sheet', () => {
  it('answers a plain error for no pages, a blank first page or a layout it does not know', () => {
    const source = { fileName: 'notes.pdf', sha256: SHA };
    expect(importPages([], source)).toEqual({ error: expect.stringContaining('no text on its first page') });
    expect(importPages(['  '], source)).toEqual({ error: expect.stringContaining('no text on its first page') });
    expect(importPages(['Shopping list\nEggs\nFlour', 'More'], source)).toEqual({
      error: 'This PDF is not a D&D Beyond character sheet the importer can read.',
    });
  });
});
