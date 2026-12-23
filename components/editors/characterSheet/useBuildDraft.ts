/**
 * The sheet's working copy of a character's build (step 1, plan S9a).
 *
 * Every edit is applied to a local draft and the whole draft is committed, debounced, as
 * `onUpdate(pcId, { mechanicalBuild })`. An edit is never built from the stored build the prop
 * carries: that has not caught up with an edit made a moment ago, so a second quick edit would
 * start from the old build and undo the first. The draft is the latest word until it is committed.
 *
 * - Each edit is a function of the draft (`utils/build5e/editSheet`, and later the list edits),
 *   applied to the newest draft even before React has rendered the one before.
 * - The commit goes to the id the edit was typed for: `useDebouncedFieldCommit` flushes a pending
 *   edit to the old id when the sheet is shown for another character, and when it closes.
 * - The draft follows the stored build again once nothing is pending (the store's own echo of a
 *   commit, a change from elsewhere) and holds against a change that arrives while an edit is.
 *
 * Edits must not change the build they are given; the store freezes what it keeps.
 *
 * The draft is seeded from `stored`, which the editor has already read through `readBuild`
 * (`utils/build5e/readBuild`), and the first edit of anything commits that whole normalized copy.
 * So what `readBuild` leaves out is gone for good on that first edit: a line with no id or a repeated
 * id, an element that is not a line, and any key it does not know. This is the rule, not an accident
 * (tests/components/characterSheet/useBuildDraft.test.tsx pins it). The sheet tells the owner first:
 * `unreadLines` counts the lines, and `CharacterSheet5e` shows the count until the save lands. It
 * does not hold the edit back. Any new build field must therefore be added to both readers,
 * `utils/build5e/readBuild.ts` (with
 * `reader-cases.json`), or the first edit strips it from every stored build.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { PlayerCharacter } from '../../../types/index';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import { useDebouncedFieldCommit } from '../../../hooks/useDebouncedFieldCommit';

export type BuildChange = (build: MechanicalBuild) => MechanicalBuild;
/** Applies a change to the sheet's draft and schedules its commit. */
export type EditBuild = (change: BuildChange) => void;

interface DraftState {
  id: string;
  /** The stored build this draft was last compared with. */
  stored: MechanicalBuild;
  draft: MechanicalBuild;
}

export function useBuildDraft(
  pcId: string,
  stored: MechanicalBuild,
  onUpdate: (id: string, updatedData: Partial<PlayerCharacter>) => void,
): {
  build: MechanicalBuild;
  edit: EditBuild;
  flush: () => void;
  adopt: (next: MechanicalBuild) => void;
} {
  /** True from an edit until its commit leaves for the store. */
  const pending = useRef(false);
  const { commit, flush } = useDebouncedFieldCommit<PlayerCharacter>(pcId, (id, updates) => {
    pending.current = false;
    onUpdate(id, updates);
  });

  const [state, setState] = useState<DraftState>({ id: pcId, stored, draft: stored });
  let current = state;
  if (state.id !== pcId) {
    // Another character under the same mounted sheet: its stored build, none of the last one's edits.
    current = { id: pcId, stored, draft: stored };
    setState(current);
  } else if (state.stored !== stored) {
    current = { ...state, stored, draft: pending.current ? state.draft : stored };
    setState(current);
  }

  // The newest draft, for an edit that runs before the render of the one before it.
  const latest = useRef(current.draft);
  useLayoutEffect(() => {
    latest.current = current.draft;
  }, [current.draft]);

  const edit = useCallback<EditBuild>((change) => {
    const next = change(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    pending.current = true;
    setState((was) => ({ ...was, draft: next }));
    commit('mechanicalBuild', next);
  }, [commit]);

  const adopt = useCallback((next: MechanicalBuild) => {
    pending.current = false;
    latest.current = next;
    setState({ id: pcId, stored: next, draft: next });
  }, [pcId]);

  return { build: current.draft, edit, flush, adopt };
}
