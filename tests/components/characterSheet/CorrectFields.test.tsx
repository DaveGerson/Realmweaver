// @vitest-environment jsdom
/**
 * Review batch B2: every field the game plays from can be corrected on the sheet. Coin on the
 * Inventory tab; the casting lines and the spell slots on the Spells tab; the number the PDF
 * printed, on each row of the Decisions tab's check table. Each edit applies to the sheet's draft
 * and commits once, debounced, as `onUpdate(pc.id, { mechanicalBuild })`. Invented data only
 * (tests/fixtures/build5e/sheetBuild.ts).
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

/** The invented caster, with the casting totals the PDF printed one above the formula for each class. */
function casterBuild(): MechanicalBuild {
  const base = sheetBuild();
  return sheetBuild({
    printed: {
      ...base.printed,
      casting: [
        { className: 'Wizard', saveDc: 14, attackBonus: 6 },
        { className: 'Warlock', saveDc: 13, attackBonus: 5 },
      ],
    },
  });
}

function renderSheet(build: MechanicalBuild = sheetBuild()) {
  const onUpdate = vi.fn<Update>();
  const view = render(<Host initial={sheetPc(build)} onUpdate={onUpdate} />);
  return { onUpdate, ...view };
}

const settle = () => act(() => { vi.advanceTimersByTime(400); });
const open = (name: RegExp | string) => fireEvent.click(screen.getByRole('tab', { name }));
const panel = (name: string) => screen.getByRole('region', { name });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const committed = (onUpdate: ReturnType<typeof vi.fn<Update>>, call = -1): MechanicalBuild =>
  onUpdate.mock.calls.at(call)![1].mechanicalBuild as MechanicalBuild;

const dialog = (name: string | RegExp) => within(screen.getByRole('dialog', { name }));
const fill = (d: ReturnType<typeof dialog>, label: string, value: string) =>
  fireEvent.change(d.getByLabelText(label), { target: { value } });
const submit = (d: ReturnType<typeof dialog>, label = 'Save') => fireEvent.click(d.getByRole('button', { name: label }));

async function remove(buttonName: string) {
  await act(async () => { click(buttonName); });
  expect(screen.getByRole('dialog', { name: /^Remove/ })).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove' })); });
}

describe('coin', () => {
  const openInventory = () => {
    const view = renderSheet();
    open('Inventory');
    return view;
  };

  it('shows each coin in a field of its own', () => {
    openInventory();
    expect(input('Copper (CP)').value).toBe('0');
    expect(input('Silver (SP)').value).toBe('5');
    expect(input('Electrum (EP)').value).toBe('0');
    expect(input('Gold (GP)').value).toBe('120');
    expect(input('Platinum (PP)').value).toBe('0');
  });

  it('edits an amount: one commit of the whole build, only that coin changed', () => {
    const { onUpdate } = openInventory();
    type('Gold (GP)', '250');
    expect(input('Gold (GP)').value).toBe('250');
    expect(onUpdate).not.toHaveBeenCalled();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toBe('pc-sheet-1');
    expect(Object.keys(onUpdate.mock.calls[0][1])).toEqual(['mechanicalBuild']);
    expect(committed(onUpdate)).toEqual({ ...sheetBuild(), currency: { ...sheetBuild().currency, gp: 250 } });
  });

  it('takes 0 to 999999 and says so for anything else, without committing it', () => {
    const { onUpdate } = openInventory();
    const field = input('Gold (GP)');
    for (const bad of ['1000000', '-3', 'lots', '2.5']) {
      type('Gold (GP)', bad);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(within(panel('Coin')).getByText('Use 0 to 999999')).toBeTruthy();
    }
    fireEvent.blur(field);
    expect(field.value).toBe('120');
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
    type('Gold (GP)', '999999');
    settle();
    expect(committed(onUpdate).currency.gp).toBe(999999);
  });
});

describe('spell slots', () => {
  const openSpells = (build: MechanicalBuild = sheetBuild()) => {
    const view = renderSheet(build);
    open('Spells');
    return view;
  };
  const slots = () => within(panel('Spell slots'));

  it('edits a slot count in its dialog: one commit, the line keeps its id and is marked edited', () => {
    const { onUpdate } = openSpells();
    click('Edit spell slots 1st level');
    const d = dialog('Edit spell slots 1st level');
    expect((d.getByLabelText('Level') as HTMLInputElement).value).toBe('1');
    expect((d.getByLabelText('Slots') as HTMLInputElement).value).toBe('4');
    fill(d, 'Slots', '3');
    submit(d);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(slots().getByText('edited')).toBeTruthy();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).slots).toEqual([{ ...sheetBuild().slots[0], max: 3, edited: true }, sheetBuild().slots[1]]);
    expect({ ...committed(onUpdate), slots: sheetBuild().slots }).toEqual(sheetBuild());
  });

  it('edits the pact flag: the slots move to the pact slots', () => {
    const { onUpdate } = openSpells();
    expect(slots().queryByText(/^Pact slots/)).not.toBeNull();
    click('Edit spell slots 1st level');
    const d = dialog('Edit spell slots 1st level');
    expect((d.getByLabelText('Pact magic slots') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(d.getByLabelText('Pact magic slots'));
    submit(d);
    expect(slots().getAllByText(/^Pact slots/)).toHaveLength(2);
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).slots[0]).toEqual({ ...sheetBuild().slots[0], pact: true, edited: true });
  });

  it('adds a slot line with an id of its own', () => {
    const { onUpdate } = openSpells();
    click('Add spell slots');
    const d = dialog('Add spell slots');
    fill(d, 'Level', '2');
    fill(d, 'Slots', '3');
    submit(d, 'Add');
    expect(slots().getByText('2nd level')).toBeTruthy();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).slots[2]).toEqual({ id: 'slot-added-1', level: 2, max: 3, pact: false, edited: true });
  });

  it('refuses a level outside 1 to 9 or a count outside 0 to 9 in words, and Save waits', () => {
    const { onUpdate } = openSpells();
    click('Edit spell slots 1st level');
    const d = dialog('Edit spell slots 1st level');
    fill(d, 'Level', '10');
    expect(d.getByText('Use 1 to 9')).toBeTruthy();
    expect((d.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fill(d, 'Level', '2');
    fill(d, 'Slots', '10');
    expect(d.getByText('Use 0 to 9')).toBeTruthy();
    expect((d.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(d.getByRole('button', { name: 'Cancel' }));
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('removes a slot line after asking', async () => {
    const { onUpdate } = openSpells();
    await remove('Remove pact slots 1st level');
    expect(slots().queryByText(/^Pact slots/)).toBeNull();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).slots.map((l) => l.id)).toEqual(['bl-slot-1']);
  });

  it('lets a sheet with no slots add one', () => {
    const { onUpdate } = openSpells(sheetBuild({ slots: [] }));
    expect(slots().getByText('No spell slots listed.')).toBeTruthy();
    click('Add spell slots');
    const d = dialog('Add spell slots');
    fill(d, 'Level', '1');
    fill(d, 'Slots', '2');
    submit(d, 'Add');
    settle();
    expect(committed(onUpdate).slots).toEqual([{ id: 'slot-added-1', level: 1, max: 2, pact: false, edited: true }]);
  });
});

describe('casting lines', () => {
  const openSpells = (build: MechanicalBuild = casterBuild()) => {
    const view = renderSheet(build);
    open('Spells');
    return view;
  };
  const casting = () => within(panel('Spellcasting'));
  const rowOf = (name: string) => casting().getByText(name).closest('tr') as HTMLElement;

  it('edits the ability in its dialog: the spell save DC follows, the line is marked edited', () => {
    const { onUpdate } = openSpells();
    // Intelligence 16 (+3), proficiency +2: DC 13. Charisma 14 (+2): DC 12.
    expect(within(rowOf('Wizard')).getByText('13')).toBeTruthy();
    click('Edit casting class Wizard');
    const d = dialog('Edit Wizard');
    expect((d.getByLabelText('Class') as HTMLInputElement).value).toBe('Wizard');
    fill(d, 'Ability', 'cha');
    submit(d);
    expect(within(rowOf('Wizard')).getByText('12')).toBeTruthy();
    expect(within(rowOf('Wizard')).getByText('edited')).toBeTruthy();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).casting[0]).toEqual({ ...casterBuild().casting[0], ability: 'cha', edited: true });
  });

  it('renames a class: its printed row, its prepared issue and its spells follow, so the checks and the picker stay', () => {
    const { onUpdate } = openSpells();
    const countBefore = screen.getByRole('tab', { name: /^Decisions/ }).textContent;
    expect(countBefore).toBe('Decisions (8)');
    click('Edit casting class Wizard');
    const d = dialog('Edit Wizard');
    fill(d, 'Class', 'Sorcerer');
    submit(d);
    expect(casting().getByText('Sorcerer')).toBeTruthy();
    // The same eight things wait on the owner: three issues, the Int modifier and four casting totals.
    expect(screen.getByRole('tab', { name: 'Decisions (8)' })).toBeTruthy();
    settle();
    const after = committed(onUpdate);
    expect(after.casting[0]).toEqual({ ...casterBuild().casting[0], className: 'Sorcerer', edited: true });
    expect(after.printed.casting.map((r) => r.className)).toEqual(['Sorcerer', 'Warlock']);
    expect(after.issues.find((i) => i.id === 'bl-issue-2')?.path).toBe('spells.Sorcerer');
    expect(after.spells.filter((s) => s.from === 'Sorcerer')).toHaveLength(4);

    open(/^Decisions/);
    const checks = within(panel('Checks against the printed sheet'));
    expect(checks.getByText('Sorcerer spell save DC')).toBeTruthy();
    expect(checks.getByText('Sorcerer spell attack bonus')).toBeTruthy();
    // The picker still finds the class's spells.
    fireEvent.click(screen.getByRole('button', { name: /^Choose Sorcerer spells/ }));
    expect(screen.getByRole('checkbox', { name: /^Magic Missile/ })).toBeTruthy();
  });

  it('will not save a blank class name', () => {
    const { onUpdate } = openSpells();
    click('Edit casting class Wizard');
    const d = dialog('Edit Wizard');
    fill(d, 'Class', '   ');
    expect(d.getByText('Give it a name.')).toBeTruthy();
    expect((d.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(d.getByRole('button', { name: 'Cancel' }));
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('adds a casting class', () => {
    const { onUpdate } = openSpells();
    click('Add casting class');
    const d = dialog('Add casting class');
    fill(d, 'Class', 'Cleric');
    fill(d, 'Ability', 'wis');
    submit(d, 'Add');
    expect(casting().getByText('Cleric')).toBeTruthy();
    settle();
    expect(committed(onUpdate).casting[2]).toEqual({ id: 'casting-added-1', className: 'Cleric', ability: 'wis', edited: true });
  });

  it('lets a sheet with no casting class add one', () => {
    const { onUpdate } = openSpells(sheetBuild({ casting: [] }));
    expect(casting().getByText('No spellcasting class listed.')).toBeTruthy();
    click('Add casting class');
    const d = dialog('Add casting class');
    fill(d, 'Class', 'Bard');
    submit(d, 'Add');
    settle();
    expect(committed(onUpdate).casting).toEqual([{ id: 'casting-added-1', className: 'Bard', ability: 'int', edited: true }]);
  });

  it('removes a casting class after asking', async () => {
    const { onUpdate } = openSpells();
    await remove('Remove casting class Warlock');
    expect(casting().queryByText('Warlock')).toBeNull();
    settle();
    expect(committed(onUpdate).casting.map((l) => l.id)).toEqual(['bl-cast-wizard']);
  });
});

describe('the number the PDF printed', () => {
  const openDecisions = (build: MechanicalBuild = sheetBuild()) => {
    const view = renderSheet(build);
    open(/^Decisions/);
    return view;
  };
  const checks = () => within(panel('Checks against the printed sheet'));

  it('shows the printed number in a field on each check row, beside the number the formula gives', () => {
    openDecisions(casterBuild());
    expect(input('Printed Intelligence modifier').value).toBe('+4');
    expect(input('Printed Wizard spell save DC').value).toBe('14');
    expect(input('Printed Warlock spell attack bonus').value).toBe('+5');
    const row = checks().getByText('Intelligence modifier').closest('tr') as HTMLElement;
    expect(within(row).getByText('+3')).toBeTruthy();
  });

  it('corrects a misread number when the owner leaves the field: one commit, the check follows the new number', () => {
    const { onUpdate } = openDecisions();
    type('Printed Intelligence modifier', '5');
    // Typing commits nothing yet; the row would vanish under the owner's hands if a number that equals the formula came first.
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
    fireEvent.blur(input('Printed Intelligence modifier'));
    expect(input('Printed Intelligence modifier').value).toBe('+5');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate)).toEqual({ ...sheetBuild(), printed: { ...sheetBuild().printed, abilityMods: { int: 5, dex: 2 } } });
  });

  it('takes a + sign and the Enter key', () => {
    const { onUpdate } = openDecisions();
    type('Printed Intelligence modifier', '+6');
    fireEvent.keyDown(input('Printed Intelligence modifier'), { key: 'Enter' });
    settle();
    expect(committed(onUpdate).printed.abilityMods.int).toBe(6);
  });

  it('settles the check when the printed number is corrected to the formula', () => {
    const { onUpdate } = openDecisions();
    expect(screen.getByRole('tab', { name: 'Decisions (4)' })).toBeTruthy();
    type('Printed Intelligence modifier', '3');
    fireEvent.blur(input('Printed Intelligence modifier'));
    expect(screen.getByText('Every printed total matches its formula.')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Decisions (3)' })).toBeTruthy();
    settle();
    expect(committed(onUpdate).printed.abilityMods).toEqual({ int: 3, dex: 2 });
  });

  it('says what it takes, and puts the printed number back on leaving a number it does not take', () => {
    const { onUpdate } = openDecisions();
    const field = input('Printed Intelligence modifier');
    for (const bad of ['100', '-100', 'x', '2.5', '']) {
      type('Printed Intelligence modifier', bad);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(checks().getByText('Use -99 to 99')).toBeTruthy();
    }
    fireEvent.blur(field);
    expect(field.value).toBe('+4');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('asks first before using the formula, and removes the printed total only when the owner says yes', async () => {
    const withInitiative = sheetBuild({ printed: { ...sheetBuild().printed, abilityMods: { int: 3, dex: 2 }, initiative: 4 } });
    const { onUpdate } = openDecisions(withInitiative);
    await act(async () => { click('The PDF misprinted Initiative: use the formula'); });
    // The printed number is deleted with no undo, so nothing has changed while the question is open.
    const ask = within(screen.getByRole('dialog', { name: /formula/i }));
    expect(ask.getByText(/printed number is not kept/i)).toBeTruthy();
    // A manifest or a PDF: either import brings it back.
    expect(ask.getByText(/only importing the sheet again brings it back/)).toBeTruthy();
    expect(input('Printed Initiative').value).toBe('+4');
    await act(async () => { fireEvent.click(ask.getByRole('button', { name: 'Use the formula' })); });
    expect(screen.getByText('Every printed total matches its formula.')).toBeTruthy();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).printed.initiative).toBeUndefined();
  });

  it('keeps the printed total when the owner cancels the question', async () => {
    const withInitiative = sheetBuild({ printed: { ...sheetBuild().printed, abilityMods: { int: 3, dex: 2 }, initiative: 4 } });
    const { onUpdate } = openDecisions(withInitiative);
    await act(async () => { click('The PDF misprinted Initiative: use the formula'); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(input('Printed Initiative').value).toBe('+4');
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('corrects a casting total on the class\'s printed row', () => {
    const { onUpdate } = openDecisions(casterBuild());
    type('Printed Wizard spell save DC', '13');
    fireEvent.blur(input('Printed Wizard spell save DC'));
    settle();
    expect(committed(onUpdate).printed.casting[0]).toEqual({ className: 'Wizard', saveDc: 13, attackBonus: 6 });
    expect(checks().queryByText('Wizard spell save DC')).toBeNull();
    expect(checks().getByText('Wizard spell attack bonus')).toBeTruthy();
  });

  it('brings a dismissed check back when its printed number is changed from Show again', () => {
    const dismissed = sheetBuild({ dismissedChecks: [{ check: 'abilityMod:int', printed: 4, computed: 3 }] });
    const { onUpdate } = openDecisions(dismissed);
    expect(checks().queryByRole('table')).toBeNull();
    fireEvent.click(checks().getByRole('button', { name: 'Show Intelligence modifier again' }));
    type('Printed Intelligence modifier', '6');
    fireEvent.blur(input('Printed Intelligence modifier'));
    settle();
    expect(committed(onUpdate).printed.abilityMods.int).toBe(6);
    expect(checks().getByText('Intelligence modifier')).toBeTruthy();
  });
});
