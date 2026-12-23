import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { textareaBaseClasses } from '@/components/common/Textarea';
import { SYSTEM_FIELD } from '@/components/editors/SystemSheets';
import { fetchDdbCharacter } from '@/services/sheetReader';
import type { PlayerCharacter } from '@/types/index';
import { createDdbDraft, type DdbDraft } from '@/utils/build5e/ddb/create';
import { parseDdbCharacterId } from '@/utils/build5e/ddb/link';
import { createStoryProfile } from '@/utils/storyProfile';
import { newCharacterFromDraft } from '@/utils/build5e/importPlan';
import { normName } from '@/utils/build5e/srd';
import type { NewSheetProps } from './NewCharacterSheet';

type Props = NewSheetProps & { party: readonly PlayerCharacter[]; open?: (id: string) => void };
const SIZE = 8 * 1024 * 1024;

function Summary({
  draft,
  party,
  open,
  save,
}: Pick<Props, 'party' | 'open'> & { draft: DdbDraft; save: (share: boolean) => void }) {
  const [share, setShare] = useState(false);
  const { identity, build: b, warnings } = draft;
  const linked = party.find((pc) => b.ddbCharacterId && pc.mechanicalBuild?.ddbCharacterId === b.ddbCharacterId);
  const sameName = party.filter(
    (pc) => normName(pc.characterSocial?.characterName ?? '') === normName(identity.characterName),
  );
  const classLine = b.classes.map((c) => c.name + ' ' + c.level).join(' / ');
  return (
    <section
      className="space-y-3 rounded-xl border border-teal-400/25 bg-teal-400/5 p-4"
      aria-label="Character preview"
    >
      <h3 className="font-serif text-xl text-teal-100">{identity.characterName}</h3>
      <p>{[classLine, b.species?.name, b.background?.name].filter(Boolean).join(' · ')}</p>
      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {Object.entries(b.abilities).map(([k, n]) => (
          <div className="rounded-lg bg-slate-950/60 py-2 text-center" key={k}>
            <dt className="text-xs uppercase text-slate-300">{k}</dt>
            <dd className="text-lg tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <p>
        {b.hpMax} max HP · AC {b.ac} · {b.speed} · {b.spells.length} spells · {b.inventory.length} items
      </p>
      <p className="text-slate-300">
        Check the calculated totals and choices against your sheet. You can edit the saved character.
        {b.ddbCharacterId && ' Saving links this character for manual refreshes.'}
      </p>
      {draft.story.sharedWithDm && (
        <div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
            Import story text
          </label>
          <details>
            <summary className="cursor-pointer py-2 text-amber-200">Review optional story text</summary>
            {Object.entries(draft.story).map(
              ([key, value]) =>
                typeof value === 'string' &&
                value && (
                  <p key={key} className="my-2 whitespace-pre-wrap">
                    <strong className="capitalize">{key}</strong> · {value}
                  </p>
                ),
            )}
          </details>
        </div>
      )}
      {warnings.length > 0 && (
        <details>
          <summary className="cursor-pointer text-amber-200">Review {warnings.length} import notes</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      {linked ? (
        <div role="status">
          This public ID is already linked in this party. Open that character to review changes.
          {open && (
            <Button variant="secondary" onClick={() => open(linked.id)}>
              Open existing sheet
            </Button>
          )}
        </div>
      ) : (
        <>
          {sameName.length > 0 && (
            <p role="status" className="text-amber-200">
              This name is already in the party. To keep existing progress, open that sheet and choose Update / Level Up
              Sheet.
            </p>
          )}
          <Button onClick={() => save(share)}>
            {sameName.length ? 'Create a separate copy' : 'Create from D&D Beyond'}
          </Button>
        </>
      )}
    </section>
  );
}

async function localExport(input: string | File) {
  if ((typeof input === 'string' ? new Blob([input]) : input).size > SIZE) {
    throw new Error('Choose a JSON export up to 8 MB.');
  }
  try {
    return JSON.parse(typeof input === 'string' ? input : await input.text()) as unknown;
  } catch {
    throw new Error('Could not read that file. Use a D&D Beyond v5 character JSON export.');
  }
}

/** Never send pasted JSON to the server. A cancelled or superseded preview cannot be saved. */
export function DirectDdbImport({ create, party, open }: Props) {
  const [link, setLink] = useState('');
  const [json, setJson] = useState('');
  const [draft, setDraft] = useState<DdbDraft>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  function reset() {
    current.current?.abort();
    setDraft(undefined);
    setError('');
    setPending(false);
  }
  async function preview(local?: File | string) {
    reset();
    const controller = new AbortController();
    current.current = controller;
    setPending(true);
    try {
      const value = await previewDraft(local, link, controller.signal);
      if (!controller.signal.aborted) setDraft(value);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }
  async function save(share: boolean) {
    if (!draft) return;
    try {
      const story = share ? draft.story : createStoryProfile({ background: draft.build.background?.name });
      await create(newCharacterFromDraft({ ...draft, story }));
      reset();
      setLink('');
      setJson('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="space-y-4 text-sm text-slate-200 [overflow-wrap:anywhere]">
      <p>Preview a public 2024 sheet or use a private JSON export. Only the numeric ID is sent for a public lookup.</p>
      <label className="block">
        D&amp;D Beyond link or ID
        <input
          className={SYSTEM_FIELD}
          placeholder="https://www.dndbeyond.com/characters/…"
          value={link}
          onChange={(e) => {
            reset();
            setLink(e.target.value);
          }}
        />
      </label>
      <Button disabled={!link.trim() || pending} onClick={() => void preview()}>
        Preview character
      </Button>
      <details>
        <summary className="cursor-pointer py-2 text-amber-200">Use a local JSON file or paste JSON</summary>
        <label className="block">
          D&amp;D Beyond v5 JSON file
          <input
            type="file"
            className="my-2 block w-full"
            accept=".json,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) {
                setLink('');
                setJson('');
                void preview(f);
              }
            }}
          />
        </label>
        <label className="block">
          Paste character JSON
          <textarea
            className={textareaBaseClasses + ' my-2 block w-full p-2'}
            autoComplete="off"
            spellCheck={false}
            rows={4}
            value={json}
            onChange={(e) => {
              reset();
              setJson(e.target.value);
            }}
          />
        </label>
        <Button
          variant="secondary"
          disabled={!json.trim() || pending}
          onClick={() => {
            setLink('');
            void preview(json);
          }}
        >
          Preview JSON
        </Button>
      </details>
      {pending && (
        <p role="status">
          Reading character…{' '}
          <Button variant="secondary" onClick={reset}>
            Cancel
          </Button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-amber-200">
          {error}
        </p>
      )}
      {draft && <Summary draft={draft} party={party} open={open} save={(share) => void save(share)} />}
    </div>
  );
}

async function previewDraft(local: string | File | undefined, link: string, signal: AbortSignal) {
  if (local !== undefined) return createDdbDraft(await localExport(local));
  const id = parseDdbCharacterId(link);
  if (!id) throw new Error('Enter a numeric ID or a public D&D Beyond character link.');
  return createDdbDraft(await fetchDdbCharacter(id, signal), id);
}
