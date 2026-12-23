import React, { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerCharacter } from '../../../types/index';
import { Button } from '../../common/Button';
import { DdbRefreshPanel } from '../../editors/characterSheet/DdbRefreshPanel';
import { campaignService } from '../../../services/campaignService';
import type { ManifestDraft } from '../../../utils/build5e/import';
import { readBuild } from '../../../utils/build5e/readBuild';
import {
  RECORD_MAX_BYTES,
  ddbLinkConflict,
  newCharacterFromDraft,
  recordBytes,
  replacesBuild,
  storyUnreadable,
  updateFromDraft,
  type DraftUpdate,
} from '../../../utils/build5e/importPlan';
import { ManifestReview, type DraftSource } from './ManifestReview';
import { newId } from '../../../utils/newId';

/**
 * What an import found, and where to put it: a new character, or an existing one.
 *
 * Filling an existing character asks first when it already has a 5.5e sheet, and fills its story only where
 * empty unless "Replace the story" is ticked (`utils/build5e/importPlan`). A failure is a toast and an inline
 * alert, and the draft stays.
 */
export type ManifestStore = Pick<
  typeof campaignService,
  'subscribe' | 'getState' | 'inDocument' | 'createPlayerCharacter' | 'updatePlayerCharacter'
>;

export interface DraftReviewPanelProps {
  draft: ManifestDraft;
  /** Fixed destination; defaults to the document selected when this review opens. */
  documentId?: string;
  /** What the draft was read from, for the review's sentences. */
  source: DraftSource;
  /** One more line under what the import found (the PDF's: it brings no gap list of its own). */
  note?: string;
  /** The party, for "an existing character". */
  playerCharacters: readonly PlayerCharacter[];
  /** Opens a character's sheet by id (after a successful import). */
  onOpenSheet: (id: string) => void;
  onToast?: (message: string, variant?: 'success' | 'error' | 'info') => void;
  /** The store (`campaignService` by default). */
  store?: ManifestStore;
  /** "Choose another file": back to picking, with nothing kept. */
  onStartOver: () => void;
  /** The import is saved and confirmed: the parent goes back to picking (the sheet opens next). */
  onDone: () => void;
}

const NEW = 'new';

const LABEL = 'block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 mb-1.5';
const FIELD_BOX = 'rounded-xl border border-white/[0.07] bg-slate-950/40 p-4';

const nameOf = (pc: PlayerCharacter | undefined): string => pc?.characterSocial?.characterName?.trim() || 'this character';
const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const rawNameOf = (pc: PlayerCharacter | undefined): string => pc?.characterSocial?.characterName?.trim() ?? '';

function importTarget(party: readonly PlayerCharacter[], targetId: string, draft: ManifestDraft) {
  const selected = targetId === NEW ? undefined : party.find((pc) => pc.id === targetId);
  const conflict = ddbLinkConflict(readBuild(selected?.mechanicalBuild), draft.build);
  return { target: conflict ? undefined : selected, conflict };
}

function namesDiffer(a: string, b: string) {
  return a !== '' && b !== '' && !sameName(a, b);
}

/** What the D&D Beyond panel added to the PDF's draft, while it goes to a new character. */
function useImportDraft(pdf: ManifestDraft, targetId: string) {
  const [supplement, setSupplement] = useState<{ original: ManifestDraft; updated: ManifestDraft }>();
  const draft = targetId === NEW && supplement?.original === pdf ? supplement.updated : pdf;
  return { draft, apply: (updated: ManifestDraft) => setSupplement({ original: pdf, updated }) };
}

function ExistingTarget({ target, draftName, source, replaceStory, setReplaceStory }: {
  target: PlayerCharacter;
  draftName: string;
  source: DraftSource;
  replaceStory: boolean;
  setReplaceStory: (value: boolean) => void;
}) {
  // A set name stays unless "replace story" is ticked. A blank draft name changes nothing.
  const targetName = rawNameOf(target);
  const nameMismatch = namesDiffer(draftName, targetName);
  const storyKept = !replaceStory && storyUnreadable(target);
  const targetHasBuild = replacesBuild(target);
  return (
    <div className="mt-3 space-y-2 border-t border-white/[0.07] pt-3">
      {nameMismatch && (
        <p className="text-xs leading-relaxed text-amber-200/90">
          The {source} is for “{draftName}”, but you are filling {targetName}.{' '}
          {replaceStory
            ? `${targetName} will be renamed to “${draftName}”.`
            : `${targetName} keeps its name.`}
        </p>
      )}
      <label className="flex items-start gap-2.5 text-sm text-slate-200">
        <input
          type="checkbox"
          checked={replaceStory}
          onChange={(event) => setReplaceStory(event.target.checked)}
          className="mt-0.5 h-4 w-4 flex-shrink-0"
        />
        <span>
          Replace the story {nameOf(target)} already has
          <span className="block text-xs text-slate-400">
            {replaceStory && storyUnreadable(target)
              ? `On: the whole stored story, ties included, is replaced by the ${source}’s. ${nameOf(target)}’s story can’t be read, so nothing in it can be kept.`
              : `Off: only the story fields that are empty are filled, and what is written stays. On: the ${source}’s text goes over it, field by field. Fields the ${source} leaves blank, and the ties, stay either way.`}
          </span>
        </span>
      </label>
      {storyKept && (
        <p className="text-xs leading-relaxed text-amber-200/90">
          This character’s story could not be read, so it was kept as it is. Tick Replace story to overwrite it.
        </p>
      )}
      {targetHasBuild && (
        <p className="text-xs leading-relaxed text-slate-400">
          {nameOf(target)} already has a 5.5e sheet. Accepting replaces it, and you will be asked first.
        </p>
      )}
    </div>
  );
}

export const DraftReviewPanel: React.FC<DraftReviewPanelProps> = ({
  draft: pdf,
  documentId,
  source,
  note,
  playerCharacters,
  onOpenSheet,
  onToast,
  store = campaignService,
  onStartOver,
  onDone,
}) => {
  const uid = useId();
  const [destinationId] = useState(() => documentId ?? store.getState().activeCampaignId);
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const [targetId, setTargetId] = useState<string>(NEW);
  const [replaceStory, setReplaceStory] = useState(false);
  /** Asking before a build is replaced. */
  const [asking, setAsking] = useState(false);
  const { draft, apply } = useImportDraft(pdf, targetId);
  const [problem, setProblem] = useState<string | null>(null);

  const reviewRef = useRef<HTMLElement>(null);
  // A file has been read: the choose button is gone, so focus goes to the review.
  useEffect(() => reviewRef.current?.focus(), []);

  const party = state.campaigns.find(c => c.id === destinationId)?.playerCharacters ?? playerCharacters;
  const { target, conflict } = importTarget(party, targetId, draft);
  const displayProblem = conflict || problem;

  const fail = useCallback(
    (message: string) => {
      setProblem(message);
      onToast?.(message, 'error');
    },
    [onToast],
  );

  const accept = (confirmed = false) => {
    if (targetId !== NEW && !target) return;
    if (target && !confirmed && replacesBuild(target)) {
      setAsking(true);
      return;
    }
    setAsking(false);
    setProblem(null);

    const docId = destinationId;
    if (!docId) {
      fail('There is no open campaign to add the character to. Open a campaign first.');
      return;
    }

    // What would be saved, and whether it stays within what both apps accept for one record.
    const update: DraftUpdate | null = target ? updateFromDraft(target, draft, { replaceStory }) : null;
    const created = target ? null : newCharacterFromDraft(draft);
    const bytes = recordBytes(target ? { ...target, ...update } : { ...created, id: newId() });
    if (bytes > RECORD_MAX_BYTES) {
      const size = (bytes / (1024 * 1024)).toFixed(1);
      fail(`This would make the character’s record too large to keep (${size} MB; the limit is 1 MB). Nothing was saved.`);
      return;
    }

    const label = target ? nameOf(target) : draft.identity.characterName.trim() || 'The character';
    let id = target?.id ?? '';
    store.inDocument(docId, () => {
      if (target && update) store.updatePlayerCharacter(target.id, update);
      else if (created) id = store.createPlayerCharacter(created);
    });
    if (!store.getState().campaigns.find((c) => c.id === docId)?.playerCharacters.some((pc) => pc.id === id)) {
      fail(`${label} could not be saved: the campaign is no longer here.`);
      return;
    }
    onToast?.(`Imported ${label}.`, 'success');
    onDone();
    onOpenSheet(id);
  };

  const sameNamed = targetId === NEW ? playerCharacters.find((pc) => sameName(nameOf(pc), draft.identity.characterName)) : undefined;

  const canAccept = !asking && (targetId === NEW || target !== undefined);

  return (
    <section ref={reviewRef} tabIndex={-1} aria-label="Review the import" className="space-y-5 focus:outline-hidden">
      <ManifestReview draft={draft} source={source} idBase={`${uid}-review`} />
      {note && <p className="-mt-3 text-xs leading-relaxed text-slate-400">{note}</p>}
      {source === 'PDF' && (targetId === NEW ? (
        <DdbRefreshPanel
          build={draft.build}
          name={draft.identity.characterName}
          story={draft.story}
          onApply={({ build, story }) => apply({ ...draft, build, story: story ?? draft.story })}
        />
      ) : (
        <p className="text-sm text-slate-300">
          To refresh an existing character from a D&amp;D Beyond link or JSON, open Update / Level Up Sheet on their sheet.
        </p>
      ))}

      <fieldset className={`m-0 min-w-0 ${FIELD_BOX}`}>
        <legend className={`${LABEL} px-1`}>Add it to</legend>
        <div className="space-y-2">
          <label className="flex items-center gap-2.5 text-sm text-slate-200">
            <input
              type="radio"
              name={`${uid}-target`}
              checked={targetId === NEW}
              onChange={() => {
                setTargetId(NEW);
                setAsking(false);
              }}
              className="h-4 w-4"
            />
            A new character
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-200">
            <input
              type="radio"
              name={`${uid}-target`}
              checked={targetId !== NEW}
              disabled={playerCharacters.length === 0}
              onChange={() => {
                setTargetId('');
                setAsking(false);
              }}
              className="h-4 w-4"
            />
            An existing character
          </label>
          {targetId !== NEW && (
            <div className="pl-6">
              <select
                aria-label="Character to fill"
                value={targetId}
                onChange={(event) => {
                  setTargetId(event.target.value);
                  setAsking(false);
                }}
                className="h-10 w-full max-w-sm rounded-lg border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100"
              >
                <option value="">Choose a character…</option>
                {playerCharacters.map((pc) => (
                  <option key={pc.id} value={pc.id}>
                    {nameOf(pc)}
                    {replacesBuild(pc) ? ' (has a 5.5e sheet)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {sameNamed && (
          <p className="mt-3 text-xs leading-relaxed text-amber-200/90">
            {nameOf(sameNamed)} is already in your party. Choose “An existing character” to fill its sheet instead of making a second one.
          </p>
        )}

        {target && <ExistingTarget
          target={target} draftName={draft.identity.characterName.trim()} source={source}
          replaceStory={replaceStory} setReplaceStory={setReplaceStory}
        />}
      </fieldset>

      {asking && target && (
        <div
          role="group"
          aria-labelledby={`${uid}-ask`}
          className="space-y-3 rounded-xl border border-red-500/35 bg-red-500/[0.08] p-4"
        >
          <h4 id={`${uid}-ask`} className="font-serif text-base font-semibold text-red-100">
            Replace {nameOf(target)}’s sheet?
          </h4>
          <p className="text-sm leading-relaxed text-red-100/90">
            {nameOf(target)} already has a 5.5e sheet. Accepting replaces it with the one in this {source}, including every edit and
            every decision settled on it since it was imported.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => accept(true)}>
              Replace the sheet
            </Button>
            <Button variant="secondary" autoFocus onClick={() => setAsking(false)}>
              Keep the current sheet
            </Button>
          </div>
        </div>
      )}

      {displayProblem && (
        <p role="alert" className="text-sm text-red-300">
          {displayProblem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => accept()} disabled={!canAccept} className="h-11 sm:px-6">
          Accept
        </Button>
        <Button variant="ghost" onClick={onStartOver} className="h-11">
          Choose another file
        </Button>
      </div>
    </section>
  );
};
