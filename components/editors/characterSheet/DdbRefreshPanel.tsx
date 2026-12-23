import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import { fetchDdbCharacter, SheetReaderError } from '@/services/sheetReader';
import type { MechanicalBuild, StoryProfile } from '@/types/index';
import { parseDdbCharacterId } from '@/utils/build5e/ddb/link';
import type { DdbReview } from '@/utils/build5e/ddb/refresh';
import { auditDdbRefresh, type DdbAudit } from '@/utils/build5e/ddb/audit';
import { DdbAuditPanel } from './DdbAuditPanel';
import { reviewDdbSelection, type DdbChoice } from '@/utils/build5e/ddb/selection';
import { RECORD_MAX_BYTES, recordBytes } from '@/utils/build5e/importPlan';

interface Props {
  build: MechanicalBuild;
  name: string;
  story?: StoryProfile;
  initialLink?: string;
  disabled?: boolean;
  applyLabel?: string;
  onApply: (plan: DdbReview) => void;
}

const MAX_JSON_BYTES = 8 * 1024 * 1024;

async function readLocalJson(text: string, file?: File): Promise<unknown> {
  if ((file?.size ?? new TextEncoder().encode(text).length) > MAX_JSON_BYTES) {
    throw new Error('Choose a character JSON file smaller than 8 MB.');
  }
  try {
    return JSON.parse(file ? await file.text() : text);
  } catch {
    throw new Error('Could not read that JSON. Choose a D&D Beyond v5 character export.');
  }
}

type CheckChoices = (rows: DdbChoice[], checked: boolean) => void;

function ChoiceGroup({ rows, check }: { rows: DdbChoice[]; check: CheckChoices }) {
  const group = rows[0].group;
  const all = rows.every((row) => row.checked || row.blocked);
  return <fieldset className="min-w-0 border-b border-white/10 py-1 last:border-none">
    <legend className="w-full pt-2">
      <span className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="font-semibold text-amber-200">{group}</span>
        {rows.length > 1 && <Button type="button" size="sm" variant="ghost"
          aria-label={(all ? 'Clear ' : 'Select ') + group.toLowerCase()}
          disabled={rows.every((row) => row.blocked)}
          onClick={() => check(rows, !all)}>
          {all ? 'Clear group' : 'Select group'}
        </Button>}
      </span>
    </legend>
    {rows.map((row) => <label key={row.key}
      className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-1 py-2 hover:bg-white/5 has-[:disabled]:cursor-default">
      <input type="checkbox" className="mt-1 size-4 shrink-0 accent-amber-300"
        checked={row.checked} disabled={!!row.blocked} onChange={(event) => check([row], event.target.checked)} />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="block font-medium text-slate-100">{row.title}</span>
        <span className="block whitespace-pre-line">{row.detail}</span>
        {row.blocked && <span className="block text-amber-200">{row.blocked}</span>}
      </span>
    </label>)}
  </fieldset>;
}

interface ReviewProps extends Pick<Props, 'build' | 'story' | 'name' | 'onApply' | 'applyLabel'> {
  plan: DdbReview;
  upToDate: boolean;
  cancel: () => void;
}

function isUpToDate(audit: DdbAudit) {
  return !audit.unavailable && audit.differences.length === 0 && audit.warnings.length === 0;
}

function Review({ build, story, name, plan, upToDate, onApply, cancel, applyLabel = 'Apply to draft' }: ReviewProps) {
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [tooLarge, setTooLarge] = useState(false);
  const { rows, selection } = reviewDdbSelection(build, plan, keys, story);
  const count = selection.changes.length;
  const groups = [...new Set(rows.map((row) => row.group))];
  const check: CheckChoices = (choices, checked) => {
    const next = new Set(rows.filter((row) => row.checked).map((row) => row.key));
    for (const row of choices) {
      if (checked) next.add(row.key);
      else next.delete(row.key);
    }
    setKeys(next);
    setTooLarge(false);
  };
  const apply = () => {
    if (recordBytes(selection.build) > RECORD_MAX_BYTES) {
      setTooLarge(true);
      return;
    }
    onApply(selection);
    cancel();
  };

  return <div className="space-y-3">
    {rows.length > 0 ? <>
      <p>Choose what to bring into <strong className="text-slate-100">{name}</strong>. Unchecked fields keep their current values.</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span role="status" className="mr-auto font-medium text-slate-100">{count} of {rows.length} selected</span>
        <Button type="button" size="sm" variant="ghost" disabled={count === rows.length} onClick={() => check(rows, true)}>Select all</Button>
        <Button type="button" size="sm" variant="ghost" disabled={!count} onClick={() => check(rows, false)}>Clear all</Button>
      </div>
      <div className="max-h-[min(48vh,24rem)] overflow-auto overscroll-contain border-y border-white/10 pr-1">
        {groups.map((group) => <ChoiceGroup key={group} rows={rows.filter((row) => row.group === group)} check={check} />)}
      </div>
    </> : <p role="status">{upToDate ? 'This sheet is up to date.' : 'No changes to apply.'}</p>}
    {tooLarge && <p role="alert" className="text-red-200">These changes would make the sheet too large. Choose fewer changes.</p>}
    <div className="flex flex-wrap gap-2">
      {rows.length > 0 && <Button type="button" size="sm" disabled={!count || tooLarge} onClick={apply}>{applyLabel}</Button>}
      <Button type="button" variant="secondary" size="sm" onClick={cancel}>Close preview</Button>
    </div>
  </div>;
}

async function readSource(
  mode: 'public' | 'local', link: string, json: string, signal: AbortSignal, file?: File,
) {
  if (mode === 'local') return { input: await readLocalJson(json, file) };
  const requestedId = parseDdbCharacterId(link);
  if (!requestedId) throw new Error('Enter a public D&D Beyond character link or numeric ID.');
  return { requestedId, input: await fetchDdbCharacter(requestedId, signal) };
}

function previewError(err: unknown) {
  if (err instanceof SheetReaderError) return err.message + ' You can also use a saved JSON file.';
  return err instanceof Error ? err.message : 'Could not preview the sheet.';
}

function useDdbReview({ build, name, story, initialLink }: Props) {
  const [link, setLink] = useState(initialLink ?? '');
  const [json, setJson] = useState('');
  const [includeStory, setIncludeStory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<{ before: MechanicalBuild; name: string; audit: DdbAudit; story?: StoryProfile }>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const linked = build.ddbCharacterId;
  const differentId = Boolean(linked && link && parseDdbCharacterId(link) !== linked);
  const audit = review?.before === build && story === review.story && name === review.name ? review.audit : undefined;

  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    setReview(undefined);
    setError('');
    setLink('');
    setJson('');
    setIncludeStory(false);
  };

  const preview = async (mode: 'local' | 'public', file?: File) => {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setBusy(true);
    setReview(undefined);
    setError('');
    try {
      const source = await readSource(mode, linked ?? link, json, active.signal, file);
      if (active.signal.aborted) return;
      const next = auditDdbRefresh({ build, name, ...source, story: includeStory ? story : undefined });
      setReview({ before: build, story, name, audit: next });
      setLink('');
      setJson('');
    } catch (err) {
      if (active.signal.aborted) return;
      setError(previewError(err));
    } finally {
      if (controller.current === active) {
        setBusy(false);
        controller.current = null;
      }
    }
  };

  const unlink = () => {
    const copy = { ...build };
    delete copy.ddbCharacterId;
    setReview({ before: build, story, name, audit: { differences: [], warnings: [], plan: {
      build: copy, changes: ['Remove the saved character ID. Keep all sheet details.'], warnings: [],
    } } });
  };

  return { linked, differentId, link, setLink, json, setJson, includeStory, setIncludeStory,
    error, review, audit, busy, preview, cancel, unlink };
}

/** The parent owns the save. A preview applies only to the exact sheet reviewed.
 * Raw responses, pasted JSON and public URLs never enter the draft. */
export function DdbRefreshPanel(props: Props) {
  const { story, disabled, initialLink } = props;
  const { linked, differentId, link, setLink, json, setJson, includeStory, setIncludeStory,
    error, review, audit, busy, preview, cancel, unlink } = useDdbReview(props);

  return <details open={initialLink !== undefined} className="rounded-xl border border-white/10 bg-slate-950/50 px-4 text-sm text-slate-300">
    <summary className="cursor-pointer py-3 font-semibold text-amber-200">
      {linked ? 'Linked D&D Beyond character' : 'Add details from D&D Beyond'}
    </summary>
    <fieldset disabled={disabled} className="min-w-0 space-y-3 pb-4">
      <p>Compare sheets, then choose spell preparation, gear, XP and new counters. Keep local coins, spent uses and totals. Nothing writes back to D&amp;D Beyond.</p>
      {audit ? <>
        <DdbAuditPanel audit={audit} />
        {audit.plan ? <Review {...props} plan={audit.plan} upToDate={isUpToDate(audit)} cancel={cancel} />
          : <Button type="button" variant="secondary" size="sm" onClick={cancel}>Close preview</Button>}
      </> : busy ? <div className="flex items-center gap-3">
        <span role="status">Reading character…</span>
        <Button type="button" variant="secondary" size="sm" onClick={cancel}>Cancel</Button>
      </div> : <>
        {review && <p role="status">The sheet changed. Preview it again to use the latest edits.</p>}
        {story && <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={includeStory} onChange={(event) => setIncludeStory(event.target.checked)} />
          Fill empty story fields
        </label>}
        {linked ? <div className="flex flex-wrap gap-2">
          {differentId && <p role="alert">This sheet is linked to a different character. Check the ID before changing the link.</p>}
          <Button type="button" size="sm" variant="secondary" disabled={differentId} onClick={() => void preview('public')}>Refresh from D&amp;D Beyond</Button>
          <Button type="button" size="sm" variant="secondary" onClick={unlink}>Remove link</Button>
        </div> : <>
          <label className="block">
            Public character link or ID
            <input type="text" autoComplete="off" spellCheck={false} className={inputBaseClasses + ' mt-1 w-full px-3 py-2'}
              value={link} onChange={(event) => setLink(event.target.value)}
              placeholder="https://www.dndbeyond.com/characters/…" />
          </label>
          <p className="text-xs text-slate-400">Only the numeric ID is sent to D&amp;D Beyond. Select the link in the preview to keep the ID for manual refreshes.</p>
          <Button type="button" size="sm" variant="secondary" disabled={!link.trim()} onClick={() => void preview('public')}>
            Preview public sheet
          </Button>
        </>}
        <details>
          <summary className="cursor-pointer py-1 text-slate-100">Use a local JSON file or paste JSON</summary>
          <p className="my-2 text-xs text-slate-400">The file is read in this browser. A local export creates no public link.</p>
          <label className="block">
            Choose D&amp;D Beyond v5 JSON
            <input className="my-2 block w-full" type="file" accept=".json,application/json" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void preview('local', file);
            }} />
          </label>
          <label className="block">
            Paste character JSON
            <textarea autoComplete="off" spellCheck={false} className={textareaBaseClasses + ' my-1 w-full px-3 py-2'}
              rows={3} value={json} onChange={(event) => setJson(event.target.value)} />
          </label>
          <Button type="button" size="sm" variant="secondary" disabled={!json.trim()} onClick={() => void preview('local')}>
            Preview JSON
          </Button>
        </details>
      </>}
      {error && <p role="alert" className="text-red-200">{error}</p>}
    </fieldset>
  </details>;
}
