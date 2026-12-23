// @vitest-environment jsdom
/**
 * Plan S9c: the Decisions tab settles things. Each open issue can be settled (and a settled one
 * reopened); an issue that proposes something can be accepted, alone or a whole group at a time,
 * and accepting an unplaced line adds its text as a feature; a prepared caster's issue is settled
 * with a spell picker that shows how many spells are prepared. Every action applies to the
 * sheet's draft and commits, debounced, as `onUpdate(pc.id, { mechanicalBuild })`. Invented data
 * only (tests/fixtures/build5e/sheetBuild.ts).
 */
import React, { useMemo, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PlayerCharacter } from '../../../types/index';
import type { BuildIssue, MechanicalBuild } from '../../../types/MechanicalBuild';
import { readBuild } from '../../../utils/build5e/readBuild';
import { sheetBuild, sheetPc } from '../../fixtures/build5e/sheetBuild';

const storeState = { campaigns: [], activeCampaignId: null, saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' };
vi.mock('@/services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
  },
}));

const { CharacterSheet5e } = await import('../../../components/editors/characterSheet/CharacterSheet5e');
const { ConfirmDialogProvider } = await import('../../../hooks/useConfirmDialog');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

type Update = (id: string, patch: Partial<PlayerCharacter>) => void;

/** The sheet as the editor hosts it: the PC lives in state and a commit comes back as a new prop. */
function Host({ initial, onUpdate }: { initial: PlayerCharacter; onUpdate: Update }) {
  const [pc, setPc] = useState(initial);
  const build = useMemo(() => readBuild(pc.mechanicalBuild) as MechanicalBuild, [pc.mechanicalBuild]);
  return (
    <ConfirmDialogProvider>
      <CharacterSheet5e
        pc={pc}
        build={build}
        onUpdate={(id, patch) => {
          onUpdate(id, patch);
          setPc((was) => ({ ...was, ...patch }));
        }}
        onDelete={() => {}}
      />
    </ConfirmDialogProvider>
  );
}

function openDecisions(build: MechanicalBuild = sheetBuild()) {
  const onUpdate = vi.fn<Update>();
  const view = render(<Host initial={sheetPc(build)} onUpdate={onUpdate} />);
  fireEvent.click(screen.getByRole('tab', { name: /^Decisions/ }));
  return { onUpdate, ...view };
}

const settle = () => act(() => { vi.advanceTimersByTime(400); });
const panel = (name: string) => screen.getByRole('region', { name });
const needs = () => within(panel('Needs your decision'));
const rowOf = (text: string) => needs().getByText(text).closest('li') as HTMLElement;
const committed = (onUpdate: ReturnType<typeof vi.fn<Update>>, call = -1): MechanicalBuild =>
  onUpdate.mock.calls.at(call)![1].mechanicalBuild as MechanicalBuild;
const issueOf = (build: MechanicalBuild, id: string): BuildIssue => build.issues.find((i) => i.id === id)!;

const PREPARED = 'Choose the Wizard’s prepared spells.';
/** A spell's checkbox name starts with the spell's name; the rest says always prepared, the book, the place. */
const spellNamed = (name: string) => new RegExp(`^${name}(,|$)`);
const unplaced = (id: string, detail: string, extra: Partial<BuildIssue> = {}): BuildIssue => ({
  id, kind: 'unplaced', category: 'source_missing', path: 'p3 l40', source: 'p3 l40', detail, status: 'open', ...extra,
});

describe('settling an issue', () => {
  it('settles one issue: it leaves the open list for the settled one, the tab count drops, and the whole build commits', () => {
    const { onUpdate } = openDecisions();
    expect(screen.getByRole('tab', { name: 'Decisions (4)' })).toBeTruthy();
    fireEvent.click(within(rowOf('The Warlock subclass is not printed.')).getByRole('button', { name: /^Settle/ }));

    expect(needs().queryByRole('heading', { name: 'Missing from the source' })).toBeNull();
    expect(needs().getByText('2 settled')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Decisions (3)' })).toBeTruthy();

    expect(onUpdate).not.toHaveBeenCalled();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toBe('pc-sheet-1');
    expect(Object.keys(onUpdate.mock.calls[0][1])).toEqual(['mechanicalBuild']);
    expect(committed(onUpdate)).toEqual({
      ...sheetBuild(),
      issues: sheetBuild().issues.map((i) => (i.id === 'bl-issue-1' ? { ...i, status: 'settled' } : i)),
    });
  });

  it('reopens a settled issue from the settled list', () => {
    const { onUpdate } = openDecisions();
    const settled = needs().getByText('1 settled').closest('details') as HTMLElement;
    fireEvent.click(within(settled).getByRole('button', { name: /^Reopen/ }));
    expect(needs().queryByText('1 settled')).toBeNull();
    expect(needs().getByText('Two hit point totals are printed.')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Decisions (5)' })).toBeTruthy();
    settle();
    expect(issueOf(committed(onUpdate), 'bl-issue-4').status).toBe('open');
  });

  it('lets every issue be settled, so nothing stays on the list for good', () => {
    openDecisions();
    for (const text of ['The Warlock subclass is not printed.', 'Tide-bound: Mirror of Salt']) {
      fireEvent.click(within(rowOf(text)).getByRole('button', { name: /^Settle/ }));
    }
    fireEvent.click(within(rowOf(PREPARED)).getByRole('button', { name: /^Choose Wizard spells/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Settle with/ }));
    expect(screen.getByText('Nothing needs your decision.')).toBeTruthy();
  });
});

describe('accepting an issue', () => {
  it('adds an unplaced line\'s text as a feature in group "other", settles the issue, and commits both together', () => {
    const { onUpdate } = openDecisions();
    const row = rowOf('Tide-bound: Mirror of Salt');
    expect(within(row).getByText('Proposed: Add as a feature.')).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: /^Accept/ }));
    settle();

    const build = committed(onUpdate);
    expect(issueOf(build, 'bl-issue-3').status).toBe('settled');
    const added = build.features.at(-1)!;
    expect(added).toMatchObject({ group: 'other', name: 'Tide-bound: Mirror of Salt', text: 'Tide-bound: Mirror of Salt', source: 'p3 l40' });
    expect(build.features).toHaveLength(sheetBuild().features.length + 1);
  });

  it('shows the accepted line on the Features tab', () => {
    openDecisions();
    fireEvent.click(within(rowOf('Tide-bound: Mirror of Salt')).getByRole('button', { name: /^Accept/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Features' }));
    expect(screen.getAllByText('Tide-bound: Mirror of Salt').length).toBeGreaterThan(0);
  });

  const withProposal: BuildIssue = {
    id: 'g', kind: 'manifest-gap', category: 'edition_ambiguous', path: 'classes[0]', detail: 'Edition unclear.', proposal: 'Treat as 2024.', status: 'open',
  };

  it('offers Accept only on an unplaced line: a proposal on any other kind has nothing for Accept to apply', () => {
    openDecisions(sheetBuild({ issues: [...sheetBuild().issues, withProposal] }));
    expect(within(rowOf('Tide-bound: Mirror of Salt')).getByRole('button', { name: /^Accept/ })).toBeTruthy();
    expect(within(rowOf('Edition unclear.')).queryByRole('button', { name: /^Accept/ })).toBeNull();
    expect(within(rowOf('The Warlock subclass is not printed.')).queryByRole('button', { name: /^Accept/ })).toBeNull();
    expect(within(rowOf(PREPARED)).queryByRole('button', { name: /^Accept/ })).toBeNull();
  });

  it('shows another kind\'s proposal as a suggestion that settling does not apply, and Settle leaves the sheet\'s lines alone', () => {
    const base = sheetBuild({ issues: [withProposal] });
    const { onUpdate } = openDecisions(base);
    const row = rowOf('Edition unclear.');
    expect(within(row).queryByText(/^Proposed:/)).toBeNull();
    expect(within(row).getByText(/Suggested: Treat as 2024\./)).toBeTruthy();
    expect(within(row).getByText(/does not change the sheet/i)).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: /^Settle/ }));
    settle();
    expect(committed(onUpdate)).toEqual({ ...base, issues: [{ ...withProposal, status: 'settled' }] });
  });

  it('keeps the "Proposed" wording for an unplaced line, which Accept does apply', () => {
    openDecisions();
    expect(within(rowOf('Tide-bound: Mirror of Salt')).getByText('Proposed: Add as a feature.')).toBeTruthy();
    expect(within(rowOf('Tide-bound: Mirror of Salt')).queryByText(/Suggested:/)).toBeNull();
  });
});

describe('accepting a group', () => {
  const twoUnplaced = (): MechanicalBuild => sheetBuild({
    issues: [
      unplaced('a', 'Alpha line', { path: 'p3 l41', source: 'p3 l41' }),
      unplaced('b', 'Beta line', { path: 'p3 l42', source: 'p3 l42' }),
      { id: 'g', kind: 'manifest-gap', category: 'source_missing', path: 'x', detail: 'No proposal here.', status: 'open' },
      unplaced('c', 'Gamma line', { category: 'choice_missing', path: 'p3 l43', source: 'p3 l43' }),
    ],
  });
  const group = (name: string) => within(screen.getByRole('group', { name }));

  it('accepts every acceptable issue in the group in one click, and leaves the other groups alone', () => {
    const { onUpdate } = openDecisions(twoUnplaced());
    const accept = group('Missing from the source').getByRole('button', { name: 'Accept all 2 in Missing from the source' });
    expect(accept.textContent).toBe('Accept all (2)');
    fireEvent.click(accept);
    settle();

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const build = committed(onUpdate);
    expect(build.issues.map((i) => [i.id, i.status])).toEqual([['a', 'settled'], ['b', 'settled'], ['g', 'open'], ['c', 'open']]);
    expect(build.features.slice(sheetBuild().features.length).map((f) => [f.text, f.source, f.group])).toEqual([
      ['Alpha line', 'p3 l41', 'other'],
      ['Beta line', 'p3 l42', 'other'],
    ]);
    // The issue with no proposal stays; the other group is untouched.
    expect(needs().getByText('No proposal here.')).toBeTruthy();
    expect(group('A choice is open').getByRole('button', { name: 'Accept all 1 in A choice is open' })).toBeTruthy();
  });

  it('has no "Accept all" for a group with nothing to accept (a prepared-spell choice is settled with its picker)', () => {
    openDecisions();
    expect(group('A choice is open').queryByRole('button', { name: /^Accept all/ })).toBeNull();
    expect(group('Missing from the source').queryByRole('button', { name: /^Accept all/ })).toBeNull();
    expect(group('How it works together is not settled').getByRole('button', { name: /^Accept all 1 in/ })).toBeTruthy();
  });

  it('counts only what is left after an issue in the group is accepted on its own', () => {
    openDecisions(twoUnplaced());
    fireEvent.click(within(rowOf('Alpha line')).getByRole('button', { name: /^Accept/ }));
    expect(group('Missing from the source').getByRole('button', { name: 'Accept all 1 in Missing from the source' })).toBeTruthy();
  });
});

describe('settling a group', () => {
  /** Fourteen manifest gaps (none can be accepted), a prepared issue and an unplaced line in one group; one more issue in another. */
  const gaps = (n: number): BuildIssue[] => Array.from({ length: n }, (_, i) => ({
    id: `gap-${i + 1}`, kind: 'manifest-gap' as const, category: 'unsupported_rule' as const, path: `spells[${i}]`, detail: `Always-prepared spell ${i + 1}.`, status: 'open' as const,
  }));
  const build = (): MechanicalBuild => sheetBuild({
    issues: [
      ...gaps(14),
      { id: 'p', kind: 'prepared', category: 'unsupported_rule', path: 'spells.Wizard', detail: 'Choose the Wizard’s prepared spells.', status: 'open' },
      unplaced('u', 'An unplaced line', { category: 'unsupported_rule', path: 'p3 l44', source: 'p3 l44' }),
      { id: 'elsewhere', kind: 'manifest-gap', category: 'source_missing', path: 'x', detail: 'Elsewhere.', status: 'open' },
    ],
  });
  const group = (name: string) => within(screen.getByRole('group', { name }));
  const RULES = 'The rules engine does not support it';

  it('settles every issue of the group in one click, one commit, except the prepared one', () => {
    const { onUpdate } = openDecisions(build());
    expect(screen.getByRole('tab', { name: 'Decisions (18)' })).toBeTruthy(); // 17 open issues + 1 live check
    const button = group(RULES).getByRole('button', { name: 'Settle all 15 in The rules engine does not support it' });
    expect(button.textContent).toBe('Settle all (15)');
    fireEvent.click(button);

    expect(screen.getByRole('tab', { name: 'Decisions (3)' })).toBeTruthy(); // 15 fewer: the prepared issue, "Elsewhere" and the live check are left
    expect(screen.queryByText('Always-prepared spell 3.')).not.toBeNull(); // now in the settled list
    settle();

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const committedBuild = committed(onUpdate);
    expect(committedBuild.issues.filter((i) => i.category === 'unsupported_rule').map((i) => [i.id, i.status]).filter(([, status]) => status === 'open')).toEqual([['p', 'open']]);
    expect(issueOf(committedBuild, 'u').status).toBe('settled');
    expect(issueOf(committedBuild, 'elsewhere').status).toBe('open');
    // Settling is not accepting: the unplaced line is not turned into a feature.
    expect(committedBuild.features).toEqual(sheetBuild().features);
  });

  it('leaves the prepared issue open, with its picker, in the group', () => {
    openDecisions(build());
    fireEvent.click(within(group(RULES).getByRole('button', { name: /^Settle all/ }).closest('[role="group"]') as HTMLElement).getByRole('button', { name: /^Choose Wizard spells/ }));
    expect(screen.getByRole('region', { name: 'Prepared spells: Wizard' })).toBeTruthy();
  });

  it('offers Settle all beside Accept all, and none for a group with only a prepared issue', () => {
    openDecisions();
    const together = within(screen.getByRole('group', { name: 'How it works together is not settled' }));
    expect(together.getByRole('button', { name: 'Accept all 1 in How it works together is not settled' })).toBeTruthy();
    expect(together.getByRole('button', { name: 'Settle all 1 in How it works together is not settled' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Missing from the source' })).getByRole('button', { name: 'Settle all 1 in Missing from the source' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'A choice is open' })).queryByRole('button', { name: /^Settle all/ })).toBeNull();
  });

  it('counts only what is left after one issue in the group is settled on its own, and a settled one can be reopened', () => {
    openDecisions(build());
    fireEvent.click(within(rowOf('Always-prepared spell 1.')).getByRole('button', { name: /^Settle/ }));
    expect(group(RULES).getByRole('button', { name: `Settle all 14 in ${RULES}` })).toBeTruthy();
    fireEvent.click(group(RULES).getByRole('button', { name: /^Settle all 14/ }));
    const settledList = needs().getByText(/settled$/).closest('details') as HTMLElement;
    fireEvent.click(within(settledList).getByRole('button', { name: /^Reopen Always-prepared spell 5/ }));
    expect(group(RULES).getByRole('button', { name: `Settle all 1 in ${RULES}` })).toBeTruthy();
  });
});

describe('a prepared caster\'s spell picker', () => {
  const choose = () => fireEvent.click(within(rowOf(PREPARED)).getByRole('button', { name: /^Choose Wizard spells/ }));
  const picker = () => screen.getByRole('region', { name: 'Prepared spells: Wizard' });
  const box = (name: string) => within(picker()).getByRole('checkbox', { name: spellNamed(name) }) as HTMLInputElement;

  it('stays closed until asked for, then lists the class\'s spells above cantrip level by level, with the count of prepared ones', () => {
    openDecisions();
    expect(screen.queryByRole('region', { name: 'Prepared spells: Wizard' })).toBeNull();
    const button = within(rowOf(PREPARED)).getByRole('button', { name: /^Choose Wizard spells/ });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');

    expect(within(picker()).getByText('1 prepared')).toBeTruthy();
    expect(within(picker()).getByRole('group', { name: '1st level' })).toBeTruthy();
    expect(within(picker()).getByRole('group', { name: '2nd level' })).toBeTruthy();
    expect(box('Shield').checked).toBe(true);
    expect(box('Magic Missile').checked).toBe(false);
    expect(box('Moonlit Ward').checked).toBe(false);
    // Not a cantrip, not another class's spell.
    expect(within(picker()).queryByRole('checkbox', { name: spellNamed('Fire Bolt') })).toBeNull();
    expect(within(picker()).queryByRole('checkbox', { name: spellNamed('Hex') })).toBeNull();
  });

  it('prepares and unprepares spells as they are ticked, the count following at once', () => {
    openDecisions();
    choose();
    fireEvent.click(box('Magic Missile'));
    expect(box('Magic Missile').checked).toBe(true);
    expect(within(picker()).getByText('2 prepared')).toBeTruthy();
    fireEvent.click(box('Shield'));
    expect(within(picker()).getByText('1 prepared')).toBeTruthy();
    fireEvent.click(box('Shield'));
    expect(within(picker()).getByText('2 prepared')).toBeTruthy();
  });

  it('shows an always-prepared spell ticked and fixed, and counts it apart', () => {
    const base = sheetBuild();
    openDecisions(sheetBuild({ spells: base.spells.map((s) => (s.id === 'bl-spell-6' ? { ...s, state: 'always' as const } : s)) }));
    choose();
    expect(box('Moonlit Ward').checked).toBe(true);
    expect(box('Moonlit Ward').disabled).toBe(true);
    expect(within(picker()).getByText('1 prepared')).toBeTruthy();
    expect(within(picker()).getByText(/1 always prepared/)).toBeTruthy();
  });

  it('settles the class\'s issue with the choice made, and commits the spells and the issue together', () => {
    const { onUpdate } = openDecisions();
    choose();
    fireEvent.click(box('Magic Missile'));
    fireEvent.click(within(picker()).getByRole('button', { name: 'Settle with 2 prepared' }));

    // The issue moves to the settled list; the picker goes with it.
    expect(screen.queryByRole('region', { name: 'Prepared spells: Wizard' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Decisions (3)' })).toBeTruthy();
    settle();

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const build = committed(onUpdate);
    expect(issueOf(build, 'bl-issue-2').status).toBe('settled');
    expect(build.spells.map((s) => [s.id, s.state])).toEqual([
      ['bl-spell-1', 'always'], ['bl-spell-2', 'prepared'], ['bl-spell-3', 'prepared'],
      ['bl-spell-4', 'listed'], ['bl-spell-5', 'always'], ['bl-spell-6', 'listed'],
    ]);
    expect(build.spells.find((s) => s.id === 'bl-spell-3')).toMatchObject({ edited: true, source: 'p3 l9' });
    // A spell the owner did not touch is exactly as it was.
    expect(build.spells.find((s) => s.id === 'bl-spell-6')).toEqual(sheetBuild().spells.find((s) => s.id === 'bl-spell-6'));
  });

  it('can settle with nothing prepared, and says so', () => {
    const base = sheetBuild();
    const { onUpdate } = openDecisions(sheetBuild({ spells: base.spells.map((s) => (s.state === 'prepared' ? { ...s, state: 'listed' as const } : s)) }));
    choose();
    fireEvent.click(within(picker()).getByRole('button', { name: 'Settle with none prepared' }));
    settle();
    expect(issueOf(committed(onUpdate), 'bl-issue-2').status).toBe('settled');
  });

  it('finds a spell by name, and can show only the prepared ones', () => {
    openDecisions();
    choose();
    fireEvent.change(within(picker()).getByLabelText('Find a Wizard spell'), { target: { value: 'moon' } });
    expect(within(picker()).queryByRole('checkbox', { name: spellNamed('Shield') })).toBeNull();
    expect(box('Moonlit Ward')).toBeTruthy();
    fireEvent.change(within(picker()).getByLabelText('Find a Wizard spell'), { target: { value: 'nothing like this' } });
    expect(within(picker()).getByText('No spell matches.')).toBeTruthy();
    fireEvent.change(within(picker()).getByLabelText('Find a Wizard spell'), { target: { value: '' } });
    fireEvent.click(within(picker()).getByRole('button', { name: 'Prepared' }));
    expect(box('Shield')).toBeTruthy();
    expect(within(picker()).queryByRole('checkbox', { name: spellNamed('Magic Missile') })).toBeNull();
  });

  it('in the "Prepared" view, a spell that is unticked leaves the view and the count follows', () => {
    openDecisions();
    choose();
    fireEvent.click(within(picker()).getByRole('button', { name: 'Prepared' }));
    expect(within(picker()).getByRole('button', { name: 'Prepared' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(picker()).getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(box('Shield'));
    expect(within(picker()).queryByRole('checkbox', { name: spellNamed('Shield') })).toBeNull();
    expect(within(picker()).getByText('0 prepared')).toBeTruthy();
  });

  it('works for a second prepared caster in the same build, each class with its own picker and its own issue', () => {
    const base = sheetBuild();
    const second: BuildIssue = {
      id: 'bl-issue-9', kind: 'prepared', category: 'choice_missing', path: 'spells.Warlock', detail: 'Choose the Warlock’s prepared spells.', status: 'open',
    };
    const { onUpdate } = openDecisions(sheetBuild({ issues: [...base.issues, second] }));
    fireEvent.click(within(rowOf('Choose the Warlock’s prepared spells.')).getByRole('button', { name: /^Choose Warlock spells/ }));
    const warlock = screen.getByRole('region', { name: 'Prepared spells: Warlock' });
    expect(within(warlock).getByText('0 prepared')).toBeTruthy();
    fireEvent.click(within(warlock).getByRole('checkbox', { name: spellNamed('Hex') }));
    fireEvent.click(within(warlock).getByRole('button', { name: 'Settle with 1 prepared' }));
    settle();
    const build = committed(onUpdate);
    expect(issueOf(build, 'bl-issue-9').status).toBe('settled');
    expect(issueOf(build, 'bl-issue-2').status).toBe('open');
    expect(build.spells.find((s) => s.id === 'bl-spell-4')?.state).toBe('prepared');
    expect(build.spells.find((s) => s.id === 'bl-spell-2')?.state).toBe('prepared');
  });

  it('says so when the issue names no casting class, and settles it plainly', () => {
    const base = sheetBuild();
    const vague = base.issues.map((i) => (i.id === 'bl-issue-2' ? { ...i, path: 'spells', detail: 'Choose some prepared spells.' } : i));
    const { onUpdate } = openDecisions(sheetBuild({ issues: vague }));
    const row = rowOf('Choose some prepared spells.');
    expect(within(row).queryByRole('button', { name: /^Choose Wizard spells/ })).toBeNull();
    expect(within(row).getByText(/which class/i)).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: /^Settle/ }));
    settle();
    expect(issueOf(committed(onUpdate), 'bl-issue-2').status).toBe('settled');
  });

  it('names each checkbox by its spell, whether it is always prepared, and its book', () => {
    const base = sheetBuild();
    openDecisions(sheetBuild({ spells: base.spells.map((s) => (s.id === 'bl-spell-6' ? { ...s, state: 'always' as const } : s)) }));
    choose();
    expect(within(picker()).getByRole('checkbox', { name: 'Shield, PHB-2024 306' })).toBeTruthy();
    expect(within(picker()).getByRole('checkbox', { name: 'Moonlit Ward, always prepared, TCoE 40' })).toBeTruthy();
  });

  it('tells two lines with the same name and book apart by their place in the PDF', () => {
    const base = sheetBuild();
    const twin = { ...base.spells.find((s) => s.id === 'bl-spell-3')!, id: 'bl-spell-3b', source: 'p3 l31' };
    openDecisions(sheetBuild({ spells: [...base.spells, twin] }));
    choose();
    const boxes = within(picker()).getAllByRole('checkbox', { name: /^Magic Missile/ });
    expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Magic Missile, PHB-2024 257, p3 l9',
      'Magic Missile, PHB-2024 257, p3 l31',
    ]);
    // A name that is printed once stays short.
    expect(within(picker()).getByRole('checkbox', { name: 'Shield, PHB-2024 306' })).toBeTruthy();
  });

  it('names its button after the class, so two casters with the same count are told apart', () => {
    const base = sheetBuild();
    const second: BuildIssue = {
      id: 'bl-issue-9', kind: 'prepared', category: 'choice_missing', path: 'spells.Warlock', detail: 'Choose the Warlock’s prepared spells.', status: 'open',
    };
    const none = base.spells.map((s) => (s.state === 'prepared' ? { ...s, state: 'listed' as const } : s));
    openDecisions(sheetBuild({ issues: [...base.issues, second], spells: none }));
    expect(within(rowOf(PREPARED)).getByRole('button', { name: 'Choose Wizard spells (0 prepared)' })).toBeTruthy();
    expect(within(rowOf('Choose the Warlock’s prepared spells.')).getByRole('button', { name: 'Choose Warlock spells (0 prepared)' })).toBeTruthy();
  });

  it('says so when the class has no spells to choose among', () => {
    const base = sheetBuild();
    openDecisions(sheetBuild({ spells: base.spells.filter((s) => s.from !== 'Wizard') }));
    choose();
    expect(within(picker()).getByText('No Wizard spells are listed.')).toBeTruthy();
    expect(within(picker()).getByRole('button', { name: 'Settle with none prepared' })).toBeTruthy();
  });
});

describe('several actions in a row', () => {
  it('lands them all in one commit when they come within the debounce', () => {
    const { onUpdate } = openDecisions();
    fireEvent.click(within(rowOf('Tide-bound: Mirror of Salt')).getByRole('button', { name: /^Accept/ }));
    fireEvent.click(within(rowOf('The Warlock subclass is not printed.')).getByRole('button', { name: /^Settle/ }));
    fireEvent.click(within(rowOf(PREPARED)).getByRole('button', { name: /^Choose Wizard spells/ }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Prepared spells: Wizard' })).getByRole('checkbox', { name: spellNamed('Moonlit Ward') }));
    settle();

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const build = committed(onUpdate);
    expect(issueOf(build, 'bl-issue-3').status).toBe('settled');
    expect(issueOf(build, 'bl-issue-1').status).toBe('settled');
    expect(issueOf(build, 'bl-issue-2').status).toBe('open');
    expect(build.features.at(-1)?.text).toBe('Tide-bound: Mirror of Salt');
    expect(build.spells.find((s) => s.id === 'bl-spell-6')?.state).toBe('prepared');
  });
});

describe('Checks against the printed sheet', () => {
  it('a check the engine never plays has no Use the formula', () => {
    const base = sheetBuild();
    openDecisions(
      sheetBuild({
        printed: {
          ...base.printed,
          proficiencyBonus: 3,
          abilityMods: { int: 4, dex: 2 },
          passives: { perception: 14 },
          initiative: 4,
        },
      }),
    );
    const checks = within(panel('Checks against the printed sheet'));

    for (const label of ['Proficiency bonus', 'Intelligence modifier', 'Passive Perception']) {
      const row = checks.getByText(label).closest('tr') as HTMLElement;
      expect(within(row).getByText('shown for checking: the game uses the formula')).toBeTruthy();
      expect(within(row).queryByRole('button', { name: /use the formula/i })).toBeNull();
      expect(within(row).getByRole('button', { name: `Dismiss ${label}` })).toBeTruthy();
    }

    const initiativeRow = checks.getByText('Initiative').closest('tr') as HTMLElement;
    expect(within(initiativeRow).getByRole('button', { name: 'The PDF misprinted Initiative: use the formula' })).toBeTruthy();
    expect(within(initiativeRow).getByRole('button', { name: 'Dismiss Initiative' })).toBeTruthy();
  });
});
