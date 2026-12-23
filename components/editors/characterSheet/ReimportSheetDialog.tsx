/**
 * Non-destructive Level-Up & D&D Beyond 5.5e Sheet Re-Import modal (`rw.pc-build-5e/1`).
 *
 * Parses an updated D&D Beyond PDF (or exported manifest JSON) locally without AI calls, computes
 * `planBuildReimport(pc, draft, { overwriteEmptyStory })`, shows a crisp Level-Up & Diff Preview
 * (level transition, Max HP delta, ability/proficiency changes, newly gained features & spells,
 * updated resources/slots, and preserved custom Quartermaster items & switches), and commits
 * atomically via `campaignService.inDocument(docId, ...)`.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../../common/Button';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from '../../common/DialogFrame';
import { DialogShell } from '../../common/DialogShell';
import { Icons } from '../../common/Icons';
import {
  readPdfAs55e,
  type PdfOutcome,
  type ReadPdfPages,
} from '../../generators/manifestImport/readPdfFile';
import { campaignService } from '@/services/campaignService';
import { readPdfPages as readPdfPagesLocally } from '@/services/sheetReader';
import { characterName } from '@/utils/characterNames';
import type { MechanicalBuild, PlayerCharacter } from '../../../types/index';
import { importManifest, type ManifestDraft } from '../../../utils/build5e/import';
import { ddbLinkConflict, RECORD_MAX_BYTES, recordBytes } from '../../../utils/build5e/importPlan';
import { planBuildReimport, type BuildReimportDiff, type SlotUpdateSummary } from '../../../utils/build5e/mergeReimport';
import { readBuild } from '../../../utils/build5e/readBuild';
import { createStoryProfile, readStoryProfile } from '../../../utils/storyProfile';
import { DdbRefreshPanel } from './DdbRefreshPanel';
import { signed } from './sheetParts';

export interface ReimportSheetStore {
  getState(): { activeCampaignId: string | null };
  inDocument?<R>(docId: string, write: () => R): R;
  updatePlayerCharacter?(id: string, updatedData: Partial<PlayerCharacter>): void;
}

export interface ReimportSheetDialogProps {
  isOpen: boolean;
  compareOnly?: boolean;
  pc: PlayerCharacter;
  documentId?: string;
  onClose: () => void;
  onUpdate?: (id: string, updatedData: Partial<PlayerCharacter>) => void;
  onApplied?: (mergedBuild: MechanicalBuild, patch: Partial<PlayerCharacter>) => void;
  readPdfPages?: ReadPdfPages;
  importPdf?: (file: File, signal?: AbortSignal) => Promise<PdfOutcome>;
  store?: ReimportSheetStore;
}

function pdfFailureMessage(outcome: Exclude<PdfOutcome, { kind: 'draft' }>): string {
  switch (outcome.kind) {
    case 'not-ddb':
      return 'That file could not be read as a D&D Beyond 5.5e character sheet PDF.';
    case 'server-away':
      return 'Realmweaver’s local server isn’t answering, so the PDF could not be read.';
    case 'unread':
    case 'no-pdftotext':
    case 'server-error':
      return outcome.message;
  }
}

function ordinalLevel(level: number): string {
  if (level === 1) return '1st';
  if (level === 2) return '2nd';
  if (level === 3) return '3rd';
  return `${level}th`;
}

function formatSlotSummary(slot: SlotUpdateSummary): string {
  const label = slot.pact ? `Pact slots (${ordinalLevel(slot.level)})` : `${ordinalLevel(slot.level)}-level slots`;
  return slot.oldMax === null ? `${label}: ${slot.newMax} (new)` : `${label}: ${slot.oldMax} → ${slot.newMax}`;
}

function formatRecharge(recharge: 'short' | 'long' | 'other'): string {
  if (recharge === 'short') return 'short rest';
  if (recharge === 'long') return 'long rest';
  return 'manual';
}

function SheetFilePicker({ selectedFileName, reading, hasDraft, handleFileSelected }: {
  selectedFileName: string;
  reading: boolean;
  hasDraft: boolean;
  handleFileSelected: (file: File) => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="rounded-xl border border-white/10 bg-slate-950/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-slate-100">
            {selectedFileName ? (
              <>
                Selected sheet:{' '}
                <span className="font-mono text-amber-300">{selectedFileName}</span>
              </>
            ) : (
              'Select an updated D&D Beyond 5.5e character sheet PDF'
            )}
          </p>
          <p className="text-xs text-slate-400">
            Parsed locally on your machine — zero AI calls, and nothing changes until you apply.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf,application/json,.json"
            aria-label="Upload updated character sheet PDF"
            disabled={reading}
            className="sr-only"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void handleFileSelected(file);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={reading}
            onClick={() => fileInputRef.current?.click()}
          >
            {reading ? (
              <>
                <Icons.Loader className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Reading PDF…
              </>
            ) : (
              <>
                <Icons.FileUp className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {hasDraft ? 'Choose Another PDF' : 'Choose D&D Beyond PDF'}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

function preservedDetails(diff: BuildReimportDiff | null) {
  if (!diff) return { preservedLines: [], preservedSwitches: [] };
  return {
    preservedLines: [
      ...diff.preservedCustomItems,
      ...diff.preservedCustomFeatures,
      ...diff.preservedCustomSpells,
      ...diff.preservedCustomAttacks,
      ...diff.preservedCustomResources,
    ],
    preservedSwitches: [
      ...diff.preservedPreparedSpells.map((s) => `${s} (prepared)`),
      ...diff.preservedEquippedItems.map((item) => `${item} (equipped)`),
    ],
  };
}

function useReimportPreview(pc: PlayerCharacter, draft: ManifestDraft | null, overwriteEmptyStory: boolean) {
  const current = useMemo(() => readBuild(pc.mechanicalBuild), [pc.mechanicalBuild]);
  const conflict = draft && ddbLinkConflict(current, draft.build);
  const plan = useMemo(
    () => (draft && !conflict ? planBuildReimport(pc, draft, { overwriteEmptyStory }) : null),
    [pc, draft, overwriteEmptyStory, conflict],
  );
  const currentStory = useMemo(() => pc.storyProfile == null
    ? createStoryProfile(pc.characterSocial)
    : readStoryProfile(pc.storyProfile), [pc.characterSocial, pc.storyProfile]);
  const overRecordLimit = useMemo(() => {
    if (!plan) return false;
    return recordBytes({ ...pc, ...plan.mergedPcPatch }) > RECORD_MAX_BYTES;
  }, [pc, plan]);
  return { current, currentStory, plan, conflict, overRecordLimit };
}

function levelText(previous: number, next: number) {
  return previous > 0 && previous !== next ? previous + ' -> ' + next : String(next);
}

function LevelSummary({ diff }: { diff: BuildReimportDiff }) {
  return <>
    {/* Headline level & vitals banner */}
    <div className="rounded-xl border border-amber-300/25 bg-amber-400/[0.06] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300/90">
            Level-Up &amp; Diff Preview
          </p>
          <h3
            data-testid="reimport-level-summary"
            className="mt-0.5 font-serif text-xl font-semibold text-slate-50"
          >
            Level {levelText(diff.oldLevel, diff.newLevel)}
          </h3>
        </div>
        {diff.newClassLine ? (
          <p className="font-mono text-xs tabular-nums text-slate-300">
            {diff.oldClassLine && diff.oldClassLine !== diff.newClassLine
              ? `${diff.oldClassLine} -> ${diff.newClassLine}`
              : diff.newClassLine}
          </p>
        ) : null}
      </div>

      {/* Vitals delta pills */}
      <div className="mt-3 flex flex-wrap gap-2">
        <span
          data-testid="reimport-hp-delta"
          className="rounded-md border border-amber-300/30 bg-slate-950/60 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-amber-200"
        >
          {`${signed(diff.maxHpDelta)} Max HP`}
          {diff.oldMaxHp > 0 ? ` (${diff.oldMaxHp} -> ${diff.newMaxHp})` : ` (${diff.newMaxHp})`}
        </span>
        <span className="rounded-md border border-white/10 bg-slate-950/60 px-2.5 py-1 font-mono text-xs tabular-nums text-slate-200">
          {diff.oldAc > 0 && diff.oldAc !== diff.newAc
            ? `AC ${diff.oldAc} -> ${diff.newAc}`
            : `AC ${diff.newAc}`}
        </span>
        <span className="rounded-md border border-white/10 bg-slate-950/60 px-2.5 py-1 font-mono text-xs tabular-nums text-slate-200">
          {diff.oldProficiencyBonus > 0 && diff.oldProficiencyBonus !== diff.newProficiencyBonus
            ? `Prof ${signed(diff.oldProficiencyBonus)} -> ${signed(diff.newProficiencyBonus)}`
            : `Prof ${signed(diff.newProficiencyBonus)}`}
        </span>
        {diff.abilityChanges.map((change) => (
          <span
            key={change.ability}
            className="rounded-md border border-amber-300/25 bg-slate-950/60 px-2.5 py-1 font-mono text-xs tabular-nums text-amber-200"
          >
            {`${change.ability.toUpperCase()} ${change.from} -> ${change.to} (${signed(change.delta)})`}
          </span>
        ))}
      </div>
    </div>
  </>;
}

export const ReimportSheetDialog: React.FC<ReimportSheetDialogProps> = ({
  isOpen,
  compareOnly,
  pc,
  documentId,
  onClose,
  onUpdate,
  onApplied,
  readPdfPages = readPdfPagesLocally,
  importPdf,
  store = campaignService,
}) => {
  const titleId = useId();
  const checkboxId = useId();

  const abortRef = useRef<AbortController | null>(null);
  const capturedDocIdRef = useRef<string | null>(null);

  const [reading, setReading] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [draft, setDraft] = useState<ManifestDraft | null>(null);
  const [error, setError] = useState('');
  const [overwriteEmptyStory, setOverwriteEmptyStory] = useState(false);

  useEffect(() => {
    if (isOpen) {
      capturedDocIdRef.current = documentId ?? store.getState().activeCampaignId ?? null;
      setReading(false);
      setSelectedFileName('');
      setDraft(null);
      setError('');
      setOverwriteEmptyStory(false);
    } else {
      abortRef.current?.abort();
      abortRef.current = null;
    }
  }, [isOpen, documentId, store]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const { current, currentStory, plan, conflict, overRecordLimit } = useReimportPreview(pc, draft, overwriteEmptyStory);
  const problem = error || conflict;

  const handleFileSelected = async (file: File) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setReading(true);
    setSelectedFileName(file.name);
    setError('');

    try {
      const isJson = file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
      if (isJson) {
        const rawText = await file.text();
        if (controller.signal.aborted) return;
        const parsed = importManifest(rawText);
        if ('error' in parsed) {
          setDraft(null);
          setError(parsed.error);
        } else {
          setDraft(parsed);
        }
        return;
      }

      const outcome = importPdf
        ? await importPdf(file, controller.signal)
        : await readPdfAs55e(file, readPdfPages, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (outcome.kind === 'draft') {
        setDraft(outcome.draft);
      } else {
        setDraft(null);
        setError(pdfFailureMessage(outcome));
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setDraft(null);
      setError(err instanceof Error ? err.message : 'The character sheet file could not be read.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setReading(false);
      }
    }
  };

  const handleClose = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  };

  const commit = (build: MechanicalBuild, patch: Partial<PlayerCharacter>) => {
    if (reading) return;
    if (recordBytes({ ...pc, ...patch }) > RECORD_MAX_BYTES) {
      setError('Those changes would make this character too large to save.');
      return;
    }
    const targetDocId = documentId ?? capturedDocIdRef.current ?? store.getState().activeCampaignId;
    const commitWrite = () => {
      if (onUpdate) {
        onUpdate(pc.id, patch);
      } else if (typeof store.updatePlayerCharacter === 'function') {
        store.updatePlayerCharacter(pc.id, patch);
      }
    };
    if (targetDocId && typeof store.inDocument === 'function') {
      store.inDocument(targetDocId, commitWrite);
    } else {
      commitWrite();
    }
    onApplied?.(build, patch);
    onClose();
  };

  const name = characterName(pc);
  const diff = plan?.diffSummary ?? null;
  const { preservedLines, preservedSwitches } = preservedDetails(diff);

  const refresh = current && !draft && !reading && (
    <DdbRefreshPanel
      key={pc.id}
      initialLink={compareOnly ? '' : undefined}
      build={current}
      story={currentStory}
      name={name}
      applyLabel="Apply D&D Beyond changes"
      onApply={({ build, story }) => commit(build, {
        mechanicalBuild: build, ...(story ? { storyProfile: story } : {}),
      })}
    />
  );

  if (compareOnly) {
    return (
      <DialogShell isOpen={isOpen} onClose={handleClose} ariaLabel={`Compare D&D Beyond for ${name}`}>
        <DialogPanel size="lg">
          <DialogHeader icon="PlayerCharacters" title={name} eyebrow="Compare D&D Beyond"
            onClose={handleClose} closeLabel="Close comparison" />
          <DialogBody className="space-y-3 px-3 sm:px-6">
            {refresh || <p role="status">Open the sheet to check its D&amp;D build before comparing.</p>}
            {problem && <p role="alert" className="text-red-200">{problem}</p>}
          </DialogBody>
        </DialogPanel>
      </DialogShell>
    );
  }

  return (
    <DialogShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel={`Update / Level Up Sheet: ${name}`}
    >
      <DialogPanel size="lg">
        <DialogHeader
          icon="Advanced"
          eyebrow="5.5e sheet re-import"
          title={`Update / Level Up Sheet — ${name}`}
          titleId={titleId}
          description="Upload an updated D&D Beyond 5.5e PDF to level up or refresh numbers while preserving Quartermaster items, custom lines, prepared switches, and campaign story."
          onClose={handleClose}
          closeLabel="Close sheet update dialog"
        />

        <DialogBody className="space-y-5">
          <SheetFilePicker
            selectedFileName={selectedFileName}
            reading={reading}
            hasDraft={Boolean(draft)}
            handleFileSelected={handleFileSelected}
          />

          {refresh}
          {problem ? (
            <div
              role="alert"
              className="rounded-xl border border-red-400/30 bg-red-500/[0.08] px-4 py-3 text-sm text-red-100"
            >
              {problem}
            </div>
          ) : null}

          {overRecordLimit ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-300/35 bg-amber-400/10 px-4 py-3 text-sm text-amber-100"
            >
              The merged character record exceeds the 1 MB storage limit and cannot be saved as-is.
            </div>
          ) : null}

          {/* Level-Up & Diff Preview */}
          {diff ? (
            <section
              aria-label="Level-Up & Diff Preview"
              data-testid="reimport-diff-preview"
              className="space-y-4"
            >
              <LevelSummary diff={diff} />

              {/* Newly gained features, spells, and updated resources/slots */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-3.5">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    New Features, Feats &amp; Traits ({diff.addedFeatures.length})
                  </h4>
                  {diff.addedFeatures.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-sm text-slate-200">
                      {diff.addedFeatures.map((feature, index) => (
                        <li key={`${feature}-${index}`} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-amber-300" aria-hidden="true" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">No newly added features in this PDF.</p>
                  )}
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-3.5">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    New Spells ({diff.addedSpells.length})
                  </h4>
                  {diff.addedSpells.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-sm text-slate-200">
                      {diff.addedSpells.map((spell, index) => (
                        <li key={`${spell}-${index}`} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-amber-300" aria-hidden="true" />
                          <span>{spell}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">No newly added spells in this PDF.</p>
                  )}
                </div>
              </div>

              {(diff.updatedResources.length > 0 || diff.updatedSlots.length > 0) ? (
                <div className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-3.5">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Updated Resources &amp; Spell Slots
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {diff.updatedSlots.map((slot) => (
                      <span
                        key={`${slot.pact ? 'pact' : 'std'}-${slot.level}`}
                        className="rounded-md border border-white/10 bg-slate-900 px-2 py-0.5 font-mono text-xs tabular-nums text-slate-200"
                      >
                        {formatSlotSummary(slot)}
                      </span>
                    ))}
                    {diff.updatedResources.map((res, index) => (
                      <span
                        key={`${res.name}-${index}`}
                        className="rounded-md border border-white/10 bg-slate-900 px-2 py-0.5 font-mono text-xs tabular-nums text-slate-200"
                      >
                        {res.oldMax === null
                          ? `${res.name}: ${res.newMax} (${formatRecharge(res.recharge)})`
                          : `${res.name}: ${res.oldMax} -> ${res.newMax} (${formatRecharge(res.recharge)})`}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Preserved custom / Quartermaster / narrative callout */}
              <div
                data-testid="reimport-preserved-summary"
                className="rounded-xl border border-teal-400/25 bg-teal-400/[0.06] p-3.5 text-sm text-slate-200"
              >
                <div className="flex items-center gap-2 font-medium text-teal-200">
                  <Icons.CheckCircle className="h-4 w-4 flex-shrink-0 text-teal-300" aria-hidden="true" />
                  <span>Play-earned state &amp; campaign identity preserved</span>
                </div>
                {preservedLines.length > 0 ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    <span className="font-semibold text-slate-100">Preserved custom &amp; Quartermaster lines: </span>
                    {preservedLines.join(', ')}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    Any Quartermaster items, story items, and manual additions stay untouched.
                  </p>
                )}
                {preservedSwitches.length > 0 ? (
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    <span className="font-semibold text-slate-100">Preserved sheet switches: </span>
                    {preservedSwitches.join(', ')}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-slate-400">
                  Character ID (<span className="font-mono text-slate-300">{pc.id}</span>), backstory, notes, story ties, and session discovery links remain intact.
                </p>
              </div>

              {/* Optional empty story fill toggle */}
              <label
                htmlFor={checkboxId}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-white/[0.07] bg-slate-950/40 px-3.5 py-2.5 text-xs text-slate-300 hover:border-white/[0.14]"
              >
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={overwriteEmptyStory}
                  onChange={(event) => setOverwriteEmptyStory(event.currentTarget.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 bg-slate-900 text-amber-400 focus:ring-amber-400/70"
                />
                <span>
                  Fill empty story fields from this PDF (existing backstory, notes, story ties, portraits, aliases, and character ID are never overwritten).
                </span>
              </label>
            </section>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <p className="mr-auto text-xs text-slate-400">
            {diff
              ? 'Review the level-up preview above before applying.'
              : 'Upload a D&D Beyond 5.5e sheet PDF to preview changes.'}
          </p>
          <Button type="button" variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!plan || reading || overRecordLimit}
            onClick={() => { if (plan) commit(plan.mergedBuild, plan.mergedPcPatch); }}
          >
            Apply Sheet Update
          </Button>
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
};
