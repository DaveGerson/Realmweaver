// @vitest-environment jsdom
/**
 * P13: the 5.5e sheet on a phone. The list tables are one markup that is a table from `md` up and a
 * stack of cards below it, switched by Tailwind's responsive classes, so jsdom (which applies no
 * CSS) sees the one DOM both layouts share: each row names its values with a label of its own, its
 * Edit and Remove buttons are in the row and at least 40px square below `md`, an empty value leaves
 * its pair out, and editing works on that same row. The measured layout (nothing off the screen, no
 * sideways scroll) is the phone step of e2e/aidm-play/sheet-character.spec.ts. The tab bar wraps
 * into a grid below `sm` and keeps its ARIA and keyboard behaviour. Invented data only.
 */
import React, { useMemo, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PlayerCharacter } from '../../../types/index';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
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
const { TabLayout } = await import('../../../components/common/TabLayout');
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

function renderSheet(pc: PlayerCharacter = sheetPc()) {
  const onUpdate = vi.fn<Update>();
  render(<Host initial={pc} onUpdate={onUpdate} />);
  return { onUpdate };
}

const settle = () => act(() => { vi.advanceTimersByTime(400); });
const open = (name: RegExp | string) => fireEvent.click(screen.getByRole('tab', { name }));
const panel = (name: string) => within(screen.getByRole('region', { name }));
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const committed = (onUpdate: ReturnType<typeof vi.fn<Update>>): MechanicalBuild => {
  const [, patch] = onUpdate.mock.calls.at(-1)!;
  return patch.mechanicalBuild as MechanicalBuild;
};
const dialog = (name: string | RegExp) => within(screen.getByRole('dialog', { name }));
const fill = (d: ReturnType<typeof dialog>, label: string, value: string) =>
  fireEvent.change(d.getByLabelText(label), { target: { value } });

/** The row of a line: the `tr` that holds its name. */
const rowOf = (region: ReturnType<typeof panel>, name: string, nth = 0): HTMLElement =>
  region.getAllByText(name)[nth].closest('tr') as HTMLElement;

/** The labels a row shows for its values on a phone, in order. */
const labelsIn = (row: HTMLElement): string[] =>
  [...row.querySelectorAll('[data-cell-label]')].map((label) => label.textContent ?? '');

/** The cell that carries `label`: its label and its value, as one text. */
const cellOf = (row: HTMLElement, label: string): HTMLElement => {
  const found = [...row.querySelectorAll('[data-cell-label]')].find((el) => el.textContent === label);
  if (!found) throw new Error(`No cell labelled ${label}`);
  return found.closest('td') as HTMLElement;
};

describe('a row of a list table, below md', () => {
  it('shows each value with its label, in the order of the columns', () => {
    renderSheet();
    open('Features');
    const row = rowOf(panel('Attacks and actions'), 'Quarterstaff');
    expect(labelsIn(row)).toEqual(['To hit', 'Damage', 'Notes']);
    expect(cellOf(row, 'To hit').textContent).toBe('To hit+1');
    expect(cellOf(row, 'Damage').textContent).toBe('Damage1d6 bludgeoning');
    expect(cellOf(row, 'Notes').textContent).toBe('NotesVersatile');
    expect(cellOf(row, 'Notes').className).not.toContain('max-md:sr-only');

    // A resource that has a note keeps its pair on the card.
    const resource = rowOf(panel('Resources'), 'Arcane Recovery');
    expect(labelsIn(resource)).toEqual(['Maximum', 'Recharges on', 'Note']);
    expect(cellOf(resource, 'Note').className).not.toContain('max-md:sr-only');
  });

  it('hides the pair of a value that is empty, visually only: the cell stays in the row', () => {
    renderSheet(sheetPc(sheetBuild({ attacks: [{ id: 'a-1', name: 'Dart', toHit: '+4', damage: '1d4 piercing', notes: '' }] })));
    open('Features');
    const row = rowOf(panel('Attacks and actions'), 'Dart');
    expect(cellOf(row, 'Notes').className).toContain('max-md:sr-only');
    expect(cellOf(row, 'Notes').className).not.toContain('max-md:hidden');
    expect(cellOf(row, 'Damage').className).not.toContain('max-md:sr-only');
  });

  it('keeps Edit and Remove in the row, named for the line, at least 40px square below md', () => {
    renderSheet();
    open('Features');
    const row = rowOf(panel('Attacks and actions'), 'Quarterstaff');
    const edit = within(row).getByRole('button', { name: 'Edit attack Quarterstaff' });
    const remove = within(row).getByRole('button', { name: 'Remove attack Quarterstaff' });
    for (const button of [edit, remove]) {
      expect(button.className).toContain('max-md:min-h-10');
      expect(button.className).toContain('max-md:min-w-10');
    }
    // They are the row's last cell, which becomes the card's foot below md.
    expect(edit.closest('td')).toBe(row.lastElementChild);
    expect(row.lastElementChild!.className).toContain('max-md:col-span-2');
  });

  it('is a stack of cards below md and a table from md up, with the table semantics kept', () => {
    renderSheet();
    open('Features');
    const region = panel('Attacks and actions');
    const table = region.getByRole('table');
    expect(table.className).toContain('max-md:block');
    expect(table.className).toContain('md:min-w-[32rem]');
    // The header row is for screen readers below md; the labels in the cells stand in for it.
    expect(table.querySelector('thead')!.className).toContain('max-md:sr-only');
    expect(region.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Name', 'To hit', 'Damage', 'Notes', 'Actions']);
    const row = rowOf(region, 'Quarterstaff');
    expect(row.className).toContain('max-md:grid');
    expect(row.className).toContain('max-md:grid-cols-2');
    expect(within(row).getAllByRole('cell')).toHaveLength(5);
    // The labels are for the eye: a screen reader already has the column header.
    for (const label of row.querySelectorAll('[data-cell-label]')) {
      expect(label.getAttribute('aria-hidden')).toBe('true');
      expect(label.className).toContain('md:hidden');
    }
  });

  it('edits the line on the same row: Edit opens its dialog, Save updates the row and the labels stay', () => {
    const { onUpdate } = renderSheet();
    open('Features');
    click('Edit attack Quarterstaff');
    fill(dialog('Edit Quarterstaff'), 'Damage', '1d8 bludgeoning');
    fill(dialog('Edit Quarterstaff'), 'Notes', '');
    fireEvent.click(dialog('Edit Quarterstaff').getByRole('button', { name: 'Save' }));
    const row = rowOf(panel('Attacks and actions'), 'Quarterstaff');
    expect(cellOf(row, 'Damage').textContent).toBe('Damage1d8 bludgeoning');
    expect(cellOf(row, 'Notes').className).toContain('max-md:sr-only');
    expect(within(row).getByText('edited')).toBeTruthy();
    settle();
    expect(committed(onUpdate).attacks).toEqual([{ ...sheetBuild().attacks[0], damage: '1d8 bludgeoning', notes: '', edited: true }]);
  });

  it('removes the line from its row, after asking', async () => {
    const { onUpdate } = renderSheet();
    open('Features');
    await act(async () => { click('Remove attack Quarterstaff'); });
    expect(screen.getByRole('dialog', { name: 'Remove attack' })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove' })); });
    expect(screen.getByText('No attacks listed.')).toBeTruthy();
    settle();
    expect(committed(onUpdate).attacks).toEqual([]);
  });
});

describe('a row with an empty cell keeps every cell under its own header', () => {
  /**
   * Below md a cell with no value is hidden from the eye, never from the tree: `display: none` would
   * take it out of the row and a screen reader would read every later cell under the previous
   * column's header (a Shield with no save or attack would read its casting time under "Save /
   * attack"). So every row of every table has one cell per header, and each value cell's label is
   * the header over it.
   */
  const tablesOf = (tab: RegExp | string) => {
    open(tab);
    return screen.getAllByRole('table');
  };

  it('has a cell for every header in every row of every table of the sheet, labelled as its header', () => {
    renderSheet();
    let rows = 0;
    for (const tab of ['Features', 'Spells', 'Inventory', /^Decisions/] as const) {
      for (const table of tablesOf(tab)) {
        const headers = within(table).getAllByRole('columnheader').map((header) => header.textContent);
        for (const row of within(table).getAllByRole('row').filter((candidate) => candidate.closest('tbody'))) {
          const cells = within(row).getAllByRole('cell');
          expect(cells.map((cell) => cell.querySelector('[data-cell-label]')?.textContent ?? null)).toEqual([
            null,
            ...headers.slice(1, -1),
            null,
          ]);
          rows += 1;
        }
      }
    }
    expect(rows).toBeGreaterThan(10);
  });

  it('keeps a spell’s casting time under Cast when its save or attack is empty', () => {
    renderSheet();
    open('Spells');
    const shield = rowOf(panel('1st level'), 'Shield');
    const headers = within(panel('1st level').getByRole('table')).getAllByRole('columnheader').map((header) => header.textContent);
    const cells = within(shield).getAllByRole('cell');
    const under = (header: string) => cells[headers.indexOf(header)];
    // Shield has no save or attack: its cell is there, empty and out of sight, not gone.
    expect(under('Save / attack').textContent).toBe('Save / attack');
    expect(under('Save / attack').className).toContain('max-md:sr-only');
    expect(under('Save / attack').className).not.toContain('max-md:hidden');
    expect(under('Cast').textContent).toBe('Cast1R');
    expect(under('Range').textContent).toBe('RangeSelf');
    expect(under('Notes').className).toContain('max-md:sr-only');
  });

  it('is never taken out of the tree: no cell of any row carries display none below md', () => {
    renderSheet();
    for (const tab of ['Features', 'Spells', 'Inventory', /^Decisions/] as const) {
      tablesOf(tab);
      expect(document.querySelector('td[class*="max-md:hidden"], td[class*="max-md:invisible"]')).toBeNull();
    }
  });
});

describe('after a line is removed, focus stays in its list', () => {
  const dart = (id: string, name: string) => ({ id, name, toHit: '+4', damage: '1d4 piercing', notes: '' });
  const threeAttacks = () => sheetPc(sheetBuild({ attacks: [dart('a-1', 'Alpha'), dart('a-2', 'Bravo'), dart('a-3', 'Charlie')] }));

  /** Removes a line the way the owner does: its button, then Remove in the confirmation. */
  async function removeLine(buttonName: string) {
    await act(async () => { click(buttonName); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove' })); });
  }
  const focused = () => (document.activeElement as HTMLElement | null)?.getAttribute('aria-label') ?? document.activeElement?.tagName;

  it('goes to the same button of the next row, wherever the removed row was', async () => {
    renderSheet(threeAttacks());
    open('Features');
    await removeLine('Remove attack Alpha');
    expect(focused()).toBe('Remove attack Bravo');
    await removeLine('Remove attack Bravo');
    expect(focused()).toBe('Remove attack Charlie');
  });

  it('goes to the row before it when the last row was removed', async () => {
    renderSheet(threeAttacks());
    open('Features');
    await removeLine('Remove attack Charlie');
    expect(focused()).toBe('Remove attack Bravo');
  });

  it('goes to the list’s Add button when no row is left', async () => {
    renderSheet();
    open('Features');
    await removeLine('Remove attack Quarterstaff');
    expect(screen.getByText('No attacks listed.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add attack' }));
  });

  it('does the same for a table of items, a panel that goes with its last row, a list of features, casting classes and slots', async () => {
    renderSheet(sheetPc(sheetBuild({
      features: [
        { id: 'f-1', group: 'class', name: 'Arcane Recovery', text: '' },
        { id: 'f-2', group: 'class', name: 'Spell Mastery', text: '' },
      ],
    })));
    open('Inventory');
    await removeLine('Remove item Backpack');
    expect(focused()).toBe('Remove item Ring of Tides');
    // Lighthouse Key is the only story item: its panel goes, and focus lands on Add item.
    await removeLine('Remove item Lighthouse Key');
    expect(screen.queryByRole('region', { name: 'Story items' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add item' }));

    open('Features');
    await removeLine('Remove feature Arcane Recovery');
    expect(focused()).toBe('Remove feature Spell Mastery');
    await removeLine('Remove feature Spell Mastery');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add feature' }));

    open('Spells');
    await removeLine('Remove casting class Wizard');
    expect(focused()).toBe('Remove casting class Warlock');
    // An ordinary slot's neighbour is the pact slot; the last pact slot leaves focus on Add spell slots.
    await removeLine('Remove spell slots 1st level');
    expect(focused()).toMatch(/^Remove pact slots /);
    await removeLine(focused() as string);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add spell slots' }));
  });

  it('is not moved when the owner says no', async () => {
    renderSheet(threeAttacks());
    open('Features');
    const button = screen.getByRole('button', { name: 'Remove attack Alpha' });
    await act(async () => { button.focus(); button.click(); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(document.activeElement).toBe(button);
  });
});

describe('the Inventory rows', () => {
  it('label Qty, Weight and Status, with the story item switch a finger can hit', () => {
    renderSheet();
    open('Inventory');
    const row = rowOf(panel('Carried'), 'Backpack');
    expect(labelsIn(row)).toEqual(['Qty', 'Weight', 'Status']);
    expect(cellOf(row, 'Weight').textContent).toBe('Weight5 lb.');
    const status = cellOf(row, 'Status');
    expect(within(status).getByText('equipped')).toBeTruthy();
    const toggle = within(status).getByRole('checkbox', { name: 'Story item: Backpack' });
    expect(toggle.className).toContain('max-md:h-5');
    expect(toggle.closest('label')!.className).toContain('max-md:min-h-10');
  });

  it('moves a line between the panels when the story item switch is ticked on its row', () => {
    const { onUpdate } = renderSheet();
    open('Inventory');
    fireEvent.click(within(rowOf(panel('Carried'), 'Backpack')).getByRole('checkbox', { name: 'Story item: Backpack' }));
    expect(panel('Story items').getByText('Backpack')).toBeTruthy();
    expect(within(panel('Carried').getByRole('table')).queryByText('Backpack')).toBeNull();
    settle();
    expect(committed(onUpdate).inventory.find((item) => item.name === 'Backpack')?.storyItem).toBe(true);
  });

  it('edits a quantity from the row and removes a line after asking', async () => {
    const { onUpdate } = renderSheet();
    open('Inventory');
    click('Edit item Backpack');
    fill(dialog('Edit Backpack'), 'Quantity', '2');
    fireEvent.click(dialog('Edit Backpack').getByRole('button', { name: 'Save' }));
    expect(cellOf(rowOf(panel('Carried'), 'Backpack'), 'Qty').textContent).toBe('Qty2');
    await act(async () => { click('Remove item Ring of Tides'); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove' })); });
    expect(within(panel('Carried').getByRole('table')).queryByText('Ring of Tides')).toBeNull();
    settle();
    expect(committed(onUpdate).inventory.map((item) => [item.name, item.quantity])).toEqual([['Backpack', 2], ['Lighthouse Key', 1]]);
  });
});

describe('the Spells rows', () => {
  it('label a casting class and each spell, and keep a spell printed twice apart for the buttons', () => {
    renderSheet();
    open('Spells');
    const casting = rowOf(panel('Spellcasting'), 'Wizard');
    expect(labelsIn(casting)).toEqual(['Ability', 'Spell save DC', 'Spell attack']);
    expect(cellOf(casting, 'Spell save DC').textContent).toBe('Spell save DC13');
    expect(within(casting).getByRole('button', { name: 'Edit casting class Wizard' }).className).toContain('max-md:min-h-10');

    const hex = rowOf(panel('1st level'), 'Hex', 0);
    expect(labelsIn(hex)).toEqual(['Held', 'From', 'Save / attack', 'Cast', 'Range', 'Comp.', 'Duration', 'Notes']);
    expect(cellOf(hex, 'Duration').textContent).toBe('DurationConc., 1 hr');
    expect(cellOf(hex, 'Notes').className).toContain('max-md:col-span-2');
    // Two Hex lines: the class each comes from tells their buttons apart.
    expect(within(hex).getByRole('button', { name: 'Edit spell Hex (Warlock)' })).toBeTruthy();
    expect(within(rowOf(panel('1st level'), 'Hex', 1)).getByRole('button', { name: 'Edit spell Hex (Fey Touched)' })).toBeTruthy();
    // A spell with no note leaves the note's pair out below md.
    expect(cellOf(rowOf(panel('Cantrips'), 'Fire Bolt'), 'Notes').className).toContain('max-md:sr-only');
  });

  it('edits a spell from its row and the filters and search stay at hand', () => {
    const { onUpdate } = renderSheet();
    open('Spells');
    click('Edit spell Shield');
    fill(dialog('Edit Shield'), 'Range', 'Self (new)');
    fireEvent.click(dialog('Edit Shield').getByRole('button', { name: 'Save' }));
    expect(cellOf(rowOf(panel('1st level'), 'Shield'), 'Range').textContent).toBe('RangeSelf (new)');
    expect(screen.getByRole('button', { name: /^Prepared \(/ }).className).toContain('max-md:min-h-10');
    expect(screen.getByRole('searchbox', { name: 'Find a spell' }).className).toContain('w-full');
    settle();
    expect(committed(onUpdate).spells.find((spell) => spell.name === 'Shield')?.range).toBe('Self (new)');
  });
});

describe('the Decisions checks, below md', () => {
  it('label Printed and Formula gives, and keep the printed number editable on its row', () => {
    const { onUpdate } = renderSheet();
    open(/^Decisions/);
    const row = rowOf(panel('Checks against the printed sheet'), 'Intelligence modifier');
    expect(labelsIn(row)).toEqual(['Printed', 'Formula gives']);
    expect(cellOf(row, 'Formula gives').textContent).toBe('Formula gives+3');
    const printed = within(row).getByLabelText('Printed Intelligence modifier') as HTMLInputElement;
    expect(printed.className).toContain('max-md:min-h-10');
    // Typing the formula's number and leaving the field settles the check: its row goes.
    fireEvent.focus(printed);
    fireEvent.change(printed, { target: { value: '+3' } });
    fireEvent.blur(printed);
    expect(screen.getByText('Every printed total matches its formula.')).toBeTruthy();
    settle();
    expect(committed(onUpdate).printed.abilityMods.int).toBe(3);
  });

  it('keep both buttons in the row, at least 40px tall below md, and Dismiss works from it', () => {
    const { onUpdate } = renderSheet(sheetPc(sheetBuild({ printed: { ...sheetBuild().printed, initiative: 4 } })));
    open(/^Decisions/);
    const row = rowOf(panel('Checks against the printed sheet'), 'Initiative');
    const formula = within(row).getByRole('button', { name: 'The PDF misprinted Initiative: use the formula' });
    const dismiss = within(row).getByRole('button', { name: 'Dismiss Initiative' });
    for (const button of [formula, dismiss]) expect(button.className).toContain('max-md:min-h-10');
    expect(formula.closest('td')).toBe(row.lastElementChild);
    fireEvent.click(dismiss);
    expect(screen.getByText('1 dismissed')).toBeTruthy();
    settle();
    expect(committed(onUpdate).dismissedChecks).toHaveLength(1);
  });

  it('give the issue buttons the same phone target', () => {
    renderSheet();
    open(/^Decisions/);
    for (const name of [/^Accept Tide-bound/, /^Settle Tide-bound/, /^Accept all/, /^Settle all/]) {
      expect(screen.getAllByRole('button', { name })[0].className).toContain('max-md:min-h-10');
    }
  });
});

describe('the tab bar', () => {
  const sheetTabs = () => screen.getByRole('tablist', { name: 'Character sheet sections' });

  it('lists all seven tabs in one tab list, in a grid three across below sm and the bar it always was from sm up', () => {
    renderSheet();
    expect(within(sheetTabs()).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Sheet', 'Features', 'Spells', 'Inventory', 'Story', 'Other systems', 'Decisions (4)',
    ]);
    expect(sheetTabs().className).toContain('grid-cols-3');
    expect(sheetTabs().className).toContain('sm:flex');
    expect(sheetTabs().className).toContain('sm:min-w-max');
  });

  it('keeps its ARIA: the open tab is selected and in the tab order, and each tab controls its panel', () => {
    renderSheet();
    const tabs = within(sheetTabs()).getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false']);
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1]);
    for (const tab of tabs) {
      expect(document.getElementById(tab.getAttribute('aria-controls')!)?.getAttribute('role')).toBe('tabpanel');
    }
    expect(sheetTabs().getAttribute('aria-orientation')).toBe('horizontal');
  });

  it('keeps its keys: the arrows, Home and End move the open tab and focus', () => {
    renderSheet();
    const tab = (name: RegExp) => within(sheetTabs()).getByRole('tab', { name });
    fireEvent.keyDown(tab(/^Sheet/), { key: 'ArrowRight' });
    expect(tab(/^Features/).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab(/^Features/));
    fireEvent.keyDown(tab(/^Features/), { key: 'End' });
    expect(tab(/^Decisions/).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab(/^Decisions/));
    fireEvent.keyDown(tab(/^Decisions/), { key: 'ArrowRight' });
    expect(tab(/^Sheet/).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tab(/^Sheet/), { key: 'ArrowLeft' });
    expect(tab(/^Decisions/).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tab(/^Decisions/), { key: 'Home' });
    expect(tab(/^Sheet/).getAttribute('aria-selected')).toBe('true');
  });

  it('leaves every other editor’s bar as it was: a scrolling row unless the grid is asked for', () => {
    const tabs = [{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }];
    render(<TabLayout tabs={tabs} activeTab="a" onTabChange={() => {}} label="Plain bar">{null}</TabLayout>);
    const bar = screen.getByRole('tablist', { name: 'Plain bar' });
    expect(bar.className).toContain('min-w-max');
    expect(bar.className).not.toContain('grid');
    expect(bar.parentElement!.className).toContain('overflow-x-auto');
  });
});
