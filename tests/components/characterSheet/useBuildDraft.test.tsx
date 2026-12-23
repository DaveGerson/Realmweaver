// @vitest-environment jsdom
/**
 * Plan S9a: the sheet edits a local draft build and commits the whole draft, debounced, as
 * `onUpdate(pc.id, { mechanicalBuild })`. Building each edit from the prop instead would lose
 * the first of two quick edits; committing without the id it was typed for would write one
 * character's edit onto another. Invented data only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import { setAbilityScore, setCombatNumber } from '../../../utils/build5e/editSheet';
import { readBuild } from '../../../utils/build5e/readBuild';
import { useBuildDraft } from '../../../components/editors/characterSheet/useBuildDraft';
import { sheetBuild } from '../../fixtures/build5e/sheetBuild';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

interface Props { id: string; stored: MechanicalBuild }

function setup(initial: Props) {
  const onUpdate = vi.fn();
  const view = renderHook((props: Props) => useBuildDraft(props.id, props.stored, onUpdate), { initialProps: initial });
  return { onUpdate, ...view };
}

describe('useBuildDraft', () => {
  it('starts as the stored build and commits nothing until an edit', () => {
    const stored = sheetBuild();
    const { result, onUpdate } = setup({ id: 'pc-a', stored });
    expect(result.current.build).toBe(stored);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('shows an edit at once and commits the whole draft once, after the debounce', () => {
    const stored = sheetBuild();
    const { result, onUpdate } = setup({ id: 'pc-a', stored });
    act(() => result.current.edit((b) => setCombatNumber(b, 'ac', 17)));
    expect(result.current.build.ac).toBe(17);
    expect(onUpdate).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(399); });
    expect(onUpdate).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith('pc-a', { mechanicalBuild: { ...stored, ac: 17, printed: { ...stored.printed, ac: 17 } } });
  });

  it('keeps both of two edits made before the first is committed, though the prop has not changed', () => {
    const stored = sheetBuild();
    const { result, onUpdate } = setup({ id: 'pc-a', stored });
    act(() => result.current.edit((b) => setCombatNumber(b, 'ac', 17)));
    act(() => { vi.advanceTimersByTime(100); });
    act(() => result.current.edit((b) => setAbilityScore(b, 'str', 18)));
    act(() => { vi.advanceTimersByTime(400); });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const sent = onUpdate.mock.calls[0][1].mechanicalBuild as MechanicalBuild;
    expect(sent.ac).toBe(17);
    expect(sent.abilities.str).toBe(18);
  });

  it('keeps both of two edits made in the same tick, before React has rendered the first', () => {
    const stored = sheetBuild();
    const { result, onUpdate } = setup({ id: 'pc-a', stored });
    act(() => {
      result.current.edit((b) => setCombatNumber(b, 'ac', 17));
      result.current.edit((b) => setAbilityScore(b, 'str', 18));
    });
    act(() => { vi.advanceTimersByTime(400); });
    const sent = onUpdate.mock.calls[0][1].mechanicalBuild as MechanicalBuild;
    expect([sent.ac, sent.abilities.str]).toEqual([17, 18]);
  });

  it('commits a pending edit against the id it was typed for when the sheet moves to another character', () => {
    const a = sheetBuild({ ac: 12 });
    const b = sheetBuild({ ac: 15 });
    const { result, onUpdate, rerender } = setup({ id: 'pc-a', stored: a });
    act(() => result.current.edit((build) => setCombatNumber(build, 'ac', 20)));
    rerender({ id: 'pc-b', stored: b });
    // Character A's edit went to character A, with A's build; nothing went to B.
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith('pc-a', { mechanicalBuild: { ...a, ac: 20, printed: { ...a.printed, ac: 20 } } });
    // The sheet now shows B as stored, not A's edit.
    expect(result.current.build).toBe(b);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    // And B's own edit goes to B, built from B.
    act(() => result.current.edit((build) => setCombatNumber(build, 'ac', 9)));
    act(() => { vi.advanceTimersByTime(400); });
    expect(onUpdate).toHaveBeenLastCalledWith('pc-b', { mechanicalBuild: { ...b, ac: 9, printed: { ...b.printed, ac: 9 } } });
  });

  it('commits a pending edit when the sheet closes', () => {
    const stored = sheetBuild();
    const { result, onUpdate, unmount } = setup({ id: 'pc-a', stored });
    act(() => result.current.edit((b) => setCombatNumber(b, 'hpMax', 40)));
    unmount();
    expect(onUpdate).toHaveBeenCalledWith('pc-a', { mechanicalBuild: { ...stored, hpMax: 40 } });
  });

  it('takes the stored build again once its own commit comes back', () => {
    const stored = sheetBuild();
    const { result, onUpdate, rerender } = setup({ id: 'pc-a', stored });
    act(() => result.current.edit((b) => setCombatNumber(b, 'ac', 17)));
    act(() => { vi.advanceTimersByTime(400); });
    const committed = onUpdate.mock.calls[0][1].mechanicalBuild as MechanicalBuild;
    // The store hands back a fresh read of what it kept.
    const echo = { ...committed };
    rerender({ id: 'pc-a', stored: echo });
    expect(result.current.build).toBe(echo);
  });

  it('follows a change to the stored build from elsewhere while nothing is pending', () => {
    const { result, rerender } = setup({ id: 'pc-a', stored: sheetBuild() });
    const elsewhere = sheetBuild({ hpMax: 99 });
    rerender({ id: 'pc-a', stored: elsewhere });
    expect(result.current.build).toBe(elsewhere);
  });

  it('keeps the draft over a change to the stored build while an edit is pending, then commits the draft', () => {
    const stored = sheetBuild();
    const { result, onUpdate, rerender } = setup({ id: 'pc-a', stored });
    act(() => result.current.edit((b) => setCombatNumber(b, 'ac', 17)));
    rerender({ id: 'pc-a', stored: sheetBuild({ hpMax: 99 }) });
    expect(result.current.build.ac).toBe(17);
    expect(result.current.build.hpMax).toBe(stored.hpMax);
    act(() => { vi.advanceTimersByTime(400); });
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('does not rebuild the draft when it renders again with the same stored build', () => {
    const stored = sheetBuild();
    const { result, rerender } = setup({ id: 'pc-a', stored });
    act(() => result.current.edit((b) => setCombatNumber(b, 'ac', 17)));
    rerender({ id: 'pc-a', stored });
    expect(result.current.build.ac).toBe(17);
  });
});

/**
 * The rule the hook's header states, pinned so it is a decision and not an accident: the draft is
 * seeded from `readBuild`'s normalized copy, and the first edit of anything commits that whole copy.
 * What `readBuild` left out (a line with a repeated id, a key it does not know) is gone for good then.
 * The sheet says so beforehand (CharacterSheet5e's unread-lines notice).
 */
describe('useBuildDraft: the first edit commits readBuild\'s normalized copy', () => {
  it('commits 4 features and no extra key for a stored build with a repeated feature id and an extra key', () => {
    const clean = sheetBuild();
    const raw = {
      ...clean,
      features: [...clean.features, { ...clean.features[0], name: 'A repeat of the first id' }],
      extraKey: { from: 'a newer version' },
    };
    expect(raw.features).toHaveLength(5);
    const stored = readBuild(raw) as MechanicalBuild;
    expect(stored.features).toHaveLength(4);

    const { result, onUpdate } = setup({ id: 'pc-a', stored });
    act(() => result.current.edit((b) => setCombatNumber(b, 'ac', 17)));
    act(() => { vi.advanceTimersByTime(400); });

    const sent = onUpdate.mock.calls[0][1].mechanicalBuild as MechanicalBuild;
    expect(sent.features).toHaveLength(4);
    expect(sent.features.map((feature) => feature.name)).not.toContain('A repeat of the first id');
    expect(sent).not.toHaveProperty('extraKey');
    expect(sent.ac).toBe(17);
  });
});
