/**
 * tests/build5e/manifestOnly.ts — a draft without what only a manifest gives it, so a draft read from a
 * PDF's page texts (`importPages`) and one read from the manifest of that PDF (`importManifest`) can be
 * compared whole: the `imported` stamp (provenance), the `manifest-gap` issues (the manifest's own
 * `source_gaps` and `choice_gaps`), the sentence a `prepared` issue adds when it absorbs a class's choice
 * gaps, and the `observedNotFound` cross-check. Everything else must match.
 */
import type { ManifestDraft } from '../../utils/build5e/import';

const ABSORBED = / The manifest lists \d+ choice gaps? for these spells; this issue replaces them\.$/;

export function manifestOnly(draft: ManifestDraft): ManifestDraft {
  const { imported: _imported, ...build } = draft.build;
  return {
    ...draft,
    build: {
      ...build,
      issues: build.issues
        .filter((issue) => issue.kind !== 'manifest-gap')
        .map((issue) => (issue.kind === 'prepared' ? { ...issue, detail: issue.detail.replace(ABSORBED, '') } : issue)),
    },
    report: { ...draft.report, observedNotFound: 0 },
  };
}
