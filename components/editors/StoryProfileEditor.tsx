import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import type { StoryProfile, StoryTie } from '@/types/index';
import { createStoryProfile, createStoryTie, storyProfileSeedOmissions } from '@/utils/storyProfile';

export interface StoryEntityChoice {
  id: string;
  kind: string;
  label: string;
}

interface StoryProfileEditorProps {
  profile?: StoryProfile;
  seed?: Parameters<typeof createStoryProfile>[0];
  localEntities: StoryEntityChoice[];
  onChange: (profile?: StoryProfile) => void;
  /** Creation forms keep the outer submit model current without saving a document. */
  commitEveryEdit?: boolean;
  /**
   * Also edit the story page's blocks (personality traits, appearance, alignment and faith, allies,
   * backstory, notes): the optional fields an imported 5.5e sheet fills. Off by default, so the
   * starter hero and the legacy editor keep their five fields.
   */
  storyPage?: boolean;
}

const TEXT_FIELDS = [
  { key: 'background', label: 'Background', maxLength: 2000, rows: 3 },
  { key: 'origin', label: 'Origin', maxLength: 200, rows: 2 },
  { key: 'ideals', label: 'Ideals', maxLength: 2000, rows: 2 },
  { key: 'bonds', label: 'Bonds', maxLength: 2000, rows: 2 },
  { key: 'flaws', label: 'Flaws', maxLength: 2000, rows: 2 },
] as const;

/** The story page's blocks, in the order the page prints them. Each is optional and absent when empty. */
const PAGE_FIELDS = [
  { key: 'personality', label: 'Personality traits', maxLength: 10_000, rows: 4, wide: false },
  { key: 'appearance', label: 'Appearance', maxLength: 10_000, rows: 4, wide: false },
  { key: 'details', label: 'Alignment and faith', maxLength: 1_000, rows: 2, wide: false },
  { key: 'allies', label: 'Allies and organizations', maxLength: 10_000, rows: 4, wide: false },
  { key: 'backstory', label: 'Character backstory', maxLength: 10_000, rows: 10, wide: true },
  { key: 'notes', label: 'Additional notes', maxLength: 10_000, rows: 5, wide: true },
] as const;

const LABEL = 'block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 mb-1.5';
const FIELD = `${textareaBaseClasses} w-full px-3 py-2 text-sm leading-relaxed`;

/** Editor for a character's authored story and the people it names. */
export const StoryProfileEditor: React.FC<StoryProfileEditorProps> = ({
  profile: incoming,
  seed,
  localEntities,
  onChange,
  commitEveryEdit = false,
  storyPage = false,
}) => {
  const uid = useId();
  const [draft, setDraft] = useState(incoming);
  const [omittedSeedFields, setOmittedSeedFields] = useState<string[]>([]);
  const dirtyRef = useRef(false);
  const editGenerationRef = useRef(0);
  const pendingRef = useRef<{ key: string | undefined; generation: number } | null>(null);
  useEffect(() => {
    const incomingKey = JSON.stringify(incoming);
    if (pendingRef.current !== null && incomingKey === pendingRef.current.key) {
      const acknowledgedGeneration = pendingRef.current.generation;
      pendingRef.current = null;
      if (acknowledgedGeneration === editGenerationRef.current) {
        dirtyRef.current = false;
        setDraft(incoming);
      }
    } else if (!dirtyRef.current) {
      setDraft(incoming);
    }
  }, [incoming]);

  const profile = draft;
  const publish = (next?: StoryProfile) => {
    editGenerationRef.current += 1;
    dirtyRef.current = true;
    pendingRef.current = { key: JSON.stringify(next), generation: editGenerationRef.current };
    setDraft(next);
    onChange(next);
  };
  const edit = (next: StoryProfile) => {
    if (commitEveryEdit) {
      publish(next);
      return;
    }
    editGenerationRef.current += 1;
    dirtyRef.current = true;
    setDraft(next);
  };
  const editPageField = (key: (typeof PAGE_FIELDS)[number]['key'], value: string) => {
    if (!profile) return;
    const next: StoryProfile = { ...profile, [key]: value };
    // An emptied block is dropped, so a block nobody wrote stays absent rather than "".
    if (value === '') delete next[key];
    edit(next);
  };
  const commitDraft = () => {
    if (!profile) return;
    pendingRef.current = {
      key: JSON.stringify(profile),
      generation: editGenerationRef.current,
    };
    onChange(profile);
  };
  const create = () => {
    setOmittedSeedFields(storyProfileSeedOmissions(seed));
    publish(createStoryProfile(seed));
  };
  const updateTie = (tieId: string, patch: Partial<StoryTie>) => {
    if (!profile) return;
    publish({
      ...profile,
      ties: profile.ties.map((tie) => {
        if (tie.id !== tieId) return tie;
        const next = { ...tie, ...patch };
        if (next.localEntityId === undefined) delete next.localEntityId;
        if (next.loreRef === undefined) delete next.loreRef;
        return next;
      }),
    });
  };
  const editTie = (tieId: string, patch: Partial<StoryTie>) => {
    if (!profile) return;
    edit({
      ...profile,
      ties: profile.ties.map((tie) => (tie.id === tieId ? { ...tie, ...patch } : tie)),
    });
  };
  const selectedLabels = new Map(localEntities.map((entity) => [entity.id, entity]));

  return (
    <section className="surface-card rounded-xl p-4 md:p-5" aria-labelledby={`${uid}-heading`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={`${uid}-heading`} className="font-serif text-lg font-semibold text-slate-100">Character story</h3>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-400">
            The player’s own background and relationships. Linking someone here does not change that record.
          </p>
        </div>
        {!profile && <Button type="button" variant="secondary" size="sm" onClick={create}>Add story profile</Button>}
      </div>

      {profile && (
        <div className="mt-4 space-y-5">
          {omittedSeedFields.length > 0 && (
            <p role="status" className="rounded-lg border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-sm text-amber-100">
              These existing social fields exceed the character-story limits and were left blank:
              {' '}{omittedSeedFields.join(', ')}. Their original text remains in the Social section.
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {TEXT_FIELDS.map(({ key, label, maxLength, rows }) => (
              <div key={key} className="min-w-0">
                <label htmlFor={`${uid}-${key}`} className={LABEL}>{label}</label>
                <textarea
                  id={`${uid}-${key}`}
                  value={profile[key]}
                  maxLength={maxLength}
                  rows={rows}
                  onChange={(event) => edit({ ...profile, [key]: event.target.value })}
                  onBlur={commitDraft}
                  className={FIELD}
                />
              </div>
            ))}
          </div>

          {storyPage && (
            <div className="grid gap-4 border-t border-white/[0.07] pt-4 md:grid-cols-2">
              {PAGE_FIELDS.map(({ key, label, maxLength, rows, wide }) => (
                <div key={key} className={wide ? 'min-w-0 md:col-span-2' : 'min-w-0'}>
                  <label htmlFor={`${uid}-${key}`} className={LABEL}>{label}</label>
                  <textarea
                    id={`${uid}-${key}`}
                    value={profile[key] ?? ''}
                    maxLength={maxLength}
                    rows={rows}
                    onChange={(event) => editPageField(key, event.target.value)}
                    onBlur={commitDraft}
                    className={FIELD}
                  />
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3 border-t border-white/[0.07] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-serif text-base font-semibold text-slate-200">Relationships</h4>
                <p className="mt-1 text-xs text-slate-400">A tie is the player’s account, not a reciprocal relationship or game rule.</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={profile.ties.length >= 20}
                onClick={() => publish({ ...profile, ties: [...profile.ties, createStoryTie()] })}
              >
                <Icons.Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Add relationship
              </Button>
            </div>

            {profile.ties.map((tie, index) => {
              const tieId = `${uid}-tie-${index}`;
              const selected = tie.localEntityId ? selectedLabels.get(tie.localEntityId) : undefined;
              return (
                <fieldset key={tie.id} className="rounded-lg border border-white/[0.07] bg-slate-950/30 p-3">
                  <legend className="sr-only">Relationship {index + 1}</legend>
                  <div className="grid gap-3 md:grid-cols-3">
                    <div>
                      <label htmlFor={`${tieId}-label`} className={LABEL}>Who</label>
                      <input
                        id={`${tieId}-label`}
                        value={tie.label}
                        maxLength={120}
                        onChange={(event) => editTie(tie.id, { label: event.target.value })}
                        onBlur={commitDraft}
                        className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
                      />
                    </div>
                    <div>
                      <label htmlFor={`${tieId}-relationship`} className={LABEL}>Relationship</label>
                      <input
                        id={`${tieId}-relationship`}
                        value={tie.relationship}
                        maxLength={80}
                        onChange={(event) => editTie(tie.id, { relationship: event.target.value })}
                        onBlur={commitDraft}
                        className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
                      />
                    </div>
                    <div>
                      <label htmlFor={`${tieId}-note`} className={LABEL}>Note</label>
                      <input
                        id={`${tieId}-note`}
                        value={tie.note}
                        maxLength={1000}
                        onChange={(event) => editTie(tie.id, { note: event.target.value })}
                        onBlur={commitDraft}
                        className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
                      />
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                    <div className="min-w-0">
                      <label htmlFor={`${tieId}-entity`} className={LABEL}>Linked record <span className="font-normal normal-case tracking-normal">(optional)</span></label>
                      <select
                        id={`${tieId}-entity`}
                        value={tie.localEntityId ?? ''}
                        onChange={(event) => {
                          const localEntityId = event.target.value;
                          updateTie(tie.id, {
                            ...(localEntityId ? { localEntityId, loreRef: undefined } : { localEntityId: undefined }),
                          });
                        }}
                        className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
                      >
                        <option value="">No link</option>
                        {tie.localEntityId && !selected && (
                          <option value={tie.localEntityId}>Missing record · {tie.localEntityId}</option>
                        )}
                        {localEntities.map((entity) => (
                          <option key={entity.id} value={entity.id}>{entity.kind}: {entity.label}</option>
                        ))}
                      </select>
                      {tie.loreRef && (
                        <p className="mt-1.5 break-all text-xs text-slate-400">
                          Also linked in the AI DM app · {tie.loreRef.entityId}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3 md:justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove relationship ${index + 1}`}
                        onClick={() => publish({ ...profile, ties: profile.ties.filter((item) => item.id !== tie.id) })}
                      >
                        <Icons.Trash className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </fieldset>
              );
            })}
            {profile.ties.length === 0 && <p className="text-sm text-slate-500">No relationships added.</p>}
          </div>
        </div>
      )}
    </section>
  );
};
