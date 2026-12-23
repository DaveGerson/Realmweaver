import React, { Suspense, useMemo, useState } from 'react';
import { CharacterPortraitAvatar } from '@/components/common/CharacterPortraitAvatar';
import { Button } from '@/components/common/Button';
import { inputBaseClasses } from '@/components/common/Textarea';
import { isNativeSystem } from '@/utils/nativeSheet';
import {
  characterGroups,
  labeledDocuments,
  systemTitle,
  type CharacterVersion,
  type LibraryDocument,
  type EditCharacter,
} from './catalog';

const CopyCharacterDialog = React.lazy(() =>
  import('./CopyCharacterDialog').then((module) => ({ default: module.CopyCharacterDialog })),
);
type Props = {
  campaigns: readonly LibraryDocument[];
  query: string;
  onEdit: EditCharacter;
};
const SYSTEMS = ['dnd5e-2024', 'kids-on-bikes', 'draw-steel', 'blades-in-the-dark', 'legacy'];
const chip =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-teal-300/20 bg-teal-500/[0.07] px-3 py-1 text-sm font-medium text-teal-100 hover:border-teal-300/60 hover:bg-teal-500/15 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-300 pointer-coarse:min-h-11';
const textAction =
  'min-h-10 pointer-coarse:min-h-11 rounded-lg px-2 py-1 text-sm text-slate-300 hover:bg-white/5 hover:text-white focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-300';

function VersionTitle({ row, first, label }: { row: CharacterVersion; first: CharacterVersion; label: string }) {
  const { name, pc, summary } = row;
  return (
    <div className="flex items-center gap-2">
      {row !== first && (row.name !== first.name || first.pc.portraitUrl !== pc.portraitUrl) && (
        <CharacterPortraitAvatar name={name} portraitUrl={pc.portraitUrl} size="sm" decorative />
      )}
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-100">{label}</p>
        {summary && <p className="mt-0.5 text-sm text-slate-400">{summary}</p>}
      </div>
    </div>
  );
}

function Version({
  row,
  first,
  onEdit,
  copy,
}: {
  row: CharacterVersion;
  first: CharacterVersion;
  onEdit: EditCharacter;
  copy?: (row: CharacterVersion) => void;
}) {
  const { doc, pc, name, systems } = row;
  const context = name + ' from ' + doc.title;
  const differentName = name !== first.name;
  const label = differentName ? name + ' · ' + doc.title : doc.title;
  const edit = () => onEdit(doc.id, pc.id);
  return (
    <div className="space-y-2 px-4 py-3">
      <VersionTitle row={row} first={first} label={label} />
      <div className="flex flex-wrap gap-2">
        {systems.map((id) => (
          <button
            type="button"
            className={chip}
            key={id}
            aria-label={systemTitle(id) + ' for ' + context}
            onClick={() => (isNativeSystem(id) ? onEdit(doc.id, pc.id, id) : edit())}
          >
            {systemTitle(id)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="min-h-10 pointer-coarse:min-h-11"
          onClick={edit}
          aria-label={'Edit sheet for ' + context}
        >
          Edit sheet
        </Button>
      </div>
      <div className="-mx-2 flex flex-wrap items-center">
        <button
          type="button"
          className={textAction}
          onClick={() => onEdit(doc.id, pc.id, 'story')}
          aria-label={'Identity and story for ' + context}
        >
          Identity &amp; story
        </button>
        {pc.mechanicalBuild && (
          <button
            type="button"
            className={textAction}
            onClick={() => onEdit(doc.id, pc.id, 'audit')}
            aria-label={'Compare D&D Beyond for ' + context}
          >
            Compare Beyond
          </button>
        )}
        {copy && (
          <button
            type="button"
            className={textAction}
            onClick={() => copy(row)}
            aria-label={'Copy ' + context + ' to another campaign'}
          >
            Copy to campaign
          </button>
        )}
      </div>
    </div>
  );
}

/** Every character in every campaign, grouped so one hero's versions sit together. */
export function CharacterLibrary({ campaigns, query, onEdit }: Props) {
  const [system, setSystem] = useState('');
  const [source, setSource] = useState<CharacterVersion | null>(null);
  const labeled = useMemo(() => labeledDocuments(campaigns), [campaigns]);
  const groups = useMemo(
    () => characterGroups(labeled, query, system),
    [labeled, query, system],
  );
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm font-medium text-slate-300">
          {groups.length === 1 ? '1 character' : groups.length + ' characters'}
        </p>
        <select
          aria-label="Filter by system"
          value={system}
          onChange={(event) => setSystem(event.target.value)}
          className={inputBaseClasses + ' min-h-11 w-auto max-w-full rounded-xl px-3 text-sm'}
        >
          <option value="">All systems</option>
          {SYSTEMS.map((id) => (
            <option key={id} value={id}>
              {systemTitle(id)}
            </option>
          ))}
        </select>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {groups.map(([key, versions]) => {
          const first = versions[0];
          return (
            <article
              key={key}
              aria-label={first.name + ' versions'}
              className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-card [overflow-wrap:anywhere]"
            >
              <header className="flex items-center gap-3 border-b border-white/10 bg-gradient-to-r from-teal-400/[0.075] to-transparent p-4">
                <CharacterPortraitAvatar name={first.name} portraitUrl={first.pc.portraitUrl} size="sm" decorative />
                <h3 className="min-w-0 flex-1 font-serif text-lg font-semibold text-slate-50">{first.name}</h3>
                {versions.length > 1 && <span className="text-xs text-teal-200">{versions.length} versions</span>}
              </header>
              <div className="divide-y divide-white/10">
                {versions.map((row) => (
                  <Version
                    key={JSON.stringify([row.doc.id, row.pc.id])}
                    row={row}
                    first={first}
                    onEdit={onEdit}
                    copy={campaigns.length > 1 ? setSource : undefined}
                  />
                ))}
              </div>
            </article>
          );
        })}
        {!groups.length && (
          <p className="py-5 text-sm italic text-slate-400 md:col-span-2">
            {query.trim() || system
              ? 'No characters match. Try another system, name, class or campaign.'
              : 'Your saved campaign characters appear here. Import a sheet or create a character to get started.'}
          </p>
        )}
      </div>
      {source && (
        <Suspense fallback={<p role="status">Opening campaign choices…</p>}>
          <CopyCharacterDialog
            source={source}
            campaigns={labeled}
            onClose={() => setSource(null)}
            onEdit={(docId, pcId) => {
              setSource(null);
              onEdit(docId, pcId);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
