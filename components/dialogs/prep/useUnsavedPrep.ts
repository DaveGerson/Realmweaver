import { useCallback, useEffect, useRef } from 'react';
import type { Adventure } from '@/types/index';
import type { DraftHydration } from './PrepStepScenes';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { holdPage } from '@/utils/leaveGuard';

/**
 * The prep a GM would miss: what Save draft keeps, less the lazy-prep switch, one click. The adventure is one click too:
 * it says whose scenes are picked, and changing it alone is not unsaved work.
 */
export type PrepWork = Pick<
  DraftHydration,
  | 'selectedAdventureId' | 'selectedSceneIds' | 'extraNpcIds' | 'removedNpcIds' | 'extraLocationIds'
  | 'removedLocationIds' | 'selectedPlotIds' | 'strongStart' | 'goLiveColdOpen' | 'lazyBeats'
  | 'sessionTitle' | 'prepNotes'
> & { carriedThreadIds?: ReadonlySet<string> };

/** The same text for the same prep, whatever order it was picked in; blank words and beats count as nothing. */
function fingerprint(work: PrepWork): string {
  const ids = [
    work.selectedSceneIds, work.extraNpcIds, work.removedNpcIds, work.extraLocationIds, work.removedLocationIds,
    work.selectedPlotIds, work.carriedThreadIds ?? new Set<string>(),
  ].map((picked) => [...picked].sort());
  const words = [work.strongStart, work.goLiveColdOpen, work.sessionTitle, work.prepNotes].map((text) => text.trim());
  const beats = work.lazyBeats.map((beat) => [beat.title.trim(), beat.notes?.trim() ?? '']).filter(([title]) => title);
  return JSON.stringify([ids, words, beats]);
}

const NOTHING: PrepWork = {
  selectedAdventureId: null, selectedSceneIds: new Set(), extraNpcIds: new Set(), removedNpcIds: new Set(),
  extraLocationIds: new Set(), removedLocationIds: new Set(), selectedPlotIds: new Set(), strongStart: '',
  goLiveColdOpen: '', lazyBeats: [], sessionTitle: '', prepNotes: '',
};

/** What a save can leave out, in the words of the question. */
const LEFT_OUT = { strongStart: 'the strong start', lazyBeats: 'beats', goLiveColdOpen: 'the strong start on the Go Live step' } as const;
type LeftOut = keyof typeof LEFT_OUT;

const differs = (part: LeftOut | 'selectedSceneIds', a: PrepWork, b: PrepWork) =>
  fingerprint({ ...NOTHING, [part]: a[part] }) !== fingerprint({ ...NOTHING, [part]: b[part] });

interface Leaving {
  /** Closes the wizard. */
  onClose: () => void;
  /** Whether the session last saved or resumed is still in the store; true when there is none yet. */
  isStored: () => boolean;
  /** The campaign's adventures as they are now. */
  adventures: Adventure[];
}

/** The scenes picked for an adventure the GM is not looking at. `unsaved` ends with a save of any adventure. */
interface SetAside {
  sceneIds: Set<string>;
  unsaved: boolean;
}

interface LastSave {
  leftOut: LeftOut[];
  /** The beats it left out: new or reworded ones. Empty when it only left out that some were removed. */
  beatIds: string[];
  lazyPrepOn: boolean;
}
const NO_SAVE: LastSave = { leftOut: [], beatIds: [], lazyPrepOn: false };

/** Keeps the scenes picked for each adventure while the GM looks at another, for as long as one session is prepared. */
function useScenesByAdventure(opened: PrepWork, adventures: Adventure[]) {
  // The session as stored: its scenes are the ones to show when the GM comes back to its own adventure.
  const stored = useRef(opened);
  const setAside = useRef(new Map<string | null, SetAside>());

  /** Starts over with another session. */
  const load = useCallback((form: PrepWork) => {
    stored.current = form;
    setAside.current.clear();
  }, []);

  /** Records a save: the GM has settled on what it kept. */
  function settle(form: PrepWork) {
    stored.current = form;
    setAside.current.delete(form.selectedAdventureId);
    setAside.current.forEach((scenes) => { scenes.unsaved = false; });
  }

  /** Sets the scenes shown aside, unless they are just their adventure's default ones, which may change. */
  function keep(work: PrepWork, changed: boolean) {
    const { selectedAdventureId: adventureId, selectedSceneIds: sceneIds } = work;
    if (!changed && stored.current.selectedAdventureId !== adventureId) {
      setAside.current.delete(adventureId);
      return;
    }
    // Only looked at since a save settled them: still settled.
    const before = setAside.current.get(adventureId);
    const settled = before && !before.unsaved
      && !differs('selectedSceneIds', work, { ...work, selectedSceneIds: before.sceneIds });
    setAside.current.set(adventureId, { sceneIds, unsaved: changed && !settled });
  }

  /**
   * The scenes to show for an adventure: those picked for it earlier, or else the `untouched` ones, which are the stored
   * session's, or else the ones still to be played.
   */
  function scenesOf(adventureId: string | null) {
    // Any adventure's scenes: a session can borrow some. One deleted since is not brought back.
    const existing = new Set(adventures.flatMap((adventure) => adventure.scenes.map((scene) => scene.id)));
    const stillThere = (ids: Set<string>) => new Set([...ids].filter((id) => existing.has(id)));
    const scenes = adventures.find((adventure) => adventure.id === adventureId)?.scenes ?? [];
    const untouched = stored.current.selectedAdventureId === adventureId
      ? stillThere(stored.current.selectedSceneIds)
      : new Set(scenes.filter(({ status }) => status === 'planned' || status === 'in-progress').map(({ id }) => id));
    const picked = setAside.current.get(adventureId);
    if (picked) picked.sceneIds = stillThere(picked.sceneIds);
    return { untouched, shown: picked?.sceneIds ?? untouched };
  }

  /** Whether scenes picked for an adventure that is not shown, and still exists, would be lost. */
  function hasUnsaved(shownAdventureId: string | null, isStored: boolean): boolean {
    return [...setAside.current].some(([id, scenes]) => id !== shownAdventureId
      && (scenes.unsaved || !isStored) && (id === null || adventures.some((adventure) => adventure.id === id)));
  }

  return { load, settle, keep, scenesOf, hasUnsaved };
}

/**
 * Asks before prep is thrown away: by the wizard's own buttons, and by Back, a reload, the command palette or a record
 * link (`utils/leaveGuard`). `saved` starts as the form the wizard opened with; the wizard marks each save, each
 * resumed session and each change of adventure. `unadded` holds the lines still being typed, which no save keeps.
 */
export function useUnsavedPrep(
  opened: PrepWork, work: PrepWork, unadded: string[], { onClose, isStored, adventures }: Leaving,
) {
  const { confirm } = useConfirmDialog();
  const loaded = useRef(opened);
  const saved = useRef(opened);
  const lastSave = useRef(NO_SAVE);
  const { load, settle, keep, scenesOf, hasUnsaved } = useScenesByAdventure(opened, adventures);
  const leaving = useRef(false);

  /** Records a form filled from a stored session, or a fresh one. */
  const markLoaded = useCallback((form: PrepWork) => {
    loaded.current = form;
    saved.current = form;
    load(form);
    lastSave.current = NO_SAVE;
  }, [load]);

  /** Changes to another adventure, and returns the scenes to show for it. */
  function switchScenes(adventureId: string | null): Set<string> {
    keep(work, differs('selectedSceneIds', work, saved.current));
    const { untouched, shown } = scenesOf(adventureId);
    saved.current = { ...saved.current, selectedSceneIds: untouched };
    return shown;
  }

  /**
   * Records what a save kept. A session has one opening: the strong start with lazy prep on, the cold open with it off.
   * The other one is left out, so it counts as unsaved when the GM changed it. With lazy prep off a resumed session
   * keeps the beats it has, and one created in this sitting loses them.
   */
  function markPersisted(lazyPrepOn: boolean, createdHere: boolean) {
    const { goLiveColdOpen, strongStart } = loaded.current;
    const lazyBeats = createdHere ? [] : saved.current.lazyBeats;
    saved.current = { ...work, ...(lazyPrepOn ? { goLiveColdOpen } : { strongStart, lazyBeats }) };
    settle(saved.current);
    const parts = Object.keys(LEFT_OUT) as LeftOut[];
    const keptBeats = saved.current.lazyBeats;
    lastSave.current = {
      leftOut: parts.filter((part) => differs(part, work, saved.current)),
      beatIds: work.lazyBeats.filter((beat) => !keptBeats.includes(beat)).map((beat) => beat.id),
      lazyPrepOn,
    };
  }

  /** Whether a part the last save left out is still missing, and not put back and then written anew. */
  function stillMissing(part: LeftOut): boolean {
    const { beatIds } = lastSave.current;
    if (part === 'lazyBeats' && beatIds.length && !work.lazyBeats.some((beat) => beatIds.includes(beat.id))) return false;
    return differs(part, work, saved.current);
  }

  /** When the saved session is gone from the store, the form holds the only copy. */
  function isUnsaved(): boolean {
    return unadded.some((line) => line.trim()) || hasUnsaved(work.selectedAdventureId, isStored())
      || fingerprint(work) !== fingerprint(isStored() ? saved.current : NOTHING);
  }

  /** Why Save draft did not keep some of it. */
  function reason(): string {
    const { leftOut, lazyPrepOn } = lastSave.current;
    if (!leftOut.length || !isStored()) return '';
    const parts = leftOut.map((part) => LEFT_OUT[part]).join(' and ');
    return ` The last save left out ${parts}, because lazy prep was ${lazyPrepOn ? 'on' : 'off'}.`;
  }

  /** Runs `discard` at once when nothing would be lost, and otherwise only when the GM agrees. */
  async function discardThen(loss: string, discard: () => void) {
    if (isUnsaved()) {
      const agreed = await confirm(
        'Discard this prep?',
        `Some of what you've prepared here isn't saved.${reason()} ${loss}`,
        { confirmLabel: 'Discard', cancelLabel: 'Keep working', variant: 'danger' },
      );
      if (!agreed) return;
    }
    discard();
  }

  // Checked after each render, so a part put back stays off the list when the GM writes there again.
  useEffect(() => {
    lastSave.current = { ...lastSave.current, leftOut: lastSave.current.leftOut.filter(stillMissing) };
  });

  // Held anew after each render, so it always answers for the form as it is now.
  useEffect(() => holdPage({
    isUnsaved: () => !leaving.current && isUnsaved(),
    ask: (leave) => void discardThen('Leaving this page loses it.', () => {
      leaving.current = true;
      onClose();
      leave();
    }),
  }));

  return { markLoaded, switchScenes, markPersisted, discardThen };
}
