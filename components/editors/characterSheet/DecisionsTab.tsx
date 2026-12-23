/**
 * The sheet's Decisions tab: the three lists the spec promises on every sheet. Nothing is silent.
 *
 * 1. Needs your decision: the build's open issues (the manifest's own gaps, each source line the
 *    importer could not place, one "choose prepared spells" per prepared caster), grouped by the
 *    engine's six gap categories, each as stored.
 * 2. Checks against the printed sheet: every total the PDF printed that the fixed formula does not
 *    give (`utils/build5e/checks`), with both numbers.
 * 3. Outside the SRD: every line with no SRD link, grouped by book.
 *
 * A check can be dismissed here and shown again (plan S9a), and the printed number in its row can be
 * corrected, or set aside where the PDF misprinted (review batch B2: `setPrinted`). An issue can be settled and reopened,
 * alone or a whole group at a time ("Settle all", every kind but a prepared-spell choice); an
 * unplaced line can be accepted, alone or a whole group at a time, which adds it as a feature; a
 * prepared caster's issue is settled with a spell picker (plan S9c). The rules are in
 * `utils/build5e/issueActions`; every action is an edit of the sheet's draft.
 */
import React, { useId, useMemo, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import type { BuildIssue, MechanicalBuild } from '../../../types/MechanicalBuild';
import { dismissCheck, dismissedLiveChecks, liveChecks, restoreCheck, type LiveCheck } from '../../../utils/build5e/checks';
import { issueGroups, settledIssues } from '../../../utils/build5e/decisions';
import { PRINTED_MAX, PRINTED_MIN, setPrinted } from '../../../utils/build5e/editSheet';
import {
  acceptGroup,
  acceptIssue,
  acceptableIssues,
  canAccept,
  preparedCaster,
  preparedCounts,
  reopenIssue,
  settleGroup,
  settleIssue,
  settleableIssues,
} from '../../../utils/build5e/issueActions';
import { lineCount, outsideSrd } from '../../../utils/build5e/outsideSrd';
import { Button } from '../../common/Button';
import { PreparedSpellPicker } from './PreparedSpellPicker';
import { NumberField } from './sheetFields';
import { ActionsCell, Cell, LineRow, LineTable, NameCell } from './lineTable';
import { Chip, EmptyNote, PHONE_TARGET, Panel, signed } from './sheetParts';
import type { EditBuild } from './useBuildDraft';

/** The columns of the checks table: each header and the label of the cell under it. */
const CHECK_COLUMNS = { total: 'Total', printed: 'Printed', formula: 'Formula gives' } as const;

const KIND_LABEL: Record<BuildIssue['kind'], string> = {
  'manifest-gap': 'From the manifest',
  unplaced: 'Could not place',
  prepared: 'Choose prepared spells',
  other: 'Other',
};

/** A passive score or a spell save DC is printed without a sign; every other check is a modifier or bonus. */
const isPlainCheck = (check: string): boolean => check.startsWith('passive:') || check.endsWith(':saveDc');

/** Proficiency bonus, ability modifiers and passives are checked against the PDF, but the game always plays from their formulas. */
const isCheckOnly = (check: string): boolean =>
  check === 'proficiencyBonus' || check.startsWith('abilityMod:') || check.startsWith('passive:');

/** The start of an issue's text, to tell its buttons apart for a screen reader. */
function preview(text: string): string {
  const first = text.split('\n').find((line) => line.trim() !== '')?.trim() ?? '';
  return first.length > 40 ? `${first.slice(0, 40)}\u2026` : first;
}

/** What Accept does to an unplaced line, when the issue did not say. */
const UNPLACED_PROPOSAL = 'Add as a feature.';

const IssueRow: React.FC<{ issue: BuildIssue; build: MechanicalBuild; onEdit: EditBuild }> = ({ issue, build, onEdit }) => {
  const [choosing, setChoosing] = useState(false);
  const pickerId = useId();
  const where = [issue.path, issue.source].filter((place, i, all): place is string => !!place && all.indexOf(place) === i);
  // An unplaced line's proposal is what Accept does, and a prepared caster's is what the picker is for.
  // Another kind's proposal is only the importer's suggestion: nothing applies it.
  const accepts = issue.kind === 'unplaced';
  const proposal = issue.proposal || (accepts ? UNPLACED_PROPOSAL : undefined);
  const suggestion = proposal !== undefined && !accepts && issue.kind !== 'prepared';
  const open = issue.status === 'open';
  const caster = open && issue.kind === 'prepared' ? preparedCaster(build, issue) : undefined;
  const about = preview(issue.detail);
  return (
    <li className="rounded-lg border border-white/[0.07] bg-slate-950/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={issue.kind === 'prepared' ? 'srd' : 'quiet'}>{KIND_LABEL[issue.kind]}</Chip>
        {where.map((place) => (
          <span key={place} className="font-mono text-[11px] text-slate-500">{place}</span>
        ))}
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">{issue.detail}</p>
      {proposal && !suggestion ? <p className="mt-1 text-sm text-slate-400">Proposed: {proposal}</p> : null}
      {proposal && suggestion ? (
        <p className="mt-1 text-sm text-slate-400">
          Suggested: {proposal}
          {open ? <span className="italic">{' '}Settling it only marks it as read; it does not change the sheet.</span> : null}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!open ? (
          <Button variant="ghost" size="sm" className={PHONE_TARGET} aria-label={`Reopen ${about}`} onClick={() => onEdit((b) => reopenIssue(b, issue.id))}>
            Reopen
          </Button>
        ) : caster ? (
          <Button
            variant="secondary"
            size="sm"
            className={PHONE_TARGET}
            aria-expanded={choosing}
            aria-controls={choosing ? pickerId : undefined}
            onClick={() => setChoosing((was) => !was)}
          >
            {`Choose ${caster.className} spells (${preparedCounts(build, caster.className).prepared} prepared)`}
          </Button>
        ) : (
          <>
            {canAccept(issue) ? (
              <Button variant="secondary" size="sm" className={PHONE_TARGET} aria-label={`Accept ${about}`} onClick={() => onEdit((b) => acceptIssue(b, issue.id))}>
                Accept
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" className={PHONE_TARGET} aria-label={`Settle ${about}`} onClick={() => onEdit((b) => settleIssue(b, issue.id))}>
              Settle
            </Button>
          </>
        )}
      </div>
      {open && issue.kind === 'prepared' && !caster ? (
        <p className="mt-2 text-sm italic text-slate-400">
          It is not clear which class this is about, so there is no picker. Settle it once its spells are as you want them.
        </p>
      ) : null}
      {caster && choosing ? (
        <div id={pickerId}>
          <PreparedSpellPicker build={build} issue={issue} caster={caster.className} onEdit={onEdit} />
        </div>
      ) : null}
    </li>
  );
};

export interface DecisionsTabProps {
  build: MechanicalBuild;
  onEdit: EditBuild;
}

export const DecisionsTab: React.FC<DecisionsTabProps> = ({ build, onEdit }) => {
  const headingPrefix = useId();
  const groups = useMemo(() => issueGroups(build), [build]);
  const settled = useMemo(() => settledIssues(build), [build]);
  const checks = useMemo(() => liveChecks(build), [build]);
  const dismissed = useMemo(() => dismissedLiveChecks(build), [build]);
  const outside = useMemo(() => outsideSrd(build), [build]);
  const total = useMemo(() => lineCount(build), [build]);
  const { confirm } = useConfirmDialog();

  // "Use the formula" deletes the printed number and its row goes with it, so the number can't be typed back; only a
  // re-import restores it. Ask first, as removing a line does ("Dismiss" next to it is reversible and asks nothing).
  const askUseFormula = async (check: LiveCheck) => {
    const yes = await confirm(
      `Use the formula for ${check.label}`,
      `Remove the printed ${check.label} (${isPlainCheck(check.check) ? check.printed : signed(check.printed)}) from this sheet? ` +
        'The formula plays instead. The printed number is not kept; only importing the sheet again brings it back, and that replaces the whole sheet.',
      { variant: 'danger', confirmLabel: 'Use the formula' },
    );
    if (yes) onEdit((b) => setPrinted(b, check.check, undefined));
  };
  const outsideCount = outside.reduce((sum, group) => sum + group.lines.length, 0);

  return (
    <div className="space-y-6">
      <Panel
        title="Needs your decision"
        description="What the importer could not settle by itself. Each is shown as it was found."
      >
        {groups.length === 0 ? (
          <EmptyNote>Nothing needs your decision.</EmptyNote>
        ) : (
          <div className="space-y-5">
            {groups.map((group) => {
              const headingId = `${headingPrefix}-${group.category}`;
              const acceptable = acceptableIssues(build, group.category).length;
              const settleable = settleableIssues(build, group.category).length;
              return (
                <div key={group.category} role="group" aria-labelledby={headingId}>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h4 id={headingId} className="font-serif text-base font-semibold text-slate-200">{group.label}</h4>
                    <span className="font-mono text-xs text-slate-500" aria-hidden="true">{group.issues.length}</span>
                    {acceptable > 0 || settleable > 0 ? (
                      <div className="ml-auto flex flex-wrap items-center gap-2">
                        {acceptable > 0 ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            className={PHONE_TARGET}
                            aria-label={`Accept all ${acceptable} in ${group.label}`}
                            onClick={() => onEdit((b) => acceptGroup(b, group.category))}
                          >
                            {`Accept all (${acceptable})`}
                          </Button>
                        ) : null}
                        {settleable > 0 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className={PHONE_TARGET}
                            aria-label={`Settle all ${settleable} in ${group.label}`}
                            onClick={() => onEdit((b) => settleGroup(b, group.category))}
                          >
                            {`Settle all (${settleable})`}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <ul className="space-y-2">
                    {group.issues.map((issue) => <IssueRow key={issue.id} issue={issue} build={build} onEdit={onEdit} />)}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
        {settled.length > 0 ? (
          <details className="mt-5 border-t border-white/[0.07] pt-3">
            <summary className="cursor-pointer text-sm text-slate-400 hover:text-slate-200">{settled.length} settled</summary>
            <ul className="mt-3 space-y-2">
              {settled.map((issue) => <IssueRow key={issue.id} issue={issue} build={build} onEdit={onEdit} />)}
            </ul>
          </details>
        ) : null}
      </Panel>

      <Panel
        title="Checks against the printed sheet"
        description="The formulas use ability scores, proficiency and level only. A bonus from an item, a feat or a feature shows up here as a difference. Dismiss one you have checked: it comes back if either number changes. If the printed number was misread, correct it; if the PDF misprinted it, use the formula."
      >
        {checks.length === 0 ? (
          <EmptyNote>Every printed total matches its formula.</EmptyNote>
        ) : (
          <LineTable columns={CHECK_COLUMNS} actions="Action" minWidth="md:min-w-[32rem]">
            {checks.map((check) => {
              const show = isPlainCheck(check.check) ? String : signed;
              return (
                <LineRow key={check.check}>
                  <NameCell><span className="max-md:font-semibold max-md:text-slate-100">{check.label}</span></NameCell>
                  <Cell label={CHECK_COLUMNS.printed}>
                    <NumberField
                      aria-label={`Printed ${check.label}`}
                      value={check.printed}
                      min={PRINTED_MIN}
                      max={PRINTED_MAX}
                      commitOn="leave"
                      format={show}
                      className="w-20 text-amber-300 max-md:min-h-10"
                      onCommit={(value) => onEdit((b) => setPrinted(b, check.check, value))}
                    />
                  </Cell>
                  <Cell label={CHECK_COLUMNS.formula} mono><span className="max-md:inline-block max-md:leading-10">{show(check.computed)}</span></Cell>
                  <ActionsCell>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {isCheckOnly(check.check) ? (
                        <span className="px-2 text-xs text-slate-400">shown for checking: the game uses the formula</span>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className={PHONE_TARGET}
                          aria-label={`The PDF misprinted ${check.label}: use the formula`}
                          title="The PDF misprinted this: use the formula. The printed number is removed and the formula plays."
                          onClick={() => askUseFormula(check)}
                        >
                          Use the formula
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className={PHONE_TARGET}
                        aria-label={`Dismiss ${check.label}`}
                        onClick={() => onEdit((b) => dismissCheck(b, check.check))}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </ActionsCell>
                </LineRow>
              );
            })}
          </LineTable>
        )}
        {dismissed.length > 0 ? (
          <details className="mt-5 border-t border-white/[0.07] pt-3">
            <summary className="cursor-pointer text-sm text-slate-400 hover:text-slate-200">{dismissed.length} dismissed</summary>
            <ul className="mt-3 space-y-2">
              {dismissed.map((check) => {
                const show = isPlainCheck(check.check) ? String : signed;
                return (
                  <li key={check.check} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-slate-950/40 p-3 text-sm">
                    <span className="text-slate-200">
                      {check.label}{' '}
                      <span className="font-mono text-xs text-slate-400">
                        printed {show(check.printed)}, formula {show(check.computed)}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className={PHONE_TARGET}
                      aria-label={`Show ${check.label} again`}
                      onClick={() => onEdit((b) => restoreCheck(b, check.check))}
                    >
                      Show again
                    </Button>
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
      </Panel>

      <Panel
        title="Outside the SRD"
        description="An SRD link does not yet mean the rules engine can run a line. In the next step, whatever the engine can't run becomes an AI ruling."
      >
        {total === 0 ? (
          <EmptyNote>The build has no lines to link.</EmptyNote>
        ) : outside.length === 0 ? (
          <EmptyNote>Every line has an SRD link.</EmptyNote>
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-300">{outsideCount} of {total} lines have no SRD link.</p>
            <div className="space-y-2">
              {outside.map((group) => (
                <details key={group.book} className="rounded-lg border border-white/[0.07] bg-slate-950/40 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium text-slate-200">
                    {group.book} ({group.lines.length})
                  </summary>
                  <ul className="mt-2 space-y-1.5">
                    {group.lines.map((line) => (
                      <li key={line.id} className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                        <span className="font-serif font-semibold text-slate-100">{line.name}</span>
                        <Chip>{line.kind}</Chip>
                        {line.source ? <span className="font-mono text-[10px] text-slate-500">{line.source}</span> : null}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
};
