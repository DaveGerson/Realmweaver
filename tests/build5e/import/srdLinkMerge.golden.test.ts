/**
 * tests/build5e/import/srdLinkMerge.golden.test.ts — the synthetic imports give the same bytes
 * before and after the importer and the sheet's list edits came to share one SRD-link rule
 * (review batch B2, minor "two copies of the SRD-link rule").
 *
 * The two digests per character were taken from the importer at the head before the merge
 * (`utils/build5e/srdLink.ts` and the importer's own category tables still apart): the SHA-256 of
 * `JSON.stringify` of the whole draft and of its build, the clock held at one instant because the
 * build stamps the time of the import. They are of invented data only (tests/fixtures/build5e).
 * If a digest changes, an importer rule changed, so this file says so; it is not a snapshot to
 * refresh when a parser is improved on purpose (change the digest in the same commit, and say
 * why).
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importManifest, type ManifestDraft } from '../../../utils/build5e/import';
import {
  SYNTHETIC_CASTER_MANIFEST,
  SYNTHETIC_MARTIAL_MANIFEST,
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

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

function draftOf(manifest: SyntheticManifest): ManifestDraft {
  const result = importManifest(manifest);
  if ('error' in result) throw new Error(result.error);
  return result;
}

/** SHA-256 of the whole draft's JSON and of its build's JSON, from the importer before the merge. */
const GOLDEN: Record<string, { draft: string; build: string; srdLinked: number }> = {
  martial: { draft: '37c9966a98315a72ba4af504e780fffedbe76a4a0df3912dd6528beaa9ebd69e', build: '2da445f05d5730e028a2a656f515d37cc9e03c3e4df6e75f88edd6e966816cc1', srdLinked: 39 },
  caster: { draft: '3824820bdcfc6206190f88cdda97514f6815b7ff7da86fa6f182f879c75f1f1d', build: '9153ccf28159a5163263378a60389d8b68a442354248af288004dda57851d99d', srdLinked: 72 },
};

describe.each([
  ['martial', SYNTHETIC_MARTIAL_MANIFEST],
  ['caster', SYNTHETIC_CASTER_MANIFEST],
] as const)('the synthetic %s import', (name, manifest) => {
  it('gives the build the importer gave before the SRD-link rule was shared, byte for byte', () => {
    const draft = draftOf(manifest);
    expect(sha256(JSON.stringify(draft.build))).toBe(GOLDEN[name].build);
    expect(sha256(JSON.stringify(draft))).toBe(GOLDEN[name].draft);
    expect(draft.report.srdLinked).toBe(GOLDEN[name].srdLinked);
  });

  it('gives the same bytes when imported twice', () => {
    expect(JSON.stringify(draftOf(manifest))).toBe(JSON.stringify(draftOf(manifest)));
  });
});
