// @vitest-environment jsdom
/**
 * SPEC: a big fight in the Combat Tracker (fight/5).
 *
 * 1. Next Turn brings whoever is up to the top of view, by scrolling the list, and opens their row.
 * 2. The other rows are short, still take damage, and open one at a time for as long as the GM wants.
 * 3. Three guards added one after another are told apart, from a Roster that stays open, its search box in one place.
 * 4. A row opens the stat block of the record it came from, ability scores and the block's own saving throws included.
 * 5. The plan the GM attached is there to read during the fight, its twists too.
 */
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Combatant, Encounter, EncounterPlan, NPC } from '@/types/index';
import { CombatTracker } from '@/components/tools/CombatTracker';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { createDefaultNpc } from '@/utils/entityUtils';
import { STAT_BLOCK_FORMAT } from '@/utils/statBlock5e/readStatBlock';

const person = (id: string, name: string, over: Partial<NPC> = {}): NPC => ({ ...createDefaultNpc(), id, name, ...over });
const guard = person('guard', 'Dock Guard', {
  kind: 'creature',
  statBlock: {
    format: STAT_BLOCK_FORMAT, name: 'Dock Guard', cr: '1/2', ac: { value: 15 }, hp: { average: 19 }, speed: { walk: 30 },
    traits: [{ name: 'Night eyes', text: 'Sees in the dark.' }],
    actions: [{ name: 'Boat hook', text: '+4 to hit, reach 10 ft. 7 piercing damage.' }],
    legendary: { actions: [{ name: 'Whistle', text: 'Another guard moves.' }] },
    tactics: { wants: 'to hold the stair', opening: '', targets: 'the loudest', signature: '', breaksWhen: 'the lamp goes out', writtenBy: 'gm' },
  },
});
const pell = person('pell', 'Old Pell', { stats: 'AC 10, HP 4. Throws his lantern.' });
const nobody = person('nobody', 'Mireille');

const row = (name: string, over: Partial<Combatant> = {}): Combatant => ({
  id: name, name, type: 'monster', initiative: 10, hp: 20, maxHp: 20, notes: '', ...over,
});
const crowd = (size: number) => Array.from({ length: size }, (_, at) => row(`Rat ${at + 1}`));

const scrollTo = vi.fn();
let latest: Encounter;

function show(combatants: Combatant[], npcs: NPC[] = [], turnIndex = 0, encounterPlan?: EncounterPlan) {
  const Harness = () => {
    const [encounter, setEncounter] = useState<Encounter>({ id: 'enc', round: 1, turnIndex, combatants, encounterPlan });
    latest = encounter;
    return (
      <div data-testid="scroller" style={{ overflowY: 'auto' }}>
        <CombatTracker encounter={encounter} onUpdate={setEncounter} campaignNpcs={npcs} campaignPcs={[]} />
      </div>
    );
  };
  // jsdom has no scrolling of its own.
  Element.prototype.scrollTo = scrollTo;
  render(<ConfirmDialogProvider><Harness /></ConfirmDialogProvider>);
}

const noScrollTo = Element.prototype.scrollTo;
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); Element.prototype.scrollTo = noScrollTo; });

const rowOf = (name: string) => screen.getByDisplayValue(name).closest('li')!;
const isOpen = (name: string) => within(rowOf(name)).queryByLabelText(`Notes for ${name}`) !== null;
const press = (name: string | RegExp, inside?: HTMLElement) =>
  fireEvent.click((inside ? within(inside) : screen).getByRole('button', { name }));
const nextTurn = () => press(/Next Turn/);

describe('Eight in the fight', () => {
  it('scrolls the list to whoever is up next, opens their row and folds the last one', () => {
    show(crowd(8));
    vi.spyOn(rowOf('Rat 2'), 'getBoundingClientRect').mockReturnValue({ top: 640 } as DOMRect);
    expect([isOpen('Rat 1'), isOpen('Rat 2')]).toEqual([true, false]);
    nextTurn();
    expect([isOpen('Rat 1'), isOpen('Rat 2')]).toEqual([false, true]);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo.mock.calls[0][0].top).toBeGreaterThan(500);
  });

  it('opens at whoever is up when the tracker is opened again mid-fight', () => {
    show(crowd(8), [], 5);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(isOpen('Rat 6')).toBe(true);
  });

  it('does not move while the GM is only typing', () => {
    show(crowd(8));
    fireEvent.change(screen.getByLabelText('Initiative for Rat 5'), { target: { value: '14' } });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('deals damage and shows conditions without opening a row', () => {
    show([...crowd(7), row('Vesk', { ac: 17, conditions: [{ name: 'Prone' }] })]);
    expect(isOpen('Vesk')).toBe(false);
    expect(rowOf('Vesk').textContent).toContain('of 20');
    expect(within(rowOf('Vesk')).getByText('Prone')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('HP change amount for Vesk'), { target: { value: '6' } });
    press('Apply damage to Vesk');
    expect(latest.combatants[7].hp).toBe(14);
    fireEvent.change(screen.getByLabelText('Armor class for Vesk'), { target: { value: '18' } });
    expect(latest.combatants[7].ac).toBe(18);
  });

  it('keeps a row the GM opened open through the turns, until they fold it', () => {
    show(crowd(8));
    const more = within(rowOf('Rat 6')).getByRole('button', { name: /^More/ });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    nextTurn();
    nextTurn();
    expect(isOpen('Rat 6')).toBe(true);
    press(/^Less/, rowOf('Rat 6'));
    expect(isOpen('Rat 6')).toBe(false);
  });
});

it('shows a small fight whole', () => {
  show(crowd(3));
  expect(['Rat 1', 'Rat 2', 'Rat 3'].every(isOpen)).toBe(true);
  expect(screen.queryByRole('button', { name: /^More/ })).toBeNull();
});

describe('Adding several of one creature', () => {
  it('numbers them, keeps their record, and leaves the Roster open', () => {
    show([], [guard]);
    press('Add Combatant');
    press('Roster');
    for (let i = 0; i < 3; i++) press(/^Dock Guard ?\(/);
    expect(latest.combatants.map(one => [one.name, one.npcId])).toEqual([
      ['Dock Guard', 'guard'], ['Dock Guard 2', 'guard'], ['Dock Guard 3', 'guard'],
    ]);
    expect(screen.getByRole('status').textContent).toBe('Dock Guard 3 is in the fight.');
  });

  it('finds someone in the Roster by any name they answer to', () => {
    const vesk = person('vesk', 'Vesk', { aliases: ['The Eel'], stats: 'AC 17, HP 65' });
    const nobody = person('blank', '', { stats: 'AC 9, HP 4' });
    show([], [guard, vesk, nobody]);
    press('Add Combatant');
    press('Roster');
    expect(screen.getByRole('button', { name: /AC 9, 4 HP/ }), 'someone with no name yet is still listed').toBeTruthy();
    const find = (words: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Search the roster' }), { target: { value: words } });
    find('the eel');
    expect(screen.queryByRole('button', { name: /^Dock Guard/ })).toBeNull();
    press(/^Vesk/);
    expect(latest.combatants.map(one => one.name)).toEqual(['Vesk']);
    find('nobody at all');
    expect(screen.queryByRole('button', { name: /^Vesk/ })).toBeNull();
    find('');
    expect(screen.getByRole('button', { name: /^Dock Guard/ })).toBeTruthy();
  });

  it('keeps the search box in its place while the list gets shorter', () => {
    show([], [guard, pell, nobody]);
    press('Add Combatant');
    press('Roster');
    // The panel stands on its foot, so a list that changes height moves everything above it. jsdom lays nothing out:
    // the class is the height.
    const listHeight = (name: RegExp) => screen.getByRole('button', { name }).parentElement!.className.match(/(?:^| )(h-\S+)/)?.[1];
    const height = listHeight(/^Dock Guard/);
    expect(height).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search the roster' }), { target: { value: 'pell' } });
    expect(listHeight(/^Old Pell/)).toBe(height);
  });

  it('numbers the ones typed by hand too, and clears the form for the next', () => {
    show([]);
    press('Add Combatant');
    const name = () => screen.getByLabelText<HTMLInputElement>('New combatant name');
    for (let i = 0; i < 2; i++) {
      fireEvent.change(name(), { target: { value: 'Hired knife' } });
      press('Add');
      expect(name().value).toBe('');
    }
    expect(latest.combatants.map(one => one.name)).toEqual(['Hired knife', 'Hired knife 2']);
  });
});

describe('A stat block in the row', () => {
  const openBlock = (name: string) => press('Stat block', rowOf(name));

  it('shows what the creature can do and how it fights', () => {
    show([row('Dock Guard 2', { npcId: 'guard' })], [guard]);
    expect(rowOf('Dock Guard 2').textContent).not.toContain('Boat hook');
    openBlock('Dock Guard 2');
    const text = rowOf('Dock Guard 2').textContent;
    for (const words of ['30 ft.', 'Night eyes', 'reach 10 ft.', 'Another guard moves.', 'to hold the stair', 'the lamp goes out']) {
      expect(text).toContain(words);
    }
    press('Hide stat block', rowOf('Dock Guard 2'));
    expect(rowOf('Dock Guard 2').textContent).not.toContain('Boat hook');
  });

  it('shows the ability scores with their modifiers, for the saves a round calls for', () => {
    const eel = person('eel', 'Vesk', {
      statBlock: { format: STAT_BLOCK_FORMAT, name: 'Vesk', ac: { value: 17 }, hp: { average: 65 }, abilities: { str: 10, dex: 18, con: 14, int: 12, wis: 8, cha: 16 } },
    });
    show([row('Vesk', { npcId: 'eel' })], [eel]);
    openBlock('Vesk');
    expect(rowOf('Vesk').textContent).toMatch(/Dexterity\s*18 \(\+4\)/);
    expect(rowOf('Vesk').textContent).toMatch(/Wisdom\s*8 \(-1\)/);
    expect(rowOf('Vesk').textContent).not.toContain('No stat block on file.');
  });

  it.each([
    ['typed', { format: STAT_BLOCK_FORMAT, name: 'Vesk', abilities: { str: 10, dex: 16, wis: 10, cha: 14 }, saves: { dex: 5, Wisdom: 2, cha: 2 } }],
    ['loose', { ability_scores: { str: 10, dex: 16, wis: 10, cha: 14 }, saving_throws: { DEX: '+5', wisdom: 2, cha: 2 } }],
  ])('shows a %s block\'s own saving throw where it is not the plain modifier', (_kind, statBlock) => {
    show([row('Vesk', { npcId: 'eel' })], [person('eel', 'Vesk', { statBlock })]);
    openBlock('Vesk');
    const text = rowOf('Vesk').textContent;
    expect(text).toMatch(/Dexterity\s*16 \(\+3\), save \+5/);
    expect(text).toMatch(/Wisdom\s*10 \(\+0\), save \+2/);
    expect(text?.match(/save \+/g), 'a save that is the modifier, or not stated, is not said twice').toHaveLength(2);
  });

  it('keeps the words the GM wrote beside a block that holds only numbers', () => {
    const lamplighter = person('lamp', 'Old Pell', {
      stats: 'Throws his lantern.', statBlock: { format: STAT_BLOCK_FORMAT, name: 'Old Pell', abilities: { str: 8, dex: 12, con: 10, int: 10, wis: 14, cha: 11 } },
    });
    show([row('Old Pell', { npcId: 'lamp' })], [lamplighter]);
    openBlock('Old Pell');
    expect(rowOf('Old Pell').textContent).toContain('Throws his lantern.');
    expect(rowOf('Old Pell').textContent).toMatch(/Dexterity\s*12 \(\+1\)/);
  });

  it('shows the stats the GM wrote when there is no block, and says so when there is nothing', () => {
    show([row('Old Pell', { npcId: 'pell' }), row('Mireille', { npcId: 'nobody' }), row('Stranger')], [pell, nobody]);
    openBlock('Old Pell');
    expect(rowOf('Old Pell').textContent).toContain('Throws his lantern.');
    openBlock('Mireille');
    expect(rowOf('Mireille').textContent).toContain('No stat block on file.');
    expect(within(rowOf('Stranger')).queryByRole('button', { name: 'Stat block' })).toBeNull();
  });
});

describe('The plan during the fight', () => {
  const plan: EncounterPlan = { format: 'rw.encounter-plan/1', title: 'On the quay', groups: [] };
  const prepared = () => screen.getByRole('region', { name: 'Encounter zones and tactics brief' }).textContent;

  it('keeps the stakes, the twists and the phases beside the order', () => {
    show([row('Vesk')], [], 0, {
      ...plan, stakes: 'The ledger burns.', twists: ['Vesk wants to be caught.', ' '],
      phases: [{ id: 'bell', title: 'The bell', trigger: 'when the lamp breaks', changes: 'two more guards' }],
    });
    for (const words of ['The ledger burns.', 'Vesk wants to be caught.', 'when the lamp breaks']) expect(prepared()).toContain(words);
  });

  it('is there for a plan that says only its twists, and not for one that says nothing', () => {
    show([row('Vesk')], [], 0, { ...plan, twists: ['Vesk wants to be caught.'] });
    expect(prepared()).toContain('Vesk wants to be caught.');
    cleanup();
    show([row('Vesk')], [], 0, { ...plan, twists: [' '] });
    expect(prepared()).not.toContain('What you prepared');
  });
});
