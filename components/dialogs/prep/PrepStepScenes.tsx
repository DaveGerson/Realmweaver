import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { Adventure, Beat, Campaign, Scene, SessionLog } from '@/types/index';
import type { DormantPiece } from '@/utils/dormantMaterial';
import { parseStrongStartPrepNotes, plannedSessionLabel } from '@/utils/strongStartFormat';
import { CONTINUITY_THREAD_LABELS, type ContinuityThread } from '@/utils/continuityThreads';
import { Button } from '@/components/common/Button';
import { ContinuityThreadIcon } from '@/components/common/ContinuityThreadIcon';
import { Icons, SceneIcon } from '@/components/common/Icons';
import { ReplacedWords } from '@/components/common/ReplacedWords';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import { SceneMenuSuggestions } from './SceneMenuSuggestions';
import { StrongStartStyles, type StrongStartStyle } from './StrongStartStyles';
import { readLazyPrepChoice } from './lazyPrepChoice';

// ── Shared class strings (literal, so the Tailwind scanner sees them) ─────────
export const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';
export const ROW_CLASSES = 'rounded-xl border border-white/[0.07] bg-white/[0.025]';
export const STEP_TITLE_CLASSES = 'text-lg font-semibold leading-snug text-slate-50';
export const STEP_LEDE_CLASSES = 'mt-1 text-sm text-slate-400';
export const EYEBROW_CLASSES = 'flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400';
export const FIELD_LABEL_CLASSES = 'mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';

export const choiceCardClasses = (selected: boolean) =>
  twMerge(
    'w-full rounded-xl border text-left transition-colors duration-150',
    FOCUS_RING,
    selected
      ? 'border-amber-300/40 bg-amber-400/[0.08]'
      : 'border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14] hover:bg-white/[0.04]',
  );

export const RadioDot: React.FC<{ checked: boolean; className?: string }> = ({ checked, className }) => (
  <span
    aria-hidden="true"
    className={twMerge(
      'flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border transition-colors',
      checked ? 'border-amber-300 bg-amber-400' : 'border-slate-500',
      className,
    )}
  >
    {checked && <span className="h-1.5 w-1.5 rounded-full bg-slate-950" />}
  </span>
);

export const CheckSquare: React.FC<{ checked: boolean; className?: string }> = ({ checked, className }) => (
  <span
    aria-hidden="true"
    className={twMerge(
      'flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors',
      checked ? 'border-amber-300 bg-amber-400' : 'border-slate-500',
      className,
    )}
  >
    {checked && <Icons.Check className="h-3 w-3 text-slate-950" />}
  </span>
);

const sceneStatusBadge = (status: Scene['status']) => {
  switch (status) {
    case 'in-progress':
      return <span className="flex-shrink-0 rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">In Progress</span>;
    case 'completed':
      return <span className="flex-shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Done</span>;
    default:
      return <span className="flex-shrink-0 rounded-full bg-blue-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-200">Planned</span>;
  }
};

export interface PrepStepAdventureProps {
  campaign: Campaign;
  resumedTitle: string | null;
  resumedDraftId: string | null;
  plannedSessions: ReadonlyArray<SessionLog>;
  onResumeDraft: (id: string) => void;
  continuityThreads: ReadonlyArray<ContinuityThread>;
  carriedThreadIds: ReadonlySet<string>;
  onToggleCarriedThread: (id: string) => void;
  onCarryAllThreads: () => void;
  onCarryNoThreads: () => void;
  lazyPrepOn: boolean;
  onToggleLazyPrep: () => void;
  selectedAdventureId: string | null;
  onSelectAdventure: (id: string | null) => void;
}

export const PrepStepAdventure: React.FC<PrepStepAdventureProps> = ({
  campaign,
  resumedTitle,
  resumedDraftId,
  plannedSessions,
  onResumeDraft,
  continuityThreads,
  carriedThreadIds,
  onToggleCarriedThread,
  onCarryAllThreads,
  onCarryNoThreads,
  lazyPrepOn,
  onToggleLazyPrep,
  selectedAdventureId,
  onSelectAdventure,
}) => (
  <div className="space-y-5">
    <div className={twMerge(ROW_CLASSES, 'flex flex-wrap items-center justify-between gap-3 p-3.5')}>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold text-slate-100">Lazy prep</p>
        <p className="mt-0.5 text-xs text-slate-400">Just a strong start, a few beats, and a glance at your leads.</p>
      </div>
      <button
        type="button"
        onClick={onToggleLazyPrep}
        aria-pressed={lazyPrepOn}
        className={twMerge(
          'inline-flex min-h-10 flex-shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold uppercase tracking-wider transition-colors md:min-h-8',
          FOCUS_RING,
          lazyPrepOn
            ? 'border-amber-300/40 bg-amber-400/[0.08] text-amber-100'
            : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/[0.18] hover:text-slate-100',
        )}
      >
        <span aria-hidden="true" className={twMerge('h-1.5 w-1.5 rounded-full', lazyPrepOn ? 'bg-amber-300' : 'bg-slate-500')} />
        {lazyPrepOn ? 'Lazy prep: on' : 'Lazy prep: off'}
      </button>
    </div>

    {resumedTitle !== null && <p className="text-sm text-slate-300">{`Prepping “${resumedTitle}”.`}</p>}

    {resumedDraftId === null && plannedSessions.length > 0 && (
      <section aria-labelledby="prep-resume-heading" className={twMerge(ROW_CLASSES, 'space-y-3 p-4')}>
        <div>
          <h3 id="prep-resume-heading" className="flex items-center gap-2 text-base font-semibold text-slate-50">
            <Icons.SessionLog className="h-4 w-4 flex-shrink-0 text-rose-300" aria-hidden="true" />
            Keep prepping a planned session
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            The wizard starts fresh. Keep prepping one to fill in its saved choices; its notes stay as they are.
          </p>
        </div>
        <ul className="custom-scrollbar -mx-1 max-h-56 space-y-0.5 overflow-y-auto">
          {plannedSessions.map((log) => {
            const label = plannedSessionLabel(log);
            return (
              <li key={log.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5">
                <span className="min-w-0 truncate text-sm text-slate-200">{label}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onResumeDraft(log.id)}
                  aria-label={`Keep prepping ${label}`}
                  className="flex-shrink-0"
                >
                  Keep prepping
                </Button>
              </li>
            );
          })}
        </ul>
      </section>
    )}

    {continuityThreads.length > 0 && (
      <section aria-labelledby="prep-open-threads-heading" className={twMerge(ROW_CLASSES, 'space-y-3 p-4')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <h3 id="prep-open-threads-heading" className="flex items-center gap-2 text-base font-semibold text-slate-50">
              <Icons.SessionLog className="h-4 w-4 flex-shrink-0 text-rose-300" aria-hidden="true" />
              Previously on… Open threads
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              Check the threads to pick back up — they're added to this session's prep notes.
            </p>
          </div>
          <div className="flex flex-shrink-0 gap-2">
            <Button onClick={onCarryAllThreads} variant="secondary" size="sm" aria-label="Carry all open threads">All</Button>
            <Button onClick={onCarryNoThreads} variant="secondary" size="sm" aria-label="Carry no open threads">None</Button>
          </div>
        </div>
        <ul className="custom-scrollbar -mx-1 max-h-56 space-y-0.5 overflow-y-auto">
          {continuityThreads.map((thread) => (
            <li key={thread.id}>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-white/[0.04]">
                <input
                  type="checkbox"
                  checked={carriedThreadIds.has(thread.id)}
                  onChange={() => onToggleCarriedThread(thread.id)}
                  className="mt-0.5 h-4 w-4 flex-shrink-0"
                />
                <ContinuityThreadIcon kind={thread.kind} className="mt-0.5" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm text-slate-200">
                    <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {CONTINUITY_THREAD_LABELS[thread.kind]}
                    </span>
                    {thread.title}
                  </span>
                  <span className="line-clamp-2 text-xs text-slate-400">{thread.summary}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>
    )}

    <div>
      <h3 className={STEP_TITLE_CLASSES}>Select an Adventure</h3>
      <p className={STEP_LEDE_CLASSES}>Choose the adventure this session will follow, or run a freeform session.</p>
    </div>

    <div className="space-y-2.5">
      <button
        type="button"
        onClick={() => onSelectAdventure(null)}
        aria-pressed={selectedAdventureId === null}
        className={twMerge(choiceCardClasses(selectedAdventureId === null), 'p-4')}
      >
        <span className="flex items-center gap-3">
          <RadioDot checked={selectedAdventureId === null} />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-100">No adventure (freeform session)</span>
            <span className="mt-0.5 block text-xs text-slate-400">Run an unstructured session without pre-planned scenes.</span>
          </span>
        </span>
      </button>

      {campaign.adventures.length === 0 && (
        <p className="px-1 py-2 text-sm italic text-slate-400">
          No adventures yet — create one from the Adventures section, or run tonight freeform.
        </p>
      )}

      {campaign.adventures.map((adventure) => {
        const selected = selectedAdventureId === adventure.id;
        return (
          <button
            type="button"
            key={adventure.id}
            onClick={() => onSelectAdventure(adventure.id)}
            aria-pressed={selected}
            className={twMerge(choiceCardClasses(selected), 'p-4')}
          >
            <span className="flex items-start gap-3">
              <RadioDot checked={selected} className="mt-1" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-serif text-[15px] font-medium text-slate-50">{adventure.title}</span>
                  <span className="flex-shrink-0 text-xs tabular-nums text-slate-400">
                    {adventure.scenes.length} scene{adventure.scenes.length !== 1 ? 's' : ''}
                  </span>
                </span>
                {adventure.hook && (
                  <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-slate-400">{adventure.hook}</span>
                )}
                {adventure.theme && (
                  <span className="mt-1 block text-xs italic text-slate-500">{adventure.theme}</span>
                )}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  </div>
);

export interface PrepStepStrongStartProps {
  campaign: Campaign;
  strongStart: string;
  onChangeStrongStart: (next: string) => void;
  canDraftColdOpen: boolean;
  coldOpenPhase: 'idle' | 'loading' | 'error';
  onSelectStyle: (style: StrongStartStyle, dormantPiece?: DormantPiece) => void;
  onCancelDraft: () => void;
  putMineBack: (() => void) | null;
}

/** Shown in the empty box for tonight's opening, on whichever step has it. */
export const STRONG_START_EXAMPLE = 'e.g. "The bell in the drowned chapel starts ringing by itself."';

export const PrepStepStrongStart: React.FC<PrepStepStrongStartProps> = ({
  campaign,
  strongStart,
  onChangeStrongStart,
  canDraftColdOpen,
  coldOpenPhase,
  onSelectStyle,
  onCancelDraft,
  putMineBack,
}) => (
  <div className="space-y-4">
    <div>
      <h3 className={STEP_TITLE_CLASSES}>Strong Start</h3>
      <p className={STEP_LEDE_CLASSES}>
        One good opening line covers a multitude of scenes you never got around to prepping.
      </p>
    </div>
    <div>
      <label htmlFor="strong-start-field" className="mb-2 block text-sm text-slate-300">
        Write the first thing you'll say when the session starts
      </label>
      <textarea
        id="strong-start-field"
        value={strongStart}
        onChange={(e) => {
          onCancelDraft();
          onChangeStrongStart(e.target.value);
        }}
        rows={6}
        placeholder={STRONG_START_EXAMPLE}
        className={`${textareaBaseClasses} block w-full px-3.5 py-2.5 font-serif text-[15px] leading-relaxed`}
      />
      <ReplacedWords boxId="strong-start-field" putMineBack={putMineBack} />
    </div>
    <StrongStartStyles
      campaign={campaign}
      canDraftColdOpen={canDraftColdOpen}
      phase={coldOpenPhase}
      onSelectStyle={onSelectStyle}
      onCancel={onCancelDraft}
    />
  </div>
);

export type DraftBeatItem = Pick<Beat, 'id' | 'title' | 'notes'> & { isCompleted?: boolean };

export interface PrepStepBeatsProps {
  campaign: Campaign;
  isMockMode: boolean;
  lazyBeats: ReadonlyArray<DraftBeatItem>;
  beatDraft: string;
  onChangeBeatDraft: (next: string) => void;
  onAddBeat: () => void;
  onAddBeatsFromMenu: (items: Array<{ title: string; notes?: string }>) => void;
  onUpdateBeatTitle: (id: string, title: string) => void;
  onRemoveBeat: (id: string) => void;
}

export const PrepStepBeats: React.FC<PrepStepBeatsProps> = ({
  campaign,
  isMockMode,
  lazyBeats,
  beatDraft,
  onChangeBeatDraft,
  onAddBeat,
  onAddBeatsFromMenu,
  onUpdateBeatTitle,
  onRemoveBeat,
}) => (
  <div className="space-y-4">
    <div>
      <h3 className={STEP_TITLE_CLASSES}>Beats</h3>
      <p className={STEP_LEDE_CLASSES}>
        A loose list of scenes you might hit tonight — not a script. Check them off or drop them live in the Session Runner.
      </p>
    </div>

    <SceneMenuSuggestions campaign={campaign} isMockMode={isMockMode} onAdd={onAddBeatsFromMenu} />

    <div className="space-y-2">
      {lazyBeats.map((beat, idx) => (
        <div key={beat.id} className="flex items-center gap-2">
          <span className="w-5 flex-shrink-0 text-right font-mono text-xs tabular-nums text-slate-500">{idx + 1}</span>
          <input
            type="text"
            value={beat.title}
            onChange={(e) => onUpdateBeatTitle(beat.id, e.target.value)}
            aria-label={`Beat ${idx + 1}`}
            className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`}
          />
          <Button
            variant="icon"
            onClick={() => onRemoveBeat(beat.id)}
            aria-label={`Remove beat ${idx + 1}`}
            title={`Remove beat ${idx + 1}`}
            className="h-10 w-10 flex-shrink-0 text-slate-400 hover:text-red-300 md:h-9 md:w-9"
          >
            <Icons.X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {lazyBeats.length === 0 && (
        <p className="text-sm italic text-slate-400">No beats yet — add one below, or let it suggest a few.</p>
      )}
    </div>

    <div className="flex gap-2">
      <label htmlFor="add-beat-field" className="sr-only">Add a beat</label>
      <input
        id="add-beat-field"
        type="text"
        value={beatDraft}
        onChange={(e) => onChangeBeatDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onAddBeat();
        }}
        placeholder="Add a beat..."
        className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`}
      />
      <Button
        variant="secondary"
        onClick={onAddBeat}
        disabled={!beatDraft.trim()}
        className="flex-shrink-0"
        title="Add beat"
      >
        <Icons.Plus className="mr-1 h-4 w-4" />
        Add beat
      </Button>
    </div>
  </div>
);

export interface PrepStepScenesProps {
  selectedAdventure: Adventure;
  selectedSceneIds: ReadonlySet<string>;
  onToggleScene: (id: string) => void;
  onSelectAllScenes: () => void;
  onDeselectAllScenes: () => void;
}

export const PrepStepScenes: React.FC<PrepStepScenesProps> = ({
  selectedAdventure,
  selectedSceneIds,
  onToggleScene,
  onSelectAllScenes,
  onDeselectAllScenes,
}) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 basis-60">
        <h3 className={STEP_TITLE_CLASSES}>Select Scenes</h3>
        <p className={STEP_LEDE_CLASSES}>
          Choose which scenes from <span className="font-medium text-orange-200">{selectedAdventure.title}</span> to run this session.
        </p>
      </div>
      <div className="flex flex-shrink-0 gap-2">
        <Button onClick={onSelectAllScenes} variant="secondary" size="sm">All</Button>
        <Button onClick={onDeselectAllScenes} variant="secondary" size="sm">None</Button>
      </div>
    </div>

    {selectedAdventure.scenes.length === 0 ? (
      <p className="py-2 text-sm italic text-slate-400">This adventure has no scenes yet — add them in the adventure, or run it loose.</p>
    ) : (
      <div className="space-y-2">
        {selectedAdventure.scenes.map((scene, idx) => {
          const checked = selectedSceneIds.has(scene.id);
          return (
            <button
              type="button"
              key={scene.id}
              onClick={() => onToggleScene(scene.id)}
              aria-pressed={checked}
              className={twMerge(choiceCardClasses(checked), 'flex min-h-12 items-center gap-3 p-3')}
            >
              <CheckSquare checked={checked} />
              <span className="w-5 flex-shrink-0 font-mono text-xs tabular-nums text-slate-500">{idx + 1}</span>
              <SceneIcon type={scene.type} className="mr-0 h-4 w-4 flex-shrink-0 text-blue-300" />
              <span className="min-w-0 flex-1 truncate font-serif text-[15px] text-slate-100">{scene.title}</span>
              {sceneStatusBadge(scene.status)}
              {scene.npcIds.length > 0 && (
                <span className="hidden flex-shrink-0 items-center gap-1 text-xs tabular-nums text-slate-400 sm:flex">
                  <Icons.NPCs className="h-3 w-3" aria-hidden="true" /> {scene.npcIds.length}
                </span>
              )}
            </button>
          );
        })}
      </div>
    )}

    <p className="text-right text-xs tabular-nums text-slate-500">
      {selectedSceneIds.size} of {selectedAdventure.scenes.length} selected
    </p>
  </div>
);

export function toggleSetItem(prev: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * The planned session the GM asked to resume, or null. The wizard never picks
 * one by itself: it opens on a fresh plan, and a GM who wants to carry on with
 * a planned session presses Keep prepping beside it on the first step.
 */
export function findResumableDraft(campaign: Campaign, draftSessionId?: string): SessionLog | null {
  if (!draftSessionId) return null;
  return (campaign.sessionLogs ?? []).find((s) => s.id === draftSessionId && s.status === 'planned') ?? null;
}

export function computeDraftHydration(campaign: Campaign, draft: SessionLog | null) {
  const advId = draft?.adventureId || null;
  const adv = advId ? (campaign.adventures.find((a) => a.id === advId) ?? null) : null;
  const sceneIds = new Set<string>(draft?.plannedSceneIds ?? []);
  const autoNpcIds = new Set<string>();
  const autoLocIds = new Set<string>();
  if (adv) {
    adv.scenes
      .filter((s) => sceneIds.has(s.id))
      .forEach((s) => {
        s.npcIds.forEach((id) => autoNpcIds.add(id));
        if (s.locationId) autoLocIds.add(s.locationId);
      });
  }
  const extraNpc = new Set<string>();
  const removedNpc = new Set<string>();
  if (draft?.plannedNpcIds) {
    const plannedNpc = new Set(draft.plannedNpcIds);
    plannedNpc.forEach((id) => {
      if (!autoNpcIds.has(id)) extraNpc.add(id);
    });
    autoNpcIds.forEach((id) => {
      if (!plannedNpc.has(id)) removedNpc.add(id);
    });
  }
  const extraLoc = new Set<string>();
  const removedLoc = new Set<string>();
  if (draft?.plannedLocationIds) {
    const plannedLoc = new Set(draft.plannedLocationIds);
    plannedLoc.forEach((id) => {
      if (!autoLocIds.has(id)) extraLoc.add(id);
    });
    autoLocIds.forEach((id) => {
      if (!plannedLoc.has(id)) removedLoc.add(id);
    });
  }
  const parsedNotes = parseStrongStartPrepNotes(draft?.prepNotes);
  // A resumed beat keeps its tick: Go Live writes it back as it was.
  const beats: DraftBeatItem[] = (draft?.beats ?? []).map((b) => ({
    id: b.id,
    title: b.title || 'Untitled beat', // an imported beat can lack one, and a save drops a blank one
    ...(b.notes ? { notes: b.notes } : {}),
    ...(b.isCompleted ? { isCompleted: true } : {}),
  }));
  return {
    draftId: draft?.id ?? null,
    /** Set only when a planned session was resumed; names it on the first step. */
    resumedTitle: draft ? plannedSessionLabel(draft) : null,
    selectedAdventureId: advId,
    selectedSceneIds: sceneIds,
    extraNpcIds: extraNpc,
    removedNpcIds: removedNpc,
    extraLocationIds: extraLoc,
    removedLocationIds: removedLoc,
    selectedPlotIds: new Set<string>(draft?.relatedPlotIds ?? []),
    strongStart: parsedNotes.strongStart ?? '',
    goLiveColdOpen: parsedNotes.strongStart ?? '',
    prepNotes: parsedNotes.rest,
    lazyBeats: beats,
    /** A planned session keeps its own shape; a fresh one opens the way the GM last chose. */
    lazyPrepOn: draft ? beats.length > 0 : readLazyPrepChoice(),
    sessionTitle: draft?.title ?? '',
  };
}

export type DraftHydration = ReturnType<typeof computeDraftHydration>;
