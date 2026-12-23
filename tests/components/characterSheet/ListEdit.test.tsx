// @vitest-environment jsdom
/**
 * Plan S9b: editing the sheet's lists. Features, attacks, resources, spells, inventory, classes,
 * species and background support add, edit and remove; an edited line gets `edited: true` and
 * keeps its `source`; a rename re-runs the SRD link; inventory has a story item toggle. Every
 * edit applies to the sheet's draft and the whole draft commits, debounced, as
 * `onUpdate(pc.id, { mechanicalBuild })`. Invented data only (tests/fixtures/build5e/sheetBuild.ts).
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

function renderSheet(pc: PlayerCharacter = sheetPc()) {
  const onUpdate = vi.fn<Update>();
  const view = render(<Host initial={pc} onUpdate={onUpdate} />);
  return { onUpdate, ...view };
}

/** A sheet whose commits go nowhere: the prop never changes, as in a store that has not answered yet. */
function renderStaticSheet(pc: PlayerCharacter = sheetPc()) {
  const onUpdate = vi.fn<Update>();
  const ui = (p: PlayerCharacter) => (
    <ConfirmDialogProvider>
      <CharacterSheet5e pc={p} build={readBuild(p.mechanicalBuild) as MechanicalBuild} onUpdate={onUpdate} onDelete={() => {}} />
    </ConfirmDialogProvider>
  );
  const view = render(ui(pc));
  return { onUpdate, rerenderWith: (p: PlayerCharacter) => view.rerender(ui(p)) };
}

const settle = () => act(() => { vi.advanceTimersByTime(400); });
const open = (name: RegExp | string) => fireEvent.click(screen.getByRole('tab', { name }));
const panel = (name: string) => screen.getByRole('region', { name });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const committed = (onUpdate: ReturnType<typeof vi.fn<Update>>, call = -1): MechanicalBuild => {
  const [, patch] = onUpdate.mock.calls.at(call)!;
  return patch.mechanicalBuild as MechanicalBuild;
};

/** The one open line dialog. */
const dialog = (name: string | RegExp) => within(screen.getByRole('dialog', { name }));
const fill = (d: ReturnType<typeof dialog>, label: string, value: string) =>
  fireEvent.change(d.getByLabelText(label), { target: { value } });
const submit = (d: ReturnType<typeof dialog>, label = 'Save') => fireEvent.click(d.getByRole('button', { name: label }));

/** Removes a line: the button on its row, then the confirmation that follows. */
async function remove(buttonName: string) {
  await act(async () => { click(buttonName); });
  expect(screen.getByRole('dialog', { name: /^Remove/ })).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove' })); });
}

describe('attacks', () => {
  const openFeatures = () => {
    const view = renderSheet();
    open('Features');
    return view;
  };

  it('adds an attack: a new line with an id of its own, edited, with no source', () => {
    const { onUpdate } = openFeatures();
    click('Add attack');
    const d = dialog('Add attack');
    fill(d, 'Name', 'Dart');
    fill(d, 'To hit', '+4');
    fill(d, 'Damage', '1d4 piercing');
    fill(d, 'Notes', 'Thrown');
    submit(d, 'Add');
    const row = within(panel('Attacks and actions')).getByText('Dart').closest('tr') as HTMLElement;
    expect(within(row).getByText('1d4 piercing')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const { attacks } = committed(onUpdate);
    expect(attacks).toHaveLength(2);
    // A weapon's name is an SRD equipment name, and an attack row prints no book: it links.
    expect(attacks[1]).toEqual({
      id: 'attack-added-1', name: 'Dart', toHit: '+4', damage: '1d4 piercing', notes: 'Thrown', edited: true,
      ref: 'srd521.equipment.p91.weapons.table_row.dart-1d4-piercing-finesse-thrown-range-20-60',
    });
  });

  it('edits an attack, keeping its source and marking it edited', () => {
    const { onUpdate } = openFeatures();
    click('Edit attack Quarterstaff');
    const d = dialog('Edit Quarterstaff');
    expect((d.getByLabelText('Name') as HTMLInputElement).value).toBe('Quarterstaff');
    expect((d.getByLabelText('Damage') as HTMLInputElement).value).toBe('1d6 bludgeoning');
    fill(d, 'Damage', '1d8 bludgeoning');
    submit(d);
    const row = within(panel('Attacks and actions')).getByText('Quarterstaff').closest('tr') as HTMLElement;
    expect(within(row).getByText('1d8 bludgeoning')).toBeTruthy();
    expect(within(row).getByText('edited')).toBeTruthy();
    expect(within(row).getByText('p1 l30')).toBeTruthy();
    settle();
    expect(committed(onUpdate).attacks).toEqual([{ ...sheetBuild().attacks[0], damage: '1d8 bludgeoning', edited: true }]);
  });

  it('removes an attack after asking, and leaves it alone when the owner says no', async () => {
    const { onUpdate } = openFeatures();
    await act(async () => { click('Remove attack Quarterstaff'); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(within(panel('Attacks and actions')).getByText('Quarterstaff')).toBeTruthy();
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
    await remove('Remove attack Quarterstaff');
    expect(screen.getByText('No attacks listed.')).toBeTruthy();
    settle();
    expect(committed(onUpdate).attacks).toEqual([]);
  });

  it('commits nothing when the dialog is cancelled or closed with Escape', () => {
    const { onUpdate } = openFeatures();
    click('Edit attack Quarterstaff');
    fill(dialog('Edit Quarterstaff'), 'Damage', '2d6');
    click('Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
    click('Add attack');
    fill(dialog('Add attack'), 'Name', 'Dart');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Dart')).toBeNull();
    expect(within(panel('Attacks and actions')).getByText('1d6 bludgeoning')).toBeTruthy();
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('needs a name before it will add or save, and says so', () => {
    const { onUpdate } = openFeatures();
    click('Add attack');
    const d = dialog('Add attack');
    const add = d.getByRole('button', { name: 'Add' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fill(d, 'Name', '   ');
    expect(add.disabled).toBe(true);
    expect(d.getByText('Give it a name.')).toBeTruthy();
    fill(d, 'Name', 'Dart');
    expect(add.disabled).toBe(false);
    expect(d.queryByText('Give it a name.')).toBeNull();
    click('Cancel');
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe('resources', () => {
  it('adds, edits and removes a resource, with its maximum a whole number', async () => {
    const { onUpdate } = renderSheet();
    open('Features');
    click('Add resource');
    let d = dialog('Add resource');
    fill(d, 'Name', 'Ward Charge');
    fill(d, 'Maximum', '3');
    fill(d, 'Recharges on', 'short');
    fill(d, 'Note', 'Per rest');
    submit(d, 'Add');
    settle();
    expect(committed(onUpdate).resources[1]).toEqual({ id: 'resource-added-1', name: 'Ward Charge', max: 3, recharge: 'short', note: 'Per rest', edited: true });

    click('Edit resource Arcane Recovery');
    d = dialog('Edit Arcane Recovery');
    expect((d.getByLabelText('Recharges on') as HTMLSelectElement).value).toBe('long');
    fill(d, 'Maximum', '2');
    submit(d);
    settle();
    expect(committed(onUpdate).resources[0]).toEqual({ ...sheetBuild().resources[0], max: 2, edited: true });

    await remove('Remove resource Ward Charge');
    settle();
    expect(committed(onUpdate).resources.map((r) => r.name)).toEqual(['Arcane Recovery']);
  });

  it('does not take a maximum that is not a whole number from 0 to 999', () => {
    const { onUpdate } = renderSheet();
    open('Features');
    click('Edit resource Arcane Recovery');
    const d = dialog('Edit Arcane Recovery');
    const save = d.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    for (const bad of ['', 'abc', '-1', '1.5', '1000']) {
      fill(d, 'Maximum', bad);
      expect(save.disabled, bad).toBe(true);
      expect(d.getByLabelText('Maximum').getAttribute('aria-invalid')).toBe('true');
      expect(d.getByText('Use 0 to 999')).toBeTruthy();
    }
    fill(d, 'Maximum', '999');
    expect(save.disabled).toBe(false);
    expect(d.getByLabelText('Maximum').getAttribute('aria-invalid')).toBeNull();
    click('Cancel');
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe('features', () => {
  const openFeatures = () => {
    const view = renderSheet();
    open('Features');
    return view;
  };

  it('adds a feature to a group, and the group panel shows it', () => {
    const { onUpdate } = openFeatures();
    expect(screen.queryByRole('region', { name: 'Background features' })).toBeNull();
    click('Add feature');
    const d = dialog('Add feature');
    expect((d.getByLabelText('Group') as HTMLSelectElement).value).toBe('other');
    fill(d, 'Name', 'Lighthouse Lore');
    fill(d, 'Group', 'background');
    fill(d, 'Text', 'Knows every light on the coast.');
    submit(d, 'Add');
    expect(within(panel('Background features')).getByText('Lighthouse Lore')).toBeTruthy();
    settle();
    expect(committed(onUpdate).features.at(-1)).toEqual({
      id: 'feature-added-1', name: 'Lighthouse Lore', group: 'background', text: 'Knows every light on the coast.', edited: true,
    });
  });

  it('edits a feature\'s text and moves it to another group', () => {
    const { onUpdate } = openFeatures();
    click('Edit feature Harbour Pass');
    const d = dialog('Edit Harbour Pass');
    fill(d, 'Text', 'A pass the importer could not place, now sorted.');
    fill(d, 'Group', 'species');
    submit(d);
    expect(within(panel('Species traits')).getByText('Harbour Pass')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Other features' })).toBeNull();
    settle();
    expect(committed(onUpdate).features[3]).toEqual({
      ...sheetBuild().features[3], group: 'species', text: 'A pass the importer could not place, now sorted.', edited: true,
    });
  });

  it('re-links a renamed feat to the SRD, and drops the link when it is renamed to something else', () => {
    const { onUpdate } = openFeatures();
    const lucky = () => within(panel('Feats')).getByText(/Lucky Charm|Alert|Alertness/).closest('li') as HTMLElement;
    expect(within(lucky()).queryByText('SRD')).toBeNull();
    click('Edit feature Lucky Charm');
    let d = dialog('Edit Lucky Charm');
    fill(d, 'Name', 'Alert');
    fill(d, 'Book', 'PHB-2024 200');
    submit(d);
    expect(within(lucky()).getByText('SRD')).toBeTruthy();
    settle();
    expect(committed(onUpdate).features[2]).toMatchObject({ id: 'bl-feat-3', name: 'Alert', book: 'PHB-2024 200', ref: 'srd521.feat.p87.feat-descriptions.feature.alert', edited: true, source: 'p2 l12' });

    click('Edit feature Alert');
    d = dialog('Edit Alert');
    fill(d, 'Name', 'Alertness');
    submit(d);
    expect(within(lucky()).queryByText('SRD')).toBeNull();
    settle();
    expect('ref' in committed(onUpdate).features[2]).toBe(false);
  });

  it('removes a feature', async () => {
    const { onUpdate } = openFeatures();
    await remove('Remove feature Resourceful');
    expect(screen.queryByText('Resourceful')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Species traits' })).toBeNull();
    settle();
    expect(committed(onUpdate).features.map((f) => f.id)).toEqual(['bl-feat-1', 'bl-feat-3', 'bl-feat-4']);
  });

  it('offers to add a feature when there are none', () => {
    const empty = sheetBuild({ features: [] });
    renderSheet(sheetPc(empty));
    open('Features');
    expect(screen.getByText('No features listed.')).toBeTruthy();
    click('Add feature');
    expect(screen.getByRole('dialog', { name: 'Add feature' })).toBeTruthy();
  });
});

describe('spells', () => {
  const openSpells = (build: MechanicalBuild = sheetBuild()) => {
    const view = renderSheet(sheetPc(build));
    open('Spells');
    return view;
  };
  const rowOf = (name: string, nth = 0) => within(screen.getAllByText(name)[nth].closest('tr') as HTMLElement);

  it('adds a spell with every column, and it lands under its level', () => {
    const { onUpdate } = openSpells();
    click('Add spell');
    const d = dialog('Add spell');
    fill(d, 'Name', 'Misty Step');
    fill(d, 'Level', '2');
    fill(d, 'Held', 'prepared');
    fill(d, 'From', 'Warlock');
    fill(d, 'Save / attack', '');
    fill(d, 'Casting time', '1BA');
    fill(d, 'Range', 'Self');
    fill(d, 'Components', 'V');
    fill(d, 'Duration', 'Instantaneous');
    fill(d, 'Notes', 'Teleport 30 ft.');
    fill(d, 'Book', 'PHB-2024 260');
    submit(d, 'Add');
    const second = within(panel('2nd level'));
    expect(second.getByText('Misty Step')).toBeTruthy();
    expect(second.getByText('Teleport 30 ft.')).toBeTruthy();
    settle();
    expect(committed(onUpdate).spells.at(-1)).toEqual({
      id: 'spell-added-1', name: 'Misty Step', ref: 'srd521.spell.p150.spell.misty-step', book: 'PHB-2024 260', level: 2, from: 'Warlock',
      state: 'prepared', saveOrAttack: '', castingTime: '1BA', range: 'Self', components: 'V', duration: 'Instantaneous', notes: 'Teleport 30 ft.', edited: true,
    });
  });

  it('starts a new spell as prepared, from the first casting class', () => {
    openSpells();
    click('Add spell');
    const d = dialog('Add spell');
    expect((d.getByLabelText('Held') as HTMLSelectElement).value).toBe('prepared');
    expect((d.getByLabelText('From') as HTMLInputElement).value).toBe('Wizard');
    expect((d.getByLabelText('Level') as HTMLInputElement).value).toBe('1');
  });

  it('edits how a spell is held, and the filter counts follow', () => {
    const { onUpdate } = openSpells();
    click('Edit spell Magic Missile');
    const d = dialog('Edit Magic Missile');
    expect((d.getByLabelText('Held') as HTMLSelectElement).value).toBe('listed');
    fill(d, 'Held', 'prepared');
    submit(d);
    expect(screen.getByRole('button', { name: 'Prepared (2)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Listed (2)' })).toBeTruthy();
    settle();
    expect(committed(onUpdate).spells[2]).toEqual({ ...sheetBuild().spells[2], state: 'prepared', edited: true });
  });

  it('keeps a spell printed twice as two lines: adding a third Hex, then removing one, touches only that one', async () => {
    const { onUpdate } = openSpells();
    click('Add spell');
    const d = dialog('Add spell');
    fill(d, 'Name', 'Hex');
    fill(d, 'From', 'Fiendish Gift');
    submit(d, 'Add');
    expect(within(panel('1st level')).getAllByText('Hex')).toHaveLength(3);
    settle();
    const ids = committed(onUpdate).spells.filter((s) => s.name === 'Hex').map((s) => s.id);
    expect(ids).toEqual(['bl-spell-4', 'bl-spell-5', 'spell-added-1']);

    // The second printed Hex is the Fey Touched one: removing it keeps the other two.
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /^Remove spell Hex/ })[1]); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove' })); });
    settle();
    expect(committed(onUpdate).spells.filter((s) => s.name === 'Hex').map((s) => s.id)).toEqual(['bl-spell-4', 'spell-added-1']);
  });

  it('tells two spells of one name apart by where each comes from', () => {
    openSpells();
    const names = screen.getAllByRole('button', { name: /^Edit spell Hex/ }).map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Edit spell Hex (Warlock)', 'Edit spell Hex (Fey Touched)']);
  });

  it('re-links a renamed spell and drops the link of one renamed away from the SRD', () => {
    const { onUpdate } = openSpells();
    expect(rowOf('Moonlit Ward').queryByText('SRD')).toBeNull();
    click('Edit spell Moonlit Ward');
    let d = dialog('Edit Moonlit Ward');
    fill(d, 'Name', 'Shield');
    fill(d, 'Book', 'PHB-2024 306');
    submit(d);
    // Two Shields now: the original prepared one, and this one, both linked.
    const shields = within(panel('2nd level')).getByText('Shield').closest('tr') as HTMLElement;
    expect(within(shields).getByText('SRD')).toBeTruthy();
    settle();
    expect(committed(onUpdate).spells[5]).toMatchObject({ id: 'bl-spell-6', name: 'Shield', ref: 'srd521.spell.shield' });

    // Two Shields now; the first on the page is the 1st-level one.
    fireEvent.click(screen.getAllByRole('button', { name: /^Edit spell Shield/ })[0]);
    d = dialog('Edit Shield');
    fill(d, 'Name', 'Shield of Salt');
    submit(d);
    expect(rowOf('Shield of Salt').queryByText('SRD')).toBeNull();
    settle();
    const spells = committed(onUpdate).spells;
    expect('ref' in spells[1]).toBe(false);
    expect(spells[1]).toMatchObject({ id: 'bl-spell-2', name: 'Shield of Salt', edited: true });
  });

  it('does not take a spell level outside 0 to 9', () => {
    const { onUpdate } = openSpells();
    click('Edit spell Fire Bolt');
    const d = dialog('Edit Fire Bolt');
    const save = d.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    fill(d, 'Level', '10');
    expect(save.disabled).toBe(true);
    expect(d.getByText('Use 0 to 9')).toBeTruthy();
    fill(d, 'Level', '1');
    expect(save.disabled).toBe(false);
    click('Cancel');
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('can add the first spell to a character who has none', () => {
    const { onUpdate } = openSpells(sheetBuild({ spells: [], casting: [], slots: [] }));
    expect(screen.getByText('No spells listed.')).toBeTruthy();
    click('Add spell');
    const d = dialog('Add spell');
    expect((d.getByLabelText('From') as HTMLInputElement).value).toBe('');
    fill(d, 'Name', 'Light');
    fill(d, 'Level', '0');
    submit(d, 'Add');
    expect(within(panel('Cantrips')).getByText('Light')).toBeTruthy();
    settle();
    expect(committed(onUpdate).spells).toHaveLength(1);
  });
});

describe('inventory', () => {
  const openInventory = (build: MechanicalBuild = sheetBuild()) => {
    const view = renderSheet(sheetPc(build));
    open('Inventory');
    return view;
  };

  it('marks an item as a story item, moving it to the Story items panel, and keeps the toggle focused', () => {
    const { onUpdate } = openInventory();
    const toggle = screen.getByRole('checkbox', { name: 'Story item: Backpack' }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(within(panel('Story items')).getByText('Backpack')).toBeTruthy();
    expect(within(panel('Carried')).queryByText('Backpack')).toBeNull();
    const again = screen.getByRole('checkbox', { name: 'Story item: Backpack' }) as HTMLInputElement;
    expect(again.checked).toBe(true);
    expect(document.activeElement).toBe(again);
    settle();
    expect(committed(onUpdate).inventory[0]).toEqual({ ...sheetBuild().inventory[0], storyItem: true, edited: true });
  });

  it('takes the mark off a story item', () => {
    const { onUpdate } = openInventory();
    const key = screen.getByRole('checkbox', { name: 'Story item: Lighthouse Key' }) as HTMLInputElement;
    expect(key.checked).toBe(true);
    fireEvent.click(key);
    expect(within(panel('Carried')).getByText('Lighthouse Key')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Story items' })).toBeNull();
    settle();
    expect(committed(onUpdate).inventory[1]).toMatchObject({ id: 'bl-item-2', storyItem: false, edited: true });
  });

  it('adds an item, with its quantity a whole number', () => {
    const { onUpdate } = openInventory();
    click('Add item');
    const d = dialog('Add item');
    expect((d.getByLabelText('Quantity') as HTMLInputElement).value).toBe('1');
    fill(d, 'Name', 'Rope');
    fill(d, 'Quantity', '2');
    fill(d, 'Weight', '10 lb.');
    fireEvent.click(d.getByLabelText('Equipped'));
    submit(d, 'Add');
    const row = within(panel('Carried')).getByText('Rope').closest('tr') as HTMLElement;
    expect(within(row).getByText('equipped')).toBeTruthy();
    expect(within(row).getByText('SRD')).toBeTruthy();
    settle();
    expect(committed(onUpdate).inventory.at(-1)).toEqual({
      id: 'item-added-1', name: 'Rope', ref: 'srd521.equipment.p99.adventuring-gear.feature.rope-1-gp', quantity: 2, weight: '10 lb.',
      equipped: true, attuned: false, storyItem: false, edited: true,
    });
  });

  it('edits an item\'s quantity, weight, equipped and attuned marks', () => {
    const { onUpdate } = openInventory();
    click('Edit item Ring of Tides');
    const d = dialog('Edit Ring of Tides');
    expect((d.getByLabelText('Equipped') as HTMLInputElement).checked).toBe(true);
    expect((d.getByLabelText('Attuned') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(d.getByLabelText('Attuned'));
    fill(d, 'Quantity', '2');
    submit(d);
    const row = within(panel('Carried')).getByText('Ring of Tides').closest('tr') as HTMLElement;
    expect(within(row).queryByText('attuned')).toBeNull();
    expect(within(row).getByText('equipped')).toBeTruthy();
    settle();
    expect(committed(onUpdate).inventory[2]).toEqual({ ...sheetBuild().inventory[2], attuned: false, quantity: 2, edited: true });
  });

  it('does not take a quantity below 0 or above 9999', () => {
    openInventory();
    click('Edit item Backpack');
    const d = dialog('Edit Backpack');
    const save = d.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    fill(d, 'Quantity', '-1');
    expect(save.disabled).toBe(true);
    expect(d.getByText('Use 0 to 9999')).toBeTruthy();
    fill(d, 'Quantity', '10000');
    expect(save.disabled).toBe(true);
    fill(d, 'Quantity', '0');
    expect(save.disabled).toBe(false);
  });

  it('removes a story item', async () => {
    const { onUpdate } = openInventory();
    await remove('Remove item Lighthouse Key');
    expect(screen.queryByRole('region', { name: 'Story items' })).toBeNull();
    settle();
    expect(committed(onUpdate).inventory.map((i) => i.name)).toEqual(['Backpack', 'Ring of Tides']);
  });
});

describe('classes, species and background', () => {
  const core = () => within(panel('Classes, species and background'));

  it('edits a class\'s level, and the total level and proficiency bonus follow', () => {
    const { onUpdate } = renderSheet();
    click('Edit class Wizard');
    const d = dialog('Edit Wizard');
    expect((d.getByLabelText('Subclass') as HTMLInputElement).value).toBe('Evoker');
    expect((d.getByLabelText('Level') as HTMLInputElement).value).toBe('3');
    fill(d, 'Level', '4');
    submit(d);
    // 4 + 1 is total level 5: proficiency bonus +3, and the subtitle reads the new level.
    expect(screen.getByTestId('sheet-subtitle').textContent).toContain('Wizard 4 (Evoker) / Warlock 1');
    expect(within(panel('Combat')).getByText('Proficiency bonus').parentElement!.textContent).toContain('+3');
    settle();
    expect(committed(onUpdate).classes[0]).toEqual({ ...sheetBuild().classes[0], level: 4, edited: true });
  });

  it('does not take a class level outside 1 to 20', () => {
    renderSheet();
    click('Edit class Wizard');
    const d = dialog('Edit Wizard');
    const save = d.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    for (const bad of ['0', '21', 'x']) {
      fill(d, 'Level', bad);
      expect(save.disabled, bad).toBe(true);
    }
    expect(d.getByText('Use 1 to 20')).toBeTruthy();
  });

  it('adds a class, and links one whose name is an SRD class', () => {
    const { onUpdate } = renderSheet();
    click('Add class');
    const d = dialog('Add class');
    expect((d.getByLabelText('Level') as HTMLInputElement).value).toBe('1');
    fill(d, 'Name', 'Fighter');
    submit(d, 'Add');
    expect(core().getByText('Fighter')).toBeTruthy();
    settle();
    expect(committed(onUpdate).classes.at(-1)).toEqual({ id: 'class-added-1', name: 'Fighter', level: 1, ref: 'srd521.class.p47.procedure.fighter', edited: true });
  });

  it('removes a class', async () => {
    const { onUpdate } = renderSheet();
    await remove('Remove class Warlock');
    expect(core().queryByText('Warlock')).toBeNull();
    settle();
    expect(committed(onUpdate).classes.map((c) => c.name)).toEqual(['Wizard']);
  });

  it('renames a species and re-links it', () => {
    const { onUpdate } = renderSheet();
    click('Edit species Human');
    const d = dialog('Edit Human');
    fill(d, 'Name', 'Elf');
    fill(d, 'Book', 'PHB-2024 190');
    submit(d);
    expect(core().getByText('Elf')).toBeTruthy();
    settle();
    expect(committed(onUpdate).species).toEqual({
      id: 'bl-species', source: 'p1 l5', name: 'Elf', book: 'PHB-2024 190', ref: 'srd521.species.p84.elf.feature.elf', edited: true,
    });
  });

  it('removes a background, then adds one back', async () => {
    const { onUpdate } = renderSheet();
    await remove('Remove background Sage');
    expect(core().queryByText('Sage')).toBeNull();
    settle();
    expect(committed(onUpdate).background).toBeNull();

    click('Add background');
    const d = dialog('Add background');
    fill(d, 'Name', 'Lighthouse Keeper');
    submit(d, 'Add');
    expect(core().getByText('Lighthouse Keeper')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add background' })).toBeNull();
    settle();
    expect(committed(onUpdate).background).toEqual({ id: 'background-added', name: 'Lighthouse Keeper', edited: true });
  });

  it('offers to add each of a species, a background and a class to an empty build', () => {
    renderSheet(sheetPc(sheetBuild({ classes: [], species: null, background: null })));
    for (const name of ['Add class', 'Add species', 'Add background']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });
});

describe('the other tabs follow the edits', () => {
  it('counts a renamed, now linked line out of the SRD list and a new unlinked one into it', () => {
    renderSheet();
    open(/^Decisions/);
    expect(within(panel('Outside the SRD')).getByText('9 of 19 lines have no SRD link.')).toBeTruthy();
    open('Spells');
    click('Edit spell Moonlit Ward');
    fill(dialog('Edit Moonlit Ward'), 'Name', 'Shield');
    fill(dialog('Edit Moonlit Ward'), 'Book', 'PHB-2024 306');
    submit(dialog('Edit Moonlit Ward'));
    open('Features');
    click('Add attack');
    fill(dialog('Add attack'), 'Name', 'Tide Whip');
    submit(dialog('Add attack'), 'Add');
    open(/^Decisions/);
    // One line left the list (linked), one joined it (a new attack no SRD weapon has the name of): 9 of 20.
    expect(within(panel('Outside the SRD')).getByText('9 of 20 lines have no SRD link.')).toBeTruthy();
  });
});

describe('quick edits and the character they were typed for', () => {
  it('keeps two list edits made inside the debounce, whatever the prop still says', async () => {
    const { onUpdate } = renderStaticSheet();
    open('Features');
    click('Add attack');
    fill(dialog('Add attack'), 'Name', 'Dart');
    submit(dialog('Add attack'), 'Add');
    act(() => { vi.advanceTimersByTime(200); });
    await remove('Remove feature Resourceful');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const build = committed(onUpdate);
    expect(build.attacks.map((a) => a.name)).toEqual(['Quarterstaff', 'Dart']);
    expect(build.features.map((f) => f.name)).not.toContain('Resourceful');
  });

  it('commits a list edit against the character it was made for, though the sheet moves to another first', () => {
    const { onUpdate, rerenderWith } = renderStaticSheet(sheetPc());
    open('Features');
    click('Add attack');
    fill(dialog('Add attack'), 'Name', 'Dart');
    submit(dialog('Add attack'), 'Add');
    rerenderWith(sheetPc(sheetBuild({ attacks: [] }), { id: 'pc-sheet-2' }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toBe('pc-sheet-1');
    expect(committed(onUpdate).attacks.map((a) => a.name)).toEqual(['Quarterstaff', 'Dart']);
    expect(screen.getByText('No attacks listed.')).toBeTruthy();
  });

  it('commits a pending list edit when the sheet closes', () => {
    const { onUpdate, unmount } = renderSheet();
    open('Inventory');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Story item: Backpack' }));
    unmount();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).inventory[0].storyItem).toBe(true);
  });

  it('commits nothing for an edit that changes nothing', () => {
    const { onUpdate } = renderSheet();
    open('Features');
    click('Edit attack Quarterstaff');
    submit(dialog('Edit Quarterstaff'));
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.queryByText('edited')).toBeNull();
  });
});
