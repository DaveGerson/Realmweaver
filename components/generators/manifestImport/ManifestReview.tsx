import React from 'react';
import { decisionCount } from '../../../utils/build5e/decisions';
import type { ManifestDraft } from '../../../utils/build5e/import';
import { pcSummary } from '../../../utils/build5e/pcSummary';

/** The story fields the manifest fills, in the order the story page prints them, with the sheet's names for them. */
const STORY_FIELDS: ReadonlyArray<{ key: 'personality' | 'ideals' | 'bonds' | 'flaws' | 'appearance' | 'details' | 'allies' | 'backstory' | 'notes'; label: string }> = [
  { key: 'personality', label: 'Personality traits' },
  { key: 'ideals', label: 'Ideals' },
  { key: 'bonds', label: 'Bonds' },
  { key: 'flaws', label: 'Flaws' },
  { key: 'appearance', label: 'Appearance' },
  { key: 'details', label: 'Alignment and faith' },
  { key: 'allies', label: 'Allies & organizations' },
  { key: 'backstory', label: 'Backstory' },
  { key: 'notes', label: 'Additional notes' },
];

const SECTION = 'text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';

/** What a draft was read from: a D&D Beyond PDF, or (in tests only) a character manifest. */
export type DraftSource = 'manifest' | 'PDF';

interface ManifestReviewProps {
  draft: ManifestDraft;
  /** What it was read from, for the sentences that name it. */
  source: DraftSource;
  /** The id the headings hang from, so two reviews never share one. */
  idBase: string;
}

/** What the import found, for the owner to look over before anything is saved: no choices here, only facts. */
export const ManifestReview: React.FC<ManifestReviewProps> = ({ draft, source, idBase }) => {
  const { identity, build, story, storyFlags, report } = draft;
  const summary = pcSummary({ mechanicalBuild: build });
  const classLine = summary ? summary.classLine : build.classes.map((line) => `${line.name} ${line.level}`).join(' / ');
  // The number the sheet's Decisions tab will show: the open issues and the checks against the printed sheet.
  const decisions = decisionCount(build);
  const counts: Array<[string, number]> = [
    ['Pages read', report.pages],
    ['Lines read', report.lines],
    ['On the sheet', report.placed],
    ['In the story', report.story],
    ['Skipped as boilerplate', report.boilerplate],
    ['Could not place', report.unplaced],
    ['Linked to the SRD', report.srdLinked],
    ['Features', build.features.length],
    ['Spells', build.spells.length],
    ['Items', build.inventory.length],
    ['Decisions to make', decisions],
    ...(report.observedNotFound > 0 ? ([['Cross-check misses', report.observedNotFound]] as Array<[string, number]>) : []),
  ];
  const storyFields = STORY_FIELDS.filter(({ key }) => (story[key] ?? '').trim() !== '');
  const titleId = `${idBase}-name`;

  return (
    <div className="space-y-4">
      <div>
        <h3 id={titleId} className="font-serif text-lg font-semibold text-slate-50">
          {identity.characterName || 'Unnamed character'}
        </h3>
        <p className="mt-0.5 text-sm text-slate-300">
          {[classLine, summary?.species, summary?.background].filter(Boolean).join(' · ') || 'No class found'}
        </p>
        {identity.playerName && <p className="text-xs text-slate-400">Player: {identity.playerName}</p>}
      </div>

      <div>
        <h4 className={SECTION}>What the import found</h4>
        <ul aria-label="What the import found" className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
          {counts.map(([label, value]) => (
            <li key={label} className="flex items-baseline justify-between gap-2 border-b border-white/[0.06] pb-1 text-sm">
              <span className="text-slate-400">{label}</span>
              <span className="font-mono tabular-nums text-slate-100">{value}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          Every line of the {source} goes to the sheet, the story or the boilerplate, or is listed as one the importer could not place.
          Those, and the choices it could not make, wait for you on the sheet’s Decisions tab.
        </p>
      </div>

      <div>
        <h4 className={SECTION}>The story draft</h4>
        {storyFields.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">The {source} has no story page text.</p>
        ) : (
          <div className="mt-2 space-y-3">
            {storyFields.map(({ key, label }) => (
              <section key={key} aria-labelledby={`${idBase}-story-${key}`}>
                <h5 id={`${idBase}-story-${key}`} className="text-xs font-semibold text-amber-300/90">
                  {label}
                </h5>
                <p className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950/50 px-3 py-2 text-[13px] leading-relaxed text-slate-200">
                  {story[key]}
                </p>
              </section>
            ))}
          </div>
        )}
        {storyFlags.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2">
            <h5 className="text-xs font-semibold text-amber-200">Notes on the story draft</h5>
            <ul aria-label="Notes on the story draft" className="mt-1 list-disc space-y-1 pl-5 text-[13px] leading-snug text-amber-100/90">
              {storyFlags.map((flag, index) => (
                <li key={index}>{flag}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
