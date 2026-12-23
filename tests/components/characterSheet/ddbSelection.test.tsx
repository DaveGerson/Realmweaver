// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DdbRefreshPanel } from '../../../components/editors/characterSheet/DdbRefreshPanel';
import { createDdbDraft } from '../../../utils/build5e/ddb/create';
import { sheetBuild } from '../../fixtures/build5e/sheetBuild';

afterEach(cleanup);

const name = 'Test Wizard';
const build = sheetBuild({ xp: 3200 });
const input = {
  name, id: 4, currentXp: 2700,
  classes: [{ id: 7, definition: { name: 'Wizard' }, level: 3 }, { definition: { name: 'Warlock' }, level: 1 }],
  inventory: [{ id: 4, equipped: false, definition: { name: 'Backpack' } }],
  classSpells: [{ characterClassId: 7, spells: [
    { id: 1, definition: { name: 'Shield', level: 1 }, prepared: false },
    { id: 2, definition: { name: 'Magic Missile', level: 1 }, prepared: true },
  ] }],
  actions: { class: [{ id: 6, name: 'Boon', limitedUse: { maxUses: 4, numberUsed: 1 } }] },
};

async function preview() {
  const onApply = vi.fn();
  const { rerender } = render(<DdbRefreshPanel name={name} build={build} initialLink="" onApply={onApply} />);
  fireEvent.click(screen.getByText('Use a local JSON file or paste JSON'));
  fireEvent.change(screen.getByLabelText('Paste character JSON'), { target: { value: JSON.stringify(input) } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview JSON' }));
  const apply = await screen.findByRole<HTMLButtonElement>('button', { name: 'Apply to draft' });
  return { onApply, apply, rerender };
}

describe('D&D Beyond field review', () => {
  it('protects a newer game from a stale export while still accepting a missing counter', async () => {
    const { onApply, apply } = await preview();
    expect(apply.disabled).toBe(true);
    expect(screen.getByText(/Kept local XP/)).toBeTruthy();
    const shield = screen.getByRole<HTMLInputElement>('checkbox', { name: /Shield.*prepared.*listed/ });
    expect(shield.checked).toBe(false);
    fireEvent.click(screen.getByRole('checkbox', { name: /Boon.*3 of 4/ }));
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledOnce();
    expect(onApply.mock.calls[0][0].build).toEqual({
      ...build, counters: [{ id: 'ddb-counter-6', name: 'Boon', current: 3, max: 4, recharge: 'none' }],
    });
  });

  it('supports bulk and group review and invalidates choices when the sheet changes', async () => {
    const { onApply, apply, rerender } = await preview();
    const confirmation = screen.getByRole<HTMLInputElement>('checkbox', { name: /Confirm Wizard/ });
    expect(confirmation.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(confirmation.checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clear spell changes' }));
    expect(confirmation.checked).toBe(false);
    expect(confirmation.disabled).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Backpack/ }).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(apply.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Select spell changes' }));
    expect(confirmation.checked).toBe(false);
    expect(confirmation.disabled).toBe(false);
    rerender(<DdbRefreshPanel name={name} build={{ ...build, xp: 3600 }} initialLink="" onApply={onApply} />);
    expect(screen.getByText(/sheet changed/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Apply to draft' })).toBeNull();
    expect(onApply).not.toHaveBeenCalled();
  });
});

const fullInput = {
  ...input, baseHitPoints: 12, currencies: { gp: 4 },
  stats: [8, 14, 13, 16, 11, 10].map((value, i) => ({ id: i + 1, value })),
};
async function compare(value: unknown, current = build) {
  const onApply = vi.fn();
  const view = render(<DdbRefreshPanel name={name} build={current} initialLink="" onApply={onApply} />);
  fireEvent.click(screen.getByText('Use a local JSON file or paste JSON'));
  fireEvent.change(screen.getByLabelText('Paste character JSON'), { target: { value: JSON.stringify(value) } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview JSON' }));
  const table = await screen.findByRole('table', { name: 'Sheet differences' });
  return { onApply, table, rerender: view.rerender };
}

it('identifies repeated gear in the table and choices and updates only the selected stack', async () => {
  const data = {
    ...fullInput, inventory: [4, 5].map(id => ({ ...input.inventory[0], id, quantity: id, equipped: true })),
  };
  const current = createDdbDraft(data).build;
  current.inventory.reverse();
  for (const row of current.inventory) row.equipped = false;
  const { table, onApply } = await compare(data, current);
  expect(within(table).getByRole('row', { name: /Backpack · item #4.*4 × carried.*4 × equipped/ })).toBeTruthy();
  expect(within(table).getByRole('row', { name: /Backpack · item #5.*5 × carried.*5 × equipped/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: /Backpack · item #4.*Quantity 4.*not equipped → equipped/ }));
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Backpack · item #5.*Quantity 5/ }).checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Apply to draft' }));
  expect(onApply.mock.calls[0][0].build.inventory).toEqual([
    current.inventory[0], { ...current.inventory[1], equipped: true },
  ]);
});

it('shows a read-only comparison on level mismatch and removes it after a local change', async () => {
  const { table, onApply, rerender } = await compare({
    ...fullInput, classes: [{ ...input.classes[0], level: 2 }, input.classes[1]],
  });
  expect(screen.getByText(/class or level differs/i)).toBeTruthy();
  expect(table.textContent).toContain('Level 2');
  expect(table.textContent).toContain('Lighthouse Key');
  expect(screen.queryByRole('button', { name: 'Apply to draft' })).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  rerender(<DdbRefreshPanel name={name} build={{ ...build, ac: 18 }} initialLink="" onApply={onApply} />);
  expect(screen.queryByRole('table')).toBeNull();
  expect(onApply).not.toHaveBeenCalled();
});

it('keeps all comparison-only rows out of the changes, even after Select all', async () => {
  const { table, onApply } = await compare(fullInput);
  expect(table.textContent).toContain('Max HP');
  expect(table.textContent).toContain('GP');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Apply to draft' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
  fireEvent.click(screen.getByRole('button', { name: 'Apply to draft' }));
  const applied = onApply.mock.calls[0][0].build;
  expect(applied.hpMax).toBe(22);
  expect(applied.currency.gp).toBe(120);
  expect(applied.xp).toBe(3200);
  expect(applied.counters[0].name).toBe('Boon');
});

it('filters by section and source, counting spell origins separately without accepting any change', async () => {
  const classSpells = [{ ...input.classSpells[0], spells: [
    ...input.classSpells[0].spells,
    { id: 71, prepared: true, definition: { name: 'Misty Step', level: 2 } },
  ] }];
  const { onApply } = await compare({ ...fullInput, classSpells });
  fireEvent.change(screen.getByLabelText('Show differences'), { target: { value: 'Spells' } });
  const filter = screen.getByLabelText('Where listed');
  const choose = (label: string) => {
    const option = screen.getByRole<HTMLOptionElement>('option', { name: label });
    fireEvent.change(filter, { target: { value: option.value } });
    return screen.getByRole('table', { name: 'Sheet differences' }).textContent;
  };
  expect(choose('Both have a value (2)')).toContain('Shield · Wizard');
  expect(choose('Only in RealmWeaver (4)')).toContain('Hex · Warlock');
  expect(choose('Only in D&D Beyond (1)')).toContain('Misty Step · Wizard');
  expect(screen.getByRole('table', { name: 'Sheet differences' }).textContent).not.toContain('Shield · Wizard');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Apply to draft' }).disabled).toBe(true);
  expect(onApply).not.toHaveBeenCalled();
});
